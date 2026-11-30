import { describe, expect, it } from "vitest";
import { classify, extractPageLinks, providerError } from "../lib/scan.server";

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

describe("same-origin page discovery fallback", () => {
  it("extracts relative links when a crawler map returns none", () => {
    const links = extractPageLinks('<a href="/privacy">Privacy notice</a><a href="/account#profile">Account</a><a href="javascript:void(0)">Skip</a>', "https://scanner.example/");
    expect(links).toEqual(["https://scanner.example/privacy", "https://scanner.example/account"]);
    expect(classify(links[0]!, "https://scanner.example")).toBe("privacy");
    expect(classify(links[1]!, "https://scanner.example")).toBe("signup");
  });
});
