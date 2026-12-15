import { NextRequest, NextResponse } from "next/server";

function redirect(path: string, request: NextRequest) {
  const response = NextResponse.redirect(new URL(path, request.url));
  // Jangan cache redirect: saat offline, service worker yang menangani navigasi.
  response.headers.set("Cache-Control", "no-store");
  return response;
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isAllowedMutationOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  const allowed = new Set<string>([request.nextUrl.origin]);
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto === "http" || forwardedProto === "https"
    ? forwardedProto
    : request.nextUrl.protocol.replace(/:$/, "");

  const hostCandidates = [
    request.headers.get("host")?.trim(),
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim(),
  ];
  for (const host of hostCandidates) {
    if (!host) continue;
    try {
      allowed.add(new URL(`${proto}://${host}`).origin);
    } catch {
      // Abaikan header host tidak valid.
    }
  }

  const appUrl = process.env.APP_URL?.trim();
  if (appUrl) {
    try {
      allowed.add(new URL(appUrl).origin);
    } catch {
      // APP_URL tidak valid: origin request tetap dipakai.
    }
  }

  return allowed.has(origin);
}

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Tolak mutasi API dari origin lain (CSRF), termasuk jika cookie ikut terkirim.
  if (pathname.startsWith("/api/") && MUTATING_METHODS.has(request.method)) {
    if (!isAllowedMutationOrigin(request)) {
      return NextResponse.json({ error: "Permintaan ditolak: origin tidak dikenal." }, { status: 403 });
    }
    return NextResponse.next();
  }

  const hasSession = Boolean(request.cookies.get("wareflow_session")?.value);
  if (pathname === "/login" && hasSession) return redirect("/", request);
  if (!hasSession && pathname === "/") return redirect("/login", request);
  return NextResponse.next();
}

export const config = { matcher: ["/", "/login", "/api/:path*"] };
