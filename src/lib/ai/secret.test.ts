import { beforeEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, hasAiSecret, maskKey } from "./secret";

const VALID_KEY = Buffer.alloc(32, 7).toString("base64");

describe("ai key encryption", () => {
  beforeEach(() => {
    process.env.AI_KEY_SECRET = VALID_KEY;
  });

  it("round-trips an API key", () => {
    const encrypted = encryptSecret("AIza-test-key-1234");
    expect(decryptSecret(encrypted)).toBe("AIza-test-key-1234");
  });

  it("rejects tampered ciphertext", () => {
    const encrypted = encryptSecret("AIza-test-key-1234");
    expect(() => decryptSecret({ ...encrypted, cipher: Buffer.from("tampered").toString("base64") })).toThrow();
  });

  it("masks all but the last four characters", () => {
    expect(maskKey("AIzaSyABCDEF1234")).toBe("••••••1234");
  });

  it("fails closed without a valid secret", () => {
    delete process.env.AI_KEY_SECRET;
    expect(hasAiSecret()).toBe(false);
    expect(() => encryptSecret("x")).toThrow();
  });
});
