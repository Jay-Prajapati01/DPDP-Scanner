export type PageKind =
  | "home" | "privacy" | "cookie" | "terms" | "grievance" | "contact" | "signup" | "about" | "other";

export interface FormFinding {
  fields: string[];
  hasConsentCheckbox: boolean;
  hasPrivacyLink: boolean;
  hasNoticeText: boolean;
  consentCheckboxText?: string;
}

export interface PageFindings {
  checkboxes: { text: string; checked: boolean }[];
  forms: FormFinding[];
  banner: { text: string; buttons: string[] } | null;
  privacyLinks: { text: string; href: string }[];
  issues?: PageIssue[];
  vw?: number;
  docH?: number;
}

export interface PageIssue {
  n: number;
  severity: "fail" | "warn";
  title: string;
  why: string;
  fix: string;
  x: number; y: number; w: number; h: number;
}

export interface ChecklistItem {
  id: string;
  area: string;
  requirement: string;
  reference: string;
  appliesBecause: string;
  solution: string;
  priority: "high" | "medium" | "low";
}

export interface PageSignals {
  trackers: string[];
  gatedTrackers: string[];
  cmps: string[];
  htmlLang: string;
  hreflangs: string[];
  indianLanguages: string[];
}

export interface ScannedPage {
  url: string;
  kind: PageKind;
  title: string;
  statusCode: number;
  screenshot: string | null;
  markdown: string;
  findings: PageFindings;
  signals: PageSignals;
  visualUnavailable?: boolean;
  error?: string;
}

export interface TargetInfo {
  inputUrl: string;
  finalUrl: string;
  origin: string;
  hostname: string;
  https: boolean;
  hsts: boolean;
  statusCode: number;
  ips: string[];
}

export interface SiteContext {
  purpose: string;
  sector: string;
  vision: string;
  personalDataObserved: string[];
  targetsChildren: boolean;
  likelySignificantDataFiduciary: boolean;
  reasoning: string;
  checklist?: ChecklistItem[];
}

export type CheckStatus = "pass" | "partial" | "fail" | "na";

export interface Evidence {
  page: string;
  detail: string;
}

export interface CheckResult {
  id: string;
  title: string;
  reference: string;
  category: string;
  weight: number;
  status: CheckStatus;
  criteria: string;
  evidence: Evidence[];
  remediation: string;
  maxPenaltyCr: number;
}

export interface ScoreSummary {
  score: number;
  earned: number;
  possible: number;
  counts: Record<CheckStatus, number>;
  grade: string;
  exposureCr: number;
}
