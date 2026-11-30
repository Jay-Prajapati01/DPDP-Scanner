import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { deleteCookie, getCookie, getRequestIP, setCookie } from "@tanstack/react-start/server";

try { process.loadEnvFile(); } catch { /* production injects secrets through its runtime environment */ }

const sessionCookie = "cleardata_session";
const sessionLifetimeMs = 30 * 24 * 60 * 60 * 1000;
const secureCookies = process.env.NODE_ENV === "production" || process.env.COOKIE_SECURE === "true";
const dbPath = resolve(process.env.CLEARDATA_DB_PATH || resolve(import.meta.dirname, "../data/cleardata.sqlite"));
mkdirSync(dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA secure_delete = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE, display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
    auth_provider TEXT NOT NULL DEFAULT 'password' CHECK(auth_provider IN ('password','google')),
    plan TEXT NOT NULL DEFAULT 'Free' CHECK(plan IN ('Free','Starter','Pro')),
    plan_expires_at INTEGER, must_change_password INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS promo_codes (
    code TEXT PRIMARY KEY COLLATE NOCASE, plan TEXT NOT NULL CHECK(plan IN ('Starter','Pro')),
    duration_days INTEGER NOT NULL CHECK(duration_days BETWEEN 1 AND 3650),
    max_redemptions INTEGER, expires_at INTEGER, active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL, created_by TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS promo_redemptions (
    code TEXT NOT NULL REFERENCES promo_codes(code) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    redeemed_at INTEGER NOT NULL, PRIMARY KEY(code,user_id)
  );
  CREATE TABLE IF NOT EXISTS login_attempts (
    login_hash TEXT NOT NULL, attempted_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS scan_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL
  );
`);
const userColumnNames = new Set((db.prepare("PRAGMA table_info(users)").all() as { name: string }[]).map((column) => column.name));
if (!userColumnNames.has("auth_provider")) db.exec("ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'password' CHECK(auth_provider IN ('password','google'))");
db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
db.prepare("DELETE FROM scan_usage WHERE created_at<?").run(Date.now() - 400 * 24 * 60 * 60 * 1000);
db.prepare("DELETE FROM login_attempts WHERE attempted_at<?").run(Date.now() - 15 * 60 * 1000);

export class AuthError extends Error {}

const adminLogin = process.env.DPDP_ADMIN_USERNAME?.trim();
const adminPassword = process.env.DPDP_ADMIN_PASSWORD;
if (adminLogin && adminPassword) {
  const now = Date.now();
  const existing = db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get() as { id: string } | undefined;
  if (!existing) {
    db.prepare("INSERT INTO users(id,login,email,display_name,password_hash,role,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,'admin',1,?,?)")
      .run(randomBytes(16).toString("hex"), adminLogin, `${adminLogin.toLowerCase()}@cleardata.local`, "ClearData Admin", hashPassword(adminPassword), now, now);
  }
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
const planLimits = { Free: 3, Starter: 20, Pro: 100 } as const;
function monthStart() { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); }
function usageCount(userId: string) {
  return (db.prepare("SELECT COUNT(*) AS n FROM scan_usage WHERE user_id=? AND created_at>=?").get(userId, monthStart()) as { n: number }).n;
}
export function publicUser(u: UserRecord, scansUsed = 0) {
  const expired = u.plan !== "Free" && u.plan_expires_at != null && u.plan_expires_at <= currentTime();
  return { id: u.id, login: u.login, email: u.email, displayName: u.display_name,
    role: u.role, authProvider: u.auth_provider, hasPassword: u.auth_provider === "password", plan: expired ? "Free" : u.plan, planExpiresAt: expired ? null : u.plan_expires_at,
    mustChangePassword: !!u.must_change_password, createdAt: u.created_at, scansUsed, scanLimit: planLimits[expired ? "Free" : u.plan] };
}

export function createAccount(input: { email: string; displayName: string; password: string }) {
  const email = input.email.trim().toLowerCase();
  const id = randomBytes(16).toString("hex"); const now = currentTime();
  db.prepare("INSERT INTO users(id,login,email,display_name,password_hash,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
    .run(id, email, email, input.displayName.trim(), hashPassword(input.password), now, now);
  return establishSession(db.prepare("SELECT * FROM users WHERE id=?").get(id) as UserRecord);
}

function accountForLogin(login: string) {
  return db.prepare("SELECT * FROM users WHERE login=? COLLATE NOCASE OR id=? LIMIT 1").get(login.trim(), login.trim()) as UserRecord | undefined;
}

export function signIn(login: string, password: string) {
  const normalized = login.trim().toLowerCase();
  const loginHash = digest(normalized);
  const now = currentTime();
  db.prepare("DELETE FROM login_attempts WHERE attempted_at < ?").run(now - 15 * 60 * 1000);
  const attempts = db.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE login_hash=?").get(loginHash) as { n: number };
  if (attempts.n >= 10) throw new AuthError("Too many sign-in attempts. Try again in 15 minutes.");
  const user = accountForLogin(login);
  if (!user || !verifyPassword(password, user.password_hash)) {
    db.prepare("INSERT INTO login_attempts(login_hash,attempted_at) VALUES(?,?)").run(loginHash, now);
    throw new AuthError("The sign-in details were not recognized.");
  }
  db.prepare("DELETE FROM login_attempts WHERE login_hash=?").run(loginHash);
  return establishSession(user);
}

function establishSession(user: UserRecord) {
  const token = randomBytes(32).toString("base64url"); const now = currentTime();
  const expires = now + sessionLifetimeMs;
  db.prepare("INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)").run(digest(token), user.id, expires, now);
  setCookie(sessionCookie, token, { httpOnly: true, secure: secureCookies, sameSite: "lax", path: "/", maxAge: sessionLifetimeMs / 1000 });
  return publicUser(user, usageCount(user.id));
}

export function getCurrentUser() {
  const token = getCookie(sessionCookie);
  if (!token) return null;
  const now = currentTime(); const tokenHash = digest(token);
  const row = db.prepare("SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? LIMIT 1").get(tokenHash, now) as UserRecord | undefined;
  if (!row) { db.prepare("DELETE FROM sessions WHERE token_hash=?").run(tokenHash); return null; }
  if (row.plan !== "Free" && row.plan_expires_at != null && row.plan_expires_at <= now) {
    db.prepare("UPDATE users SET plan='Free',plan_expires_at=NULL,updated_at=? WHERE id=?").run(now, row.id);
    row.plan = "Free"; row.plan_expires_at = null;
  }
  return publicUser(row, usageCount(row.id));
}

export function signOut() {
  const token = getCookie(sessionCookie);
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash=?").run(digest(token));
  deleteCookie(sessionCookie, { httpOnly: true, secure: secureCookies, sameSite: "lax", path: "/" });
  return { success: true };
}

export function googleLoginUrl() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI;
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET || !redirectUri) throw new AuthError("Google sign-in is not configured. Add Google OAuth credentials and a registered callback URL.");
  const state = randomBytes(32).toString("base64url");
  setCookie("cleardata_google_state", state, { httpOnly: true, secure: secureCookies, sameSite: "lax", path: "/", maxAge: 300 });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: "openid email profile", state, prompt: "select_account" }).toString();
  return url.toString();
}

export async function completeGoogleLogin(code: string, returnedState: string) {
  const state = getCookie("cleardata_google_state");
  deleteCookie("cleardata_google_state", { httpOnly: true, secure: secureCookies, sameSite: "lax", path: "/" });
  if (!state || state.length !== returnedState.length || !timingSafeEqual(Buffer.from(state), Buffer.from(returnedState))) throw new AuthError("Google sign-in expired or could not be verified. Please try again.");
  const clientId = process.env.GOOGLE_CLIENT_ID, clientSecret = process.env.GOOGLE_CLIENT_SECRET, redirectUri = process.env.GOOGLE_REDIRECT_URI;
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
  const existing = db.prepare("SELECT * FROM users WHERE email=? COLLATE NOCASE").get(email) as UserRecord | undefined;
  if (existing) {
    if (existing.role !== "user") throw new AuthError("This Google account cannot sign in to the administrator portal.");
    return establishSession(existing);
  }
  const id = randomBytes(16).toString("hex"), now = currentTime();
  const randomPassword = hashPassword(randomBytes(48).toString("base64url"));
  db.prepare("INSERT INTO users(id,login,email,display_name,password_hash,auth_provider,must_change_password,created_at,updated_at) VALUES(?,?,?,?,?,'google',1,?,?)")
    .run(id, email, email, profile.name?.slice(0,100) || email.split("@")[0] || "ClearData user", randomPassword, now, now);
  return establishSession(db.prepare("SELECT * FROM users WHERE id=?").get(id) as UserRecord);
}

export function requireUser(admin = false) {
  const user = getCurrentUser();
  if (!user) throw new AuthError("Sign in to continue.");
  if (admin && user.role !== "admin") throw new AuthError("Administrator access is required.");
  if (admin && user.mustChangePassword) throw new AuthError("Change the initial admin password before managing promo codes.");
  return user;
}

export function reserveScan(userId: string) {
  const user = db.prepare("SELECT * FROM users WHERE id=?").get(userId) as UserRecord | undefined;
  if (!user) throw new AuthError("Sign in to scan.");
  const activePlan = user.plan !== "Free" && user.plan_expires_at != null && user.plan_expires_at > currentTime() ? user.plan : "Free";
  const used = usageCount(userId); const limit = planLimits[activePlan];
  if (used >= limit) throw new AuthError(`Your ${activePlan} plan has used ${used} of ${limit} scans this month. Redeem an upgrade code to continue.`);
  db.prepare("INSERT INTO scan_usage(user_id,created_at) VALUES(?,?)").run(userId, currentTime());
}

export function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const user = db.prepare("SELECT * FROM users WHERE id=?").get(userId) as UserRecord | undefined;
  const firstPasswordForGoogle = user?.auth_provider === "google" && !!user.must_change_password;
  if (!user || (!firstPasswordForGoogle && !verifyPassword(currentPassword, user.password_hash))) throw new AuthError("Current password is incorrect.");
  db.prepare("UPDATE users SET password_hash=?,auth_provider='password',must_change_password=0,updated_at=? WHERE id=?").run(hashPassword(newPassword), currentTime(), userId);
  db.prepare("DELETE FROM sessions WHERE user_id=?").run(userId);
  return establishSession(db.prepare("SELECT * FROM users WHERE id=?").get(userId) as UserRecord);
}

export function updateProfile(userId: string, input: { email: string; displayName: string; password: string }) {
  const user = db.prepare("SELECT * FROM users WHERE id=?").get(userId) as UserRecord | undefined;
  if (!user) throw new AuthError("Sign in to continue.");
  if (user.auth_provider === "google") {
    if (input.email.trim().toLowerCase() !== user.email.toLowerCase()) throw new AuthError("For Google accounts, contact the privacy address to request an email change. You can update your display name here.");
  } else if (!verifyPassword(input.password, user.password_hash)) throw new AuthError("Password confirmation is incorrect.");
  const email = input.email.trim().toLowerCase();
  db.prepare("UPDATE users SET email=?,login=?,display_name=?,updated_at=? WHERE id=?").run(email, email, input.displayName.trim(), currentTime(), userId);
  return publicUser(db.prepare("SELECT * FROM users WHERE id=?").get(userId) as UserRecord, usageCount(userId));
}

export function deleteAccount(userId: string, password: string, confirmation: string) {
  if (confirmation !== "DELETE") throw new AuthError("Type DELETE to confirm account removal.");
  const user = db.prepare("SELECT * FROM users WHERE id=? AND role='user'").get(userId) as UserRecord | undefined;
  if (!user || (user.auth_provider === "password" && !verifyPassword(password, user.password_hash))) throw new AuthError("Password confirmation is incorrect.");
  db.prepare("DELETE FROM users WHERE id=?").run(userId);
  const token = getCookie(sessionCookie);
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash=?").run(digest(token));
  deleteCookie(sessionCookie, { httpOnly: true, secure: secureCookies, sameSite: "lax", path: "/" });
  return { success: true };
}

export function redeemPromo(userId: string, rawCode: string) {
  const code = rawCode.trim().toUpperCase(); const now = currentTime();
  const promo = db.prepare("SELECT * FROM promo_codes WHERE code=? COLLATE NOCASE AND active=1").get(code) as { code: string; plan: "Starter" | "Pro"; duration_days: number; max_redemptions: number | null; expires_at: number | null } | undefined;
  if (!promo || (promo.expires_at != null && promo.expires_at <= now)) throw new AuthError("This promo code is invalid or expired.");
  if (promo.max_redemptions != null) {
    const count = db.prepare("SELECT COUNT(*) AS n FROM promo_redemptions WHERE code=?").get(promo.code) as { n: number };
    if (count.n >= promo.max_redemptions) throw new AuthError("This promo code has reached its redemption limit.");
  }
  const already = db.prepare("SELECT 1 AS ok FROM promo_redemptions WHERE code=? AND user_id=?").get(promo.code, userId);
  if (already) throw new AuthError("This account has already used that promo code.");
  const expiry = now + promo.duration_days * 24 * 60 * 60 * 1000;
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("INSERT INTO promo_redemptions(code,user_id,redeemed_at) VALUES(?,?,?)").run(promo.code, userId, now);
    db.prepare("UPDATE users SET plan=?,plan_expires_at=?,updated_at=? WHERE id=?").run(promo.plan, expiry, now, userId);
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  return publicUser(db.prepare("SELECT * FROM users WHERE id=?").get(userId) as UserRecord, usageCount(userId));
}

export function listPromoCodes() {
  requireUser(true);
  return db.prepare(`SELECT p.code,p.plan,p.duration_days AS durationDays,p.max_redemptions AS maxRedemptions,
    p.expires_at AS expiresAt,p.active,p.created_at AS createdAt,COUNT(r.user_id) AS redemptions
    FROM promo_codes p LEFT JOIN promo_redemptions r ON r.code=p.code GROUP BY p.code ORDER BY p.created_at DESC`).all();
}

export function createPromo(input: { code: string; plan: "Starter" | "Pro"; durationDays: number; maxRedemptions: number | null; expiresAt: number | null }, adminId: string) {
  db.prepare("INSERT INTO promo_codes(code,plan,duration_days,max_redemptions,expires_at,active,created_at,created_by) VALUES(?,?,?,?,?,1,?,?)")
    .run(input.code.trim().toUpperCase(), input.plan, input.durationDays, input.maxRedemptions, input.expiresAt, currentTime(), adminId);
  return { success: true };
}

export function setPromoActive(code: string, active: boolean) {
  requireUser(true);
  db.prepare("UPDATE promo_codes SET active=? WHERE code=?").run(active ? 1 : 0, code);
  return { success: true };
}

export function exportAccountData(userId: string) {
  const user = requireUser();
  if (user.id !== userId) throw new AuthError("Sign in to continue.");
  const record = db.prepare("SELECT id,login,email,display_name AS displayName,role,plan,plan_expires_at AS planExpiresAt,created_at AS createdAt FROM users WHERE id=?").get(userId);
  const redemptions = db.prepare("SELECT code,redeemed_at AS redeemedAt FROM promo_redemptions WHERE user_id=? ORDER BY redeemed_at DESC").all(userId);
  const scanUsage = db.prepare("SELECT created_at AS scannedAt FROM scan_usage WHERE user_id=? ORDER BY created_at DESC").all(userId);
  return { account: record, promoRedemptions: redemptions, scanUsage };
}

export function requestMetadata() { return { ip: getRequestIP() ?? "unknown" }; }
