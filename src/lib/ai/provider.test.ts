import { describe, expect, it } from "vitest";
import { mapGeminiStatus } from "./provider";

describe("gemini status mapping", () => {
  it("maps quota and overload separately", () => {
    expect(mapGeminiStatus(429)).toBe("quota");
    expect(mapGeminiStatus(503)).toBe("unavailable");
  });

  it("maps auth and model errors", () => {
    expect(mapGeminiStatus(400)).toBe("unauthorized");
    expect(mapGeminiStatus(401)).toBe("unauthorized");
    expect(mapGeminiStatus(403)).toBe("unauthorized");
    expect(mapGeminiStatus(404)).toBe("model");
  });

  it("falls back to provider for unknown statuses", () => {
    expect(mapGeminiStatus(500)).toBe("provider");
    expect(mapGeminiStatus(418)).toBe("provider");
  });
});
