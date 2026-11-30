import { NextRequest, NextResponse } from "next/server";

function redirect(path: string, request: NextRequest) {
  const response = NextResponse.redirect(new URL(path, request.url));
  // Jangan cache redirect: saat offline, service worker yang menangani navigasi.
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export function proxy(request: NextRequest) {
  const hasSession = Boolean(request.cookies.get("wareflow_session")?.value);
  if (request.nextUrl.pathname === "/login" && hasSession) return redirect("/", request);
  if (!hasSession && request.nextUrl.pathname === "/") return redirect("/login", request);
  return NextResponse.next();
}

export const config = { matcher: ["/", "/login"] };
