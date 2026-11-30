import "@tanstack/react-start/server-only";
import { randomUUID } from "node:crypto";
import PDFDocument from "pdfkit";
import {
  AlignmentType, Document, Footer, Header, HeadingLevel, PageNumber, Packer,
  Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType,
} from "docx";
import { AuthError, requireUser } from "./auth.server";
import { dbAll, dbGet, dbRun, recordSecurityAudit } from "./database.server";
import { checklistFromFindings } from "./dpdp/checks";
import type { CheckResult, ChecklistItem, PageKind, ScannedPage, ScoreSummary, SiteContext, TargetInfo } from "./dpdp/types";

export type ReportFormat = "pdf" | "md" | "txt" | "docx";
export type SavedAction = ChecklistItem & { completed: boolean };

export type ReportSnapshot = {
  scanId: string;
  website: string;
  phase: string;
  error: string | null;
  generatedAt: number;
  startedAt: number;
  completedAt: number | null;
  target: TargetInfo | null;
  summary: ScoreSummary | null;
  context: SiteContext | null;
  discovered: number;
  pages: { url: string; kind: PageKind; title: string; statusCode: number; error: string | null; visualUnavailable: boolean; issueCount: number }[];
  checks: CheckResult[];
  actions: SavedAction[];
  unknowns: string[];
};

type ScanRow = {
  id: string; user_id: string; input_url: string; phase: string; error: string | null; target_json: string | null;
  queue_json: string; pages_json: string; context_json: string | null; checks_json: string;
  summary_json: string | null; discovered: number; created_at: number; completed_at: number | null;
};
type SavedReportRow = {
  id: string; scan_id: string; format: ReportFormat; filename: string; mime_type: string; content: Buffer;
};
type ReportListRow = {
  id: string; scan_id: string; format: ReportFormat; filename: string; score: number | null; grade: string | null;
  status_counts: Record<string, number>; created_at: number;
};

function json<T>(value: unknown, fallback: T): T {
  if (typeof value === "string") { try { return JSON.parse(value) as T; } catch { return fallback; } }
  return value == null ? fallback : value as T;
}

async function ownedScan(userId: string, scanId: string) {
  const row = await dbGet<ScanRow>(`SELECT id,user_id,input_url,phase,error,target_json,queue_json,pages_json,context_json,checks_json,
    summary_json,discovered,created_at,completed_at FROM scan_history WHERE id=? AND user_id=?`, [scanId, userId]);
  if (!row) throw new AuthError("That scan was not found in your account history.");
  return row;
}

async function savedChecklist(userId: string, scanId: string, checks: CheckResult[]): Promise<SavedAction[]> {
  const initial = checklistFromFindings(checks);
  await dbRun(`INSERT INTO scan_checklists(scan_id,user_id,checklist_json,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(scan_id) DO NOTHING`, [scanId, userId, JSON.stringify(initial.map((item) => ({ ...item, completed: false }))), Date.now()]);
  const row = await dbGet<{ checklist_json: unknown }>("SELECT checklist_json FROM scan_checklists WHERE scan_id=? AND user_id=?", [scanId, userId]);
  const saved = json<SavedAction[]>(row?.checklist_json, []);
  const completed = new Map(saved.map((item) => [item.id, item.completed === true]));
  return initial.map((item) => ({ ...item, completed: completed.get(item.id) ?? false }));
}

function buildSnapshot(row: ScanRow, checks: CheckResult[], actions: SavedAction[]): ReportSnapshot {
  const target = json<TargetInfo | null>(row.target_json, null);
  const pages = json<ScannedPage[]>(row.pages_json, []).map((page) => ({
    url: page.url, kind: page.kind, title: page.title, statusCode: page.statusCode,
    error: page.error ?? null, visualUnavailable: page.visualUnavailable === true,
    issueCount: page.findings?.issues?.length ?? 0,
  }));
  const unknowns = [
    "A public-page scan cannot establish whether the operator's internal processing has a lawful basis or whether its records and practices match the published notice.",
    "The scan cannot determine the real audience or age of data principals, or establish whether the Data Protection Board has designated this operator as a Significant Data Fiduciary.",
    "Internal security controls, access permissions, backups, incident readiness, provider contracts, provider retention, and actual deletion at external providers cannot be verified from public pages.",
    "A missing public signal is not proof that a control is absent. A passing public-evidence check is not proof that the control operates effectively.",
  ];
  if (Number(row.discovered) === 0) unknowns.unshift("No internal URLs were discovered. Coverage is incomplete; only the submitted page may have been assessed.");
  const failedPages = pages.filter((page) => page.error);
  if (failedPages.length) unknowns.unshift(`${failedPages.length} page(s) could not be scanned: ${failedPages.map((page) => page.url).join(", ")}. Findings for those pages are unknown.`);
  const visualPages = pages.filter((page) => page.visualUnavailable);
  if (visualPages.length) unknowns.unshift(`${visualPages.length} page(s) lacked browser-only visual inspection. Dynamic forms, banners, and client-side behavior may not be assessed.`);
  const naChecks = checks.filter((check) => check.status === "na");
  if (naChecks.length) unknowns.unshift(`The following ${naChecks.length} criterion/criteria were not assessed or were not applicable based on detected evidence: ${naChecks.map((check) => check.title).join("; ")}. Review the detailed evidence for each N/A result.`);
  if (row.phase !== "done") unknowns.unshift(`The scan ended in phase “${row.phase}”${row.error ? `: ${row.error}` : ""}. Treat all missing results as unassessed.`);
  return {
    scanId: row.id, website: row.input_url, phase: row.phase, error: row.error,
    generatedAt: Date.now(), startedAt: Number(row.created_at), completedAt: row.completed_at == null ? null : Number(row.completed_at),
    target, summary: json<ScoreSummary | null>(row.summary_json, null),
    context: json<SiteContext | null>(row.context_json, null), discovered: Number(row.discovered),
    pages, checks, actions, unknowns,
  };
}

export async function getReportSnapshot(scanId: string) {
  const user = await requireUser();
  const row = await ownedScan(user.id, scanId);
  const checks = json<CheckResult[]>(row.checks_json, []);
  const actions = await savedChecklist(user.id, row.id, checks);
  return buildSnapshot(row, checks, actions);
}

export async function saveReportChecklist(scanId: string, changes: { id: string; completed: boolean }[]) {
  const user = await requireUser();
  const row = await ownedScan(user.id, scanId);
  const checks = json<CheckResult[]>(row.checks_json, []);
  const valid = new Set(checklistFromFindings(checks).map((item) => item.id));
  if (changes.length > 100 || changes.some((item) => !valid.has(item.id))) throw new AuthError("The checklist update contains an unknown action.");
  const current = await savedChecklist(user.id, scanId, checks);
  const changed = new Map(changes.map((item) => [item.id, item.completed]));
  const next = current.map((item) => ({ ...item, completed: changed.get(item.id) ?? item.completed }));
  await dbRun(`UPDATE scan_checklists SET checklist_json=?,updated_at=? WHERE scan_id=? AND user_id=?`, [JSON.stringify(next), Date.now(), scanId, user.id]);
  await recordSecurityAudit(user.id, "scan_report.checklist_updated", { scanId: scanId.slice(0, 64) });
  return next;
}

function safeName(website: string) {
  const hostname = (() => { try { return new URL(website).hostname; } catch { return "website"; } })();
  return hostname.replace(/[^a-z0-9.-]/gi, "-").slice(0, 80) || "website";
}

function fmtDate(value: number | null) { return value == null ? "Not completed" : new Date(value).toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC"); }
function clean(text: string) { return text.replace(/\s+/g, " ").trim(); }
function escapeMd(text: string) { return clean(text).replace(/\|/g, "\\|").replace(/\n/g, " "); }

function statusGroups(report: ReportSnapshot) {
  return ( ["pass", "fail", "partial", "na"] as const).map((status) => ({ status, checks: report.checks.filter((check) => check.status === status) }));
}

function renderMarkdown(report: ReportSnapshot) {
  const s = report.summary;
  const lines = [
    `# ClearData — Detailed Website Evidence Report`, "",
    `**Website:** ${report.website}  `,
    `**Generated:** ${fmtDate(report.generatedAt)}  `,
    `**Scan ID:** ${report.scanId}  `,
    `**Scan status:** ${report.phase}${report.error ? ` — ${report.error}` : ""}`, "",
    "> This is an automated public-evidence assessment, not a legal opinion, audit, compliance certification, or penalty estimate. A missing signal does not prove a control is absent.", "",
    "## Executive summary", "",
    s ? `**Evidence score:** ${s.score}/100 · **Evidence grade:** ${s.grade} · **Criteria:** ${report.checks.length} · **Earned/possible:** ${s.earned}/${s.possible}` : "No score is available because the scan did not produce a completed evaluation.", "",
    `| Result | Count |`, `|---|---:|`,
    `| Pass | ${s?.counts.pass ?? 0} |`, `| Fail | ${s?.counts.fail ?? 0} |`,
    `| Partial | ${s?.counts.partial ?? 0} |`, `| Not assessed / N/A | ${s?.counts.na ?? 0} |`, "",
    "## Scan coverage", "",
    `- Submitted URL: ${report.website}`,
    `- Reachable target: ${report.target?.finalUrl ?? "Not confirmed"}`,
    `- Internal URLs discovered: ${report.discovered}`,
    `- Pages selected/scanned: ${report.pages.length}`,
    `- Started: ${fmtDate(report.startedAt)}`,
    `- Completed: ${fmtDate(report.completedAt)}`,
    ...report.pages.map((page) => `- ${page.kind}: ${page.url} — ${page.error ? `NOT SCANNED: ${page.error}` : `HTTP ${page.statusCode}${page.visualUnavailable ? "; browser-only inspection unavailable" : ""}; ${page.issueCount} annotated issue(s)`}`), "",
  ];
  for (const group of statusGroups(report)) {
    const title = group.status === "na" ? "Not assessed / N/A" : group.status[0]!.toUpperCase() + group.status.slice(1);
    lines.push(`## ${title} (${group.checks.length})`, "");
    if (!group.checks.length) { lines.push("None.", ""); continue; }
    for (const check of group.checks) {
      lines.push(`### ${check.title}`, "", `- **Category:** ${check.category}`,
        `- **DPDP reference:** ${check.reference || "No specific reference assigned"}`,
        `- **Priority weight:** ${check.weight}`,
        `- **What was checked:** ${escapeMd(check.criteria)}`,
        `- **Finding:** ${check.status.toUpperCase()}`);
      if (check.evidence.length) {
        lines.push("- **Evidence:**");
        for (const evidence of check.evidence) lines.push(`  - ${escapeMd(evidence.page)} — ${escapeMd(evidence.detail)}`);
      }
      if ((check.status === "fail" || check.status === "partial") && check.remediation) lines.push(`- **Suggested solution:** ${escapeMd(check.remediation)}`);
      lines.push("");
    }
  }
  lines.push("## Important unknowns and possible critical gaps", "",
    "These items are not concluded to be violations; the public scan cannot verify them. Review them with the operator and qualified counsel:", "",
    ...report.unknowns.map((item) => `- ${item}`), "",
    "## Implementation checklist", "",
    report.actions.length ? "Progress is saved in ClearData/Supabase. Re-export to include the latest completion state." : "No failed or partial checks produced follow-up actions.", "");
  if (report.actions.length) for (const item of report.actions) {
    lines.push(`- [${item.completed ? "x" : " "}] **${item.priority.toUpperCase()} — ${escapeMd(item.requirement)}** (${escapeMd(item.area)} · ${escapeMd(item.reference)})`,
      `  - Why: ${escapeMd(item.appliesBecause)}`,
      `  - Solution: ${escapeMd(item.solution)}`);
  }
  lines.push("", "## Interpretation", "", "PASS means the scanner found the configured evidence signal; FAIL means it did not find enough evidence; PARTIAL means evidence was incomplete; N/A means not assessed or not applicable from the available scan. Results depend on page discovery, provider output, scan timing, and manual verification.", "");
  return lines.join("\n");
}

function renderText(report: ReportSnapshot) {
  return renderMarkdown(report)
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "NOTE: ")
    .replace(/^\|.*\|$/gm, (row) => row.replace(/^\||\|$/g, "").split("|").map((part) => part.trim()).join("  |  "))
    .replace(/^\s*- \[x\]/gim, "[x]")
    .replace(/^\s*- \[ \]/gm, "[ ]")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1");
}

function renderPdf(report: ReportSnapshot): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const doc = new PDFDocument({ size: "A4", margins: { top: 58, bottom: 56, left: 48, right: 48 }, bufferPages: true, info: { Title: `ClearData website evidence report — ${report.website}`, Author: "ClearData", Subject: "Detailed public-evidence assessment" } });
    doc.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    const pageHeader = () => {
      const y = doc.y;
      doc.save().fillColor("#0b8277").rect(0, 0, doc.page.width, 8).fill().restore();
      doc.font("Helvetica-Bold").fontSize(9).fillColor("#0b6d65").text("ClearData", doc.page.margins.left, 22, { continued: true });
      doc.font("Helvetica").fontSize(8).fillColor("#667085").text("  |  Website Evidence Report", { align: "right" });
      doc.moveTo(doc.page.margins.left, 42).lineTo(doc.page.width - doc.page.margins.right, 42).strokeColor("#d9e2e7").stroke();
      doc.y = Math.max(y, 58);
    };
    doc.on("pageAdded", pageHeader);
    pageHeader();
    doc.font("Helvetica-Bold").fontSize(22).fillColor("#14202b").text("Website assessment report");
    doc.moveDown(0.4);
    doc.font("Helvetica-Bold").fontSize(11).fillColor("#0b6d65").text(report.website, { link: report.website, underline: true });
    doc.font("Helvetica").fontSize(9).fillColor("#475467").text(`Generated ${fmtDate(report.generatedAt)}   |   Scan ${report.scanId}`);
    doc.text(`Scan status: ${report.phase}${report.error ? ` — ${report.error}` : ""}`);
    doc.moveDown(0.8);
    doc.roundedRect(doc.page.margins.left, doc.y, doc.page.width - doc.page.margins.left - doc.page.margins.right, 54, 7).fillAndStroke("#eff8f6", "#c6e6df");
    const scoreY = doc.y + 10;
    doc.font("Helvetica-Bold").fontSize(19).fillColor("#0b6d65").text(report.summary ? `${report.summary.score}/100` : "No score", doc.page.margins.left + 14, scoreY, { width: 100 });
    const counts = report.summary?.counts;
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#14202b").text(`PASS ${counts?.pass ?? 0}   FAIL ${counts?.fail ?? 0}   PARTIAL ${counts?.partial ?? 0}   N/A ${counts?.na ?? 0}`, doc.page.margins.left + 125, scoreY + 7, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right - 140 });
    doc.y += 66;
    doc.font("Helvetica").fontSize(8).fillColor("#475467").text("Automated public-evidence assessment only. It is not a legal opinion, audit, compliance certification, or penalty estimate. A missing signal does not prove a control is absent.");
    doc.moveDown(0.8);
    const heading = (title: string) => { doc.moveDown(0.55); doc.font("Helvetica-Bold").fontSize(14).fillColor("#0b6d65").text(title); doc.moveTo(doc.x, doc.y + 3).lineTo(doc.page.width - doc.page.margins.right, doc.y + 3).strokeColor("#d9e2e7").stroke(); doc.moveDown(0.35); };
    const label = (title: string, value: string) => { doc.font("Helvetica-Bold").fontSize(9).fillColor("#14202b").text(`${title}: `, { continued: true }); doc.font("Helvetica").fontSize(9).fillColor("#344054").text(value); };
    heading("Scan coverage");
    label("Submitted URL", report.website);
    label("Reachable target", report.target?.finalUrl ?? "Not confirmed");
    label("Pages", `${report.pages.length} selected; ${report.discovered} internal URL(s) discovered`);
    label("Started / completed", `${fmtDate(report.startedAt)} / ${fmtDate(report.completedAt)}`);
    for (const page of report.pages) doc.font("Helvetica").fontSize(8).fillColor(page.error ? "#b42318" : "#475467").text(`• ${page.kind}: ${page.url} — ${page.error ? `NOT SCANNED: ${page.error}` : `HTTP ${page.statusCode}; ${page.issueCount} annotated issue(s)${page.visualUnavailable ? "; browser inspection unavailable" : ""}`}`, { indent: 10 });
    for (const group of statusGroups(report)) {
      const title = group.status === "na" ? "Not assessed / N/A" : `${group.status[0]!.toUpperCase()}${group.status.slice(1)} findings`;
      heading(`${title} (${group.checks.length})`);
      if (!group.checks.length) { doc.font("Helvetica").fontSize(9).fillColor("#667085").text("None."); continue; }
      for (const check of group.checks) {
        const color = check.status === "pass" ? "#067647" : check.status === "partial" ? "#b54708" : check.status === "fail" ? "#b42318" : "#667085";
        doc.font("Helvetica-Bold").fontSize(10).fillColor(color).text(`${check.status.toUpperCase()}  ${check.title}`, { paragraphGap: 2 });
        label("Reference / category", `${check.reference || "No specific reference"} · ${check.category}`);
        label("Criteria", check.criteria);
        for (const evidence of check.evidence) doc.font("Helvetica").fontSize(8).fillColor("#475467").text(`Evidence — ${evidence.page}: ${evidence.detail}`, { indent: 10, paragraphGap: 1 });
        if ((check.status === "fail" || check.status === "partial") && check.remediation) label("Suggested solution", check.remediation);
        doc.moveDown(0.35);
      }
    }
    heading("Important unknowns and possible critical gaps");
    doc.font("Helvetica").fontSize(9).fillColor("#344054").text("These are limits of the scan, not conclusions that a violation exists:");
    for (const item of report.unknowns) doc.font("Helvetica").fontSize(8).fillColor("#344054").text(`• ${item}`, { indent: 10, paragraphGap: 2 });
    heading(`Implementation checklist (${report.actions.filter((item) => item.completed).length}/${report.actions.length} complete)`);
    if (!report.actions.length) doc.font("Helvetica").fontSize(9).fillColor("#667085").text("No failed or partial checks produced follow-up actions.");
    for (const item of report.actions) {
      const box = item.completed ? "[x]" : "[ ]";
      doc.font("Helvetica-Bold").fontSize(9).fillColor(item.completed ? "#067647" : "#14202b").text(`${box} ${item.priority.toUpperCase()} — ${item.requirement}`);
      doc.font("Helvetica").fontSize(8).fillColor("#475467").text(`Why: ${item.appliesBecause}`, { indent: 14 });
      doc.font("Helvetica").fontSize(8).fillColor("#0b6d65").text(`Solution: ${item.solution}`, { indent: 14 });
      doc.moveDown(0.25);
    }
    const range = doc.bufferedPageRange();
    for (let index = range.start; index < range.start + range.count; index++) {
      doc.switchToPage(index);
      const y = doc.page.height - 35;
      doc.moveTo(doc.page.margins.left, y - 7).lineTo(doc.page.width - doc.page.margins.right, y - 7).strokeColor("#d9e2e7").stroke();
      doc.font("Helvetica").fontSize(8).fillColor("#667085").text(`ClearData · Scan ${report.scanId} · Page ${index + 1} of ${range.count}`, doc.page.margins.left, y, { width: doc.page.width - doc.page.margins.left - doc.page.margins.right, align: "center" });
    }
    doc.end();
  });
}

function wordParagraph(text: string, options: { heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel]; bold?: boolean; color?: string; spacingAfter?: number } = {}) {
  return new Paragraph({
    ...(options.heading ? { heading: options.heading } : {}),
    spacing: { after: options.spacingAfter ?? 120 },
    children: [new TextRun({ text, ...(options.bold == null ? {} : { bold: options.bold }), ...(options.color ? { color: options.color } : {}) })],
  });
}

async function renderWord(report: ReportSnapshot) {
  const rows = (status: string, color: string) => report.checks.filter((check) => check.status === status).map((check) => [
    wordParagraph(`${status.toUpperCase()} — ${check.title}`, { bold: true, color, spacingAfter: 80 }),
    wordParagraph(`Category: ${check.category}   |   Reference: ${check.reference || "No specific reference assigned"}   |   Weight: ${check.weight}`, { color: "475467", spacingAfter: 80 }),
    wordParagraph(`Criteria: ${check.criteria}`, { spacingAfter: 80 }),
    ...check.evidence.map((evidence) => wordParagraph(`Evidence — ${evidence.page}: ${evidence.detail}`, { color: "475467", spacingAfter: 60 })),
    ...((status === "fail" || status === "partial") && check.remediation ? [wordParagraph(`Suggested solution: ${check.remediation}`, { bold: true, color: "0B6D65" })] : []),
  ]).flat();
  const summaryRows = ["Pass", "Fail", "Partial", "N/A"].map((status) => new TableRow({ children: [
    new TableCell({ children: [wordParagraph(status, { bold: true })], width: { size: 65, type: WidthType.PERCENTAGE } }),
    new TableCell({ children: [wordParagraph(String(report.summary?.counts[status.toLowerCase() as keyof ScoreSummary["counts"]] ?? 0))], width: { size: 35, type: WidthType.PERCENTAGE } }),
  ] }));
  const children = [
    wordParagraph("ClearData", { heading: HeadingLevel.TITLE, color: "0B6D65" }),
    wordParagraph("Detailed website evidence report", { heading: HeadingLevel.HEADING_1 }),
    wordParagraph(report.website, { bold: true, color: "0B6D65" }),
    wordParagraph(`Generated: ${fmtDate(report.generatedAt)}   |   Scan ID: ${report.scanId}`),
    wordParagraph(`Scan status: ${report.phase}${report.error ? ` — ${report.error}` : ""}`, { color: report.phase === "done" ? "067647" : "B54708" }),
    wordParagraph("Automated public-evidence assessment only. Not a legal opinion, audit, compliance certification, or penalty estimate. Missing signals do not prove controls are absent.", { color: "B54708" }),
    wordParagraph("Executive summary", { heading: HeadingLevel.HEADING_1 }),
    wordParagraph(report.summary ? `Evidence score ${report.summary.score}/100 · Grade ${report.summary.grade} · Earned/possible ${report.summary.earned}/${report.summary.possible}` : "No score available."),
    new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: summaryRows }),
    wordParagraph("Scan coverage", { heading: HeadingLevel.HEADING_1 }),
    wordParagraph(`Reachable target: ${report.target?.finalUrl ?? "Not confirmed"}`),
    wordParagraph(`Internal URLs discovered: ${report.discovered} · Pages selected: ${report.pages.length}`),
    wordParagraph(`Started: ${fmtDate(report.startedAt)} · Completed: ${fmtDate(report.completedAt)}`),
    ...report.pages.map((page) => wordParagraph(`${page.kind}: ${page.url} — ${page.error ? `NOT SCANNED: ${page.error}` : `HTTP ${page.statusCode}; ${page.issueCount} annotated issue(s)${page.visualUnavailable ? "; browser inspection unavailable" : ""}`}`, { color: page.error ? "B42318" : "475467" })),
    wordParagraph(`Passed checks (${report.summary?.counts.pass ?? 0})`, { heading: HeadingLevel.HEADING_1 }), ...rows("pass", "067647"),
    wordParagraph(`Failed checks (${report.summary?.counts.fail ?? 0})`, { heading: HeadingLevel.HEADING_1 }), ...rows("fail", "B42318"),
    wordParagraph(`Partial checks (${report.summary?.counts.partial ?? 0})`, { heading: HeadingLevel.HEADING_1 }), ...rows("partial", "B54708"),
    wordParagraph(`Not assessed / N/A checks (${report.summary?.counts.na ?? 0})`, { heading: HeadingLevel.HEADING_1 }), ...rows("na", "667085"),
    wordParagraph("Important unknowns and possible critical gaps", { heading: HeadingLevel.HEADING_1 }),
    wordParagraph("These are limits of the scan, not conclusions that a violation exists."),
    ...report.unknowns.map((item) => wordParagraph(`• ${item}`, { color: "344054" })),
    wordParagraph(`Implementation checklist (${report.actions.filter((item) => item.completed).length}/${report.actions.length} complete)`, { heading: HeadingLevel.HEADING_1 }),
    ...(report.actions.length ? report.actions.flatMap((item) => [
      wordParagraph(`${item.completed ? "[x]" : "[ ]"} ${item.priority.toUpperCase()} — ${item.requirement}`, { bold: true, color: item.completed ? "067647" : "14202B" }),
      wordParagraph(`Why: ${item.appliesBecause}`, { color: "475467" }),
      wordParagraph(`Solution: ${item.solution}`, { color: "0B6D65" }),
    ]) : [wordParagraph("No failed or partial checks produced follow-up actions.")]),
    wordParagraph("Interpretation", { heading: HeadingLevel.HEADING_1 }),
    wordParagraph("PASS means the scanner found the configured evidence signal; FAIL means it did not find enough evidence; PARTIAL means evidence was incomplete; N/A means not assessed or not applicable based on available evidence. A qualified human should verify the findings."),
  ];
  const document = new Document({
    creator: "ClearData", title: `ClearData report — ${report.website}`,
    styles: { default: { document: { run: { font: "Aptos", size: 20, color: "14202B" }, paragraph: { spacing: { after: 120 } } } } },
    sections: [{
      properties: { page: { margin: { top: 1000, right: 1000, bottom: 1000, left: 1000 } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: "CLEARDATA  |  WEBSITE EVIDENCE REPORT", bold: true, color: "0B6D65", size: 16 })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun("Confidential user report  ·  Page "), new TextRun({ children: [PageNumber.CURRENT] })] })] }) },
      children,
    }],
  });
  return Packer.toBuffer(document);
}

function render(format: ReportFormat, report: ReportSnapshot) {
  if (format === "md") return Promise.resolve(Buffer.from(renderMarkdown(report), "utf8"));
  if (format === "txt") return Promise.resolve(Buffer.from(renderText(report), "utf8"));
  if (format === "pdf") return renderPdf(report);
  return renderWord(report);
}

const mimeTypes: Record<ReportFormat, string> = {
  pdf: "application/pdf", md: "text/markdown; charset=utf-8", txt: "text/plain; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
const extensions: Record<ReportFormat, string> = { pdf: "pdf", md: "md", txt: "txt", docx: "docx" };

export async function createSavedReport(scanId: string, format: ReportFormat) {
  const user = await requireUser();
  const report = await getReportSnapshotForUser(user.id, scanId);
  const content = await render(format, report);
  const id = randomUUID();
  const filename = `ClearData_DPDP_Report_${safeName(report.website)}_${new Date(report.generatedAt).toISOString().slice(0, 10)}.${extensions[format]}`;
  await dbRun(`INSERT INTO scan_reports(id,user_id,scan_id,format,filename,mime_type,content,report_json,checklist_json,score,grade,status_counts,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`, [id, user.id, scanId, format, filename, mimeTypes[format], content,
    JSON.stringify(report), JSON.stringify(report.actions), report.summary?.score ?? null, report.summary?.grade ?? null,
    JSON.stringify(report.summary?.counts ?? { pass: 0, fail: 0, partial: 0, na: 0 }), report.generatedAt]);
  await recordSecurityAudit(user.id, "scan_report.generated", { format, scan: scanId.slice(0, 64) });
  return { id, filename, format, mimeType: mimeTypes[format], createdAt: report.generatedAt, score: report.summary?.score ?? null, grade: report.summary?.grade ?? null };
}

async function getReportSnapshotForUser(userId: string, scanId: string) {
  const row = await ownedScan(userId, scanId);
  const checks = json<CheckResult[]>(row.checks_json, []);
  const actions = await savedChecklist(userId, row.id, checks);
  return buildSnapshot(row, checks, actions);
}

export async function getMyReportSnapshot(scanId: string) {
  const user = await requireUser();
  return getReportSnapshotForUser(user.id, scanId);
}

export async function listMyReports() {
  const user = await requireUser();
  return dbAll<ReportListRow>(`SELECT id,scan_id,format,filename,score,grade,status_counts,created_at
    FROM scan_reports WHERE user_id=? ORDER BY created_at DESC LIMIT 100`, [user.id]);
}

export async function getMyReportFile(reportId: string) {
  const user = await requireUser();
  const row = await dbGet<SavedReportRow>(`SELECT id,scan_id,format,filename,mime_type,content FROM scan_reports WHERE id=? AND user_id=?`, [reportId, user.id]);
  if (!row) throw new AuthError("This saved report was not found in your account.");
  return { filename: row.filename, mimeType: row.mime_type, base64: row.content.toString("base64") };
}

export async function getMyScanChecklist(scanId: string) {
  const user = await requireUser();
  const row = await ownedScan(user.id, scanId);
  return savedChecklist(user.id, scanId, json<CheckResult[]>(row.checks_json, []));
}
