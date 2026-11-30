import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { analyzeSite, discoverPages, scanPage, UserFacingError, validateTarget } from "./scan.server";
import type { CheckResult, PageKind, ScannedPage, ScoreSummary, SiteContext, TargetInfo } from "./dpdp/types";
import { AuthError, requireUser, reserveScan } from "./auth.server";
import { explainBackendError } from "./public-error";
import { runChecks, summarize } from "./dpdp/checks";

const providerSchema = z.object({
  scraper: z.enum(["crawl4ai", "firecrawl"]), scraperKey: z.string().max(1000),
  scraperBase: z.string().url(), aiBase: z.string().url(), aiKey: z.string().max(1000), aiModel: z.string().max(200),
});

function withDefaults(p: z.infer<typeof providerSchema>) {
  return { ...p, scraperKey: p.scraperKey || (p.scraper === "crawl4ai" && p.scraperBase === "https://api.crawl4ai.com" ? process.env["CRAWL4AI_API_KEY"] : p.scraper === "firecrawl" && p.scraperBase === "https://api.firecrawl.dev/v2" ? process.env["FIRECRAWL_API_KEY"] : "") || "", aiKey: p.aiKey || (p.aiBase === "https://api.groq.com/openai/v1" ? process.env["GROQ_API_KEY"] : "") || "" };
}

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function wrap<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try { return { ok: true, data: await fn() }; }
  catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.message };
    if (e instanceof UserFacingError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: explainBackendError(e, "The scan failed unexpectedly. Check the scan step and provider settings, then try again.") };
  }
}

type ScanPhase = "validating" | "discovering" | "scanning" | "analyzing" | "done" | "error";
type ScanJob = {
  id: string; userId: string; inputUrl: string; phase: ScanPhase; error: string | null; target: TargetInfo | null;
  queue: { url: string; kind: PageKind }[]; current: string | null; pages: ScannedPage[];
  ctx: SiteContext | null; checks: CheckResult[]; summary: ScoreSummary | null; log: { at: number; text: string; tone: "info" | "ok" | "warn" | "err" }[];
  discovered: number; updatedAt: number; cancelled: boolean;
};
type ScanJobSnapshot = Omit<ScanJob, "userId" | "cancelled" | "inputUrl">;
const scanJobs = new Map<string, ScanJob>();
const scanJobRetentionMs = 24 * 60 * 60 * 1000;

function pruneScanJobs() {
  const cutoff = Date.now() - scanJobRetentionMs;
  for (const [id, job] of scanJobs) if (job.updatedAt < cutoff) scanJobs.delete(id);
}
const scanJobPruner = setInterval(pruneScanJobs, 10 * 60 * 1000);
scanJobPruner.unref?.();

function snapshot(job: ScanJob): ScanJobSnapshot {
  const { userId: _userId, cancelled: _cancelled, inputUrl: _inputUrl, ...publicState } = job;
  return { ...publicState, pages: job.phase === "done" || job.phase === "error" ? job.pages : [] };
}

function append(job: ScanJob, text: string, tone: ScanJob["log"][number]["tone"] = "info") {
  job.log.push({ at: Date.now(), text, tone });
  if (job.log.length > 120) job.log.splice(0, job.log.length - 120);
  job.updatedAt = Date.now();
}

async function runScanJob(job: ScanJob, providers: ReturnType<typeof withDefaults>) {
  try {
    job.phase = "validating";
    append(job, "Validating the website address and checking scan limits");
    const target = await validateTarget(job.inputUrl);
    if (job.cancelled) return;
    reserveScan(job.userId);
    job.target = target;
    append(job, `Website is reachable: ${target.finalUrl}`, "ok");
    job.phase = "discovering";
    append(job, "Finding privacy, terms, sign-up and contact pages");
    const discovered = await discoverPages(job.target, 15, providers);
    if (job.cancelled) return;
    job.queue = discovered.pages;
    job.discovered = discovered.totalDiscovered;
    append(job, `Discovered ${discovered.totalDiscovered} URLs; selected ${discovered.pages.length} pages`, "ok");

    job.phase = "scanning";
    for (const page of job.queue) {
      if (job.cancelled) return;
      if (providers.scraper === "crawl4ai") await new Promise((resolve) => setTimeout(resolve, 7000));
      if (job.cancelled) return;
      job.current = page.url;
      append(job, `Scanning ${page.kind} page: ${page.url}`);
      const result = await scanPage(page.url, page.kind, providers);
      if (job.cancelled) return;
      job.pages.push(result);
      append(job, result.error ? `${page.url}: ${result.error}` : `${page.kind} page scanned successfully`, result.error ? "warn" : "ok");
      job.updatedAt = Date.now();
    }
    job.current = null;
    if (!job.pages.some((page) => !page.error)) {
      throw new UserFacingError(job.pages.find((page) => page.error)?.error ?? "No pages could be loaded. Check the scan log and provider settings.");
    }

    job.phase = "analyzing";
    append(job, "Evaluating available page evidence against DPDP criteria");
    const pagesForAnalysis = job.pages.filter((page) => !page.error && ["home", "about", "signup", "other"].includes(page.kind)).slice(0, 4)
      .concat(job.pages.some((page) => page.kind === "home") ? [] : job.pages.slice(0, 1))
      .map((page) => ({ url: page.url, kind: page.kind, title: page.title.slice(0, 200), text: page.markdown.slice(0, 7000) }));
    job.ctx = await analyzeSite(target.hostname, pagesForAnalysis, providers);
    if (job.cancelled) return;
    if (!job.ctx) append(job, "AI analysis unavailable; report will use page evidence only", "warn");
    job.checks = runChecks(target, job.pages, job.ctx);
    job.summary = summarize(job.checks);
    job.phase = "done";
    append(job, `Evaluated ${job.checks.length} criteria`, "ok");
  } catch (cause) {
    if (job.cancelled) return;
    job.error = cause instanceof AuthError || cause instanceof UserFacingError
      ? cause.message
      : explainBackendError(cause, "The scan stopped unexpectedly. Check the provider settings and try again.");
    job.phase = "error";
    append(job, job.error, "err");
  } finally {
    job.current = null;
    job.updatedAt = Date.now();
  }
}

async function createScanJob(input: { jobId: string; url: string; providers: z.infer<typeof providerSchema> }) {
  pruneScanJobs();
  const user = requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(input.jobId)) throw new UserFacingError("This scan could not be started because its job ID was invalid. Please try again.");
  const existing = scanJobs.get(input.jobId);
  if (existing) {
    if (existing.userId !== user.id) throw new AuthError("This scan belongs to a different account. Sign in to the account that started it.");
    return snapshot(existing);
  }
  const job: ScanJob = {
    id: input.jobId, userId: user.id, inputUrl: input.url, phase: "validating", error: null, target: null, queue: [], current: null,
    pages: [], ctx: null, checks: [], summary: null, log: [], discovered: 0, updatedAt: Date.now(), cancelled: false,
  };
  scanJobs.set(job.id, job);
  void runScanJob(job, withDefaults(input.providers));
  return snapshot(job);
}

function getScanJob(jobId: string): ScanJobSnapshot {
  pruneScanJobs();
  const user = requireUser();
  const job = scanJobs.get(jobId);
  if (!job) throw new UserFacingError("This scan is no longer available. It may have expired or the ClearData server restarted; please start a new scan.");
  if (job.userId !== user.id) throw new AuthError("Sign in to the same account that started this scan.");
  return snapshot(job);
}

export function clearScanJobsForUser(userId: string) {
  for (const [id, job] of scanJobs) {
    if (job.userId === userId) { job.cancelled = true; scanJobs.delete(id); }
  }
}

export const createScanJobFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ jobId: z.string().max(64), url: z.string().max(2048), providers: providerSchema }).parse(d))
  .handler(({ data }) => wrap(() => createScanJob(data)));

export const getScanJobFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ jobId: z.string().max(64) }).parse(d))
  .handler(({ data }) => wrap(async () => getScanJob(data.jobId)));

export const validateUrlFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ url: z.string().max(2048) }).parse(d))
  .handler(({ data }) => wrap(async () => { const user = requireUser(); const target = await validateTarget(data.url); reserveScan(user.id); return target; }));

const targetSchema = z.object({
  inputUrl: z.string(), finalUrl: z.string().url(), origin: z.string().url(), hostname: z.string(),
  https: z.boolean(), hsts: z.boolean(), statusCode: z.number(), ips: z.array(z.string()),
});

export const discoverFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ target: targetSchema, providers: providerSchema }).parse(d))
  .handler(({ data }) => wrap(() => { requireUser(); return discoverPages(data.target as TargetInfo, 15, withDefaults(data.providers)); }));

const kinds = ["home", "privacy", "cookie", "terms", "grievance", "contact", "signup", "about", "other"] as const;

export const scanPageFn = createServerFn({ method: "POST" })
  .validator((d) => z.object({ url: z.string().url(), kind: z.enum(kinds), providers: providerSchema }).parse(d))
  .handler(({ data }) => wrap(() => { requireUser(); return scanPage(data.url, data.kind as PageKind, withDefaults(data.providers)); }));

export const analyzeFn = createServerFn({ method: "POST" })
  .validator((d) =>
    z.object({
      hostname: z.string(),
      providers: providerSchema,
      pages: z.array(z.object({ url: z.string(), kind: z.string(), title: z.string(), text: z.string().max(8000) })).max(10),
    }).parse(d))
  .handler(({ data }) => wrap(() => { requireUser(); return analyzeSite(data.hostname, data.pages, withDefaults(data.providers)); }));
