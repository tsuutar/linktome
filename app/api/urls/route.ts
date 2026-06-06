import { NextRequest, NextResponse } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureSharedUrlsReady } from "@/lib/shared-urls";

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await ensureSharedUrlsReady();

  //件数の比較
  const ifModifiedSince = req.headers.get("If-Modified-Since");
  const ifCount = Number(req.headers.get("X-Url-Count") || "0");
  const latest = await prisma.sharedURL.findFirst({
    orderBy: { updatedAt: "desc" },
  });
  const count = await prisma.sharedURL.count();
  if (ifModifiedSince && latest) {
    const since = new Date(ifModifiedSince);
    const latestSec = Math.floor(new Date(latest.updatedAt).getTime() / 1000);
    const sinceSec = Math.floor(since.getTime() / 1000);

    if (latestSec === sinceSec && count === ifCount) {
      return new NextResponse(null, { status: 304 });
    }
  }

  const urls = await prisma.sharedURL.findMany({
    orderBy: { createdAt: "desc" },
  });
  const res = NextResponse.json(
    urls.map((url) => ({
      id: url.id,
      rawUrl: url.rawUrl,
      url: url.normalizedUrl ?? url.rawUrl,
      normalizedUrl: url.normalizedUrl ?? url.rawUrl,
      title: url.title,
      createdAt: url.createdAt,
      updatedAt: url.updatedAt,
    }))
  );
  if (latest) res.headers.set("Last-Modified", latest.updatedAt.toUTCString());
  res.headers.set("X-Url-Count", count.toString());
  return res;
}
