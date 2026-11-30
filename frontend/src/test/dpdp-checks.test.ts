import { describe, expect, it } from "vitest";
import { runChecks, summarize } from "@backend/lib/dpdp/checks";
import type { ScannedPage, TargetInfo } from "@backend/lib/dpdp/types";
import { normalizeUrl } from "@backend/lib/scan.server";

const target: TargetInfo = { inputUrl: "x.com", finalUrl: "https://x.com/", origin: "https://x.com", hostname: "x.com", https: true, hsts: true, statusCode: 200, ips: ["1.1.1.1"] };
const page = (o: Partial<ScannedPage>): ScannedPage => ({
  url: "https://x.com/", kind: "home", title: "", statusCode: 200, screenshot: null, markdown: "",
  findings: { checkboxes: [], forms: [], banner: null, privacyLinks: [] },
  signals: { trackers: [], gatedTrackers: [], cmps: [], htmlLang: "en", hreflangs: [], indianLanguages: [] }, ...o,
});
const get = (r: ReturnType<typeof runChecks>, id: string) => r.find((c) => c.id === id)!;

describe("DPDP checks", () => {
  it("fails notice checks when no privacy policy exists", () => {
    const r = runChecks(target, [page({})], null);
    expect(get(r, "notice-exists").status).toBe("fail");
    expect(get(r, "grievance-officer").status).toBe("fail");
  });
  it("passes grievance officer only with contact details", () => {
    const pol = page({ url: "https://x.com/privacy", kind: "privacy", markdown: "Privacy policy. Grievance Officer: Asha, grievance@x.com" });
    expect(get(runChecks(target, [pol], null), "grievance-officer").status).toBe("pass");
    const pol2 = page({ url: "https://x.com/privacy", kind: "privacy", markdown: "Privacy policy. Contact our Grievance Officer." });
    expect(get(runChecks(target, [pol2], null), "grievance-officer").status).toBe("partial");
  });
  it("fails pre-ticked consent boxes", () => {
    const p = page({ findings: { checkboxes: [{ text: "I agree", checked: true }], forms: [], banner: null, privacyLinks: [] } });
    expect(get(runChecks(target, [p], null), "no-preticked").status).toBe("fail");
  });
  it("fails ungated trackers without a consent manager", () => {
    const p = page({ signals: { trackers: ["Meta Pixel"], gatedTrackers: [], cmps: [], htmlLang: "en", hreflangs: [], indianLanguages: [] } });
    expect(get(runChecks(target, [p], null), "trackers-preconsent").status).toBe("fail");
  });
  it("does not use the homepage language to claim the privacy notice is readable", () => {
    const r = runChecks(target, [page({ signals: { trackers: [], gatedTrackers: [], cmps: [], htmlLang: "en", hreflangs: [], indianLanguages: [] } })], null);
    expect(get(r, "language").status).toBe("na");
  });
  it("does not infer child targeting or SDF designation from AI context", () => {
    const context = { purpose: "test", sector: "test", vision: "test", personalDataObserved: [], targetsChildren: true, likelySignificantDataFiduciary: true, reasoning: "model guess" };
    const r = runChecks(target, [page({})], context);
    expect(get(r, "children").status).toBe("na");
    expect(r.some((item) => item.id === "sdf")).toBe(false);
  });
  it("scores as weighted pass/partial ratio excluding N/A", () => {
    const s = summarize([
      { id: "a", title: "", reference: "", category: "", weight: 10, status: "pass", criteria: "", evidence: [], remediation: "", maxPenaltyCr: 50 },
      { id: "b", title: "", reference: "", category: "", weight: 10, status: "partial", criteria: "", evidence: [], remediation: "", maxPenaltyCr: 250 },
      { id: "c", title: "", reference: "", category: "", weight: 10, status: "na", criteria: "", evidence: [], remediation: "", maxPenaltyCr: 200 },
    ]);
    expect(s.score).toBe(75);
    expect(s.exposureCr).toBe(0);
  });
  it("rejects malformed and private URLs", () => {
    expect(() => normalizeUrl("not a url")).toThrow();
    expect(() => normalizeUrl("localhost")).toThrow();
    for (const url of ["example.com", "www.example.com", "example.net", "example.org"]) {
      expect(() => normalizeUrl(url)).toThrow(/reserved example domain/);
    }
    expect(normalizeUrl("iana.org").toString()).toBe("https://iana.org/");
    expect(() => normalizeUrl("https://user:password@iana.org")).toThrow(/username or password/);
  });
});
