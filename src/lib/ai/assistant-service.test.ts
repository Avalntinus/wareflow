import { beforeEach, describe, expect, it, vi } from "vitest";

const { dbMock, getCurrentWorkspaceMock, consumeRateLimitMock, logAuditMock, checkLowStockPushMock } = vi.hoisted(() => ({
  dbMock: {
    product: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    location: {
      findFirst: vi.fn(),
    },
    stockLevel: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
    stockMovement: {
      create: vi.fn(),
    },
    aiUsageLog: {
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  },
  getCurrentWorkspaceMock: vi.fn(),
  consumeRateLimitMock: vi.fn(),
  logAuditMock: vi.fn(),
  checkLowStockPushMock: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: dbMock }));
vi.mock("@/lib/auth", () => ({
  getCurrentWorkspace: () => getCurrentWorkspaceMock(),
}));
vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: (...args: unknown[]) => consumeRateLimitMock(...args),
  tooManyRequests: () => Response.json({ error: "Rate limit" }, { status: 429 }),
}));
vi.mock("@/lib/audit", () => ({
  canManage: (role?: string | null) => (role ?? "").toUpperCase() === "OWNER",
  logAudit: (...args: unknown[]) => logAuditMock(...args),
}));
vi.mock("@/lib/low-stock-push", () => ({
  checkLowStockPush: (...args: unknown[]) => checkLowStockPushMock(...args),
}));

import { executeAssistantAction, matchLocation } from "@/lib/ai/assistant-service";
import { POST as executeRoute } from "@/app/api/ai/execute/route";

beforeEach(() => {
  vi.clearAllMocks();
  consumeRateLimitMock.mockResolvedValue({ allowed: true, retryAfter: 0 });
  checkLowStockPushMock.mockResolvedValue(undefined);
  dbMock.$transaction.mockImplementation(async (callback: unknown) => {
    if (typeof callback === "function") return (callback as (tx: typeof dbMock) => Promise<unknown>)(dbMock);
    return Promise.all(callback as Promise<unknown>[]);
  });
});

describe("matchLocation", () => {
  const locs = [
    { code: "RAK-1", name: "Rak 1", type: "RAK" },
    { code: "GUDANG", name: "Gudang", type: "GUDANG" },
  ];

  it("matches code, name, and compact forms", () => {
    expect(matchLocation(locs, "RAK-1")?.code).toBe("RAK-1");
    expect(matchLocation(locs, "Rak 1")?.code).toBe("RAK-1");
    expect(matchLocation(locs, "rak1")?.code).toBe("RAK-1");
    expect(matchLocation(locs, "gudang")?.code).toBe("GUDANG");
  });
});

describe("executeAssistantAction new intents", () => {
  it("executes set_stock atomically and writes KOREKSI movement", async () => {
    dbMock.product.findFirst.mockResolvedValue({
      id: "prod-1",
      name: "Kabel HDMI",
      unit: "pcs",
      cost: 20000,
      stockLevels: [{ quantity: 6 }],
      purchaseItems: [],
    });
    dbMock.location.findFirst.mockResolvedValue({ id: "loc-1", code: "RAK-1", name: "Rak 1" });
    dbMock.stockLevel.findUnique.mockResolvedValue({ id: "sl-1", quantity: 6 });

    const res = await executeAssistantAction("ws-1", {
      intent: "set_stock",
      args: { productId: "prod-1", locationCode: "RAK-1", quantity: 15, reason: "Hitung ulang" },
      summary: "",
      details: [],
    }, "user-1");

    expect(res.message).toContain("15 pcs");
    expect(res.message).toContain("+9");
    expect(dbMock.stockLevel.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { quantity: 15 } }),
    );
    expect(dbMock.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: "KOREKSI", quantity: 9, reason: "Hitung ulang" }),
    });
  });

  it("executes move_stock atomically with PINDAH_KELUAR and PINDAH_MASUK", async () => {
    dbMock.product.findFirst.mockResolvedValue({
      id: "prod-1",
      name: "Lampu LED",
      unit: "pcs",
      cost: 15000,
      stockLevels: [],
      purchaseItems: [],
    });
    dbMock.location.findFirst
      .mockResolvedValueOnce({ id: "loc-g", code: "GUDANG", name: "Gudang" })
      .mockResolvedValueOnce({ id: "loc-r1", code: "RAK-1", name: "Rak 1" });
    dbMock.stockLevel.findUnique.mockResolvedValue({ id: "sl-g", quantity: 10 });

    const res = await executeAssistantAction("ws-1", {
      intent: "move_stock",
      args: { productId: "prod-1", fromLocationCode: "GUDANG", toLocationCode: "RAK-1", quantity: 4 },
      summary: "",
      details: [],
    }, "user-1");

    expect(res.message).toContain("dipindahkan dari Gudang ke Rak 1");
    expect(dbMock.stockLevel.update).toHaveBeenCalledWith({ where: { id: "sl-g" }, data: { quantity: { decrement: 4 } } });
    expect(dbMock.stockLevel.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { quantity: { increment: 4 } } }),
    );
    expect(dbMock.stockMovement.create).toHaveBeenCalledTimes(2);
  });

  it("soft-archives product on archive_product", async () => {
    dbMock.product.findFirst.mockResolvedValue({ id: "prod-9", name: "Lampu Rusak" });
    const res = await executeAssistantAction("ws-1", {
      intent: "archive_product",
      args: { productId: "prod-9" },
      summary: "",
      details: [],
    });
    expect(res.message).toContain("diarsipkan");
    expect(dbMock.product.update).toHaveBeenCalledWith({
      where: { id: "prod-9" },
      data: { archivedAt: expect.any(Date) },
    });
  });
});

describe("POST /api/ai/execute batch & RBAC", () => {
  it("blocks staff from owner-only intents in batch", async () => {
    getCurrentWorkspaceMock.mockResolvedValue({
      workspaceId: "ws-1",
      user: { id: "u-staff", role: "STAFF" },
    });

    const response = await executeRoute(
      new Request("http://localhost/api/ai/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actions: [
            { intent: "set_stock", args: { productId: "p1", locationCode: "RAK-1", quantity: 5 } },
            { intent: "edit_product", args: { productId: "p1", fields: { cost: 25000 } } },
          ],
        }),
      }),
    );

    expect(response.status).toBe(403);
  });

  it("executes multi-action batch for owner", async () => {
    getCurrentWorkspaceMock.mockResolvedValue({
      workspaceId: "ws-1",
      user: { id: "u-owner", role: "OWNER" },
    });
    dbMock.product.findFirst
      .mockResolvedValueOnce({ id: "p1", name: "Lampu LED", cost: 15000 })
      .mockResolvedValueOnce({
        id: "p1",
        name: "Lampu LED",
        unit: "pcs",
        cost: 25000,
        stockLevels: [{ quantity: 5 }],
        purchaseItems: [],
      });
    dbMock.product.update.mockResolvedValue({ id: "p1", name: "Lampu LED" });
    dbMock.location.findFirst.mockResolvedValue({ id: "loc-1", code: "RAK-1", name: "Rak 1" });
    dbMock.stockLevel.findUnique.mockResolvedValue({ id: "sl-1", quantity: 5 });

    const response = await executeRoute(
      new Request("http://localhost/api/ai/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actions: [
            { intent: "edit_product", args: { productId: "p1", fields: { cost: 25000 } } },
            { intent: "set_stock", args: { productId: "p1", locationCode: "RAK-1", quantity: 10 } },
          ],
        }),
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.ok).toBe(true);
    expect(body.results).toHaveLength(2);
    expect(body.message).toContain("2 aksi berhasil dijalankan");
  });
});
