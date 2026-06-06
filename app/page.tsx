'use client';

import { useEffect, useRef, useState } from 'react';
import './globals.css';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || '';

interface SharedUrl {
    id: number;
    title: string;
    url: string;
    rawUrl: string;
    normalizedUrl: string;
    createdAt: string;
    updatedAt: string;
}

interface NormalizationRule {
    id: number;
    name: string;
    enabled: boolean;
    urlPattern: string;
    paramPattern: string;
    priority: number;
    createdAt: string;
    updatedAt: string;
}

interface QueryParamPreview {
    name: string;
    value: string;
    removed: boolean;
}

interface MatchedRulePreview {
    id: number;
    name: string;
    priority: number;
    urlPattern: string;
    paramPattern: string;
}

interface PreviewResult {
    rawUrl: string;
    normalizedUrl: string;
    changed: boolean;
    matchedRules: MatchedRulePreview[];
    removedParams: string[];
    queryParams: QueryParamPreview[];
    duplicateWithExisting: boolean;
}

interface RuleFormState {
    id: number | null;
    name: string;
    enabled: boolean;
    urlPattern: string;
    paramPattern: string;
    priority: string;
}

interface RuleMutationResponse {
    stats?: {
        updated: number;
        deleted: number;
        deduped: number;
        remaining: number;
    };
}

const defaultRuleForm: RuleFormState = {
    id: null,
    name: '',
    enabled: true,
    urlPattern: '',
    paramPattern: '',
    priority: '100',
};

export default function Home() {
    const [activeView, setActiveView] = useState<'list' | 'settings'>('list');
    const [urls, setUrls] = useState<SharedUrl[]>([]);
    const [rules, setRules] = useState<NormalizationRule[]>([]);
    const [password, setPassword] = useState('');
    const [inputPassword, setInputPassword] = useState('');
    const [authorized, setAuthorized] = useState(false);
    const [error, setError] = useState('');
    const [keyword, setKeyword] = useState('');
    const [lastModified, setLastModified] = useState<string | null>(null);
    const [urlCount, setUrlCount] = useState<number>(0);
    const [ruleForm, setRuleForm] = useState<RuleFormState>(defaultRuleForm);
    const [ruleMessage, setRuleMessage] = useState('');
    const [ruleError, setRuleError] = useState('');
    const [previewUrl, setPreviewUrl] = useState('');
    const [previewResult, setPreviewResult] = useState<PreviewResult | null>(null);
    const [previewError, setPreviewError] = useState('');
    const [isSavingRule, setIsSavingRule] = useState(false);
    const [isRunningPreview, setIsRunningPreview] = useState(false);
    const lastModifiedRef = useRef<string | null>(null);
    const urlCountRef = useRef(0);

    useEffect(() => {
        urlCountRef.current = urlCount;
        lastModifiedRef.current = lastModified;
    }, [urlCount, lastModified]);

    function updateMeta(res: Response) {
        const newLastModified = res.headers.get('Last-Modified');
        const newUrlCount = Number(res.headers.get('X-Url-Count') || '0');
        setLastModified(newLastModified);
        lastModifiedRef.current = newLastModified;
        setUrlCount(newUrlCount);
        urlCountRef.current = newUrlCount;
    }

    function authHeaders() {
        return {
            authorization: `Bearer ${password}`,
        };
    }

    async function fetchUrls(activePassword = password) {
        const res = await fetch(`${basePath}/api/urls`, {
            headers: {
                authorization: `Bearer ${activePassword}`,
                ...(lastModifiedRef.current ? { 'If-Modified-Since': lastModifiedRef.current } : {}),
                ...(urlCountRef.current ? { 'X-Url-Count': urlCountRef.current.toString() } : {}),
            },
        });

        if (res.status === 304) {
            return;
        }

        if (!res.ok) {
            throw new Error('認証エラー');
        }

        updateMeta(res);
        const data = await res.json();
        setUrls(data);
    }

    async function fetchRules(activePassword = password) {
        const res = await fetch(`${basePath}/api/rules`, {
            headers: {
                authorization: `Bearer ${activePassword}`,
            },
        });

        if (!res.ok) {
            throw new Error('ルール取得に失敗しました');
        }

        const data = await res.json();
        setRules(data);
    }

    async function handleLogin(e: React.FormEvent) {
        e.preventDefault();
        setError('');

        try {
            const res = await fetch(`${basePath}/api/urls`, {
                headers: {
                    authorization: `Bearer ${inputPassword}`,
                },
            });

            if (!res.ok) {
                throw new Error('認証エラー');
            }

            updateMeta(res);
            const data = await res.json();
            setPassword(inputPassword);
            setAuthorized(true);
            setUrls(data);
            await fetchRules(inputPassword);
        } catch {
            setError('認証に失敗しました');
        }
    }

    async function refreshUrlsAndRules() {
        await Promise.all([fetchUrls(), fetchRules()]);
    }

    async function handleDelete(id: number) {
        if (!window.confirm('削除しますか？')) {
            return;
        }

        try {
            const res = await fetch(`${basePath}/api/delete?id=${id}`, {
                method: 'DELETE',
                headers: authHeaders(),
            });

            if (!res.ok) {
                throw new Error('削除に失敗しました');
            }

            await fetchUrls();
        } catch {
            setError('削除に失敗しました');
        }
    }

    function downloadTsv() {
        const header = ['Date', 'Title', 'URL'];
        const rows = urls.map((u) => [
            new Date(u.createdAt).toLocaleString(),
            u.title.replaceAll('\t', ' '),
            u.url,
        ]);
        const tsv = [header, ...rows].map((row) => row.join('\t')).join('\n');
        const blob = new Blob([tsv], { type: 'text/tab-separated-values' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'shared_urls.txt';
        a.click();
        URL.revokeObjectURL(url);
    }

    function startRuleEdit(rule: NormalizationRule) {
        setRuleForm({
            id: rule.id,
            name: rule.name,
            enabled: rule.enabled,
            urlPattern: rule.urlPattern,
            paramPattern: rule.paramPattern,
            priority: String(rule.priority),
        });
        setRuleError('');
        setRuleMessage('');
    }

    function resetRuleForm() {
        setRuleForm(defaultRuleForm);
    }

    async function handleRuleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setRuleError('');
        setRuleMessage('');
        setIsSavingRule(true);

        try {
            const method = ruleForm.id ? 'PUT' : 'POST';
            const res = await fetch(`${basePath}/api/rules`, {
                method,
                headers: {
                    ...authHeaders(),
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    id: ruleForm.id,
                    name: ruleForm.name,
                    enabled: ruleForm.enabled,
                    urlPattern: ruleForm.urlPattern,
                    paramPattern: ruleForm.paramPattern,
                    priority: Number(ruleForm.priority),
                }),
            });

            const data: RuleMutationResponse | { error?: string } = await res.json();
            if (!res.ok) {
                throw new Error('error' in data ? data.error || 'ルール保存に失敗しました' : 'ルール保存に失敗しました');
            }

            resetRuleForm();
            await refreshUrlsAndRules();
            const stats = 'stats' in data ? data.stats : undefined;
            if (stats) {
                setRuleMessage(`保存しました。再正規化: 更新 ${stats.updated} 件 / 削除 ${stats.deleted} 件 / 残件数 ${stats.remaining} 件`);
            } else {
                setRuleMessage('保存しました');
            }
        } catch (err) {
            setRuleError(err instanceof Error ? err.message : 'ルール保存に失敗しました');
        } finally {
            setIsSavingRule(false);
        }
    }

    async function handleRuleDelete(id: number) {
        if (!window.confirm('このルールを削除しますか？既存URLにも再適用されます。')) {
            return;
        }

        setRuleError('');
        setRuleMessage('');

        try {
            const res = await fetch(`${basePath}/api/rules?id=${id}`, {
                method: 'DELETE',
                headers: authHeaders(),
            });

            const data: RuleMutationResponse | { error?: string } = await res.json();
            if (!res.ok) {
                throw new Error('error' in data ? data.error || 'ルール削除に失敗しました' : 'ルール削除に失敗しました');
            }

            await refreshUrlsAndRules();
            resetRuleForm();
            const stats = 'stats' in data ? data.stats : undefined;
            if (stats) {
                setRuleMessage(`削除しました。再正規化: 更新 ${stats.updated} 件 / 削除 ${stats.deleted} 件 / 残件数 ${stats.remaining} 件`);
            } else {
                setRuleMessage('削除しました');
            }
        } catch (err) {
            setRuleError(err instanceof Error ? err.message : 'ルール削除に失敗しました');
        }
    }

    async function runPreview() {
        setPreviewError('');
        setPreviewResult(null);
        setIsRunningPreview(true);

        try {
            const hasDraftRule =
                ruleForm.id !== null ||
                ruleForm.name.trim() !== '' ||
                ruleForm.urlPattern.trim() !== '' ||
                ruleForm.paramPattern.trim() !== '';

            const res = await fetch(`${basePath}/api/rules/preview`, {
                method: 'POST',
                headers: {
                    ...authHeaders(),
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    testUrl: previewUrl,
                    ...(hasDraftRule ? {
                        draftRule: {
                            id: ruleForm.id,
                            name: ruleForm.name,
                            enabled: ruleForm.enabled,
                            urlPattern: ruleForm.urlPattern,
                            paramPattern: ruleForm.paramPattern,
                            priority: Number(ruleForm.priority || '0'),
                        },
                    } : {}),
                }),
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || 'プレビューに失敗しました');
            }

            setPreviewResult(data);
        } catch (err) {
            setPreviewError(err instanceof Error ? err.message : 'プレビューに失敗しました');
        } finally {
            setIsRunningPreview(false);
        }
    }

    const filteredUrls = urls.filter((u) => {
        if (!keyword) {
            return true;
        }

        const lower = keyword.toLowerCase();
        return (
            u.title.toLowerCase().includes(lower) ||
            u.url.toLowerCase().includes(lower)
        );
    });

    useEffect(() => {
        if (!authorized) {
            return;
        }

        fetchUrls().catch(() => setError('パスワードが違います'));
        fetchRules().catch(() => setRuleError('ルール取得に失敗しました'));

        const interval = setInterval(() => {
            fetchUrls().catch(() => setError('パスワードが違います'));
        }, 5000);

        return () => clearInterval(interval);
    }, [authorized, password]);

    if (!authorized) {
        return (
            <main className="container">
                <h1 className="title">共有されたURL</h1>
                <h1 className="title">LinkToMe</h1>
                <form onSubmit={handleLogin} style={{ maxWidth: 320, margin: '2rem auto', textAlign: 'center' }}>
                    <input
                        type="password"
                        value={inputPassword}
                        onChange={(e) => setInputPassword(e.target.value)}
                        placeholder="パスワード"
                        style={{ padding: '0.5em', width: '80%', marginBottom: '1em' }}
                    />
                    <br />
                    <button type="submit" className="delete-button">表示</button>
                    {error && <div style={{ color: 'red', marginTop: 10 }}>{error}</div>}
                </form>
            </main>
        );
    }

    return (
        <main className="container">
            <h1 className="title">LinkToMe - ({urls.length} URLs)</h1>
            {activeView === 'list' && (
                <>
                    <div className="top-action-row">
                        <button onClick={downloadTsv} className="download-button top-action-button">一覧ダウンロード</button>
                        <button
                            type="button"
                            className="secondary-button top-action-button"
                            onClick={() => setActiveView('settings')}
                        >
                            URL正規化設定
                        </button>
                    </div>
                    <input
                        type="text"
                        placeholder="キーワードで絞り込み"
                        value={keyword}
                        onChange={(e) => setKeyword(e.target.value)}
                        style={{ margin: '1em 0', padding: '0.5em', width: '60%' }}
                    />

                    <ul className="url-list">
                        {filteredUrls.map((u) => {
                            let domain = '';
                            try {
                                domain = new URL(u.url).hostname.replace(/^www\./, '');
                            } catch {
                                domain = '';
                            }

                            return (
                                <li key={u.id} className="url-item">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '1em', marginBottom: '0.2em', flexWrap: 'wrap' }}>
                                        <span className="url-date">{new Date(u.createdAt).toLocaleString()}</span>
                                        <span className="url-domain">{domain}</span>
                                    </div>
                                    <a href={u.url} target="_blank" rel="noopener noreferrer" className="url-link">{u.title}</a>
                                    <div style={{ fontSize: '0.82rem', color: '#b0bec5', marginBottom: '0.8rem', wordBreak: 'break-all' }}>
                                        {u.url}
                                    </div>
                                    <button onClick={() => handleDelete(u.id)} className="delete-button">削除</button>
                                </li>
                            );
                        })}
                    </ul>
                </>
            )}

            {activeView === 'settings' && (
                <section className="panel-section panel-section-first">
                    <div className="section-header">
                        <h2 className="section-title">URL正規化設定</h2>
                        <button type="button" className="secondary-button" onClick={() => setActiveView('list')}>
                            一覧へ戻る
                        </button>
                    </div>
                    <p className="section-note">
                        保存後、既存URLにも再適用され、重複時は最後に登録したものを残します。
                    </p>
                    {ruleMessage && <div className="success-box">{ruleMessage}</div>}
                    {ruleError && <div className="error-box">{ruleError}</div>}

                    <form onSubmit={handleRuleSubmit} className="rule-form">
                        <label className="field-label">
                            ルール名
                            <input
                                className="text-input"
                                value={ruleForm.name}
                                onChange={(e) => setRuleForm((prev) => ({ ...prev, name: e.target.value }))}
                                placeholder="例: Amazon tag 削除"
                            />
                        </label>

                        <label className="field-label checkbox-label">
                            <input
                                type="checkbox"
                                checked={ruleForm.enabled}
                                onChange={(e) => setRuleForm((prev) => ({ ...prev, enabled: e.target.checked }))}
                            />
                            有効
                        </label>

                        <label className="field-label">
                            URL一致条件
                            <input
                                className="text-input"
                                value={ruleForm.urlPattern}
                                onChange={(e) => setRuleForm((prev) => ({ ...prev, urlPattern: e.target.value }))}
                                placeholder="^https://(www\\.)?amazon\\..+"
                            />
                        </label>

                        <label className="field-label">
                            除去パラメータ名
                            <input
                                className="text-input"
                                value={ruleForm.paramPattern}
                                onChange={(e) => setRuleForm((prev) => ({ ...prev, paramPattern: e.target.value }))}
                                placeholder="^(tag|ascsubtag|utm_.+)$"
                            />
                        </label>

                        <label className="field-label">
                            優先順
                            <input
                                className="text-input"
                                type="number"
                                min="0"
                                value={ruleForm.priority}
                                onChange={(e) => setRuleForm((prev) => ({ ...prev, priority: e.target.value }))}
                            />
                        </label>

                        <div className="button-row">
                            <button type="submit" className="primary-button" disabled={isSavingRule}>
                                {isSavingRule ? '保存中...' : ruleForm.id ? 'ルール更新' : 'ルール追加'}
                            </button>
                            {ruleForm.id && (
                                <button type="button" className="secondary-button" onClick={resetRuleForm}>
                                    編集取消
                                </button>
                            )}
                        </div>
                    </form>

                    <div className="table-wrap">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>有効</th>
                                    <th>ルール名</th>
                                    <th>URL一致条件</th>
                                    <th>除去パラメータ名</th>
                                    <th>優先順</th>
                                    <th className="actions-column">操作</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rules.length === 0 && (
                                    <tr>
                                        <td colSpan={6} style={{ textAlign: 'center', color: '#b0bec5' }}>ルールは未登録です</td>
                                    </tr>
                                )}
                                {rules.map((rule) => (
                                    <tr key={rule.id}>
                                        <td>{rule.enabled ? '有効' : '無効'}</td>
                                        <td>{rule.name}</td>
                                        <td><code>{rule.urlPattern}</code></td>
                                        <td><code>{rule.paramPattern}</code></td>
                                        <td>{rule.priority}</td>
                                        <td className="actions-cell">
                                            <div className="table-action-row">
                                                <button type="button" className="secondary-button" onClick={() => startRuleEdit(rule)}>
                                                    編集
                                                </button>
                                                <button type="button" className="delete-button" onClick={() => handleRuleDelete(rule.id)}>
                                                    削除
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {activeView === 'settings' && (
                <section className="panel-section">
                    <h2 className="section-title">テストURLプレビュー</h2>
                    <p className="section-note">
                        現在編集中のルールを含めた結果を確認します。保存時には最新の有効ルールで再評価されます。
                    </p>
                    <label className="field-label">
                        テストURL
                        <textarea
                            className="text-area"
                            value={previewUrl}
                            onChange={(e) => setPreviewUrl(e.target.value)}
                            placeholder="https://example.com/?utm_source=test&tag=abc"
                        />
                    </label>
                    <div className="button-row">
                        <button type="button" className="primary-button" onClick={runPreview} disabled={isRunningPreview}>
                            {isRunningPreview ? '確認中...' : 'プレビュー実行'}
                        </button>
                    </div>
                    {previewError && <div className="error-box">{previewError}</div>}

                    {previewResult && (
                        <div className="preview-panel">
                            <div className="preview-summary">
                                <span className="summary-chip">{previewResult.changed ? '変更あり' : '変更なし'}</span>
                                <span className="summary-chip">一致ルール {previewResult.matchedRules.length}</span>
                                <span className="summary-chip">削除パラメータ {previewResult.removedParams.length}</span>
                                <span className="summary-chip">{previewResult.duplicateWithExisting ? '既存URLと重複見込みあり' : '既存URL重複なし'}</span>
                            </div>

                            <div className="preview-block">
                                <div className="preview-label">入力URL</div>
                                <div className="preview-url">{previewResult.rawUrl}</div>
                            </div>

                            <div className="preview-block">
                                <div className="preview-label">一致したルール</div>
                                {previewResult.matchedRules.length === 0 ? (
                                    <div className="section-note">ルール不一致のため適用対象はありません。</div>
                                ) : (
                                    <div className="table-wrap">
                                        <table className="data-table">
                                            <thead>
                                                <tr>
                                                    <th>優先順</th>
                                                    <th>ルール名</th>
                                                    <th>URL一致条件</th>
                                                    <th>除去条件</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {previewResult.matchedRules.map((rule) => (
                                                    <tr key={`${rule.id}-${rule.priority}`}>
                                                        <td>{rule.priority}</td>
                                                        <td>{rule.name}</td>
                                                        <td><code>{rule.urlPattern}</code></td>
                                                        <td><code>{rule.paramPattern}</code></td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>

                            <div className="preview-block">
                                <div className="preview-label">クエリパラメータ比較</div>
                                {previewResult.queryParams.length === 0 ? (
                                    <div className="section-note">クエリパラメータはありません。</div>
                                ) : (
                                    <div className="table-wrap">
                                        <table className="data-table">
                                            <thead>
                                                <tr>
                                                    <th>パラメータ名</th>
                                                    <th>値</th>
                                                    <th>状態</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {previewResult.queryParams.map((param, index) => (
                                                    <tr key={`${param.name}-${index}`}>
                                                        <td>{param.name}</td>
                                                        <td style={{ wordBreak: 'break-all' }}>{param.value}</td>
                                                        <td>
                                                            <span className={param.removed ? 'status-delete' : 'status-keep'}>
                                                                {param.removed ? '削除' : '保持'}
                                                            </span>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>

                            <div className="preview-block">
                                <div className="preview-label">最終URL</div>
                                <div className="preview-url">{previewResult.normalizedUrl}</div>
                                <div className="section-note">このURLが保存・重複判定の基準になります。</div>
                            </div>
                        </div>
                    )}
                </section>
            )}
        </main>
    );
}
