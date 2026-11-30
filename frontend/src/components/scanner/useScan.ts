import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { createScanJobFn, getScanJobFn } from "@backend/lib/scan.functions";
import type { ProviderSettings } from "@backend/lib/providers";
import type { CheckResult, PageKind, ScannedPage, ScoreSummary, SiteContext, TargetInfo } from "@backend/lib/dpdp/types";
import { getUserErrorMessage } from "@frontend/lib/errors";

export type Phase = "idle" | "validating" | "discovering" | "scanning" | "analyzing" | "done" | "error";
export interface LogLine { at: number; text: string; tone: "info" | "ok" | "warn" | "err" }

const activeJobKey = "dpdp.active-scan-job";
type ScanJob = {
  id: string; phase: Exclude<Phase, "idle">; error: string | null; target: TargetInfo | null;
  queue: { url: string; kind: PageKind }[]; current: string | null; pages: ScannedPage[];
  ctx: SiteContext | null; checks: CheckResult[]; summary: ScoreSummary | null;
  log: LogLine[]; discovered: number;
};

export function useScan() {
  const createJob = useServerFn(createScanJobFn);
  const getJob = useServerFn(getScanJobFn);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [persistenceWarning, setPersistenceWarning] = useState("");
  const [target, setTarget] = useState<TargetInfo | null>(null);
  const [queue, setQueue] = useState<{ url: string; kind: PageKind }[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [ctx, setCtx] = useState<SiteContext | null>(null);
  const [checks, setChecks] = useState<CheckResult[]>([]);
  const [summary, setSummary] = useState<ScoreSummary | null>(null);
  const [log, setLog] = useState<LogLine[]>([]);
  const [discovered, setDiscovered] = useState(0);
  const pollId = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applySnapshot = useCallback((job: ScanJob) => {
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

  const attach = useCallback((jobId: string) => {
    const requestId = ++pollId.current;
    const attachedAt = Date.now();
    let transientFailures = 0;
    const poll = async () => {
      try {
        const response = await getJob({ data: { jobId } });
        if (requestId !== pollId.current) return;
        if (!response.ok) {
          if (response.error.includes("no longer available") && Date.now() - attachedAt < 15_000) {
            setPhase((current) => current === "idle" ? "validating" : current);
            setError("Reconnecting to the scan session…");
            timer.current = setTimeout(poll, 1000);
            return;
          }
          setError(response.error);
          setPhase("error");
          setCurrent(null);
          setLog((old) => [...old, { at: Date.now(), text: response.error, tone: "err" }]);
          try { if (localStorage.getItem(activeJobKey) === jobId) localStorage.removeItem(activeJobKey); } catch { /* the visible error is already set */ }
          return;
        }
        transientFailures = 0;
        applySnapshot(response.data as ScanJob);
        if (response.data.phase === "done" || response.data.phase === "error") return;
        timer.current = setTimeout(poll, 1000);
      } catch (cause) {
        if (requestId !== pollId.current) return;
        transientFailures += 1;
        setError(getUserErrorMessage(cause, "The scan is still running, but its progress could not be refreshed. Checking again shortly."));
        if (transientFailures === 1) setLog((old) => [...old, { at: Date.now(), text: "Lost the connection while checking scan progress; retrying automatically.", tone: "warn" }]);
        timer.current = setTimeout(poll, 2500);
      }
    };
    void poll();
  }, [applySnapshot, getJob]);

  useEffect(() => {
    let jobId: string | null = null;
    try { jobId = localStorage.getItem(activeJobKey); }
    catch { setPersistenceWarning("This browser blocked scan-session storage. A scan can keep running while this tab stays open, but refresh recovery may not work."); }
    if (jobId) {
      setPhase("validating");
      setLog([{ at: Date.now(), text: "Reconnecting to your scan…", tone: "info" }]);
      attach(jobId);
    }
    return () => {
      pollId.current += 1;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [attach]);

  const start = useCallback(async (url: string, providers: ProviderSettings) => {
    const jobId = crypto.randomUUID();
    setPhase("validating"); setError(null); setTarget(null); setQueue([]); setPages([]); setCtx(null);
    setChecks([]); setSummary(null); setLog([{ at: Date.now(), text: `Validating ${url} — DNS, reachability and parked-domain check`, tone: "info" }]);
    setCurrent(null); setDiscovered(0); setPersistenceWarning("");
    try { localStorage.setItem(activeJobKey, jobId); }
    catch { setPersistenceWarning("This browser blocked scan-session storage. The scan will continue if you navigate within this tab, but a refresh may not reconnect to it."); }

    try {
      const response = await createJob({ data: { jobId, url, providers } });
      if (!response.ok) {
        setError(response.error); setPhase("error");
        setLog((old) => [...old, { at: Date.now(), text: response.error, tone: "err" }]);
        try { if (localStorage.getItem(activeJobKey) === jobId) localStorage.removeItem(activeJobKey); } catch { /* ignore unavailable storage */ }
        return;
      }
      applySnapshot(response.data as ScanJob);
      if (response.data.phase !== "done" && response.data.phase !== "error") attach(jobId);
    } catch (cause) {
      setError(getUserErrorMessage(cause, "Could not start the scan. Check that the ClearData server is running and try again."));
      setPhase("error");
      setLog((old) => [...old, { at: Date.now(), text: "Could not confirm that the server started the scan. Reconnecting to check its status…", tone: "warn" }]);
      attach(jobId);
    }
  }, [applySnapshot, attach, createJob]);

  return { phase, error, persistenceWarning, target, queue, current, pages, ctx, checks, summary, log, discovered, start };
}
