import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { AuthError } from "./auth.server";
import {
  createSavedReport, getMyReportFile, getMyReportSnapshot, getMyScanChecklist, listMyReports,
  saveReportChecklist,
} from "./report.service.server";

async function safe<T>(operation: () => T | Promise<T>) {
  try { return { ok: true as const, data: await operation() }; }
  catch (error) {
    if (error instanceof AuthError) return { ok: false as const, error: error.message };
    console.error(error instanceof Error ? error.message : "Report operation failed.");
    return { ok: false as const, error: "The report could not be processed. Check your account and try again." };
  }
}

export const getScanReportDataFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ scanId: z.string().min(1).max(64) }).parse(data))
  .handler(({ data }) => safe(() => getMyReportSnapshot(data.scanId)));

export const getScanChecklistFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ scanId: z.string().min(1).max(64) }).parse(data))
  .handler(({ data }) => safe(() => getMyScanChecklist(data.scanId)));

export const updateScanChecklistFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ scanId: z.string().min(1).max(64), items: z.array(z.object({ id: z.string().min(1).max(100), completed: z.boolean() })).max(100) }).parse(data))
  .handler(({ data }) => safe(() => saveReportChecklist(data.scanId, data.items)));

export const generateScanReportFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ scanId: z.string().min(1).max(64), format: z.enum(["pdf", "md", "txt", "docx"]) }).parse(data))
  .handler(({ data }) => safe(() => createSavedReport(data.scanId, data.format)));

export const scanReportHistoryFn = createServerFn({ method: "POST" })
  .handler(() => safe(() => listMyReports()));

export const downloadScanReportFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ reportId: z.string().uuid() }).parse(data))
  .handler(({ data }) => safe(() => getMyReportFile(data.reportId)));
