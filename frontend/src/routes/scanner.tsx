import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { AlertTriangle, CheckCircle2, Circle, Loader2, ScanSearch, ShieldCheck } from "lucide-react";
import { Button } from "@frontend/components/ui/button";
import { Input } from "@frontend/components/ui/input";
import { currentUserFn } from "@backend/lib/auth.functions";
import { getScanJobFn, latestScanFn } from "@backend/lib/scan.functions";
import { useScan, type Phase } from "@frontend/components/scanner/useScan";
import { LivePreview } from "@frontend/components/scanner/LivePreview";
import { Report } from "@frontend/components/scanner/Report";

export const Route = createFileRoute("/scanner")({
  validateSearch: z.object({ report: z.string().optional() }),
  loaderDeps: ({ search }) => ({ report: search.report ?? "" }),
  loader: async ({ deps }) => {
    const user = await currentUserFn();
    if (!user) return { user, initialScan: null, loadError: null, retryInitialLoad: false };
    try {
      const response = deps.report ? await getScanJobFn({ data: { jobId: deps.report } }) : await latestScanFn();
      return {
        user,
        initialScan: response.ok ? response.data : null,
        loadError: !response.ok && !response.retryable ? response.error : null,
        retryInitialLoad: !response.ok && !!response.retryable,
      };
    } catch {
      return { user, initialScan: null, loadError: null, retryInitialLoad: true };
    }
  },
  head: () => ({ meta: [
    { title: "Scanner | ClearData" },
    { name: "description", content: "Review public website evidence against DPDP criteria." },
  ] }),
  component: ScannerPage,
});

const STEPS: { key: Phase; label: string }[] = [
  { key: "validating", label: "Validate URL" },
  { key: "discovering", label: "Discover pages" },
  { key: "scanning", label: "Scan pages" },
  { key: "analyzing", label: "Evaluate evidence" },
  { key: "done", label: "Report" },
];

function ScannerPage() {
  const { user, initialScan, loadError, retryInitialLoad } = Route.useLoaderData();
  const { report } = Route.useSearch();
  const navigate = Route.useNavigate();
  const s = useScan(initialScan, retryInitialLoad, report);
  const [url, setUrl] = useState("");
  const [dataNoticeAccepted, setDataNoticeAccepted] = useState(false);
  const [urlTouched, setUrlTouched] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const busy = s.resuming || !!s.connectionMessage || ["validating", "discovering", "scanning", "analyzing"].includes(s.phase);
  const idx = STEPS.findIndex((step) => step.key === s.phase);
  const urlError = getUrlError(url);
  const showUrlError = (urlTouched || submitAttempted || dataNoticeAccepted) && !!urlError;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitAttempted(true);
    if (urlError || busy || !dataNoticeAccepted || !user) return;
    void s.start(url.trim(), (id) => {
      void navigate({ search: { report: id }, replace: true, resetScroll: false }).catch(() => {
        // The scanner can keep polling by ID even if the address update fails.
      });
    });
  };

  return <div className="bg-background text-foreground">
    <header className="border-b border-border"><div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-4">
      <Link to="/" className="flex items-center gap-2 font-display text-lg font-bold"><img src="/brand-mark.svg" alt="" className="size-8"/>Clear<span className="text-primary">Data</span></Link>
      <nav aria-label="Main navigation" className="ml-auto flex items-center gap-4 text-sm">
        <Link to="/scanner" className="font-medium text-primary">Scanner</Link><Link to="/history" className="hover:text-primary">History</Link><Link to="/settings" className="hover:text-primary">Settings</Link>
        <Link to="/account" className="flex items-center gap-2 font-medium text-primary hover:underline">{user && <span className="grid size-7 place-items-center rounded-full bg-primary/10 font-semibold uppercase">{user.displayName.trim().charAt(0) || "P"}</span>}{user ? "Profile" : "Account"}</Link>
        <Link to="/privacy" className="hover:text-primary">Privacy</Link><Link to="/pricing" className="hover:text-primary">Pricing</Link>
      </nav>
    </div></header>

    <main className="mx-auto max-w-7xl px-4 py-10">
      <section className="mx-auto max-w-3xl text-center">
        <p className="font-mono text-xs uppercase tracking-[0.25em] text-primary">Website evidence scanner</p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight sm:text-5xl">Review public privacy evidence</h1>
        <p className="mt-4 text-muted-foreground">The scanner checks public pages and shows the evidence it found. It does not certify legal compliance.</p>
        {!user && <p className="mt-3 text-sm text-muted-foreground"><Link to="/account" className="font-medium text-primary underline">Sign in or create an account</Link> to run and save scans.</p>}
        <div className="mt-6 rounded-lg border border-border bg-card p-4 text-left text-sm">
          <p className="font-semibold">Before you scan</p>
          <p className="mt-1 text-muted-foreground">The submitted URL goes to your selected scraper. Discovered page text and URLs go to the selected AI provider when AI analysis is enabled. Scan records are saved to your account. Providers apply their own terms and retention. Only scan public pages; do not scan authenticated, private, or sensitive content. See the <Link to="/privacy" className="font-medium text-primary underline">Privacy notice</Link> and <Link to="/settings" className="font-medium text-primary underline">provider settings</Link>.</p>
          <label className="mt-3 flex items-start gap-2"><input id="scan-data-acknowledgement" type="checkbox" checked={dataNoticeAccepted} onChange={(event) => setDataNoticeAccepted(event.target.checked)} aria-describedby="scan-ack-guidance" className="mt-1"/><span>I understand where the scan URL and page content are sent and want this scan to proceed. This does not represent consent on behalf of the website being scanned.</span></label>
          {!dataNoticeAccepted && <p id="scan-ack-guidance" role="status" aria-live="polite" className="mt-3 rounded-lg border border-info/30 bg-info/5 px-3 py-2 text-sm text-info">To continue, tick this box first. It confirms you understand that the URL goes to the scraper and discovered page text may go to your AI provider. The scan button stays unavailable until you acknowledge this.</p>}
        </div>
        <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <div className="min-w-0 flex-1">
            <Input value={url} onChange={(event) => { setUrl(event.target.value); setUrlTouched(true); }} onBlur={() => setUrlTouched(true)} placeholder="Enter a public website URL" aria-label="Website URL" aria-invalid={showUrlError} aria-describedby={showUrlError ? "scan-url-error" : undefined} className="h-12 bg-card font-mono text-base" disabled={busy}/>
            {showUrlError && <p id="scan-url-error" role="alert" className="mt-2 text-left text-sm text-fail">{urlError}</p>}
            {!user && <p className="mt-2 text-left text-sm text-muted-foreground">Sign in first so this scan and its report can be saved to your account. <Link to="/account" className="font-medium text-primary underline">Sign in or create an account</Link>.</p>}
            {submitAttempted && !dataNoticeAccepted && <p role="alert" className="mt-2 text-left text-sm text-fail">The scan has not started. Tick the acknowledgement checkbox above to confirm you understand the data flow.</p>}
            {submitAttempted && !user && <p role="alert" className="mt-2 text-left text-sm text-fail">Sign in first so this scan can be saved to your account. <Link to="/account" className="font-medium underline">Open account</Link>.</p>}
          </div>
          <Button type="submit" size="lg" title={!user ? "Sign in to save a scan" : urlError ? urlError : !dataNoticeAccepted ? "Tick the data-flow acknowledgement first" : undefined} aria-describedby={!dataNoticeAccepted ? "scan-ack-guidance" : undefined} className="h-12 px-6" disabled={busy}>{busy ? <Loader2 className="animate-spin"/> : <ScanSearch/>}{busy ? "Scanning…" : "Scan website"}</Button>
        </form>
        {loadError && s.phase === "idle" && <p role="alert" className="mt-4 text-sm text-fail">{loadError} Reload the scanner or open the scan again from history.</p>}
        {s.connectionMessage && <p role="status" className="mt-4 rounded-lg border border-warn/40 bg-warn/10 p-3 text-left text-sm">{s.connectionMessage}</p>}
        {s.waitingForWorker && !s.connectionMessage && (
          <p role="status" className="mt-4 rounded-lg border border-info/30 bg-info/5 p-3 text-left text-sm">
            Waiting for the scan to continue from saved progress. {s.pagesProcessed} of {s.queue.length} selected pages processed.
          </p>
        )}
        {s.phase === "error" && s.error && (
          <div className="mt-4 rounded-lg border border-fail/40 bg-fail/10 p-3 text-left text-sm">
            <p role="alert" className="flex items-start gap-2"><AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-fail"/><span>{s.error}</span></p>
            {s.canResume && <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button type="button" size="sm" disabled={s.resuming} onClick={() => void s.resume()}>{s.resuming ? "Resuming…" : "Resume scan"}</Button>
              <span>Continue this scan from saved progress.</span>
            </div>}
          </div>
        )}
      </section>

      {s.phase !== "idle" && !(s.phase === "error" && !s.target) && <section className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <LivePreview pages={s.pages} current={s.current} scanning={busy}/>
        <div className="flex flex-col gap-4">
          <ol className="rounded-xl border border-border bg-card p-4">{STEPS.map((step, index) => {
            const done = s.phase === "done" || index < idx;
            const active = index === idx && busy;
            return <li key={step.key} className="flex items-center gap-2 py-1 text-sm">{done ? <CheckCircle2 className="size-4 text-pass"/> : active ? <Loader2 className="size-4 animate-spin text-primary"/> : <Circle className="size-4 text-muted-foreground"/>}<span className={active ? "font-semibold" : done ? "" : "text-muted-foreground"}>{step.label}</span>{step.key === "scanning" && s.queue.length > 0 && <span className="ml-auto font-mono text-xs text-muted-foreground">{s.pagesProcessed}/{s.queue.length}</span>}</li>;
          })}</ol>
          <div className="h-[380px] overflow-auto rounded-xl border border-border bg-terminal p-3 font-mono text-xs text-terminal-foreground">{s.log.map((line, index) => <div key={index} className={line.tone === "ok" ? "text-pass" : line.tone === "warn" ? "text-warn" : line.tone === "err" ? "text-fail" : ""}><span className="opacity-50">{new Date(line.at).toLocaleTimeString()} </span>{line.text}</div>)}{busy && <div className="animate-pulse">▌</div>}</div>
        </div>
      </section>}

      {s.phase === "done" && s.summary && s.target && <div className="mt-10 space-y-10">
        <Report target={s.target} summary={s.summary} checks={s.checks} ctx={s.ctx} pagesScanned={s.pages.filter((page) => !page.error).length} discovered={s.discovered}/>
        <div className="flex flex-wrap justify-end gap-4 text-right"><Link to="/reports" search={{ scan: s.id }} className="text-sm font-medium text-primary underline">Create detailed report</Link><Link to="/history" className="text-sm font-medium text-primary underline">Open scan history</Link></div>
      </div>}
    </main>
  </div>;
}

function getUrlError(value: string) {
  const input = value.trim();
  if (!input) return "Enter a public website URL, for example https://example.org.";
  try {
    const parsed = new URL(input);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "Use a website address that starts with http:// or https://.";
    if (!parsed.hostname.includes(".") || parsed.hostname.startsWith(".") || parsed.hostname.endsWith(".")) return "Enter a complete public domain, such as https://example.org.";
    return "";
  } catch {
    return "That address is incomplete or malformed. Include https:// and a domain, such as https://example.org.";
  }
}
