import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { clearCookieConsent, readCookieConsent, saveCookieConsent } from "./cookie-consent.server";

const choice = z.enum(["accept_all", "reject_optional", "custom"]);
export const getCookieConsentFn = createServerFn({ method: "POST" }).handler(async () => {
  try { return { ok: true as const, data: await readCookieConsent() }; }
  catch (error) { console.error("Cookie consent could not be loaded.", error); return { ok: false as const, error: "Cookie preferences could not be loaded." }; }
});

export const saveCookieConsentFn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ choice, analytics: z.boolean(), advertising: z.boolean() }).parse(data))
  .handler(async ({ data }) => {
    try { return { ok: true as const, data: await saveCookieConsent(data) }; }
    catch (error) { console.error("Cookie consent could not be saved.", error); return { ok: false as const, error: "Cookie preferences could not be saved to Supabase. Please try again." }; }
  });

export const clearCookieConsentFn = createServerFn({ method: "POST" }).handler(async () => {
  try { return { ok: true as const, data: await clearCookieConsent() }; }
  catch (error) { console.error("Cookie consent could not be cleared.", error); return { ok: false as const, error: "The saved cookie choice could not be cleared." }; }
});
