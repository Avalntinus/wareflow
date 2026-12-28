import { beforeEach, describe, expect, it, vi } from "vitest";

const { dbMock, getCurrentWorkspaceMock } = vi.hoisted(() => ({
  dbMock: {
    product: { findMany: vi.fn() },
    location: { findMany: vi.fn() },
    workspace: { findUnique: vi.fn() },
  },
  getCurrentWorkspaceMock: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: dbMock }));
vi.mock("@/lib/auth", () => ({ getCurrentWorkspace: () => getCurrentWorkspaceMock() }));
vi.mock("@/lib/audit", () => ({
  canManage: (role?: string | null) => (role ?? "").toUpperCase() === "OWNER",
}));

import { GET } from "@/app/api/bootstrap/route";

const SAMPLE_PRODUCTS = [
  {
    id: "p1",
    name: "Lampu LED 12W",
    sku: "LMP-12W",
    barcode: null,
    unit: "pcs",
    minStock: 5,
    cost: 20000,
    category: { name: "Lampu" },
    stockLevels: [{ locationId: "loc-1", quantity: 10, location: { id: "loc-1", code: "RAK-1", name: "Rak 1" } }],
    purchaseItems: [],
  },
];

const SAMPLE_LOCATIONS = [
  { id: "loc-1", code: "RAK-1", name: "Rak 1", type: "RAK", stockLevels: [{ quantity: 10 }] },
];

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.product.findMany.mockResolvedValue(SAMPLE_PRODUCTS);
  dbMock.location.findMany.mockResolvedValue(SAMPLE_LOCATIONS);
  dbMock.workspace.findUnique.mockResolvedValue({ name: "Toko Abednego" });
});

describe("GET /api/bootstrap", () => {
  it("returns 401 when unauthenticated", async () => {
    getCurrentWorkspaceMock.mockResolvedValue(null);
    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("returns products, locations, summary, and account in a single query pass for OWNER", async () => {
    getCurrentWorkspaceMock.mockResolvedValue({
      workspaceId: "ws-1",
      user: { id: "u1", name: "Abednego", email: "owner@example.com", role: "OWNER", createdAt: new Date("2026-11-16") },
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(dbMock.product.findMany).toHaveBeenCalledTimes(1);
    expect(data.products[0].avgCost).toBe(20000);
    expect(data.summary.inventoryValue).toBe(200000);
    expect(data.summary.productCount).toBe(1);
    expect(data.locations[0]).toMatchObject({ code: "RAK-1", productCount: 1, unitCount: 10 });
    expect(data.account.workspaceName).toBe("Toko Abednego");
  });

  it("redacts cost and inventoryValue for STAFF", async () => {
    getCurrentWorkspaceMock.mockResolvedValue({
      workspaceId: "ws-1",
      user: { id: "u2", name: "Staf", email: "staff@example.com", role: "STAFF", createdAt: new Date("2026-11-16") },
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.products[0].cost).toBe(0);
    expect(data.products[0].avgCost).toBe(0);
    expect(data.summary.inventoryValue).toBe(0);
  });
});
