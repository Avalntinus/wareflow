import { describe, expect, it } from "vitest";
import { apiKeyKind, isPlausibleApiKey, normalizeApiKey } from "./key-format";

describe("gemini api key format", () => {
  it("accepts the new AQ auth key format", () => {
    const key = normalizeApiKey(" AQ.Ab8RN6JexampleKeyWithDots.1234567890 ");
    expect(isPlausibleApiKey(key)).toBe(true);
    expect(apiKeyKind(key)).toBe("auth");
  });

  it("accepts legacy AIza keys", () => {
    const key = normalizeApiKey("AIzaSyExample-1234567890_abcdefghij");
    expect(isPlausibleApiKey(key)).toBe(true);
    expect(apiKeyKind(key)).toBe("standard");
  });

  it("strips quotes, zero-width characters, and whitespace", () => {
    expect(normalizeApiKey('" AQ.abc\u200Bdef 123456789012345 "')).toBe("AQ.abcdef123456789012345");
  });

  it("rejects keys that are too short", () => {
    expect(isPlausibleApiKey("AQ.short")).toBe(false);
  });
});
