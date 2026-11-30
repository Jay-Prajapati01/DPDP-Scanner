import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Download, FileDown, Loader2, Search } from "lucide-react";
import { Button } from "@frontend/components/ui/button";
import { Input } from "@frontend/components/ui/input";
import { currentUserFn } from "@backend/lib/auth.functions";
import { scanReportHistoryFn, downloadScanReportFn } from "@backend/lib/report.functions";
import type { ReportFormat } from "@backend/lib/report.service.server";

export const Route = createFileRoute("/saved-reports")({
  loader: async () => {
    const user = await currentUserFn();
    if (!user) return { user, reports: null };
    return { user, reports: await scanReportHistoryFn() };
  },
  head: () => ({ meta: [{ title: "Saved reports | QuickDPDP" }, { name: "description", content: "Browse and download your saved QuickDPDP scan report exports." }] }),
  component: SavedReportsPage,
});

type SavedReport = { id: string; scan_id: string; format: ReportFormat; filename: string; score: number | null; grade: string | null; status_counts: Record<string, number>; created_at: number };

function SavedReportsPage() {
  const { user, reports } = Route.useLoaderData();
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState("all");
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const downloadReport = useServerFn(downloadScanReportFn);
  const allReports = reports?.ok ? reports.data as SavedReport[] : [];
  const filtered = useMemo(() => allReports.filter((report) => {
    const matchesFormat = format === "all" || report.format === format;
    const matchesQuery = !query.trim() || `${report.filename} ${report.scan_id}`.toLowerCase().includes(query.trim().toLowerCase());
    return matchesFormat && matchesQuery;
  }), [allReports, format, query]);

  const download = async (reportId: string) => {
    setBusyId(reportId); setError("");
    try {
      const result = await downloadReport({ data: { reportId } });
      if (!result.ok) throw new Error(result.error);
      const raw = atob(result.data.base64);
      const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: result.data.mimeType }));
      const anchor = document.createElement("a"); anchor.href = blobUrl; anchor.download = result.data.filename; anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "This saved report could not be downloaded."); }
    finally { setBusyId(""); }
  };

  return <main className="min-h-screen bg-background text-foreground">
    <header className="border-b border-border bg-card"><div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4"><Link to="/" className="flex items-center gap-2 font-display font-bold"><img src="/brand-mark.svg" alt="" className="size-8"/>QuickDPDP</Link><nav aria-label="Main navigation" className="flex gap-4 text-sm"><Link to="/scanner">Scanner</Link><Link to="/reports">Create report</Link><Link to="/history">Scan history</Link><Link to="/account" className="text-primary">Profile</Link></nav></div></header>
    <section className="mx-auto max-w-6xl space-y-6 px-5 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="font-mono text-xs uppercase tracking-widest text-primary">Your report library</p><h1 className="mt-2 font-display text-3xl font-bold">Saved reports</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Every report export you generated is saved in Supabase. Search the full saved history, filter by format, and download it again.</p></div>{user && <Button asChild><Link to="/reports">Create a report</Link></Button>}</div>
      {!user ? <section className="rounded-2xl border border-border bg-card p-6">Sign in to view reports saved to your account. <Link to="/account" className="font-medium text-primary underline">Open account</Link>.</section>
        : reports && !reports.ok ? <p role="alert" className="rounded-xl border border-fail/40 bg-fail/10 p-4 text-sm text-fail">{reports.error}</p>
        : <>
          <section className="rounded-2xl border border-border bg-card p-5">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]"><label className="relative block text-sm font-medium"><span className="sr-only">Search saved reports</span><Search className="absolute left-3 top-9 size-4 text-muted-foreground"/><Input className="mt-2 pl-9" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search file name or scan ID"/></label><label className="text-sm font-medium">Format<select className="mt-2 h-10 w-full rounded-md border border-input bg-background px-3" value={format} onChange={(event) => setFormat(event.target.value)}><option value="all">All formats</option><option value="pdf">PDF</option><option value="md">Markdown</option><option value="txt">Text</option><option value="docx">Word</option></select></label></div>
            <p className="mt-3 text-xs text-muted-foreground">Showing {filtered.length} of {allReports.length} saved report{allReports.length === 1 ? "" : "s"}. Exports are retained with their scan history for up to 365 days.</p>
          </section>
          {error && <p role="alert" className="rounded-lg border border-fail/40 bg-fail/10 p-3 text-sm text-fail">{error}</p>}
          {filtered.length ? <section className="overflow-hidden rounded-2xl border border-border bg-card"><ul className="divide-y divide-border">{filtered.map((report) => <li key={report.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><h2 className="break-all font-semibold">{report.filename}</h2><p className="mt-1 text-sm text-muted-foreground">{report.format.toUpperCase()} · {new Date(report.created_at).toLocaleString()}</p><p className="mt-1 break-all font-mono text-xs text-muted-foreground">Scan: {report.scan_id}</p><div className="mt-2 flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-pass/10 px-2 py-1 text-pass">Pass {report.status_counts?.pass ?? 0}</span><span className="rounded-full bg-fail/10 px-2 py-1 text-fail">Fail {report.status_counts?.fail ?? 0}</span><span className="rounded-full bg-warn/10 px-2 py-1 text-warn">Partial {report.status_counts?.partial ?? 0}</span><span className="rounded-full bg-muted px-2 py-1 text-muted-foreground">N/A {report.status_counts?.na ?? 0}</span>{report.score != null && <span className="rounded-full bg-secondary px-2 py-1">Evidence score {report.score}/100 · {report.grade ?? ""}</span>}</div></div><div className="flex shrink-0 flex-wrap gap-2"><Button asChild variant="outline" size="sm"><Link to="/reports" search={{ scan: report.scan_id }}>View scan report</Link></Button><Button size="sm" disabled={!!busyId} onClick={() => void download(report.id)}>{busyId === report.id ? <Loader2 className="animate-spin"/> : <Download/>}Download</Button></div></li>)}</ul></section>
            : <section className="rounded-2xl border border-dashed border-border bg-card p-10 text-center"><FileDown className="mx-auto size-8 text-muted-foreground"/><h2 className="mt-3 font-display text-xl font-semibold">{allReports.length ? "No matching reports" : "No saved reports yet"}</h2><p className="mt-2 text-sm text-muted-foreground">{allReports.length ? "Change the search or format filter." : "Generate a report from one of your saved scans to see it here."}</p>{!allReports.length && <Button asChild className="mt-5"><Link to="/reports">Create your first report</Link></Button>}</section>}
        </>}
    </section>
  </main>;
}
