import "@tanstack/react-start/server-only";
import { createHash, randomBytes } from "node:crypto";
import { deleteCookie, getCookie, getRequestHeader, setCookie } from "@tanstack/react-start/server";
import { dbGet, dbRun } from "./database.server";

const cookieName = "quickdpdp_consent_id";
const year = 365 * 24 * 60 * 60;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
type ConsentRow = { choice: "accept_all" | "reject_optional" | "custom"; analytics: boolean; advertising: boolean; updated_at: number };

function secureCookie() {
  const origin = getRequestHeader("origin") ?? "";
  const forwarded = getRequestHeader("x-forwarded-proto")?.split(",")[0]?.trim();
  return process.env.NODE_ENV === "production" || process.env.COOKIE_SECURE === "true" || origin.startsWith("https://") || forwarded === "https";
}

function getOrCreateToken() {
  let token = getCookie(cookieName);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    token = randomBytes(32).toString("hex");
    setCookie(cookieName, token, { httpOnly: true, secure: secureCookie(), sameSite: "lax", path: "/", maxAge: year });
  }
  return token;
}

export async function readCookieConsent() {
  const token = getOrCreateToken();
  const row = await dbGet<ConsentRow>("SELECT choice,analytics,advertising,updated_at FROM cookie_consents WHERE token_hash=? AND expires_at>?", [hashToken(token), Date.now()]);
  return row ? { choice: row.choice, analytics: row.analytics, advertising: row.advertising, updatedAt: Number(row.updated_at) } : null;
}

export async function saveCookieConsent(input: { choice: "accept_all" | "reject_optional" | "custom"; analytics: boolean; advertising: boolean }) {
  if (input.choice === "accept_all" && (!input.analytics || !input.advertising)) throw new Error("Accept all must enable each optional category.");
  if (input.choice === "reject_optional" && (input.analytics || input.advertising)) throw new Error("Reject optional must disable each optional category.");
  const token = getOrCreateToken();
  const hash = hashToken(token);
  const now = Date.now();
  await dbRun(`INSERT INTO cookie_consents(token_hash,choice,analytics,advertising,created_at,updated_at,expires_at)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(token_hash) DO UPDATE SET choice=excluded.choice,analytics=excluded.analytics,
    advertising=excluded.advertising,updated_at=excluded.updated_at,expires_at=excluded.expires_at`,
  [hash, input.choice, input.analytics, input.advertising, now, now, now + year * 1000]);
  return { choice: input.choice, analytics: input.analytics, advertising: input.advertising, updatedAt: now };
}

export async function clearCookieConsent() {
  const token = getCookie(cookieName);
  if (token && /^[a-f0-9]{64}$/.test(token)) await dbRun("DELETE FROM cookie_consents WHERE token_hash=?", [hashToken(token)]);
  deleteCookie(cookieName, { httpOnly: true, secure: secureCookie(), sameSite: "lax", path: "/" });
  return { cleared: true };
}
