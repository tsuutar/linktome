import { NextRequest, NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import {
  buildPreviewRules,
  normalizeUrl,
  parseRuleMutationInput,
} from "@/lib/normalization";
import { prisma } from "@/lib/prisma";
import { ensureSharedUrlsReady } from "@/lib/shared-urls";

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const testUrl = String(body?.testUrl ?? "").trim();
    if (!testUrl) {
      return NextResponse.json({ error: "Missing testUrl" }, { status: 400 });
    }

    const storedRules = await prisma.normalizationRule.findMany({
      orderBy: [{ priority: "asc" }, { id: "asc" }],
    });
    await ensureSharedUrlsReady();

    const draftRule = body?.draftRule
      ? parseRuleMutationInput(body.draftRule, Number(body.draftRule?.id) || undefined)
      : null;

    const rules = buildPreviewRules(storedRules, draftRule);
    const result = normalizeUrl(testUrl, rules);
    const duplicate = await prisma.sharedURL.findFirst({
      where: { normalizedUrl: result.normalizedUrl },
      select: { id: true },
    });

    return NextResponse.json({
      ...result,
      duplicateWithExisting: Boolean(duplicate),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Preview failed" },
      { status: 400 }
    );
  }
}
