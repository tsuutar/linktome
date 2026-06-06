import { NextRequest } from "next/server";

const PASSWORD = process.env.SHARE_PASSWORD;

export function isAuthorized(req: NextRequest) {
  const auth = req.headers.get("authorization")?.split(" ")[1];
  return Boolean(PASSWORD) && auth === PASSWORD;
}
