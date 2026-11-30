import "@tanstack/react-start/server-only";
import { randomUUID } from "node:crypto";
import { analyzeSite, discoverPages, scanPage, TemporaryScanError, UserFacingError, validateTarget } from "./scan.server";
import type { CheckResult, PageKind, ScannedPage, ScoreSummary, SiteContext, TargetInfo } from "./dpdp/types";
import { AuthError, requireUser, reserveScan } from "./auth.server";
import { ProviderSettingsError, resolveProviderSettings } from "./provider-settings.server";
import { explainBackendError } from "./public-error";
import { dbAll, dbGet, dbRun, dbTransaction, recordSecurityAudit } from "./database.server";
import { runChecks, summarize } from "./dpdp/checks";
import type { ProviderSettings } from "./providers";

type Result<T> = { ok: true; data: T } | { ok: false; error: string; retryable?: boolean };

async function wrap<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try { return { ok: true, data: await fn() }; }
  catch (e) {
    if (e instanceof AuthError) return { ok: false, error: e.message };
    if (e instanceof UserFacingError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, retryable: true, error: explainBackendError(e, "ClearData could not complete the scan request. Please try again shortly.") };
  }
}

type ScanPhase = "validating" | "discovering" | "scanning" | "analyzing" | "done" | "error";
type WorkPhase = Exclude<ScanPhase, "done" | "error">;
class CheckpointUnavailable extends Error {}
type ScanJob = {
  id: string; userId: string; inputUrl: string; phase: ScanPhase; error: string | null; target: TargetInfo | null;
  queue: { url: string; kind: PageKind }[]; current: string | null; pages: ScannedPage[];
  ctx: SiteContext | null; checks: CheckResult[]; summary: ScoreSummary | null; log: { at: number; text: string; tone: "info" | "ok" | "warn" | "err" }[];
  discovered: number; updatedAt: number; cancelled: boolean; workerToken: string; resumePhase: WorkPhase | null;
};
type ScanJobSnapshot = Omit<ScanJob, "userId" | "cancelled" | "inputUrl" | "workerToken" | "resumePhase"> & {
  pagesProcessed: number;
  canResume: boolean;
  waitingForWorker: boolean;
};
type StoredScanRow = {
  id: string; user_id: string; input_url: string; phase: ScanPhase; error: string | null; target_json: string | null;
  queue_json: string; current_url: string | null; pages_json: string; context_json: string | null; checks_json: string;
  summary_json: string | null; log_json: string; discovered: number; updated_at: number;
  worker_token: string | null; resume_phase: WorkPhase | null; lease_until: number | null;
};
const scanJobs = new Map<string, ScanJob>();
const leaseMs = 60_000;
const maxCheckpointGapMs = 4 * 60_000;
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function snapshot(job: ScanJob, leaseUntil?: number | null): ScanJobSnapshot {
  const { userId: _userId, cancelled: _cancelled, inputUrl: _inputUrl, workerToken: _token, resumePhase, ...publicState } = job;
  return { ...publicState, pages: job.phase === "done" || job.phase === "error" ? job.pages : [],
    pagesProcessed: job.pages.length, canResume: job.phase === "error" && !!resumePhase,
    waitingForWorker: job.phase !== "done" && job.phase !== "error" &&
      leaseUntil !== undefined && (leaseUntil === null || leaseUntil <= Date.now()) };
}

function append(job: ScanJob, text: string, tone: ScanJob["log"][number]["tone"] = "info") {
  job.log.push({ at: Date.now(), text, tone });
  if (job.log.length > 120) job.log.splice(0, job.log.length - 120);
  job.updatedAt = Math.max(Date.now(), job.updatedAt + 1);
}

async function persistScanJob(job: ScanJob, run = dbRun) {
  if (job.cancelled) throw new CheckpointUnavailable();
  const terminal = job.phase === "done" || job.phase === "error";
  const now = Date.now();
  const result = await run(`UPDATE scan_history SET phase=?,error=?,target_json=?,queue_json=?,current_url=?,pages_json=?,context_json=?,
    checks_json=?,summary_json=?,log_json=?,discovered=?,updated_at=?,completed_at=?,resume_phase=?,worker_token=?,lease_until=?
    WHERE id=? AND user_id=? AND worker_token=? AND lease_until>?`, [
    job.phase, job.error, job.target ? JSON.stringify(job.target) : null, JSON.stringify(job.queue), job.current,
    JSON.stringify(job.pages), job.ctx ? JSON.stringify(job.ctx) : null, JSON.stringify(job.checks),
    job.summary ? JSON.stringify(job.summary) : null, JSON.stringify(job.log), job.discovered, job.updatedAt,
    terminal ? job.updatedAt : null, job.resumePhase, terminal ? null : job.workerToken, terminal ? null : now + leaseMs,
    job.id, job.userId, job.workerToken, now,
  ]).catch(() => { throw new CheckpointUnavailable(); });
  if (!result.changes) throw new CheckpointUnavailable();
}

function json<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

function jobFromRow(row: StoredScanRow): ScanJob {
  return {
    id: row.id, userId: row.user_id, inputUrl: row.input_url, phase: row.phase, error: row.error,
    target: json(row.target_json, null), queue: json(row.queue_json, []), current: row.current_url,
    pages: json(row.pages_json, []), ctx: json(row.context_json, null), checks: json(row.checks_json, []),
    summary: json(row.summary_json, null), log: json(row.log_json, []), discovered: Number(row.discovered),
    updatedAt: Number(row.updated_at), cancelled: false, workerToken: row.worker_token ?? "",
    resumePhase: row.resume_phase ?? legacyResumePhase(row),
  };
}

function legacyResumePhase(row: StoredScanRow): WorkPhase | null {
  if (row.phase !== "error" || !row.error?.startsWith("The server restarted before this scan finished.")) return null;
  if (!row.target_json) return "validating";
  return json<unknown[]>(row.queue_json, []).length ? "scanning" : "discovering";
}

export async function getUserScanHistory(userId: string) {
  const rows = await dbAll<{ id: string; input_url: string; phase: ScanPhase; summary_json: string | null; created_at: number; completed_at: number | null }>(
    "SELECT id,input_url,phase,summary_json,created_at,completed_at FROM scan_history WHERE user_id=? ORDER BY created_at DESC LIMIT 200", [userId]);
  return rows.map((row) => {
    const summary = json<{ score?: number; grade?: string } | null>(row.summary_json, null);
    return { id: row.id, url: row.input_url, phase: row.phase, score: summary?.score ?? null, grade: summary?.grade ?? null, at: Number(row.completed_at ?? row.created_at) };
  });
}

export async function clearUserScanHistory(userId: string) {
  clearScanJobsForUser(userId);
  await dbRun("DELETE FROM scan_history WHERE user_id=?", [userId]);
  await recordSecurityAudit(userId, "scan_history.cleared");
  return { success: true };
}

async function retryStep<T>(job: ScanJob, operation: () => Promise<T>): Promise<T> {
  for (const wait of [5_000, 15_000, 0]) {
    if (job.cancelled) throw new CheckpointUnavailable();
    try { return await operation(); }
    catch (error) {
      if (!(error instanceof TemporaryScanError) || !wait) throw error;
      append(job, `${error.message} Retrying this step automatically in ${wait / 1000} seconds.`, "warn");
      await persistScanJob(job);
      await delay(wait);
    }
  }
  throw new Error("Scan retry loop ended unexpectedly.");
}

async function runScanJob(job: ScanJob) {
  const heartbeat = setInterval(() => {
    const now = Date.now();
    if (job.cancelled || now - job.updatedAt > maxCheckpointGapMs) {
      job.cancelled = true;
      clearInterval(heartbeat);
      if (scanJobs.get(job.id) === job) scanJobs.delete(job.id);
      return;
    }
    void dbRun("UPDATE scan_history SET lease_until=? WHERE id=? AND worker_token=? AND lease_until>?",
      [now + leaseMs, job.id, job.workerToken, now]).then(({ changes }) => {
      if (!changes) job.cancelled = true;
    }).catch(() => { /* A checkpoint must still prove ownership before it can be saved. */ });
  }, 15_000);
  heartbeat.unref?.();
  try {
    const providers = await resolveProviderSettings(job.userId).catch((error) => {
      if (error instanceof ProviderSettingsError) throw error;
      throw new CheckpointUnavailable();
    });
    if (!job.target) {
      append(job, "Validating the website address and checking scan limits");
      await persistScanJob(job);
      const target = await retryStep(job, () => validateTarget(job.inputUrl));
      // Recording quota usage and the validated target is one database operation.
      await reserveScan(job.userId, async (tx) => {
        job.target = target;
        job.phase = "discovering";
        append(job, `Website is reachable: ${target.finalUrl}`, "ok");
        await persistScanJob(job, tx.run);
      }).catch((error) => {
        if (error instanceof AuthError) throw error;
        throw new CheckpointUnavailable();
      });
    }
    const target = job.target!;
    if (job.phase === "discovering") {
      append(job, "Finding privacy, terms, sign-up and contact pages");
      await persistScanJob(job);
      const discovered = await discoverPages(target, 15, providers);
      job.queue = discovered.pages;
      job.discovered = discovered.totalDiscovered;
      job.phase = "scanning";
      append(job, `Discovered ${discovered.totalDiscovered} URLs; selected ${discovered.pages.length} pages`, "ok");
      await persistScanJob(job);
    }
    if (job.phase === "scanning") {
      const processed = new Set(job.pages.map((page) => page.url));
      for (const page of job.queue) {
        if (processed.has(page.url)) continue;
        if (providers.scraper === "crawl4ai") await delay(7000);
        job.current = page.url;
        append(job, `Scanning ${page.kind} page: ${page.url}`);
        await persistScanJob(job);
        const result = await retryStep(job, () => scanPage(page.url, page.kind, providers, true));
        job.pages.push(result);
        append(job, result.error ? `${page.url}: ${result.error}` : `${page.kind} page scanned successfully`, result.error ? "warn" : "ok");
        await persistScanJob(job);
      }
      if (!job.pages.some((page) => !page.error)) {
        throw new UserFacingError(job.pages.find((page) => page.error)?.error ?? "No pages could be loaded. Check the scan log and provider settings.");
      }
    }
    job.current = null;
    job.phase = "analyzing";
    append(job, "Evaluating available page evidence against DPDP criteria");
    await persistScanJob(job);
    const pagesForAnalysis = job.pages.filter((page) => !page.error && ["home", "about", "signup", "other"].includes(page.kind)).slice(0, 4)
      .concat(job.pages.some((page) => page.kind === "home") ? [] : job.pages.slice(0, 1))
      .map((page) => ({ url: page.url, kind: page.kind, title: page.title.slice(0, 200), text: page.markdown.slice(0, 7000) }));
    job.ctx = await retryStep(job, () => analyzeSite(target.hostname, pagesForAnalysis, providers));
    if (job.cancelled) return;
    if (!job.ctx) append(job, "AI analysis unavailable; report will use page evidence only", "warn");
    job.checks = runChecks(target, job.pages, job.ctx);
    job.summary = summarize(job.checks);
    job.phase = "done";
    append(job, `Evaluated ${job.checks.length} criteria`, "ok");
    await persistScanJob(job);
  } catch (cause) {
    if (job.cancelled || cause instanceof CheckpointUnavailable) return;
    const resumable = job.target || cause instanceof ProviderSettingsError || cause instanceof TemporaryScanError;
    job.resumePhase = resumable && job.phase !== "done" && job.phase !== "error" ? job.phase : null;
    job.error = cause instanceof AuthError || cause instanceof UserFacingError || cause instanceof ProviderSettingsError
      ? cause.message
      : explainBackendError(cause, "The scan stopped unexpectedly. Check the provider settings and try again.");
    job.phase = "error";
    job.current = null;
    append(job, job.error, "err");
    await persistScanJob(job).catch(() => { /* An expired lease lets another worker load the last checkpoint. */ });
  } finally {
    clearInterval(heartbeat);
    if (scanJobs.get(job.id) === job) scanJobs.delete(job.id);
  }
}

async function claimScan(row: StoredScanRow, resume = false) {
  const job = jobFromRow(row);
  const savedPhase = resume ? job.resumePhase : job.phase;
  const phase = savedPhase === "validating" && job.target ? "discovering" : savedPhase;
  if (!phase || phase === "done" || phase === "error") return job;
  const now = Date.now();
  const token = randomUUID();
  const pages = resume && phase === "scanning" ? job.pages.filter((page) => !page.error) : job.pages;
  const claimed = await dbGet<StoredScanRow>(`UPDATE scan_history SET worker_token=?,lease_until=?,phase=?,error=NULL,
    current_url=NULL, resume_phase=NULL,completed_at=NULL,pages_json=?,updated_at=?
    WHERE id=? AND user_id=? AND phase=? AND updated_at=? AND (lease_until IS NULL OR lease_until<=?)
    RETURNING *`, [token, now + leaseMs, phase, JSON.stringify(pages), Math.max(now, row.updated_at + 1),
    row.id, row.user_id, row.phase, row.updated_at, now]);
  if (!claimed) return jobFromRow(await loadScan(row.id, row.user_id));
  const resumed = jobFromRow(claimed);
  if (resume || row.worker_token || job.target) {
    append(resumed, `Resuming from the saved checkpoint. ${resumed.pages.length} page results already saved.`, "ok");
  }
  scanJobs.set(resumed.id, resumed);
  void runScanJob(resumed);
  return resumed;
}

async function recoverScans() {
  const capacity = 2 - scanJobs.size;
  if (capacity <= 0) return;
  const rows = await dbAll<StoredScanRow>(`SELECT * FROM scan_history
    WHERE phase IN ('validating','discovering','scanning','analyzing') AND (lease_until IS NULL OR lease_until<=?)
    ORDER BY created_at LIMIT ?`, [Date.now(), capacity]);
  for (const row of rows) {
    if (!scanJobs.has(row.id)) await claimScan(row);
  }
}

let recoveryRunning = false;
export function startScanRecovery() {
  if (recoveryRunning) return;
  recoveryRunning = true;
  const recover = async () => {
    try { await recoverScans(); }
    catch { console.error("[ClearData] Could not check for interrupted scans. Retrying shortly."); }
    setTimeout(() => void recover(), 5000).unref?.();
  };
  void recover();
}

async function loadScan(jobId: string, userId: string) {
  const row = await dbGet<StoredScanRow>("SELECT * FROM scan_history WHERE id=? AND user_id=?", [jobId, userId]);
  if (!row) throw new UserFacingError("This scan could not be found in your saved history.");
  return row;
}

async function createScanJob(input: { jobId: string; url: string; dataFlowAcknowledged: true }) {
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/i.test(input.jobId)) throw new UserFacingError("This scan could not be started because its job ID was invalid. Please try again.");
  const now = Date.now();
  await dbTransaction(async (tx) => {
    const { changes } = await tx.run(`INSERT INTO scan_history(id,user_id,input_url,phase,created_at,updated_at)
      VALUES(?,?,?,'validating',?,?) ON CONFLICT(id) DO NOTHING`, [input.jobId, user.id, input.url, now, now]);
    if (!changes) return;
    await tx.run("INSERT INTO security_audit_events(user_id,event_type,event_at,details) VALUES(?,?,?,?)", [user.id, "scan.started", now, "{}"]);
    await tx.run("INSERT INTO security_audit_events(user_id,event_type,event_at,details) VALUES(?,?,?,?)", [user.id, "scan.data_flow_acknowledged", now, JSON.stringify({ version: "2026-12-01" })]);
  });
  return snapshot(await claimScan(await loadScan(input.jobId, user.id)));
}

async function getScanJob(jobId: string): Promise<ScanJobSnapshot> {
  const user = await requireUser();
  const row = await loadScan(jobId, user.id);
  return snapshot(jobFromRow(row), row.lease_until);
}

async function getLatestScan() {
  const user = await requireUser();
  const row = await dbGet<StoredScanRow>(`SELECT * FROM scan_history WHERE user_id=?
    ORDER BY (phase IN ('validating','discovering','scanning','analyzing')) DESC, created_at DESC, id DESC LIMIT 1`, [user.id]);
  if (!row) return null;
  return snapshot(jobFromRow(row), row.lease_until);
}

export function clearScanJobsForUser(userId: string) {
  for (const [id, job] of scanJobs) {
    if (job.userId === userId) { job.cancelled = true; scanJobs.delete(id); }
  }
}

export function createScanJobEndpoint(data: { jobId: string; url: string; dataFlowAcknowledged: true }) { return wrap(() => createScanJob(data)); }
export function getScanJobEndpoint(jobId: string) { return wrap(() => getScanJob(jobId)); }
export function resumeScanEndpoint(jobId: string, checkpointAt: number) {
  return wrap(async () => {
    const user = await requireUser();
    const row = await loadScan(jobId, user.id);
    if (row.updated_at !== checkpointAt) return snapshot(jobFromRow(row), row.lease_until);
    return snapshot(await claimScan(row, true));
  });
}
export function latestScanEndpoint() { return wrap(() => getLatestScan()); }
export function scanHistoryEndpoint() { return wrap(async () => getUserScanHistory((await requireUser()).id)); }
export function clearScanHistoryEndpoint() { return wrap(async () => clearUserScanHistory((await requireUser()).id)); }
export function validateUrlEndpoint(url: string) {
  return wrap(async () => { const user = await requireUser(); const target = await validateTarget(url); await reserveScan(user.id); return target; });
}
export function discoverEndpoint(target: TargetInfo) {
  return wrap(async () => { const user = await requireUser(); return discoverPages(target, 15, await resolveProviderSettings(user.id)); });
}
export function scanPageEndpoint(url: string, kind: PageKind) {
  return wrap(async () => { const user = await requireUser(); return scanPage(url, kind, await resolveProviderSettings(user.id)); });
}
export function analyzeEndpoint(hostname: string, pages: { url: string; kind: string; title: string; text: string }[]) {
  return wrap(async () => { const user = await requireUser(); return analyzeSite(hostname, pages, await resolveProviderSettings(user.id)); });
}
