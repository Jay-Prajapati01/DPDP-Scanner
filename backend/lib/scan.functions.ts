import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { PageKind, TargetInfo } from "./dpdp/types";

const kinds = ["home", "privacy", "cookie", "terms", "grievance", "contact", "signup", "about", "other"] as const;
const targetSchema = z.object({
  inputUrl: z.string(), finalUrl: z.string().url(), origin: z.string().url(), hostname: z.string(),
  https: z.boolean(), hsts: z.boolean(), statusCode: z.number(), ips: z.array(z.string()),
});
export const createScanJobFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ jobId: z.string().max(64), url: z.string().max(2048), dataFlowAcknowledged: z.literal(true) }).parse(data))
  .handler(async ({ data }) => (await import("./scan.service.server")).createScanJobEndpoint(data));

export const getScanJobFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ jobId: z.string().max(64) }).parse(data))
  .handler(async ({ data }) => (await import("./scan.service.server")).getScanJobEndpoint(data.jobId));

export const resumeScanFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ jobId: z.string().max(64), checkpointAt: z.number().int().nonnegative() }).parse(data))
  .handler(async ({ data }) => (await import("./scan.service.server")).resumeScanEndpoint(data.jobId, data.checkpointAt));

export const latestScanFn = createServerFn({ method: "POST" })
  .handler(async () => (await import("./scan.service.server")).latestScanEndpoint());

export const scanHistoryFn = createServerFn({ method: "POST" })
  .handler(async () => (await import("./scan.service.server")).scanHistoryEndpoint());

export const clearScanHistoryFn = createServerFn({ method: "POST" })
  .handler(async () => (await import("./scan.service.server")).clearScanHistoryEndpoint());

export const validateUrlFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ url: z.string().max(2048) }).parse(data))
  .handler(async ({ data }) => (await import("./scan.service.server")).validateUrlEndpoint(data.url));

export const discoverFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ target: targetSchema }).parse(data))
  .handler(async ({ data }) => (await import("./scan.service.server")).discoverEndpoint(data.target as TargetInfo));

export const scanPageFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ url: z.string().url(), kind: z.enum(kinds) }).parse(data))
  .handler(async ({ data }) => (await import("./scan.service.server")).scanPageEndpoint(data.url, data.kind as PageKind));

export const analyzeFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({
    hostname: z.string(),
    pages: z.array(z.object({ url: z.string(), kind: z.string(), title: z.string(), text: z.string().max(8000) })).max(10),
  }).parse(data))
  .handler(async ({ data }) => (await import("./scan.service.server")).analyzeEndpoint(data.hostname, data.pages));
