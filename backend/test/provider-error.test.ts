import { describe, expect, it } from "vitest";
import { providerError } from "../lib/scan.server";

describe("provider error explanations", () => {
  it("distinguishes concurrency from credits even when both appear", () => {
    expect(providerError(429, "2 concurrent calls running; you still have credits", null)).toContain("concurrent request limit");
  });
  it("explains quota, authentication and missing endpoints", () => {
    expect(providerError(429, "credit quota exhausted", null)).toContain("credit or quota");
    expect(providerError(401, "", null)).toContain("API key");
    expect(providerError(404, "", null)).toContain("base URL");
  });
});
