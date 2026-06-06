import { prisma } from "@/lib/prisma";
import { normalizeUrl, sortRules } from "@/lib/normalization";

export interface RenormalizeStats {
  updated: number;
  deleted: number;
  deduped: number;
  remaining: number;
}

export async function getEnabledRules() {
  const rules = await prisma.normalizationRule.findMany({
    where: { enabled: true },
  });

  return sortRules(rules);
}

export async function renormalizeAllSharedUrls(): Promise<RenormalizeStats> {
  const [rules, urls] = await Promise.all([
    getEnabledRules(),
    prisma.sharedURL.findMany(),
  ]);

  if (urls.length === 0) {
    return {
      updated: 0,
      deleted: 0,
      deduped: 0,
      remaining: 0,
    };
  }

  const computed = urls.map((url) => ({
    record: url,
    normalizedUrl: normalizeUrl(url.rawUrl, rules).normalizedUrl,
  }));

  const grouped = new Map<string, typeof computed>();
  for (const item of computed) {
    const list = grouped.get(item.normalizedUrl) ?? [];
    list.push(item);
    grouped.set(item.normalizedUrl, list);
  }

  const survivors: typeof computed = [];
  const deletedIds: number[] = [];

  for (const items of grouped.values()) {
    const sorted = [...items].sort((a, b) => {
      const createdDiff =
        new Date(b.record.createdAt).getTime() -
        new Date(a.record.createdAt).getTime();

      if (createdDiff !== 0) {
        return createdDiff;
      }

      return b.record.id - a.record.id;
    });

    survivors.push(sorted[0]);
    deletedIds.push(...sorted.slice(1).map((item) => item.record.id));
  }

  const updated = survivors.filter(
    (item) => item.record.normalizedUrl !== item.normalizedUrl
  ).length;

  await prisma.$transaction(async (tx) => {
    if (deletedIds.length > 0) {
      await tx.sharedURL.deleteMany({
        where: { id: { in: deletedIds } },
      });
    }

    for (const item of survivors) {
      await tx.sharedURL.update({
        where: { id: item.record.id },
        data: { normalizedUrl: `__tmp__${item.record.id}__` },
      });
    }

    for (const item of survivors) {
      await tx.sharedURL.update({
        where: { id: item.record.id },
        data: { normalizedUrl: item.normalizedUrl },
      });
    }
  });

  return {
    updated,
    deleted: deletedIds.length,
    deduped: deletedIds.length,
    remaining: survivors.length,
  };
}

export async function ensureSharedUrlsReady() {
  const missingCount = await prisma.sharedURL.count({
    where: { normalizedUrl: null },
  });

  if (missingCount > 0) {
    await renormalizeAllSharedUrls();
  }
}
