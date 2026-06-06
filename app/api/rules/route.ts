import { NextRequest, NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { parseRuleMutationInput } from "@/lib/normalization";
import { prisma } from "@/lib/prisma";
import { renormalizeAllSharedUrls } from "@/lib/shared-urls";

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rules = await prisma.normalizationRule.findMany({
    orderBy: [{ priority: "asc" }, { id: "asc" }],
  });

  return NextResponse.json(rules);
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const rule = parseRuleMutationInput(body);
    const created = await prisma.normalizationRule.create({
      data: {
        name: rule.name,
        enabled: rule.enabled,
        urlPattern: rule.urlPattern,
        paramPattern: rule.paramPattern,
        priority: rule.priority,
      },
    });
    const stats = await renormalizeAllSharedUrls();
    return NextResponse.json({ rule: created, stats });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Rule create failed" },
      { status: 400 }
    );
  }
}

export async function PUT(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const id = Number(body?.id);
    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }

    const rule = parseRuleMutationInput(body, id);
    const updated = await prisma.normalizationRule.update({
      where: { id },
      data: {
        name: rule.name,
        enabled: rule.enabled,
        urlPattern: rule.urlPattern,
        paramPattern: rule.paramPattern,
        priority: rule.priority,
      },
    });
    const stats = await renormalizeAllSharedUrls();
    return NextResponse.json({ rule: updated, stats });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Rule update failed" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const id = Number(req.nextUrl.searchParams.get("id"));
    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }

    await prisma.normalizationRule.delete({ where: { id } });
    const stats = await renormalizeAllSharedUrls();
    return NextResponse.json({ success: true, stats });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Rule delete failed" },
      { status: 400 }
    );
  }
}
