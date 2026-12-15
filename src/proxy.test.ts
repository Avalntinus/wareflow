import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { isAllowedMutationOrigin, proxy } from "@/proxy";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("proxy CSRF origin validation", () => {
  it("allows localhost origin when dev server binds to 0.0.0.0", () => {
    const request = new NextRequest("http://0.0.0.0:3000/api/auth/forgot-password", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
      },
    });
    expect(isAllowedMutationOrigin(request)).toBe(true);
    expect(proxy(request).status).toBe(200);
  });

  it("allows LAN IP origin when host header matches", () => {
    const request = new NextRequest("http://0.0.0.0:3000/api/auth/login", {
      method: "POST",
      headers: {
        host: "192.168.0.107:3000",
        origin: "http://192.168.0.107:3000",
      },
    });
    expect(isAllowedMutationOrigin(request)).toBe(true);
  });

  it("allows Vercel preview/custom domain via x-forwarded-host and x-forwarded-proto", () => {
    const request = new NextRequest("http://localhost:3000/api/products", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        "x-forwarded-host": "wareflow-inventory.vercel.app",
        "x-forwarded-proto": "https",
        origin: "https://wareflow-inventory.vercel.app",
      },
    });
    expect(isAllowedMutationOrigin(request)).toBe(true);
  });

  it("rejects cross-site origin with 403", async () => {
    const request = new NextRequest("http://0.0.0.0:3000/api/auth/login", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://evil.example.com",
      },
    });
    expect(isAllowedMutationOrigin(request)).toBe(false);
    const response = proxy(request);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Permintaan ditolak: origin tidak dikenal." });
  });

  it("allows configured APP_URL origin", () => {
    vi.stubEnv("APP_URL", "https://wareflow.example.com");
    const request = new NextRequest("http://0.0.0.0:3000/api/products", {
      method: "PATCH",
      headers: {
        host: "0.0.0.0:3000",
        origin: "https://wareflow.example.com",
      },
    });
    expect(isAllowedMutationOrigin(request)).toBe(true);
  });
});
