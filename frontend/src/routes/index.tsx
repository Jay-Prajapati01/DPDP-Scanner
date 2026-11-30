import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Circle, Loader2, ScanSearch, ShieldCheck } from "lucide-react";
import { Button } from "@frontend/components/ui/button";
import { Input } from "@frontend/components/ui/input";
import { getUserErrorMessage } from "@frontend/lib/errors";
import { defaultProviders } from "@backend/lib/providers";
import { currentUserFn } from "@backend/lib/auth.functions";
import { useScan, type Phase } from "@frontend/components/scanner/useScan";
import { LivePreview } from "@frontend/components/scanner/LivePreview";
import { Report } from "@frontend/components/scanner/Report";
import { Checklist } from "@frontend/components/scanner/Checklist";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ClearData | Website privacy assessment" },
      { name: "description", content: "Scan any website live for DPDP Act 2023 and DPDP Rules 2025 compliance, with evidence for every check." },
      { property: "og:title", content: "ClearData | Website privacy assessment" },
      { property: "og:description", content: "Assess public website privacy signals against India’s DPDP Act." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const STEPS: { key: Phase; label: string }[] = [
  { key: "validating", label: "Validate URL" },
  { key: "discovering", label: "Discover pages" },
  { key: "scanning", label: "Scan pages" },
  { key: "analyzing", label: "Evaluate DPDP criteria" },
  { key: "done", label: "Report" },
];

function Index() {
  const s = useScan();
  const getCurrentUser = useServerFn(currentUserFn);
  const [url, setUrl] = useState("");
  const [providers, setProviders] = useState(defaultProviders);
  const [saved, setSaved] = useState(false);
  const [dataNoticeAccepted, setDataNoticeAccepted] = useState(false);
  const [history, setHistory] = useState<{url:string;score:number;grade:string;at:string}[]>([]);
  const [isSignedIn,setIsSignedIn]=useState(false),[accountReady,setAccountReady]=useState(false);
  const [accountError,setAccountError]=useState("");
  const [storageError,setStorageError]=useState("");
  useEffect(() => { try { const p=localStorage.getItem("dpdp.providers"); if(p) setProviders({...defaultProviders,...JSON.parse(p), scraperKey:"", aiKey:""}); const h=localStorage.getItem("dpdp.history"); if(h) { const cutoff=Date.now()-30*24*60*60*1000; const valid=(JSON.parse(h) as typeof history).filter(x=>Date.parse(x.at)>cutoff); setHistory(valid); localStorage.setItem("dpdp.history",JSON.stringify(valid)); } } catch { setStorageError("Saved settings or scan history could not be read. Browser storage may be blocked or the saved data may be damaged; clear this device's ClearData data and reload."); } void getCurrentUser().then(user=>setIsSignedIn(!!user)).catch(error=>{setIsSignedIn(false);setAccountError(getUserErrorMessage(error,"Could not check your sign-in. Make sure the ClearData server is running, then refresh."));}).finally(()=>setAccountReady(true)); }, [getCurrentUser]);
  useEffect(() => { if(s.phase === "done" && s.target && s.summary) { setHistory(old => { const item={url:s.target!.finalUrl,score:s.summary!.score,grade:s.summary!.grade,at:new Date().toISOString()}; const cutoff=Date.now()-30*24*60*60*1000; const next=[item,...old.filter(x=>x.url!==item.url && Date.parse(x.at)>cutoff)].slice(0,50); try{localStorage.setItem("dpdp.history",JSON.stringify(next));}catch{setStorageError("This scan finished, but browser storage blocked saving it to history.");} return next; }); } }, [s.phase]);
  const setProvider = (patch: Partial<typeof providers>) => setProviders((p) => ({ ...p, ...patch }));
  const busy = ["validating", "discovering", "scanning", "analyzing"].includes(s.phase);
  const idx = STEPS.findIndex((x) => x.key === s.phase);
  const submit = (e: FormEvent) => { e.preventDefault(); if (url.trim() && !busy && dataNoticeAccepted && isSignedIn) void s.start(url.trim(), providers); };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-4">
          <img src="/brand-mark.svg" alt="" className="size-8" />
          <span className="font-display text-lg font-bold">Clear<span className="text-primary">Data</span></span>
          <div className="ml-auto flex items-center gap-4"><Link to="/account" className="text-sm font-medium text-primary hover:underline">Account</Link><Link to="/privacy" className="text-sm font-medium text-primary hover:underline">Privacy</Link><Link to="/pricing" className="text-sm font-medium text-primary hover:underline">Pricing</Link><span className="hidden font-mono text-xs text-muted-foreground sm:block">DPDP Act 2023 · DPDP Rules 2025</span></div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-10">
        <section className="mx-auto max-w-3xl text-center">
          <p className="font-mono text-xs uppercase tracking-[0.25em] text-primary">Live compliance scanner</p>
          <h1 className="mt-3 font-display text-4xl font-bold leading-tight sm:text-5xl">Review your website privacy practices</h1>
          <p className="mt-4 text-muted-foreground">Enter a URL to discover pages and evaluate available evidence against DPDP criteria. Browser-only checks need separate review.</p>
          <p className="mt-3 text-sm text-muted-foreground">Sign in to run scans. Free accounts include 3 scans per month. <Link to="/account" className="font-medium text-primary underline">Create an account or sign in</Link>.</p>
          <details className="mt-6 rounded-lg border border-border bg-card p-4 text-left text-sm">
            <summary className="cursor-pointer font-semibold">Provider settings</summary>
            <p className="mt-2 text-muted-foreground">API keys are used for this session only and are never saved. Provider names and model settings are saved on this device.</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label>Scraping provider<select className="mt-1 h-10 w-full rounded-md border bg-background px-2" value={providers.scraper} onChange={(e) => { const scraper = e.target.value as "crawl4ai" | "firecrawl"; setProvider({ scraper, scraperBase: scraper === "crawl4ai" ? "https://api.crawl4ai.com" : "https://api.firecrawl.dev/v2" }); }}><option value="crawl4ai">Crawl4AI Cloud</option><option value="firecrawl">Firecrawl / compatible</option></select></label>
              <label>Scraper API key<Input className="mt-1" type="password" autoComplete="off" value={providers.scraperKey} onChange={(e) => setProvider({scraperKey: e.target.value})} placeholder="Server default" /></label>
              <label className="sm:col-span-2">Scraper base URL<Input className="mt-1" value={providers.scraperBase} onChange={(e) => setProvider({scraperBase: e.target.value})} /></label>
              <label>AI provider<select className="mt-1 h-10 w-full rounded-md border bg-background px-2" onChange={(e) => { const presets: Record<string, [string, string]> = { groq: ["https://api.groq.com/openai/v1", "openai/gpt-oss-120b"], openrouter: ["https://openrouter.ai/api/v1", "openai/gpt-4o-mini"], openai: ["https://api.openai.com/v1", "gpt-4o-mini"] }; const preset = presets[e.target.value]; if (preset) setProvider({aiBase: preset[0], aiModel: preset[1]}); }}><option value="groq">Groq</option><option value="openrouter">OpenRouter</option><option value="openai">OpenAI</option><option value="custom">Custom OpenAI-compatible</option></select></label>
              <label>AI API key<Input className="mt-1" type="password" autoComplete="off" value={providers.aiKey} onChange={(e) => setProvider({aiKey: e.target.value})} placeholder="Server default" /></label>
              <label>AI base URL<Input className="mt-1" value={providers.aiBase} onChange={(e) => setProvider({aiBase: e.target.value})} /></label>
              <label>Model ID<Input className="mt-1" value={providers.aiModel} onChange={(e) => setProvider({aiModel: e.target.value})} /></label>
            </div>
            <Button type="button" className="mt-4" onClick={() => { try { localStorage.setItem("dpdp.providers", JSON.stringify({...providers,scraperKey:"",aiKey:""})); setSaved(true); setStorageError(""); } catch { setSaved(false); setStorageError("Provider settings could not be saved. Your browser may block local storage; the settings will be lost when you leave this tab."); } }}>Save provider settings</Button>{saved && <span className="ml-3 text-xs text-pass">Settings saved on this device</span>}
          </details>
          {storageError&&<p role="alert" className="mt-3 rounded-lg border border-warn/40 bg-warn/10 p-3 text-left text-sm">{storageError}</p>}
          <div className="mt-6 rounded-lg border border-border bg-card p-4 text-left text-sm">
            <p className="font-semibold">Before you scan</p>
            <p className="mt-1 text-muted-foreground">This app checks the URL, sends it to your chosen scraper (Firecrawl or Crawl4AI), and sends discovered page text and URLs to your chosen AI provider when AI analysis is enabled. Providers apply their own terms and retention. Temporary scan content stays in server memory while it runs and up to 24 hours after completion so refresh or navigation does not stop the scan; it is not saved to the database. Provider keys are never saved to browser storage. Avoid private, authenticated, or sensitive pages. Read the <Link to="/privacy" className="font-medium text-primary underline">Privacy notice</Link>.</p>
            <label className="mt-3 flex items-start gap-2"><input type="checkbox" checked={dataNoticeAccepted} onChange={e=>setDataNoticeAccepted(e.target.checked)} className="mt-1"/><span>I have read the provider data flow and want this scan to proceed. This acknowledgement does not replace any legal consent or notice required from a website operator.</span></label>
          </div>
          <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Enter your business website" aria-label="Website URL"
              className="h-12 bg-card font-mono text-base" disabled={busy} />
            <Button type="submit" size="lg" className="h-12 px-6" disabled={busy || !url.trim() || !dataNoticeAccepted || !accountReady || !isSignedIn}>
              {busy ? <Loader2 className="animate-spin" /> : <ScanSearch />} {busy ? "Scanning…" : !accountReady?"Checking account…":!isSignedIn?"Sign in to scan":"Scan website"}
            </Button>
          </form>
          {accountError&&<p role="alert" className="mt-3 rounded-lg border border-fail/40 bg-fail/10 p-3 text-left text-sm text-fail">{accountError}</p>}
          {accountReady&&!accountError&&!isSignedIn&&<p className="mt-3 text-sm text-muted-foreground">Create a ClearData account or log in before scanning. <Link to="/account" className="font-medium text-primary underline">Go to account</Link></p>}
          {s.persistenceWarning&&<p role="alert" className="mt-3 rounded-lg border border-warn/40 bg-warn/10 p-3 text-left text-sm">{s.persistenceWarning}</p>}
          {s.phase === "error" && s.error && (
            <div role="alert" className="mt-4 flex items-start gap-2 rounded-lg border border-fail/40 bg-fail/10 p-3 text-left text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-fail" /><span>{s.error}</span>
            </div>
          )}
        </section>

        {s.phase !== "idle" && !(s.phase === "error" && !s.target) && (
          <section className="mt-10 grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <LivePreview pages={s.pages} current={s.current} scanning={busy} />
            <div className="flex flex-col gap-4">
              <ol className="rounded-xl border border-border bg-card p-4">
                {STEPS.map((st, i) => {
                  const done = s.phase === "done" || i < idx;
                  const active = i === idx && busy;
                  return (
                    <li key={st.key} className="flex items-center gap-2 py-1 text-sm">
                      {done ? <CheckCircle2 className="size-4 text-pass" /> : active ? <Loader2 className="size-4 animate-spin text-primary" /> : <Circle className="size-4 text-muted-foreground" />}
                      <span className={active ? "font-semibold" : done ? "" : "text-muted-foreground"}>{st.label}</span>
                      {st.key === "scanning" && s.queue.length > 0 && <span className="ml-auto font-mono text-xs text-muted-foreground">{s.pages.length}/{s.queue.length}</span>}
                    </li>
                  );
                })}
              </ol>
              <div className="h-[380px] overflow-auto rounded-xl border border-border bg-terminal p-3 font-mono text-xs text-terminal-foreground">
                {s.log.map((l, i) => (
                  <div key={i} className={l.tone === "ok" ? "text-pass" : l.tone === "warn" ? "text-warn" : l.tone === "err" ? "text-fail" : ""}>
                    <span className="opacity-50">{new Date(l.at).toLocaleTimeString()} </span>{l.text}
                  </div>
                ))}
                {busy && <div className="animate-pulse">▌</div>}
              </div>
            </div>
          </section>
        )}

        <section className="mt-8 rounded-xl border border-border bg-card p-5">
          <h2 className="font-display text-lg font-semibold">Scan history</h2>
          {history.length ? <ul className="mt-3 divide-y divide-border">{history.map((h,i)=><li key={`${h.at}-${i}`} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span className="break-all">{h.url}</span><span>{h.score}/100 · {h.grade} · {new Date(h.at).toLocaleString()}</span></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">Completed scans on this device will appear here.</p>}
          <div className="mt-3 flex flex-wrap items-center gap-3"><Button variant="outline" size="sm" onClick={()=>{try{localStorage.removeItem("dpdp.history");localStorage.removeItem("dpdp.providers");setStorageError("");}catch{setStorageError("Could not clear this browser's ClearData data. Check browser storage permissions and try again.");}setHistory([]);setProviders(defaultProviders);setSaved(false);}}>Clear all ClearData data on this device</Button><span className="text-xs text-muted-foreground">Removes local history, saved provider choices, and keys currently held in this tab.</span></div>
        </section>

        {s.phase === "done" && s.summary && s.target && (
          <div className="mt-10">
            <Report target={s.target} summary={s.summary} checks={s.checks} ctx={s.ctx} pagesScanned={s.pages.filter((p) => !p.error).length} discovered={s.discovered} />
            {s.ctx?.checklist?.length ? <Checklist items={s.ctx.checklist} hostname={s.target.hostname} /> : null}
          </div>
        )}
      </main>
      <footer className="border-t border-border px-4 py-5 text-center text-xs text-muted-foreground"><Link to="/privacy" className="underline">Privacy notice and requests</Link><span className="mx-2">·</span><span>Automated website review; not legal advice or a compliance certification.</span></footer>
    </div>
  );
}
