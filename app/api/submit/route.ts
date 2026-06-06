import { NextRequest, NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { normalizeUrl } from "@/lib/normalization";
import { prisma } from "@/lib/prisma";
import { ensureSharedUrlsReady, getEnabledRules } from "@/lib/shared-urls";

// CORSヘッダーを付与する関数
function withCORS(res: NextResponse) {
  res.headers.set("Access-Control-Allow-Origin", "*");
  res.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization"
  );
  return res;
}

export async function OPTIONS() {
  // プリフライトリクエスト対応
  return withCORS(new NextResponse(null, { status: 204 }));
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return withCORS(
      NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    );
  }

  const { url, title } = await req.json();
  if (!url || !title) {
    return withCORS(
      NextResponse.json({ error: "Missing fields" }, { status: 400 })
    );
  }

  await ensureSharedUrlsReady();
  const rules = await getEnabledRules();
  const normalized = normalizeUrl(String(url), rules);

  // 既にURLが登録されている場合は追加しない
  const exists = await prisma.sharedURL.findFirst({
    where: { normalizedUrl: normalized.normalizedUrl },
  });
  if (exists) {
    return withCORS(
      NextResponse.json({ error: "URL already exists" }, { status: 409 })
    );
  }

  console.debug("add", {
    rawUrl: normalized.rawUrl,
    normalizedUrl: normalized.normalizedUrl,
    title,
  });
  await prisma.sharedURL.create({
    data: {
      rawUrl: normalized.rawUrl,
      normalizedUrl: normalized.normalizedUrl,
      title: String(title),
    },
  });
  return withCORS(
    NextResponse.json({
      success: true,
      normalizedUrl: normalized.normalizedUrl,
    })
  );
}
