import { NextRequest, NextResponse } from "next/server";

function redirect(path: string, request: NextRequest) {
  const response = NextResponse.redirect(new URL(path, request.url));
  // Jangan cache redirect: saat offline, service worker yang menangani navigasi.
  response.headers.set("Cache-Control", "no-store");
  return response;
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Tolak mutasi API dari origin lain (CSRF), termasuk jika cookie ikut terkirim.
  if (pathname.startsWith("/api/") && MUTATING_METHODS.has(request.method)) {
    const origin = request.headers.get("origin");
    if (origin) {
      const allowed = new Set<string>([request.nextUrl.origin]);
      const appUrl = process.env.APP_URL?.trim();
      if (appUrl) {
        try {
          allowed.add(new URL(appUrl).origin);
        } catch {
          // APP_URL tidak valid: origin request tetap dipakai.
        }
      }
      if (!allowed.has(origin)) {
        return NextResponse.json({ error: "Permintaan ditolak: origin tidak dikenal." }, { status: 403 });
      }
    }
    return NextResponse.next();
  }

  const hasSession = Boolean(request.cookies.get("wareflow_session")?.value);
  if (pathname === "/login" && hasSession) return redirect("/", request);
  if (!hasSession && pathname === "/") return redirect("/login", request);
  return NextResponse.next();
}

export const config = { matcher: ["/", "/login", "/api/:path*"] };
