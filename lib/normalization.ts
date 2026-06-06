export interface RuleLike {
  id: number;
  name: string;
  enabled: boolean;
  urlPattern: string;
  paramPattern: string;
  priority: number;
}

export interface DraftRuleInput {
  id?: number;
  name: string;
  enabled: boolean;
  urlPattern: string;
  paramPattern: string;
  priority: number;
}

export interface QueryParamPreview {
  name: string;
  value: string;
  removed: boolean;
}

export interface MatchedRulePreview {
  id: number;
  name: string;
  priority: number;
  urlPattern: string;
  paramPattern: string;
}

export interface NormalizationResult {
  rawUrl: string;
  normalizedUrl: string;
  changed: boolean;
  matchedRules: MatchedRulePreview[];
  removedParams: string[];
  queryParams: QueryParamPreview[];
}

export interface RuleMutationInput {
  name: string;
  enabled: boolean;
  urlPattern: string;
  paramPattern: string;
  priority: number;
}

const MAX_REGEX_LENGTH = 200;
const MAX_RULE_NAME_LENGTH = 80;

function validateRegex(pattern: string, fieldName: string) {
  if (!pattern || !pattern.trim()) {
    throw new Error(`${fieldName} は必須です`);
  }

  if (pattern.length > MAX_REGEX_LENGTH) {
    throw new Error(`${fieldName} が長すぎます`);
  }

  try {
    return new RegExp(pattern);
  } catch {
    throw new Error(`${fieldName} が不正です`);
  }
}

export function parseRuleMutationInput(
  value: unknown,
  currentId?: number
): DraftRuleInput {
  if (!value || typeof value !== "object") {
    throw new Error("ルール入力が不正です");
  }

  const input = value as Record<string, unknown>;
  const name = String(input.name ?? "").trim();
  const enabled = Boolean(input.enabled);
  const urlPattern = String(input.urlPattern ?? "").trim();
  const paramPattern = String(input.paramPattern ?? "").trim();
  const priority = Number(input.priority);

  if (!name) {
    throw new Error("ルール名は必須です");
  }

  if (name.length > MAX_RULE_NAME_LENGTH) {
    throw new Error("ルール名が長すぎます");
  }

  if (!Number.isInteger(priority) || priority < 0) {
    throw new Error("優先順は 0 以上の整数で指定してください");
  }

  validateRegex(urlPattern, "URL一致条件");
  validateRegex(paramPattern, "除去パラメータ名");

  return {
    id: currentId,
    name,
    enabled,
    urlPattern,
    paramPattern,
    priority,
  };
}

export function sortRules<T extends RuleLike>(rules: T[]) {
  return [...rules].sort((a, b) => {
    if (a.priority !== b.priority) {
      return a.priority - b.priority;
    }

    return a.id - b.id;
  });
}

export function buildPreviewRules<T extends RuleLike>(
  storedRules: T[],
  draftRule?: DraftRuleInput | null
) {
  const filtered = draftRule?.id
    ? storedRules.filter((rule) => rule.id !== draftRule.id)
    : [...storedRules];

  if (draftRule && draftRule.enabled) {
    filtered.push({
      id: draftRule.id ?? Number.MAX_SAFE_INTEGER,
      name: draftRule.name,
      enabled: draftRule.enabled,
      urlPattern: draftRule.urlPattern,
      paramPattern: draftRule.paramPattern,
      priority: draftRule.priority,
    } as T);
  }

  return sortRules(filtered.filter((rule) => rule.enabled));
}

export function normalizeUrl(
  rawUrl: string,
  rules: RuleLike[]
): NormalizationResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("URL が不正です");
  }

  const evaluatedUrl = parsed.toString();
  const activeRules = sortRules(rules.filter((rule) => rule.enabled));
  const matchedRules = activeRules.filter((rule) =>
    new RegExp(rule.urlPattern).test(evaluatedUrl)
  );
  const paramRegexes = matchedRules.map((rule) => ({
    rule,
    regex: new RegExp(rule.paramPattern),
  }));

  const originalParams = Array.from(parsed.searchParams.entries()).map(
    ([name, value]) => ({ name, value })
  );

  const keptParams: Array<[string, string]> = [];
  const removedNames = new Set<string>();
  const queryParams: QueryParamPreview[] = [];

  for (const param of originalParams) {
    const removed = paramRegexes.some(({ regex }) => regex.test(param.name));
    queryParams.push({ ...param, removed });

    if (removed) {
      removedNames.add(param.name);
      continue;
    }

    keptParams.push([param.name, param.value]);
  }

  const nextUrl = new URL(evaluatedUrl);
  const nextParams = new URLSearchParams();
  for (const [name, value] of keptParams) {
    nextParams.append(name, value);
  }

  const queryString = nextParams.toString();
  nextUrl.search = queryString ? `?${queryString}` : "";

  return {
    rawUrl: evaluatedUrl,
    normalizedUrl: nextUrl.toString(),
    changed: evaluatedUrl !== nextUrl.toString(),
    matchedRules: matchedRules.map((rule) => ({
      id: rule.id,
      name: rule.name,
      priority: rule.priority,
      urlPattern: rule.urlPattern,
      paramPattern: rule.paramPattern,
    })),
    removedParams: Array.from(removedNames),
    queryParams,
  };
}
