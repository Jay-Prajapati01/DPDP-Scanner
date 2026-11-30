import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Download, FileText, Loader2, ShieldAlert } from "lucide-react";
import { Button } from "@frontend/components/ui/button";
import { currentUserFn } from "@backend/lib/auth.functions";
import { scanHistoryFn } from "@backend/lib/scan.functions";
import { downloadScanReportFn, generateScanReportFn, getScanReportDataFn, scanReportHistoryFn, updateScanChecklistFn } from "@backend/lib/report.functions";
import type { ReportSnapshot, ReportFormat } from "@backend/lib/report.service.server";
import type { CheckResult } from "@backend/lib/dpdp/types";
import { z } from "zod";

export const Route = createFileRoute("/reports")({
  validateSearch: z.object({ scan: z.string().optional() }),
  loaderDeps: ({ search }) => ({ scan: search.scan ?? "" }),
  loader: async ({ deps }) => {
    const user = await currentUserFn();
    if (!user) return { user, scans: null, selectedId: "", report: null, reports: null };
    const scans = await scanHistoryFn();
    const available = scans.ok ? scans.data.filter((scan) => !scan.id.startsWith("legacy-")) : [];
    const selectedId = deps.scan || available[0]?.id || "";
    const [report, reports] = selectedId
      ? await Promise.all([getScanReportDataFn({ data: { scanId: selectedId } }), scanReportHistoryFn()])
      : [null, await scanReportHistoryFn()];
    return { user, scans, selectedId, report, reports };
  },
  head: () => ({ meta: [{ title: "Detailed reports | ClearData" }, { name: "description", content: "Review scan findings, saved remediation checklists, and export history." }] }),
  component: ReportsPage,
});

type ExportRecord = { id: string; scan_id: string; format: ReportFormat; filename: string; score: number | null; grade: string | null; status_counts: Record<string, number>; created_at: number };

function ReportsPage() {
  const data = Route.useLoaderData();
  const { scan } = Route.useSearch();
  const [report, setReport] = useState<ReportSnapshot | null>(data.report?.ok ? data.report.data : null);
  const [exports, setExports] = useState<ExportRecord[]>(data.reports?.ok ? data.reports.data : []);
  const [format, setFormat] = useState<ReportFormat>("pdf");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(data.report && !data.report.ok ? data.report.error : "");
  const [notice, setNotice] = useState("");
  const getData = useServerFn(getScanReportDataFn);
  const updateChecklist = useServerFn(updateScanChecklistFn);
  const generate = useServerFn(generateScanReportFn);
  const download = useServerFn(downloadScanReportFn);
  const history = useServerFn(scanReportHistoryFn);

  const selectScan = async (scanId: string) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await getData({ data: { scanId } });
      if (!result.ok) throw new Error(result.error);
      setReport(result.data);
      window.history.replaceState({}, "", `/reports?scan=${encodeURIComponent(scanId)}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load that scan report."); }
    finally { setBusy(false); }
  };

  const setAction = async (id: string, completed: boolean) => {
    if (!report) return;
    const before = report;
    setReport({ ...report, actions: report.actions.map((item) => item.id === id ? { ...item, completed } : item) });
    const result = await updateChecklist({ data: { scanId: report.scanId, items: [{ id, completed }] } });
    if (!result.ok) { setReport(before); setError(result.error); }
  };

  const getFile = async (reportId: string) => {
    const result = await download({ data: { reportId } });
    if (!result.ok) throw new Error(result.error);
    const binary = atob(result.data.base64);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const blob = new Blob([bytes], { type: result.data.mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = result.data.filename; anchor.click();
    URL.revokeObjectURL(url);
  };

  const exportReport = async () => {
    if (!report) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await generate({ data: { scanId: report.scanId, format } });
      if (!result.ok) throw new Error(result.error);
      await getFile(result.data.id);
      const updated = await history(); if (updated.ok) setExports(updated.data);
      setNotice(`Saved ${result.data.filename} to Supabase and started the download.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The report export failed."); }
    finally { setBusy(false); }
  };

  const existingScans = data.scans?.ok ? data.scans.data.filter((item) => !item.id.startsWith("legacy-")) : [];
  const counts = report?.summary?.counts;

  return <main className="min-h-screen bg-background text-foreground">
    <header className="border-b border-border bg-card"><div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4"><Link to="/" className="flex items-center gap-2 font-display font-bold"><img src="/brand-mark.svg" alt="" className="size-8"/>ClearData</Link><nav aria-label="Main navigation" className="flex gap-4 text-sm"><Link to="/scanner">Scanner</Link><Link to="/history">History</Link><Link to="/account" className="text-primary">Profile</Link></nav></div></header>
    <div className="mx-auto max-w-6xl space-y-6 px-5 py-10">
      <div><p className="font-mono text-xs uppercase tracking-widest text-primary">Evidence and actions</p><h1 className="mt-2 font-display text-3xl font-bold">Detailed scan reports</h1><p className="mt-2 text-sm text-muted-foreground">Every criterion, evidence record, scan limitation, suggested fix, and saved implementation step.</p></div>
      {!data.user ? <section className="rounded-xl border border-border bg-card p-6">Sign in to access your saved reports. <Link to="/account" className="text-primary underline">Open account</Link>.</section>
        : !existingScans.length ? <section className="rounded-xl border border-border bg-card p-6">No saved scans are available yet. <Link to="/scanner" className="text-primary underline">Run a scan</Link>.</section>
        : <>
          <section className="rounded-2xl border border-border bg-card p-5">
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_220px_auto] md:items-end">
              <label className="text-sm font-medium">Saved scan<select value={report?.scanId ?? data.selectedId} onChange={(event) => void selectScan(event.target.value)} className="mt-2 h-11 w-full rounded-md border border-input bg-background px-3" disabled={busy}>{existingScans.map((item) => <option key={item.id} value={item.id}>{item.url} · {item.score == null ? item.phase : `${item.score}/100 · ${item.grade ?? "Evidence"}`} · {new Date(item.at).toLocaleString()}</option>)}</select></label>
              <label className="text-sm font-medium">Download format<select value={format} onChange={(event) => setFormat(event.target.value as ReportFormat)} className="mt-2 h-11 w-full rounded-md border border-input bg-background px-3"><option value="pdf">PDF document</option><option value="md">Markdown</option><option value="txt">Text file</option><option value="docx">Word document</option></select></label>
              <Button disabled={busy || !report} onClick={() => void exportReport()}>{busy ? <Loader2 className="animate-spin"/> : <Download/>} Generate and download</Button>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Generated files and saved checklist progress are stored in your Supabase database. A download is sent to your device only when you request it.</p>
          </section>
          {error && <p role="alert" className="rounded-lg border border-fail/40 bg-fail/10 p-3 text-sm text-fail">{error}</p>}
          {notice && <p role="status" className="rounded-lg border border-pass/40 bg-pass/10 p-3 text-sm">{notice}</p>}
          {report && <>
            <section className="rounded-2xl border border-border bg-card p-6">
              <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="break-all font-display text-xl font-semibold">{report.website}</h2><p className="mt-1 text-xs text-muted-foreground">Scan {report.scanId} · {report.phase} · {new Date(report.generatedAt).toLocaleString()}</p></div><Link to="/scanner" search={{ report: report.scanId }} className="text-sm text-primary underline">Open full scan</Link></div>
              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5"><Metric label="Evidence score" value={report.summary ? `${report.summary.score}/100 · ${report.summary.grade}` : "Unavailable"}/><Metric label="Pass" value={counts?.pass ?? 0}/><Metric label="Fail" value={counts?.fail ?? 0}/><Metric label="Partial" value={counts?.partial ?? 0}/><Metric label="N/A / unknown" value={counts?.na ?? 0}/></div>
              <div className="mt-5 rounded-xl border border-warn/30 bg-warn/5 p-4"><h3 className="flex items-center gap-2 font-semibold"><ShieldAlert className="size-4 text-warn"/>Important limitations and undetected risks</h3><p className="mt-1 text-xs text-muted-foreground">These are areas the public scan cannot verify; they are not asserted violations. Manual evidence review is required.</p><ul className="mt-3 list-disc space-y-2 pl-5 text-sm">{report.unknowns.map((item, index) => <li key={index}>{item}</li>)}</ul></div>
            </section>
            {(["pass", "fail", "partial", "na"] as const).map((status) => {
              const checks = report.checks.filter((check: CheckResult) => check.status === status);
              const heading = status === "na" ? "Not assessed / N/A" : `${status[0]!.toUpperCase()}${status.slice(1)} criteria`;
              return <section key={status} className="rounded-2xl border border-border bg-card p-5"><h2 className="font-display text-xl font-semibold">{heading} <span className="font-mono text-sm text-muted-foreground">({checks.length})</span></h2>{checks.length ? <div className="mt-4 space-y-3">{checks.map((check) => <article key={check.id} className="rounded-xl border border-border p-4"><div className="flex flex-wrap items-start justify-between gap-2"><h3 className="font-semibold">{check.title}</h3><span className="rounded border px-2 py-0.5 font-mono text-xs uppercase">{check.status}</span></div><p className="mt-2 text-sm"><b>Criteria:</b> {check.criteria}</p><p className="mt-1 text-xs text-muted-foreground">{check.category} · {check.reference || "No specific DPDP reference assigned"} · weight {check.weight}</p><Evidence check={check}/>{(status === "fail" || status === "partial") && <p className="mt-2 text-sm"><b>Suggested solution:</b> {check.remediation}</p>}</article>)}</div> : <p className="mt-3 text-sm text-muted-foreground">No criteria in this group.</p>}</section>;
            })}
            <section className="rounded-2xl border border-border bg-card p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-display text-xl font-semibold">Implementation checklist</h2><p className="text-sm text-muted-foreground">Saved to Supabase as you update it. Re-export to include current completion marks.</p></div><span className="font-mono text-sm">{report.actions.filter((item) => item.completed).length}/{report.actions.length} complete</span></div>{report.actions.length ? <ul className="mt-4 space-y-3">{report.actions.map((item) => <li key={item.id} className="rounded-xl border border-border p-4"><label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-4 accent-primary" checked={item.completed} onChange={(event) => void setAction(item.id, event.target.checked)}/><span><b>{item.priority.toUpperCase()} · {item.requirement}</b><span className="mt-1 block text-sm text-muted-foreground">{item.area} · {item.reference}</span><span className="mt-2 block text-sm"><b>Why:</b> {item.appliesBecause}</span><span className="mt-1 block text-sm"><b>Solution:</b> {item.solution}</span></span></label></li>)}</ul> : <p className="mt-4 text-sm text-muted-foreground">No failed or partial checks generated specific checklist actions. Review the unknowns manually.</p>}</section>
          </>}
          <section className="rounded-2xl border border-border bg-card p-5"><h2 className="font-display text-xl font-semibold">Export history ({exports.length})</h2>{exports.length ? <ul className="mt-3 divide-y divide-border">{exports.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><div className="min-w-0"><p className="break-all font-medium">{item.filename}</p><p className="text-xs text-muted-foreground">{item.format.toUpperCase()} · {new Date(item.created_at).toLocaleString()} · scan {item.scan_id}{item.score == null ? "" : ` · ${item.score}/100`}</p></div><Button variant="outline" size="sm" onClick={() => { setBusy(true); void getFile(item.id).catch((cause) => setError(cause instanceof Error ? cause.message : "Download failed.")).finally(() => setBusy(false)); }} disabled={busy}><FileText className="size-4"/> Download</Button></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">Your generated reports will appear here and remain available in Supabase.</p>}</section>
        </>}
    </div>
  </main>;
}

function Metric({ label, value }: { label: string; value: string | number }) { return <div className="rounded-lg border border-border bg-muted/40 p-3"><div className="text-xs text-muted-foreground">{label}</div><div className="mt-1 font-display text-lg font-semibold">{value}</div></div>; }
function Evidence({ check }: { check: CheckResult }) { return check.evidence.length ? <ul className="mt-3 space-y-2">{check.evidence.map((item, index) => <li key={index} className="rounded-lg bg-muted/50 p-3 text-sm"><div className="break-all font-mono text-xs text-primary">{item.page}</div><div className="mt-1 text-muted-foreground">{item.detail}</div></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">No direct evidence item was recorded. Treat this as requiring manual verification.</p>; }
