import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Button } from "@frontend/components/ui/button";
import { Input } from "@frontend/components/ui/input";
import { getUserErrorMessage } from "@frontend/lib/errors";
import { currentUserFn, providerSettingsGetFn, providerSettingsSaveFn } from "@backend/lib/auth.functions";
import { defaultProviders } from "@backend/lib/providers";

export const Route = createFileRoute("/settings")({
  loader: async () => {
    const user = await currentUserFn();
    if (!user) return { user, settings: null, error: "" };
    const result = await providerSettingsGetFn();
    if (!result.ok) return { user, settings: null, error: result.error };
    return { user, settings: { ...defaultProviders, ...result.data, scraperKey: "", aiKey: "" }, error: "" };
  },
  head: () => ({ meta: [{ title: "Provider settings | ClearData" }, { name: "description", content: "Manage the providers used to scan public pages." }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const initial = Route.useLoaderData();
  const saveFn = useServerFn(providerSettingsSaveFn);
  const [providers, setProviders] = useState(initial.settings ?? defaultProviders);
  const [scraperConnected, setScraperConnected] = useState(initial.settings?.scraperConnected ?? false);
  const [aiConnected, setAiConnected] = useState(initial.settings?.aiConnected ?? false);
  const [scraperKeySource, setScraperKeySource] = useState(initial.settings?.scraperKeySource ?? null);
  const [aiKeySource, setAiKeySource] = useState(initial.settings?.aiKeySource ?? null);
  const [clearScraperKey, setClearScraperKey] = useState(false);
  const [clearAiKey, setClearAiKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(initial.error);
  const [saved, setSaved] = useState(false);
  const setProvider = (patch: Partial<typeof providers>) => setProviders((current) => ({ ...current, ...patch }));
  const save = async () => {
    if (!initial.user) return;
    setBusy(true); setSaved(false); setMessage(""); setError("");
    try {
      const result = await saveFn({ data: { ...providers, clearScraperKey, clearAiKey } });
      if (!result.ok) throw new Error(result.error);
      setProviders((current) => ({ ...current, ...result.data, scraperKey: "", aiKey: "" }));
      setScraperConnected(result.data.scraperConnected); setAiConnected(result.data.aiConnected);
      setScraperKeySource(result.data.scraperKeySource); setAiKeySource(result.data.aiKeySource);
      setClearScraperKey(false); setClearAiKey(false); setSaved(true); setMessage("Saved to your account. API keys are encrypted on the server and never returned to this page.");
    } catch (cause) { setError(getUserErrorMessage(cause, "Provider settings could not be saved.")); }
    finally { setBusy(false); }
  };

  return <main className="bg-background text-foreground">
    <header className="border-b border-border bg-card"><div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4"><Link to="/" className="flex items-center gap-2 font-display font-bold"><img src="/brand-mark.svg" alt="" className="size-8"/>ClearData</Link><nav aria-label="Main navigation" className="flex gap-4 text-sm"><Link to="/scanner">Scanner</Link><Link to="/history">History</Link><Link to="/account" className="text-primary">{initial.user ? "Profile" : "Account"}</Link><Link to="/privacy">Privacy</Link></nav></div></header>
    <section className="mx-auto max-w-3xl px-5 py-10"><p className="font-mono text-xs uppercase tracking-widest text-primary">Workspace</p><h1 className="mt-2 font-display text-3xl font-bold">Provider settings</h1><p className="mt-2 text-sm text-muted-foreground">Choose how ClearData fetches public pages and whether it sends page text for AI analysis.</p>
      {error && <p role="alert" className="mt-5 rounded-lg border border-fail/40 bg-fail/10 p-3 text-sm text-fail">{error}</p>}
      {!initial.user ? <div className="mt-6 rounded-xl border border-border bg-card p-5 text-sm">Sign in to store provider choices securely in your account. <Link to="/account" className="text-primary underline">Go to account</Link>.</div> : <section className="mt-6 space-y-5 rounded-2xl border border-border bg-card p-6 shadow-sm">
        <p className="text-sm text-muted-foreground">Saved provider choices load from your account before this page renders. Keys are encrypted at rest. Blank key fields keep existing keys; enter a new key to replace them.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm">Scraping provider<select className="mt-1 h-10 w-full rounded-md border bg-background px-2" value={providers.scraper} onChange={(event) => { const scraper = event.target.value as "crawl4ai" | "firecrawl"; setProvider({ scraper, scraperBase: scraper === "crawl4ai" ? "https://api.crawl4ai.com" : "https://api.firecrawl.dev/v2" }); }}><option value="crawl4ai">Crawl4AI Cloud</option><option value="firecrawl">Firecrawl / compatible</option></select></label>
          <label className="text-sm">Scraper API key<Input className="mt-1" type="password" autoComplete="new-password" value={providers.scraperKey} onChange={(event) => { setProvider({ scraperKey: event.target.value }); setClearScraperKey(false); }} placeholder={scraperConnected ? "Saved securely · enter to replace" : "Paste scraper API key"}/><span className="mt-1 block text-xs text-muted-foreground">{scraperConnected ? `Connected · ${scraperKeySource === "server" ? "server default" : "saved to account"}` : "Not configured"}</span></label>
          <label className="text-sm sm:col-span-2">Scraper base URL<Input className="mt-1" value={providers.scraperBase} onChange={(event) => setProvider({ scraperBase: event.target.value })}/></label>
          <label className="text-sm">AI provider<select className="mt-1 h-10 w-full rounded-md border bg-background px-2" value={providers.aiBase.includes("groq.com") ? "groq" : providers.aiBase.includes("openrouter.ai") ? "openrouter" : providers.aiBase.includes("api.openai.com") ? "openai" : "custom"} onChange={(event) => { const presets: Record<string, [string, string]> = { groq: ["https://api.groq.com/openai/v1", "openai/gpt-oss-120b"], openrouter: ["https://openrouter.ai/api/v1", "openai/gpt-4o-mini"], openai: ["https://api.openai.com/v1", "gpt-4o-mini"] }; const preset = presets[event.target.value]; if (preset) setProvider({ aiBase: preset[0], aiModel: preset[1] }); }}><option value="groq">Groq</option><option value="openrouter">OpenRouter</option><option value="openai">OpenAI</option><option value="custom">Custom OpenAI-compatible</option></select></label>
          <label className="text-sm">AI API key<Input className="mt-1" type="password" autoComplete="new-password" value={providers.aiKey} onChange={(event) => { setProvider({ aiKey: event.target.value }); setClearAiKey(false); }} placeholder={aiConnected ? "Saved securely · enter to replace" : "Paste AI API key"}/><span className="mt-1 block text-xs text-muted-foreground">{aiConnected ? `Connected · ${aiKeySource === "server" ? "server default" : "saved to account"}` : "Not configured · AI analysis stays off"}</span></label>
          <label className="text-sm">AI base URL<Input className="mt-1" value={providers.aiBase} onChange={(event) => setProvider({ aiBase: event.target.value })}/></label>
          <label className="text-sm">Model ID<Input className="mt-1" value={providers.aiModel} onChange={(event) => setProvider({ aiModel: event.target.value })}/></label>
        </div>
        {(scraperKeySource === "account" || aiKeySource === "account") && <div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={clearScraperKey} disabled={scraperKeySource !== "account"} onChange={(event) => setClearScraperKey(event.target.checked)}/>Remove saved scraper key</label><label className="flex items-center gap-2"><input type="checkbox" checked={clearAiKey} disabled={aiKeySource !== "account"} onChange={(event) => setClearAiKey(event.target.checked)}/>Remove saved AI key</label></div>}
        <Button type="button" disabled={busy} onClick={() => void save()}>{busy ? "Saving securely…" : "Save provider settings"}</Button>
        {saved && <p role="status" className="text-sm text-pass">{message}</p>}{message && !saved && <p className="text-sm text-muted-foreground">{message}</p>}
        <p className="border-t border-border pt-4 text-xs text-muted-foreground">For a scan, the target URL and pages go to the scraper you choose. Page text and URLs go to the selected AI provider only when its key is configured. See <Link to="/privacy" className="underline">the data flow and provider details</Link>.</p>
      </section>}
    </section>
  </main>;
}
