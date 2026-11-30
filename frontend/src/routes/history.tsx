import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@frontend/components/ui/button";
import { currentUserFn } from "@backend/lib/auth.functions";
import { clearScanHistoryFn, scanHistoryFn } from "@backend/lib/scan.functions";

export const Route = createFileRoute("/history")({
  loader: async () => {
    const user = await currentUserFn();
    const history = user ? await scanHistoryFn() : null;
    return { user, history };
  },
  head: () => ({ meta: [{ title: "Scan history | ClearData" }, { name: "description", content: "Review and manage saved website scan reports." }] }),
  component: HistoryPage,
});

function HistoryPage() {
  const { user, history } = Route.useLoaderData();
  const router = useRouter();
  const clearHistory = useServerFn(clearScanHistoryFn);
  const [items, setItems] = useState(history?.ok ? history.data : []);
  const [error, setError] = useState(history && !history.ok ? history.error : "");
  const [busy, setBusy] = useState(false);

  const clear = async () => {
    if (!window.confirm("Permanently delete all saved scan reports? Monthly usage records remain for plan limits.")) return;
    setBusy(true); setError("");
    try {
      const result = await clearHistory();
      if (!result.ok) throw new Error(result.error);
      setItems([]);
      await router.invalidate();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Scan history could not be cleared."); }
    finally { setBusy(false); }
  };

  return <main className="bg-background text-foreground">
    <header className="border-b border-border bg-card"><div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4"><Link to="/" className="flex items-center gap-2 font-display font-bold"><img src="/brand-mark.svg" alt="" className="size-8"/>ClearData</Link><nav aria-label="Main navigation" className="flex gap-4 text-sm"><Link to="/scanner">Scanner</Link><Link to="/settings">Settings</Link><Link to="/account" className="text-primary">{user ? "Profile" : "Account"}</Link><Link to="/privacy">Privacy</Link></nav></div></header>
      <section className="mx-auto max-w-6xl px-5 py-10">
      <p className="font-mono text-xs uppercase tracking-widest text-primary">Workspace</p><h1 className="mt-2 font-display text-3xl font-bold">Scan history</h1><p className="mt-2 text-sm text-muted-foreground">Saved reports belong to your account, can be reopened after refresh or sign-in, and are automatically deleted after 365 days. <Link to="/reports" className="text-primary underline">Detailed report exports</Link>.</p>
      {!user ? <div className="mt-6 rounded-xl border border-border bg-card p-5 text-sm">Sign in to view saved reports. <Link to="/account" className="text-primary underline">Go to your account</Link>.</div> : <section className="mt-6 rounded-2xl border border-border bg-card p-5">
        {error && <p role="alert" className="mb-4 rounded-lg border border-fail/40 bg-fail/10 p-3 text-sm text-fail">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Your saved scans ({items.length})</h2><Button variant="outline" size="sm" disabled={busy || !items.length} onClick={() => void clear()}><Trash2 className="size-4"/>Clear scan history</Button></div>
        {items.length ? <ul className="mt-4 divide-y divide-border">{items.map((scan) => <li key={scan.id} className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm"><div className="min-w-0"><p className="break-all font-medium">{scan.url}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(scan.at).toLocaleString()} · {scan.phase}</p></div><div className="flex items-center gap-3">{scan.score != null && <span className="font-mono">{scan.score}/100 · {scan.grade ?? "Evidence score"}</span>}{!scan.id.startsWith("legacy-") && <Link to="/scanner" search={{ report: scan.id }} className="text-primary underline">Open report</Link>}</div></li>)}</ul> : <p className="mt-5 text-sm text-muted-foreground">No saved scans yet. <Link to="/scanner" className="text-primary underline">Run your first scan</Link>.</p>}
        <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">Clearing reports does not erase the monthly scan-use records used to enforce plan limits. Account deletion removes account-linked records.</p>
      </section>}
    </section>
  </main>;
}
