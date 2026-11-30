import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createScanJobFn, getScanJobFn, latestScanFn, resumeScanFn } from "@backend/lib/scan.functions";
import type { CheckResult, PageKind, ScannedPage, ScoreSummary, SiteContext, TargetInfo } from "@backend/lib/dpdp/types";
import { getUserErrorMessage } from "@frontend/lib/errors";

export type Phase = "idle" | "validating" | "discovering" | "scanning" | "analyzing" | "done" | "error";
export interface LogLine { at: number; text: string; tone: "info" | "ok" | "warn" | "err" }

export type ScanSnapshot = {
  id: string; phase: Exclude<Phase, "idle">; error: string | null; target: TargetInfo | null;
  queue: { url: string; kind: PageKind }[]; current: string | null; pages: ScannedPage[];
  ctx: SiteContext | null; checks: CheckResult[]; summary: ScoreSummary | null;
  updatedAt: number;
  log: LogLine[]; discovered: number; pagesProcessed: number; canResume: boolean; waitingForWorker: boolean;
};

export function useScan(initialSnapshot: ScanSnapshot | null, retryInitialLoad: boolean, reportId?: string) {
  const createJob = useServerFn(createScanJobFn);
  const getJob = useServerFn(getScanJobFn);
  const resumeJob = useServerFn(resumeScanFn);
  const getLatest = useServerFn(latestScanFn);
  const [snapshotId, setSnapshotId] = useState(initialSnapshot?.id);
  const checkpointAt = useRef(initialSnapshot?.updatedAt ?? 0);
  const [canResume, setCanResume] = useState(initialSnapshot?.canResume ?? false);
  const [resuming, setResuming] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState("");
  const [waitingForWorker, setWaitingForWorker] = useState(initialSnapshot?.waitingForWorker ?? false);
  const [pagesProcessed, setPagesProcessed] = useState(initialSnapshot?.pagesProcessed ?? 0);
  const [phase, setPhase] = useState<Phase>(initialSnapshot?.phase ?? "idle");
  const [error, setError] = useState<string | null>(initialSnapshot?.error ?? null);
  const [target, setTarget] = useState<TargetInfo | null>(initialSnapshot?.target ?? null);
  const [queue, setQueue] = useState<{ url: string; kind: PageKind }[]>(initialSnapshot?.queue ?? []);
  const [current, setCurrent] = useState<string | null>(initialSnapshot?.current ?? null);
  const [pages, setPages] = useState<ScannedPage[]>(initialSnapshot?.pages ?? []);
  const [ctx, setCtx] = useState<SiteContext | null>(initialSnapshot?.ctx ?? null);
  const [checks, setChecks] = useState<CheckResult[]>(initialSnapshot?.checks ?? []);
  const [summary, setSummary] = useState<ScoreSummary | null>(initialSnapshot?.summary ?? null);
  const [log, setLog] = useState<LogLine[]>(initialSnapshot?.log ?? []);
  const [discovered, setDiscovered] = useState(initialSnapshot?.discovered ?? 0);
  const pollId = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applySnapshot = useCallback((job: ScanSnapshot) => {
    setSnapshotId(job.id);
    checkpointAt.current = job.updatedAt;
    setCanResume(job.canResume);
    setPagesProcessed(job.pagesProcessed);
    setWaitingForWorker(job.waitingForWorker);
    setConnectionMessage("");
    setPhase(job.phase);
    setError(job.error);
    setTarget(job.target);
    setQueue(job.queue);
    setCurrent(job.current);
    setPages(job.pages);
    setCtx(job.ctx);
    setChecks(job.checks);
    setSummary(job.summary);
    setLog(job.log);
    setDiscovered(job.discovered);
  }, []);

  const attach = useCallback((jobId?: string, pendingUrl?: string, resumeCheckpoint?: number, onSaved?: (id: string) => void) => {
    if (timer.current) clearTimeout(timer.current);
    const requestId = ++pollId.current;
    const poll = async () => {
      try {
        const signal = AbortSignal.timeout(15_000);
        const response = jobId && pendingUrl
          ? await createJob({ data: { jobId, url: pendingUrl, dataFlowAcknowledged: true }, signal })
          : jobId && resumeCheckpoint !== undefined ? await resumeJob({ data: { jobId, checkpointAt: resumeCheckpoint }, signal })
          : jobId ? await getJob({ data: { jobId }, signal }) : await getLatest({ signal });
        if (requestId !== pollId.current) return;
        if (!response.ok) {
          if (response.retryable) throw new Error(response.error);
          setConnectionMessage("");
          setWaitingForWorker(false);
          setError(response.error);
          setPhase("error");
          setCurrent(null);
          setLog((old) => [...old, { at: Date.now(), text: response.error, tone: "err" }]);
          return;
        }
        pendingUrl = undefined;
        resumeCheckpoint = undefined;
        if (!response.data) {
          setConnectionMessage("");
          setPhase("idle");
          return;
        }
        jobId = response.data.id;
        applySnapshot(response.data);
        onSaved?.(jobId);
        onSaved = undefined;
        if (response.data.phase === "done" || response.data.phase === "error") return;
        timer.current = setTimeout(poll, 1000);
      } catch {
        if (requestId !== pollId.current) return;
        setConnectionMessage("Connection to QuickDPDP was interrupted. Keep this page open to reconnect automatically and load your saved progress.");
        timer.current = setTimeout(poll, 2500);
      }
    };
    void poll();
  }, [applySnapshot, createJob, getJob, getLatest, resumeJob]);

  const open = useCallback(async (jobId: string) => {
    try {
      const response = await getJob({ data: { jobId } });
      if (!response.ok) throw new Error(response.error);
      applySnapshot(response.data as ScanSnapshot);
      if (!["done", "error"].includes(response.data.phase)) attach(jobId);
      else window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (cause) {
      setError(getUserErrorMessage(cause, "This saved report could not be opened from Supabase."));
      setPhase("error");
    }
  }, [applySnapshot, attach, getJob]);

  useEffect(() => {
    if (initialSnapshot) {
      applySnapshot(initialSnapshot);
      if (!["done", "error"].includes(initialSnapshot.phase)) attach(initialSnapshot.id);
    } else if (retryInitialLoad) {
      setConnectionMessage("Loading saved scan progress. QuickDPDP will retry automatically if the connection drops.");
      attach(reportId);
    }
    return () => {
      pollId.current += 1;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [applySnapshot, attach, initialSnapshot, reportId, retryInitialLoad]);

  const start = useCallback(async (url: string, onSaved: (id: string) => void) => {
    const jobId = crypto.randomUUID();
    const requestId = ++pollId.current;
    if (timer.current) clearTimeout(timer.current);
    setCanResume(false); setPagesProcessed(0); setConnectionMessage(""); setWaitingForWorker(false);
    setPhase("validating"); setError(null); setTarget(null); setQueue([]); setPages([]); setCtx(null);
    setChecks([]); setSummary(null); setLog([{ at: Date.now(), text: `Validating ${url} — DNS, reachability and parked-domain check`, tone: "info" }]);
    setCurrent(null); setDiscovered(0);
    try {
      const response = await createJob({ data: { jobId, url, dataFlowAcknowledged: true }, signal: AbortSignal.timeout(15_000) });
      if (requestId !== pollId.current) return;
      if (!response.ok) {
        if (response.retryable) throw new Error(response.error);
        setError(response.error); setPhase("error");
        setLog((old) => [...old, { at: Date.now(), text: response.error, tone: "err" }]);
        return;
      }
      applySnapshot(response.data as ScanSnapshot);
      onSaved(jobId);
      if (response.data.phase !== "done" && response.data.phase !== "error") attach(jobId);
    } catch {
      if (requestId !== pollId.current) return;
      setConnectionMessage("QuickDPDP could not confirm the scan start. Reconnecting automatically.");
      attach(jobId, url, undefined, onSaved);
    }
  }, [applySnapshot, attach, createJob]);

  const resume = async () => {
    if (!snapshotId || resuming) return;
    const requestId = ++pollId.current;
    const resumeCheckpoint = checkpointAt.current;
    setResuming(true);
    try {
      const response = await resumeJob({ data: { jobId: snapshotId, checkpointAt: resumeCheckpoint }, signal: AbortSignal.timeout(15_000) });
      if (requestId !== pollId.current) return;
      if (!response.ok) {
        if (response.retryable) throw new Error(response.error);
        setError(response.error);
        return;
      }
      applySnapshot(response.data);
      if (!["done", "error"].includes(response.data.phase)) attach(snapshotId);
    } catch {
      if (requestId === pollId.current) {
        setConnectionMessage("Could not confirm the resume request. QuickDPDP will reconnect and continue the same scan.");
        attach(snapshotId, undefined, resumeCheckpoint);
      }
    } finally { setResuming(false); }
  };

  return { id: snapshotId ?? "", phase, error, target, queue, current, pages, ctx, checks, summary, log, discovered, start, open, canResume, resuming, resume, connectionMessage, pagesProcessed, waitingForWorker };
}
