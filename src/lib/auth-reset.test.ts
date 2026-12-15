import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compare } from "bcryptjs";

const { dbMock, issueOtpMock, consumeRateLimitMock } = vi.hoisted(() => ({
  dbMock: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    otpCode: {
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    session: {
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
  issueOtpMock: vi.fn(),
  consumeRateLimitMock: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ db: dbMock }));
vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: (...args: unknown[]) => consumeRateLimitMock(...args),
  requestIp: () => "127.0.0.1",
  tooManyRequests: (retryAfter: number, message = "Terlalu banyak percobaan.") =>
    Response.json({ error: message, retryAfter }, { status: 429 }),
}));
vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    issueOtp: (...args: unknown[]) => issueOtpMock(...args),
  };
});

import { buildOtpEmail, hashOtp, OtpCooldownError, verifyOtpHash } from "@/lib/auth";
import { POST as forgotPassword } from "@/app/api/auth/forgot-password/route";
import { POST as resetPassword } from "@/app/api/auth/reset-password/route";

function jsonRequest(body: unknown) {
  return new Request("http://localhost/api/auth/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  consumeRateLimitMock.mockResolvedValue({ allowed: true, retryAfter: 0 });
  dbMock.$transaction.mockImplementation(async (callback: (tx: typeof dbMock) => Promise<unknown>) => callback(dbMock));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("auth OTP helpers", () => {
  it("builds tailored email content for password reset", () => {
    const resetMail = buildOtpEmail("RESET_PASSWORD", "654321");
    expect(resetMail.subject).toContain("Reset kata sandi");
    expect(resetMail.text).toContain("654321");

    const registerMail = buildOtpEmail("REGISTER", "123456");
    expect(registerMail.subject).toContain("verifikasi");
    expect(registerMail.text).toContain("123456");
  });

  it("verifies OTP hashes with timing-safe comparison", () => {
    vi.stubEnv("OTP_SECRET", "unit-test-secret");
    const expected = hashOtp("482910");
    expect(verifyOtpHash(expected, "482910")).toBe(true);
    expect(verifyOtpHash(expected, "482911")).toBe(false);
    expect(verifyOtpHash("short", "482910")).toBe(false);
  });
});

describe("POST /api/auth/forgot-password", () => {
  it("rejects invalid email", async () => {
    const response = await forgotPassword(jsonRequest({ email: "bukan-email" }));
    expect(response.status).toBe(400);
  });

  it("returns success without issuing OTP when user does not exist", async () => {
    dbMock.user.findUnique.mockResolvedValue(null);
    const response = await forgotPassword(jsonRequest({ email: "unknown@example.com" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(issueOtpMock).not.toHaveBeenCalled();
  });

  it("issues RESET_PASSWORD OTP for existing user", async () => {
    dbMock.user.findUnique.mockResolvedValue({ id: "user-1" });
    issueOtpMock.mockResolvedValue("998877");

    const response = await forgotPassword(jsonRequest({ email: "Owner@Example.com" }));
    expect(response.status).toBe(200);
    expect(issueOtpMock).toHaveBeenCalledWith("user-1", "RESET_PASSWORD");
    expect(await response.json()).toEqual({ success: true, devOtp: "998877" });
  });

  it("returns 429 when cooldown is active", async () => {
    dbMock.user.findUnique.mockResolvedValue({ id: "user-1" });
    issueOtpMock.mockRejectedValue(new OtpCooldownError(45));

    const response = await forgotPassword(jsonRequest({ email: "owner@example.com" }));
    expect(response.status).toBe(429);
    expect((await response.json()).error).toContain("45 detik");
  });
});

describe("POST /api/auth/reset-password", () => {
  it("rejects passwords shorter than 8 characters", async () => {
    const response = await resetPassword(
      jsonRequest({ email: "owner@example.com", code: "123456", newPassword: "short" }),
    );
    expect(response.status).toBe(400);
  });

  it("increments attempts and rejects wrong OTP", async () => {
    dbMock.user.findUnique.mockResolvedValue({ id: "user-1", emailVerifiedAt: new Date() });
    dbMock.otpCode.findFirst.mockResolvedValue({
      id: "otp-1",
      codeHash: hashOtp("123456"),
      expiresAt: new Date(Date.now() + 60_000),
      attempts: 0,
    });

    const response = await resetPassword(
      jsonRequest({ email: "owner@example.com", code: "000000", newPassword: "new-password-123" }),
    );
    expect(response.status).toBe(400);
    expect(dbMock.otpCode.update).toHaveBeenCalledWith({
      where: { id: "otp-1" },
      data: { attempts: { increment: 1 } },
    });
    expect(dbMock.user.update).not.toHaveBeenCalled();
  });

  it("rejects OTP after 5 failed attempts", async () => {
    dbMock.user.findUnique.mockResolvedValue({ id: "user-1", emailVerifiedAt: new Date() });
    dbMock.otpCode.findFirst.mockResolvedValue({
      id: "otp-1",
      codeHash: hashOtp("123456"),
      expiresAt: new Date(Date.now() + 60_000),
      attempts: 5,
    });

    const response = await resetPassword(
      jsonRequest({ email: "owner@example.com", code: "123456", newPassword: "new-password-123" }),
    );
    expect(response.status).toBe(429);
  });

  it("updates password hash, marks OTP used, verifies email, and revokes all sessions", async () => {
    dbMock.user.findUnique.mockResolvedValue({ id: "user-1", emailVerifiedAt: null });
    dbMock.otpCode.findFirst.mockResolvedValue({
      id: "otp-1",
      codeHash: hashOtp("246810"),
      expiresAt: new Date(Date.now() + 60_000),
      attempts: 0,
    });
    dbMock.otpCode.updateMany.mockResolvedValue({ count: 1 });
    dbMock.user.update.mockResolvedValue({});
    dbMock.session.deleteMany.mockResolvedValue({ count: 2 });

    const response = await resetPassword(
      jsonRequest({ email: "owner@example.com", code: "246810", newPassword: "baru-aman-2026" }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(dbMock.otpCode.updateMany).toHaveBeenCalledWith({
      where: { id: "otp-1", usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    const updateCall = dbMock.user.update.mock.calls[0]?.[0] as {
      where: { id: string };
      data: { passwordHash: string; emailVerifiedAt?: Date };
    };
    expect(updateCall.where).toEqual({ id: "user-1" });
    expect(await compare("baru-aman-2026", updateCall.data.passwordHash)).toBe(true);
    expect(updateCall.data.emailVerifiedAt).toBeInstanceOf(Date);
    expect(dbMock.session.deleteMany).toHaveBeenCalledWith({ where: { userId: "user-1" } });
  });
});
