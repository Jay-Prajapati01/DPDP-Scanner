import type {
  CheckResult, CheckStatus, ChecklistItem, Evidence, ScannedPage, ScoreSummary, SiteContext, TargetInfo,
} from "./types";

// Penalty ceilings from the Schedule to the DPDP Act, 2023 (₹ crore).
export const PENALTY = {
  security: 250, // item 1: reasonable security safeguards, s.8(5)
  breach: 200, // item 2: breach intimation, s.8(6)
  children: 200, // item 3: children's data, s.9
  sdf: 150, // item 4: significant data fiduciary, s.10
  general: 50, // item 7: any other provision
} as const;

const CREDIT: Record<CheckStatus, number> = { pass: 1, partial: 0.5, fail: 0, na: 0 };

const POLICY_KINDS = new Set(["privacy", "cookie", "terms", "grievance"]);

export function snippet(text: string, re: RegExp, radius = 110): string | null {
  const m = re.exec(text);
  if (!m) return null;
  const start = Math.max(0, m.index - radius);
  const end = Math.min(text.length, m.index + m[0].length + radius);
  return (start > 0 ? "…" : "") + text.slice(start, end).replace(/\s+/g, " ").trim() + (end < text.length ? "…" : "");
}

function findIn(pages: ScannedPage[], re: RegExp, max = 2): Evidence[] {
  const out: Evidence[] = [];
  for (const p of pages) {
    const s = snippet(p.markdown, re);
    if (s) out.push({ page: p.url, detail: `“${s}”` });
    if (out.length >= max) break;
  }
  return out;
}

interface TextRule {
  id: string; title: string; reference: string; category: string; weight: number;
  criteria: string; remediation: string; maxPenaltyCr: number;
  required: RegExp[]; // all groups must match for pass; some = partial
}

const TEXT_RULES: TextRule[] = [
  {
    id: "notice-data-items", title: "Notice itemises the personal data collected", reference: "s.5(1)(i); Rule 3(b)",
    category: "Notice", weight: 8, maxPenaltyCr: PENALTY.general,
    criteria: "Privacy notice lists the categories of personal data collected AND states the purposes they are processed for.",
    remediation: "Add an itemised list of every personal data category and the specific purpose for each, in clear plain language.",
    required: [/(personal (data|information) (we|that we) (collect|process)|information we collect|data we collect|categories of (personal )?data|types of (personal )?(data|information))/i, /(purpose|we use (your|this|the) (personal )?(data|information)|how we use)/i],
  },
  {
    id: "withdraw-consent", title: "Explains how to withdraw consent", reference: "s.6(4), s.5(1)(ii); Rule 3(c)",
    category: "Consent", weight: 8, maxPenaltyCr: PENALTY.general,
    criteria: "Notice explains that consent can be withdrawn and gives a concrete method (link, email, settings) as easy as giving it.",
    remediation: "Describe a withdrawal method with comparable ease to giving consent, e.g. a one-click link or account setting.",
    required: [/withdraw(al)? (of )?(your )?consent|revoke (your )?consent|opt[- ]?out/i, /(by (emailing|contacting|clicking|visiting)|write to|settings|unsubscribe|@[a-z0-9-]+\.[a-z]{2,})/i],
  },
  {
    id: "right-access", title: "Right to access information about processing", reference: "s.11",
    category: "Data principal rights", weight: 6, maxPenaltyCr: PENALTY.general,
    criteria: "Notice tells users they may obtain a summary of their personal data processed and the identities of those it is shared with.",
    remediation: "State the right to request a summary of personal data processed and the list of fiduciaries/processors it was shared with.",
    required: [/(right to (access|obtain|request)|access (to )?your (personal )?(data|information)|request (a )?(copy|summary))/i],
  },
  {
    id: "right-correction-erasure", title: "Right to correction, completion, updating & erasure", reference: "s.12; Rule 14",
    category: "Data principal rights", weight: 6, maxPenaltyCr: PENALTY.general,
    criteria: "Notice covers BOTH correction/updating AND erasure (deletion) of personal data.",
    remediation: "Add how users can correct, complete, update and erase their personal data, and the timeline you respond within.",
    required: [/(correct|rectif|updat|complet)(ion|e|ing)? (of )?(your )?(personal )?(data|information)|right to (correct|rectif)/i, /(eras(e|ure)|delet(e|ion)) (of )?(your )?(personal )?(data|information|account)|right to (be forgotten|eras|delet)/i],
  },
  {
    id: "right-nomination", title: "Right to nominate", reference: "s.14; Rule 14",
    category: "Data principal rights", weight: 3, maxPenaltyCr: PENALTY.general,
    criteria: "Notice informs users they may nominate another individual to exercise their rights on death or incapacity.",
    remediation: "Add a clause on the right to nominate an individual and how to register a nominee.",
    required: [/nominat(e|ion|ee)/i],
  },
  {
    id: "board-complaint", title: "Right to complain to the Data Protection Board", reference: "s.5(1)(iii), s.13(3)",
    category: "Notice", weight: 5, maxPenaltyCr: PENALTY.general,
    criteria: "Notice explains how to make a complaint to the Data Protection Board of India.",
    remediation: "Add the manner in which a user may complain to the Data Protection Board of India after exhausting your grievance process.",
    required: [/data protection board/i],
  },
  {
    id: "grievance-officer", title: "Grievance redressal / DPO contact published", reference: "s.8(10), s.13; Rule 9",
    category: "Accountability", weight: 8, maxPenaltyCr: PENALTY.general,
    criteria: "Business contact of a DPO or designated grievance officer is prominently published with a reachable email or phone.",
    remediation: "Publish the name/designation and email/phone of the Grievance Officer or DPO on the website and in the notice.",
    required: [/(grievance (officer|redressal)|data protection officer|\bDPO\b|nodal officer)/i, /([a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\+?91[\s-]?\d{5}[\s-]?\d{5}|\b\d{10}\b)/i],
  },
  {
    id: "retention", title: "Retention & erasure period disclosed", reference: "s.8(7); Rule 8, Third Schedule",
    category: "Data lifecycle", weight: 6, maxPenaltyCr: PENALTY.general,
    criteria: "Notice states how long data is retained and that it is erased when the purpose is served or consent withdrawn.",
    remediation: "Specify retention periods per data category and the erasure trigger (purpose served / consent withdrawn / inactivity).",
    required: [/(retain|retention|stor(e|ed) (for|until)|keep (your )?(data|information))/i, /(\d+\s*(day|month|year)s?|as long as (necessary|required)|until|eras|delet)/i],
  },
  {
    id: "security-disclosure", title: "Security practices disclosed in the privacy notice", reference: "s.8(5); Rule 6",
    category: "Security", weight: 7, maxPenaltyCr: PENALTY.security,
    criteria: "The privacy notice describes the security practices the operator actually uses. This check only detects disclosure; it cannot verify those controls.",
    remediation: "Describe only safeguards you have verified are active, and separately verify them in the hosting and database configuration.",
    required: [/(encrypt|secur(e|ity) (measures|safeguards|practices)|access control|safeguard)/i],
  },
  {
    id: "breach", title: "Personal data breach intimation", reference: "s.8(6); Rule 7",
    category: "Security", weight: 6, maxPenaltyCr: PENALTY.breach,
    criteria: "Notice commits to informing affected users and the Board of a personal data breach.",
    remediation: "Add a breach-notification commitment: inform affected users without delay and the Board within 72 hours.",
    required: [/(data breach|security (breach|incident)|breach of (personal )?data|unauthori[sz]ed access)/i, /(notify|inform|intimat)/i],
  },
  {
    id: "sharing", title: "Sharing with processors / third parties disclosed", reference: "s.8(2), s.11(1)(b)",
    category: "Notice", weight: 5, maxPenaltyCr: PENALTY.general,
    criteria: "Notice discloses whether personal data is shared with processors or third parties and for what purpose.",
    remediation: "List the categories of processors/third parties you share data with and why.",
    required: [/(third[- ]part(y|ies)|service providers?|processors?|share (your )?(personal )?(data|information))/i],
  },
  {
    id: "cross-border", title: "Cross-border transfer disclosure", reference: "s.16",
    category: "Transparency (best practice)", weight: 0, maxPenaltyCr: 0,
    criteria: "Transparency check only. Section 16 governs transfer restrictions; it does not impose a general duty to publish a country-by-country location list.",
    remediation: "For transparency, identify the providers and known processing regions. Verify current locations and any Government transfer restrictions with each provider.",
    required: [/(outside (of )?india|transfer(red)? (to|outside)|international(ly)? transfer|servers? (located )?in|cross[- ]border|stored in)/i],
  },
  {
    id: "dpdp-reference", title: "Notice references Indian data protection law", reference: "s.5",
    category: "Notice", weight: 2, maxPenaltyCr: PENALTY.general,
    criteria: "Notice is drafted with reference to the DPDP Act, 2023 (or the DPDP Rules, 2025).",
    remediation: "Update the notice to explicitly align with the Digital Personal Data Protection Act, 2023 and Rules, 2025.",
    required: [/(digital personal data protection|DPDP)/i],
  },
];

function textRule(rule: TextRule, policyPages: ScannedPage[]): CheckResult {
  const base = {
    id: rule.id, title: rule.title, reference: rule.reference, category: rule.category, weight: rule.weight,
    criteria: rule.criteria, remediation: rule.remediation, maxPenaltyCr: rule.maxPenaltyCr,
  };
  if (policyPages.length === 0) {
    return { ...base, status: "fail", evidence: [{ page: "—", detail: "No privacy notice page could be found, so this disclosure is absent." }] };
  }
  const evidence: Evidence[] = [];
  let matched = 0;
  rule.required.forEach((re, i) => {
    const ev = findIn(policyPages, re, 1);
    if (ev.length) { matched++; evidence.push(...ev); }
    else evidence.push({ page: policyPages.map((p) => p.url).join(", "), detail: `Criterion ${i + 1} of ${rule.required.length} not found in notice text.` });
  });
  const status: CheckStatus = matched === rule.required.length ? "pass" : matched > 0 ? "partial" : "fail";
  return { ...base, status, evidence };
}

export function runChecks(target: TargetInfo, pages: ScannedPage[], ctx: SiteContext | null): CheckResult[] {
  const ok = pages.filter((p) => !p.error);
  const policyPages = ok.filter((p) => POLICY_KINDS.has(p.kind) && /privacy|personal (data|information)/i.test(p.markdown));
  const home = ok.find((p) => p.kind === "home") ?? ok[0];
  const results: CheckResult[] = [];

  // 1. Notice exists & is linked
  const linkPages = ok.filter((p) => p.findings.privacyLinks.length > 0);
  results.push({
    id: "notice-exists", title: "Privacy notice published & linked", reference: "s.5; Rule 3",
    category: "Notice", weight: 10, maxPenaltyCr: PENALTY.general,
    criteria: "A standalone privacy notice exists and a link to it is visible on the site (e.g. footer on the homepage).",
    remediation: "Publish a privacy notice and link it from every page footer and at every point of data collection.",
    status: policyPages.length && linkPages.length ? "pass" : policyPages.length || linkPages.length ? "partial" : "fail",
    evidence: [
      ...policyPages.map((p) => ({ page: p.url, detail: `Notice page found: “${p.title || p.url}” (${p.markdown.length.toLocaleString()} characters).` })),
      ...linkPages.slice(0, 3).map((p) => ({ page: p.url, detail: `Visible link(s): ${p.findings.privacyLinks.map((l) => `“${l.text}”`).join(", ")}` })),
      ...(policyPages.length || linkPages.length ? [] : [{ page: home?.url ?? target.finalUrl, detail: "No privacy notice page or privacy link detected on any scanned page." }]),
    ],
  });

  for (const rule of TEXT_RULES) results.push(textRule(rule, policyPages));

  // Consent at collection points
  const forms = ok.flatMap((p) => p.findings.forms.map((f) => ({ page: p.url, f })));
  const fullyEvidenced = forms.filter(({ f }) => f.hasConsentCheckbox && f.hasPrivacyLink && /\bI\s+(?:freely\s+)?(?:expressly\s+)?consent\b[\s\S]{0,100}\b(personal data|processing)\b[\s\S]{0,100}\bpurpose\b/i.test(f.consentCheckboxText ?? ""));
  const someNotice = forms.some(({ f }) => f.hasConsentCheckbox || f.hasPrivacyLink || f.hasNoticeText);
  results.push({
    id: "consent-forms", title: "Affirmative consent at data-collection forms", reference: "s.6(1), s.5(1); Rule 3",
    category: "Consent", weight: 10, maxPenaltyCr: PENALTY.general,
    criteria: "Every form collecting personal data shows a notice link and obtains free, specific, informed, unambiguous consent by clear affirmative action.",
    remediation: "Add an unticked consent checkbox with purpose text and a privacy-notice link to every form that collects personal data.",
    status: forms.length === 0 ? "na" : fullyEvidenced.length === forms.length ? "pass" : someNotice ? "partial" : "fail",
    evidence: forms.length === 0
      ? [{ page: "—", detail: "No forms collecting personal data were detected on the scanned pages." }]
      : forms.slice(0, 6).map((x) => ({
          page: x.page,
          detail: `Form collecting [${x.f.fields.join(", ")}]: ${fullyEvidenced.some((item) => item.page === x.page && item.f === x.f) ? "has an unticked, purpose-specific consent statement and privacy link" : x.f.hasConsentCheckbox ? `checkbox found, but its text is not enough to establish specific consent${x.f.consentCheckboxText ? `: “${x.f.consentCheckboxText.slice(0, 120)}”` : ""}` : x.f.hasPrivacyLink || x.f.hasNoticeText ? "notice text/link found, but no affirmative consent action detected" : "no consent or notice detected"}.`,
        })),
  });

  // Pre-ticked boxes
  const boxes = ok.flatMap((p) => p.findings.checkboxes.map((c) => ({ page: p.url, c })));
  const preTicked = boxes.filter((b) => b.c.checked);
  results.push({
    id: "no-preticked", title: "No pre-ticked consent boxes", reference: "s.6(1) — clear affirmative action",
    category: "Consent", weight: 6, maxPenaltyCr: PENALTY.general,
    criteria: "Consent checkboxes must be unticked by default; pre-ticked boxes are not a clear affirmative action.",
    remediation: "Set every consent checkbox to unchecked by default.",
    status: boxes.length === 0 ? "na" : preTicked.length ? "fail" : "pass",
    evidence: boxes.length === 0
      ? [{ page: "—", detail: "No consent checkboxes found to evaluate." }]
      : boxes.slice(0, 5).map((b) => ({ page: b.page, detail: `${b.c.checked ? "PRE-TICKED" : "Unticked"}: “${b.c.text.slice(0, 140)}”` })),
  });

  // Cookie banner / CMP
  const banners = ok.filter((p) => p.findings.banner);
  const cmps = [...new Set(ok.flatMap((p) => p.signals.cmps))];
  const trackers = [...new Set(ok.flatMap((p) => p.signals.trackers))];
  results.push({
    id: "cookie-banner", title: "Cookie / tracking consent banner", reference: "s.6, s.7",
    category: "Consent", weight: 7, maxPenaltyCr: PENALTY.general,
    criteria: "Where non-essential tracking exists, a consent banner with accept AND reject options is shown before tracking.",
    remediation: "Deploy a consent manager that blocks non-essential trackers until the user accepts, with an equally prominent reject option.",
    status: trackers.length === 0 && !banners.length ? "na"
      : banners.some((p) => p.findings.banner!.buttons.some((b) => /reject|decline|deny|necessary only|essential only/i.test(b))) ? "pass"
      : banners.length || cmps.length ? "partial" : "fail",
    evidence: [
      ...banners.slice(0, 2).map((p) => ({ page: p.url, detail: `Banner: “${p.findings.banner!.text.slice(0, 160)}” — buttons: ${p.findings.banner!.buttons.join(" | ") || "none"}` })),
      ...(cmps.length ? [{ page: target.finalUrl, detail: `Consent platform code detected: ${cmps.join(", ")}` }] : []),
      ...(!banners.length && !cmps.length ? [{ page: home?.url ?? target.finalUrl, detail: trackers.length ? `No consent banner visible although trackers load: ${trackers.join(", ")}` : "No banner and no trackers detected." }] : []),
    ],
  });

  // Trackers before consent
  const ungated = [...new Set(ok.flatMap((p) => p.signals.trackers.filter((t) => !p.signals.gatedTrackers.includes(t))))];
  results.push({
    id: "trackers-preconsent", title: "Third-party trackers not loaded before consent", reference: "s.6(1), s.4",
    category: "Consent", weight: 8, maxPenaltyCr: PENALTY.general,
    criteria: "Analytics/advertising scripts processing personal data are not executed in the initial page load before consent.",
    remediation: "Gate analytics and ad scripts behind consent (type=\"text/plain\" with CMP unblocking, or Google Consent Mode default 'denied').",
    status: trackers.length === 0 ? "pass" : ungated.length === 0 ? "pass" : cmps.length ? "partial" : "fail",
    evidence: trackers.length === 0
      ? [{ page: target.finalUrl, detail: "No known third-party tracker scripts found in page source." }]
      : [
          { page: target.finalUrl, detail: `Trackers present in initial HTML: ${trackers.join(", ")}` },
          { page: target.finalUrl, detail: ungated.length ? `Loaded without consent gating: ${ungated.join(", ")}` : "All detected trackers are gated (blocked script type or consent mode)." },
        ],
  });

  // Language
  const langs = [...new Set(policyPages.flatMap((p) => p.signals.indianLanguages))];
  const englishNotice = policyPages.some((p) => /^en(?:-|$)/i.test(p.signals.htmlLang));
  results.push({
    id: "language", title: "Notice available in English or Eighth Schedule languages", reference: "s.5(3)",
    category: "Notice", weight: 4, maxPenaltyCr: PENALTY.general,
    criteria: "The notice must be available in English or a language in the Eighth Schedule; English alone satisfies this language option.",
    remediation: "Keep the notice available in clear English. Add other languages if needed for the people you serve.",
    status: policyPages.length === 0 ? "na" : langs.length || englishNotice ? "pass" : "partial",
    evidence: [
      { page: policyPages[0]?.url ?? home?.url ?? target.finalUrl, detail: `Privacy notice HTML lang="${policyPages[0]?.signals.htmlLang || "unset"}"; hreflang: ${[...new Set(policyPages.flatMap((p) => p.signals.hreflangs))].join(", ") || "none"}` },
      { page: policyPages[0]?.url ?? home?.url ?? target.finalUrl, detail: policyPages.length === 0 ? "No privacy notice was scanned; language cannot be assessed." : langs.length ? `Indian language options found: ${langs.join(", ")}` : englishNotice ? "The privacy notice declares English, satisfying the statutory language option." : "The scan could not confirm English or an Eighth Schedule language in the privacy notice." },
    ],
  });

  // Children
  const childRe = /(child(ren)?|minor|under (the age of )?18|below 18|parent(al)? consent|guardian)/i;
  const childEv = findIn(policyPages, childRe, 2);
  const parental = findIn(policyPages, /(verifiable )?(parent(al)?|guardian)('s)? consent/i, 1);
  // Audience and age status cannot reliably be established from marketing copy or an LLM.
  // Only explicit collection fields or clear notice evidence can trigger this check.
  const targetsKids = false;
  const childCollectionFields = forms.some(({ f }) => f.fields.some((field) => /child|minor|guardian|parent|date of birth|\bage\b/i.test(field)));
  const saysNotForChildren = findIn(policyPages, /(not intended|not directed|not designed|do not (use|allow|serve)|under 18|below 18)[\s\S]{0,100}(child|minor|under 18)|(?:child|minor|under 18)[\s\S]{0,100}(?:not intended|not directed|not designed|prohibit)/i, 1).length > 0;
  const childProcessingEvidence = targetsKids || childCollectionFields || (childEv.length > 0 && !saysNotForChildren);
  results.push({
    id: "children", title: "Children's data: verifiable parental consent", reference: "s.9; Rule 10",
    category: "Children", weight: targetsKids ? 10 : 5, maxPenaltyCr: PENALTY.children,
    criteria: "Notice addresses users under 18: verifiable parental consent, no tracking/behavioural monitoring or targeted ads at children.",
    remediation: "Add an age-gate and verifiable parental consent flow (Rule 10), and prohibit tracking and targeted advertising to children.",
    status: parental.length ? "pass" : childProcessingEvidence ? (childEv.length ? "partial" : "fail") : "na",
    evidence: [
      ...(ctx ? [{ page: "Site analysis", detail: "Audience and legal status are not inferred by the language model." }] : []),
      ...(parental.length || childEv.length ? [...parental, ...childEv] : [{ page: policyPages.map((p) => p.url).join(", ") || "—", detail: childProcessingEvidence ? "Child-directed use or child data collection was indicated, but verifiable parental consent was not found." : "No child-directed service or child-data collection was evidenced in the scanned pages. N/A is not proof that child data is never processed." }]),
    ],
  });

  // Transport security
  const insecure = ok.filter((p) => p.url.startsWith("http://"));
  results.push({
    id: "https", title: "Encrypted transport (HTTPS + HSTS)", reference: "s.8(5); Rule 6(1)(a)",
    category: "Security", weight: 7, maxPenaltyCr: PENALTY.security,
    criteria: "All pages served over HTTPS and Strict-Transport-Security header set.",
    remediation: "Serve all pages over HTTPS, redirect HTTP, and set Strict-Transport-Security.",
    status: target.https && insecure.length === 0 ? (target.hsts ? "pass" : "partial") : "fail",
    evidence: [
      { page: target.finalUrl, detail: `Final URL scheme: ${target.https ? "HTTPS" : "HTTP (unencrypted)"}` },
      { page: target.finalUrl, detail: target.hsts ? "Strict-Transport-Security header present." : "Strict-Transport-Security header missing." },
      ...insecure.map((p) => ({ page: p.url, detail: "Page served without encryption." })),
    ],
  });

  if (ok.some((p) => p.visualUnavailable)) {
    for (const r of results) if (["consent-forms", "no-preticked", "cookie-banner", "trackers-preconsent"].includes(r.id)) {
      r.status = "na";
      r.evidence = [{ page: target.finalUrl, detail: "Requires a live browser inspection; HTML alone cannot verify this check." }];
    }
  }
  return results;
}

export function summarize(results: CheckResult[]): ScoreSummary {
  const counts: Record<CheckStatus, number> = { pass: 0, partial: 0, fail: 0, na: 0 };
  let earned = 0, possible = 0;
  for (const r of results) {
    counts[r.status]++;
    if (r.status === "na") continue;
    possible += r.weight;
    earned += r.weight * CREDIT[r.status];
  }
  const score = possible ? Math.round((earned / possible) * 1000) / 10 : 0;
  const grade = score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : score >= 40 ? "D" : "F";
  // A website evidence scan cannot estimate an operator's legal penalty exposure.
  return { score, earned, possible, counts, grade, exposureCr: 0 };
}

// Build remediation from the scanner's fixed, reviewable checks. AI-generated legal
// references previously invented rule numbers, so AI output is never used as legal advice.
export function checklistFromFindings(results: CheckResult[]): ChecklistItem[] {
  return results
    .filter((result) => result.status === "fail" || result.status === "partial")
    .map((result) => ({
      id: result.id,
      area: result.category,
      requirement: result.title,
      reference: result.reference,
      appliesBecause: result.status === "partial"
        ? `Some evidence was found, but the criterion is only partially supported. ${result.evidence[0]?.detail ?? "Review the evidence and coverage."}`
        : `The scanned pages did not provide sufficient evidence for this criterion. ${result.evidence[0]?.detail ?? "Review the scan coverage before treating this as absent."}`,
      solution: result.remediation,
      priority: result.weight >= 7 ? "high" : result.weight >= 4 ? "medium" : "low",
    }));
}
