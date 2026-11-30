import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { deleteCookie, getCookie, getRequestHeader, getRequestIP, setCookie } from "@tanstack/react-start/server";
import { databaseReady, dbAll, dbGet, dbRun, dbTransaction, recordSecurityAudit, type Transaction } from "./database.server";
import { getPublicProviderSettings } from "./provider-settings.server";

const sessionCookie = "quickdpdp_session";
const legacySessionCookie = "cleardata_session";
const googleStateCookie = "quickdpdp_google_state";
const legacyGoogleStateCookie = "cleardata_google_state";
const noticeAckCookie = "quickdpdp_notice_ack";
const legacyNoticeAckCookie = "cleardata_notice_ack";
const sessionLifetimeMs = 30 * 24 * 60 * 60 * 1000;
function secureCookiesForRequest() {
  const origin = getRequestHeader("origin") ?? "";
  const forwardedProto = getRequestHeader("x-forwarded-proto")?.split(",")[0]?.trim();
  return process.env.NODE_ENV === "production" || process.env.COOKIE_SECURE === "true" || origin.startsWith("https://") || forwardedProto === "https";
}

function googleRedirectUri() {
  const configured = process.env.GOOGLE_REDIRECT_URI;
  let origin: string | undefined;
  try { origin = getRequestHeader("origin"); } catch { /* Called outside a request context; use the configured callback. */ }
  if (!origin) return configured;
  let parsed: URL;
  try { parsed = new URL(origin); } catch { throw new AuthError("Google sign-in could not verify this app origin. Open QuickDPDP from its normal local or public URL and try again."); }
  const localOrigin = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname) && parsed.protocol === "http:";
  const quickTunnelOrigin = parsed.protocol === "https:" && parsed.hostname.endsWith(".trycloudflare.com");
  let configuredOrigin = false;
  try { configuredOrigin = !!configured && new URL(configured).origin === parsed.origin; } catch { /* Invalid configured URI is reported below. */ }
  if (!localOrigin && !quickTunnelOrigin && !configuredOrigin) throw new AuthError("Google sign-in rejected an unrecognized app origin. Use localhost, your Cloudflare Tunnel URL, or the configured public origin.");
  return new URL("/auth/callback", parsed.origin).toString();
}

export class AuthError extends Error {}

const adminLogin = process.env.DPDP_ADMIN_USERNAME?.trim();
const adminPassword = process.env.DPDP_ADMIN_PASSWORD;
let authInitialization: Promise<void> | undefined;

async function initializeAuthDatabase() {
  await databaseReady();
  if (adminLogin && adminPassword) {
  const now = Date.now();
    const existing = await dbGet("SELECT id FROM users WHERE role='admin' LIMIT 1") as { id: string } | undefined;
  if (!existing) {
      await dbRun("INSERT INTO users(id,login,email,display_name,password_hash,role,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,'admin',1,?,?) ON CONFLICT DO NOTHING", [randomBytes(16).toString("hex"), adminLogin, `${adminLogin.toLowerCase()}@quickdpdp.local`, "QuickDPDP Admin", hashPassword(adminPassword), now, now]);
    }
  }
}

function authDatabaseReady() {
  return authInitialization ??= initializeAuthDatabase().catch((error) => {
    authInitialization = undefined;
    throw error;
  });
}

function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString("hex")}$${hash.toString("hex")}`;
}

function verifyPassword(password: string, encoded: string) {
  try {
    const [kind, n, r, p, saltHex, hashHex] = encoded.split("$");
    if (kind !== "scrypt" || !n || !r || !p || !saltHex || !hashHex) return false;
    const expected = Buffer.from(hashHex, "hex");
    const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch { return false; }
}

function digest(value: string) { return createHash("sha256").update(value).digest("hex"); }
function currentTime() { return Date.now(); }

export type UserRecord = {
  id: string; login: string; email: string; display_name: string; role: "user" | "admin";
  password_hash: string; auth_provider: "password" | "google"; plan: "Free" | "Starter" | "Pro"; plan_expires_at: number | null; must_change_password: number;
  created_at: number;
};
const PRIVACY_NOTICE_VERSION = "2026-12-01";
type PromoCodeListing = { code: string; plan: "Starter" | "Pro"; durationDays: number; maxRedemptions: number | null; expiresAt: number | null; active: number; createdAt: number; redemptions: number };
type ExportedAccount = { id: string; login: string; email: string; displayName: string; role: "user" | "admin"; plan: string; planExpiresAt: number | null; createdAt: number };
type ExportedRedemption = { code: string; redeemedAt: number };
type ExportedScanUsage = { scannedAt: number };
type ExportedAuditEvent = { eventType: string; eventAt: number; details: ExportJson };
type ExportedScanRecord = { id: string; inputUrl: string; phase: string; error: string | null; targetJson: string | null; queueJson: string; pagesJson: string; contextJson: string | null; checksJson: string; summaryJson: string | null; logJson: string; discovered: number; createdAt: number; updatedAt: number; completedAt: number | null };
type ExportJson = null | string | number | boolean | ExportJson[] | { [key: string]: ExportJson };
const planLimits = { Free: 3, Starter: 20, Pro: 100 } as const;
function monthStart() { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); }
async function usageCount(userId: string) {
  const row = await dbGet("SELECT COUNT(*) AS n FROM scan_usage WHERE user_id=? AND created_at>=?", [userId, monthStart()]) as { n: number };
  return row.n;
}
export function publicUser(u: UserRecord, scansUsed = 0) {
  const expired = u.plan !== "Free" && u.plan_expires_at != null && u.plan_expires_at <= currentTime();
  return { id: u.id, login: u.login, email: u.email, displayName: u.display_name,
    role: u.role, authProvider: u.auth_provider, hasPassword: u.auth_provider === "password", plan: expired ? "Free" : u.plan, planExpiresAt: expired ? null : u.plan_expires_at,
    mustChangePassword: !!u.must_change_password, createdAt: u.created_at, scansUsed, scanLimit: planLimits[expired ? "Free" : u.plan] };
}

export async function createAccount(input: { email: string; displayName: string; password: string }) {
  await authDatabaseReady();
  const email = input.email.trim().toLowerCase();
  const id = randomBytes(16).toString("hex"); const now = currentTime();
  await dbTransaction(async (tx) => {
    await tx.run("INSERT INTO users(id,login,email,display_name,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?,?)", [id, email, email, input.displayName.trim(), hashPassword(input.password), now, now]);
    await tx.run("INSERT INTO security_audit_events(user_id,event_type,event_at,details) VALUES(?,?,?,?)", [id, "account.created", now, JSON.stringify({ method: "password" })]);
    await tx.run("INSERT INTO security_audit_events(user_id,event_type,event_at,details) VALUES(?,?,?,?)", [id, "privacy_notice.acknowledged", now, JSON.stringify({ version: PRIVACY_NOTICE_VERSION })]);
  });
  return establishSession(await dbGet("SELECT * FROM users WHERE id=?", [id]) as UserRecord);
}

async function accountForLogin(login: string) {
  return dbGet("SELECT * FROM users WHERE lower(login)=lower(?) OR id=? LIMIT 1", [login.trim(), login.trim()]) as Promise<UserRecord | undefined>;
}

export async function signIn(login: string, password: string) {
  await authDatabaseReady();
  const normalized = login.trim().toLowerCase();
  const loginHash = digest(normalized);
  const now = currentTime();
  await dbRun("DELETE FROM login_attempts WHERE attempted_at < ?", [now - 15 * 60 * 1000]);
  const attempts = await dbGet("SELECT COUNT(*) AS n FROM login_attempts WHERE login_hash=?", [loginHash]) as { n: number };
  if (attempts.n >= 10) throw new AuthError("Too many sign-in attempts. Try again in 15 minutes.");
  const user = await accountForLogin(login);
  if (!user || !verifyPassword(password, user.password_hash)) {
    await dbRun("INSERT INTO login_attempts(login_hash,attempted_at) VALUES(?,?)", [loginHash, now]);
    throw new AuthError("The sign-in details were not recognized.");
  }
  await dbRun("DELETE FROM login_attempts WHERE login_hash=?", [loginHash]);
  await recordSecurityAudit(user.id, "account.login", { method: "password" });
  return establishSession(user);
}

async function establishSession(user: UserRecord) {
  const token = randomBytes(32).toString("base64url"); const now = currentTime();
  const expires = now + sessionLifetimeMs;
  await dbRun("INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)", [digest(token), user.id, expires, now]);
  setCookie(sessionCookie, token, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/", maxAge: sessionLifetimeMs / 1000 });
  deleteCookie(legacySessionCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
  return publicUser(user, await usageCount(user.id));
}

export async function getCurrentUser() {
  await authDatabaseReady();
  const currentToken = getCookie(sessionCookie);
  const token = currentToken ?? getCookie(legacySessionCookie);
  if (!token) return null;
  const now = currentTime(); const tokenHash = digest(token);
  const row = await dbGet("SELECT u.*,s.expires_at AS session_expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? LIMIT 1", [tokenHash, now]) as (UserRecord & { session_expires_at: number }) | undefined;
  if (!row) {
    await dbRun("DELETE FROM sessions WHERE token_hash=?", [tokenHash]);
    deleteCookie(sessionCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
    deleteCookie(legacySessionCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
    return null;
  }
  if (!currentToken) {
    setCookie(sessionCookie, token, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/", maxAge: Math.max(1, (row.session_expires_at - now) / 1000) });
    deleteCookie(legacySessionCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
  }
  if (row.plan !== "Free" && row.plan_expires_at != null && row.plan_expires_at <= now) {
    await dbRun("UPDATE users SET plan='Free',plan_expires_at=NULL,updated_at=? WHERE id=?", [now, row.id]);
    row.plan = "Free"; row.plan_expires_at = null;
  }
  return publicUser(row, await usageCount(row.id));
}

export async function signOut() {
  await authDatabaseReady();
  const tokens = [...new Set([getCookie(sessionCookie), getCookie(legacySessionCookie)].filter((token): token is string => !!token))];
  for (const token of tokens) {
    const session = await dbGet<{ user_id: string }>("SELECT user_id FROM sessions WHERE token_hash=?", [digest(token)]);
    if (session) await recordSecurityAudit(session.user_id, "account.logout");
    await dbRun("DELETE FROM sessions WHERE token_hash=?", [digest(token)]);
  }
  deleteCookie(sessionCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
  deleteCookie(legacySessionCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
  return { success: true };
}

export function googleLoginUrl(noticeVersion: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = googleRedirectUri();
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET || !redirectUri) throw new AuthError("Google sign-in is not configured. Add Google OAuth credentials and a registered callback URL.");
  const state = randomBytes(32).toString("base64url");
  if (noticeVersion !== PRIVACY_NOTICE_VERSION) throw new AuthError("Please review the current privacy notice before continuing with Google.");
  setCookie(noticeAckCookie, noticeVersion, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/", maxAge: 300 });
  setCookie(googleStateCookie, state, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/", maxAge: 300 });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: "openid email profile", state, prompt: "select_account" }).toString();
  return url.toString();
}

export async function completeGoogleLogin(code: string, returnedState: string) {
  await authDatabaseReady();
  const state = getCookie(googleStateCookie) ?? getCookie(legacyGoogleStateCookie);
  deleteCookie(googleStateCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
  deleteCookie(legacyGoogleStateCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
  const noticeVersion = getCookie(noticeAckCookie) ?? getCookie(legacyNoticeAckCookie);
  deleteCookie(noticeAckCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
  deleteCookie(legacyNoticeAckCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
  if (noticeVersion !== PRIVACY_NOTICE_VERSION) throw new AuthError("The privacy notice acknowledgement expired. Return to your account and restart Google sign-in.");
  if (!state || state.length !== returnedState.length || !timingSafeEqual(Buffer.from(state), Buffer.from(returnedState))) throw new AuthError("Google sign-in expired or could not be verified. Please try again.");
  const clientId = process.env.GOOGLE_CLIENT_ID, clientSecret = process.env.GOOGLE_CLIENT_SECRET, redirectUri = googleRedirectUri();
  if (!clientId || !clientSecret || !redirectUri) throw new AuthError("Google sign-in is not configured on this server.");
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", { method: "POST", redirect: "error", signal: AbortSignal.timeout(15000), headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }) });
  if (!tokenResponse.ok) throw new AuthError("Google could not complete sign-in. Please try again.");
  const tokens = await tokenResponse.json() as { access_token?: string };
  if (!tokens.access_token) throw new AuthError("Google did not return an access token.");
  const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${tokens.access_token}` }, redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!profileResponse.ok) throw new AuthError("Google profile verification failed. Please try again.");
  const profile = await profileResponse.json() as { sub?: string; email?: string; email_verified?: boolean; name?: string };
  if (!profile.sub || !profile.email || profile.email_verified !== true) throw new AuthError("Google did not provide a verified email address.");
  const email = profile.email.toLowerCase();
  const existing = await dbGet("SELECT * FROM users WHERE lower(email)=lower(?)", [email]) as UserRecord | undefined;
  if (existing) {
    if (existing.role !== "user") throw new AuthError("This Google account cannot sign in to the administrator portal.");
    await recordSecurityAudit(existing.id, "account.login", { method: "google" });
    await recordSecurityAudit(existing.id, "privacy_notice.acknowledged", { version: PRIVACY_NOTICE_VERSION });
    return establishSession(existing);
  }
  const id = randomBytes(16).toString("hex"), now = currentTime();
  const randomPassword = hashPassword(randomBytes(48).toString("base64url"));
  await dbTransaction(async (tx) => {
    await tx.run("INSERT INTO users(id,login,email,display_name,password_hash,auth_provider,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,'google',1,?,?)", [id, email, email, profile.name?.slice(0,100) || email.split("@")[0] || "QuickDPDP user", randomPassword, now, now]);
    await tx.run("INSERT INTO security_audit_events(user_id,event_type,event_at,details) VALUES(?,?,?,?)", [id, "account.created", now, JSON.stringify({ method: "google" })]);
    await tx.run("INSERT INTO security_audit_events(user_id,event_type,event_at,details) VALUES(?,?,?,?)", [id, "privacy_notice.acknowledged", now, JSON.stringify({ version: PRIVACY_NOTICE_VERSION })]);
  });
  return establishSession(await dbGet("SELECT * FROM users WHERE id=?", [id]) as UserRecord);
}

export async function requireUser(admin = false) {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Sign in to continue.");
  if (admin && user.role !== "admin") throw new AuthError("Administrator access is required.");
  if (admin && user.mustChangePassword) throw new AuthError("Change the initial admin password before managing promo codes.");
  return user;
}

export async function reserveScan(userId: string, saveCheckpoint?: (tx: Transaction) => Promise<void>) {
  await authDatabaseReady();
  await dbTransaction(async (tx) => {
    const user = await tx.get<UserRecord>("SELECT * FROM users WHERE id=? FOR UPDATE", [userId]);
    if (!user) throw new AuthError("Sign in to scan.");
    const activePlan = user.plan !== "Free" && user.plan_expires_at != null && user.plan_expires_at > currentTime() ? user.plan : "Free";
    const used = (await tx.get<{ n: number }>("SELECT COUNT(*) AS n FROM scan_usage WHERE user_id=? AND created_at>=?", [userId, monthStart()]))?.n ?? 0;
    const limit = planLimits[activePlan];
    if (used >= limit) throw new AuthError(`Your ${activePlan} plan has used ${used} of ${limit} scans this month. Redeem an upgrade code to continue.`);
    await tx.run("INSERT INTO scan_usage(user_id,created_at) VALUES(?,?)", [userId, currentTime()]);
    await saveCheckpoint?.(tx);
  });
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  await authDatabaseReady();
  const user = await dbGet("SELECT * FROM users WHERE id=?", [userId]) as UserRecord | undefined;
  const firstPasswordForGoogle = user?.auth_provider === "google" && !!user.must_change_password;
  if (!user || (!firstPasswordForGoogle && !verifyPassword(currentPassword, user.password_hash))) throw new AuthError("Current password is incorrect.");
  await dbRun("UPDATE users SET password_hash=?,auth_provider='password',must_change_password=0,updated_at=? WHERE id=?", [hashPassword(newPassword), currentTime(), userId]);
  await recordSecurityAudit(userId, "account.password_changed");
  await dbRun("DELETE FROM sessions WHERE user_id=?", [userId]);
  return establishSession(await dbGet("SELECT * FROM users WHERE id=?", [userId]) as UserRecord);
}

export async function updateProfile(userId: string, input: { email: string; displayName: string; password: string }) {
  await authDatabaseReady();
  const user = await dbGet("SELECT * FROM users WHERE id=?", [userId]) as UserRecord | undefined;
  if (!user) throw new AuthError("Sign in to continue.");
  if (user.auth_provider === "google") {
    if (input.email.trim().toLowerCase() !== user.email.toLowerCase()) throw new AuthError("For Google accounts, contact the privacy address to request an email change. You can update your display name here.");
  } else if (!verifyPassword(input.password, user.password_hash)) throw new AuthError("Password confirmation is incorrect.");
  const email = input.email.trim().toLowerCase();
  await dbRun("UPDATE users SET email=?,login=?,display_name=?,updated_at=? WHERE id=?", [email, email, input.displayName.trim(), currentTime(), userId]);
  await recordSecurityAudit(userId, "account.profile_updated");
  return publicUser(await dbGet("SELECT * FROM users WHERE id=?", [userId]) as UserRecord, await usageCount(userId));
}

export async function deleteAccount(userId: string, password: string, confirmation: string) {
  await authDatabaseReady();
  if (confirmation !== "DELETE") throw new AuthError("Type DELETE to confirm account removal.");
  const user = await dbGet("SELECT * FROM users WHERE id=? AND role='user'", [userId]) as UserRecord | undefined;
  if (!user || (user.auth_provider === "password" && !verifyPassword(password, user.password_hash))) throw new AuthError("Password confirmation is incorrect.");
  await recordSecurityAudit(userId, "account.deleted");
  await dbRun("DELETE FROM users WHERE id=?", [userId]);
  const token = getCookie(sessionCookie) ?? getCookie(legacySessionCookie);
  if (token) await dbRun("DELETE FROM sessions WHERE token_hash=?", [digest(token)]);
  deleteCookie(sessionCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
  deleteCookie(legacySessionCookie, { httpOnly: true, secure: secureCookiesForRequest(), sameSite: "lax", path: "/" });
  return { success: true };
}

export async function redeemPromo(userId: string, rawCode: string) {
  await authDatabaseReady();
  const code = rawCode.trim().toUpperCase(); const now = currentTime();
  const promo = await dbGet("SELECT * FROM promo_codes WHERE lower(code)=lower(?) AND active=1", [code]) as { code: string; plan: "Starter" | "Pro"; duration_days: number; max_redemptions: number | null; expires_at: number | null } | undefined;
  if (!promo || (promo.expires_at != null && promo.expires_at <= now)) throw new AuthError("This promo code is invalid or expired.");
  if (promo.max_redemptions != null) {
    const count = await dbGet("SELECT COUNT(*) AS n FROM promo_redemptions WHERE code=?", [promo.code]) as { n: number };
    if (count.n >= promo.max_redemptions) throw new AuthError("This promo code has reached its redemption limit.");
  }
  const already = await dbGet("SELECT 1 AS ok FROM promo_redemptions WHERE code=? AND user_id=?", [promo.code, userId]);
  if (already) throw new AuthError("This account has already used that promo code.");
  const expiry = now + promo.duration_days * 24 * 60 * 60 * 1000;
  await dbTransaction(async (tx) => {
    await tx.run("INSERT INTO promo_redemptions(code,user_id,redeemed_at) VALUES(?,?,?)", [promo.code, userId, now]);
    await tx.run("UPDATE users SET plan=?,plan_expires_at=?,updated_at=? WHERE id=?", [promo.plan, expiry, now, userId]);
  });
  return publicUser(await dbGet("SELECT * FROM users WHERE id=?", [userId]) as UserRecord, await usageCount(userId));
}

export async function listPromoCodes() {
  await authDatabaseReady();
  await requireUser(true);
  return dbAll<PromoCodeListing>(`SELECT p.code,p.plan,p.duration_days AS durationDays,p.max_redemptions AS maxRedemptions,
    p.expires_at AS expiresAt,p.active,p.created_at AS createdAt,COUNT(r.user_id) AS redemptions
    FROM promo_codes p LEFT JOIN promo_redemptions r ON r.code=p.code GROUP BY p.code ORDER BY p.created_at DESC`);
}

export async function createPromo(input: { code: string; plan: "Starter" | "Pro"; durationDays: number; maxRedemptions: number | null; expiresAt: number | null }, adminId: string) {
  await authDatabaseReady();
  await dbRun("INSERT INTO promo_codes(code,plan,duration_days,max_redemptions,expires_at,active,created_at,created_by) VALUES(?,?,?,?,?,1,?,?)", [input.code.trim().toUpperCase(), input.plan, input.durationDays, input.maxRedemptions, input.expiresAt, currentTime(), adminId]);
  return { success: true };
}

export async function setPromoActive(code: string, active: boolean) {
  await authDatabaseReady();
  await requireUser(true);
  await dbRun("UPDATE promo_codes SET active=? WHERE lower(code)=lower(?)", [active ? 1 : 0, code]);
  return { success: true };
}

export async function exportAccountData(userId: string) {
  await authDatabaseReady();
  const user = await requireUser();
  if (user.id !== userId) throw new AuthError("Sign in to continue.");
  await recordSecurityAudit(userId, "account.data_exported");
  const record = await dbGet<ExportedAccount>("SELECT id,login,email,display_name AS displayName,role,plan,plan_expires_at AS planExpiresAt,created_at AS createdAt FROM users WHERE id=?", [userId]);
  const redemptions = await dbAll<ExportedRedemption>("SELECT code,redeemed_at AS redeemedAt FROM promo_redemptions WHERE user_id=? ORDER BY redeemed_at DESC", [userId]);
  const scanUsage = await dbAll<ExportedScanUsage>("SELECT created_at AS scannedAt FROM scan_usage WHERE user_id=? ORDER BY created_at DESC", [userId]);
  const securityEvents = await dbAll<ExportedAuditEvent>("SELECT event_type AS eventType,event_at AS eventAt,details FROM security_audit_events WHERE user_id=? ORDER BY event_at DESC", [userId]);
  const scanHistory = await dbAll<ExportedScanRecord>(`SELECT id,input_url AS inputUrl,phase,error,target_json AS targetJson,queue_json AS queueJson,
    pages_json AS pagesJson,context_json AS contextJson,checks_json AS checksJson,summary_json AS summaryJson,log_json AS logJson,
    discovered,created_at AS createdAt,updated_at AS updatedAt,completed_at AS completedAt
    FROM scan_history WHERE user_id=? ORDER BY created_at DESC`, [userId]);
  const parseJson = (value: string | null): ExportJson => { if (value == null) return null; try { return JSON.parse(value) as ExportJson; } catch { return null; } };
  return { account: record, providerSettings: await getPublicProviderSettings(userId), promoRedemptions: redemptions, scanUsage, securityEvents,
    scanHistory: scanHistory.map((scan) => ({ ...scan, target: parseJson(scan.targetJson), queue: parseJson(scan.queueJson), pages: parseJson(scan.pagesJson), context: parseJson(scan.contextJson), checks: parseJson(scan.checksJson), summary: parseJson(scan.summaryJson), log: parseJson(scan.logJson) })) };
}

export function requestMetadata() { return { ip: getRequestIP() ?? "unknown" }; }
