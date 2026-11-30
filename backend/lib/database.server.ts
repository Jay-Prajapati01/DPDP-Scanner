import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";

const { Pool, types } = pg;
const backendRoot = resolve(import.meta.dirname, "..");
try { process.loadEnvFile(resolve(backendRoot, ".env")); } catch { /* production injects secrets through its environment */ }

type Row = Record<string, unknown>;
type DbValue = string | number | bigint | boolean | null | Uint8Array;
type Queryable = { query: (query: string, values?: DbValue[]) => Promise<{ rows: Row[]; rowCount: number | null }> };
export type Transaction = {
  get: <T extends Row = Row>(query: string, values?: DbValue[]) => Promise<T | undefined>;
  all: <T extends Row = Row>(query: string, values?: DbValue[]) => Promise<T[]>;
  run: (query: string, values?: DbValue[]) => Promise<{ changes: number }>;
};

const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) throw new Error("DATABASE_URL is required. Configure the Supabase PostgreSQL Session Pooler connection string in the backend environment.");
if (!/^postgres(?:ql)?:\/\//i.test(connectionString)) throw new Error("DATABASE_URL must be a PostgreSQL connection string.");

// PostgreSQL BIGINT values in this app are Unix milliseconds and safely fit JS numbers.
types.setTypeParser(20, Number);
const pool = new Pool({ connectionString, max: 5, connectionTimeoutMillis: 5000, ssl: { ca: readFileSync(resolve(backendRoot, "certs/supabase-root.crt"), "utf8"), rejectUnauthorized: true } });
pool.on("error", () => console.error("[QuickDPDP] Supabase database connection error"));

function toPostgres(query: string) {
  let index = 0;
  return query.replace(/\?/g, () => `$${++index}`);
}

async function queryableGet<T extends Row>(client: Queryable, query: string, values: DbValue[] = []) {
  const result = await client.query(toPostgres(query), values);
  return result.rows[0] as T | undefined;
}

async function queryableAll<T extends Row>(client: Queryable, query: string, values: DbValue[] = []) {
  return (await client.query(toPostgres(query), values)).rows as T[];
}

async function queryableRun(client: Queryable, query: string, values: DbValue[] = []) {
  const result = await client.query(toPostgres(query), values);
  return { changes: result.rowCount ?? 0 };
}

let initialization: Promise<void> | undefined;

async function initializeDatabase() {
  const migrationDirectory = resolve(backendRoot, "../supabase/migrations");
  const migrations = readdirSync(migrationDirectory).filter((name) => name.endsWith(".sql")).sort();
  for (const name of migrations) await pool.query(readFileSync(resolve(migrationDirectory, name), "utf8"));

  await cleanExpiredRecords();
}

export function databaseReady() {
  return initialization ??= initializeDatabase().catch((error) => {
    initialization = undefined;
    throw error;
  });
}

async function cleanExpiredRecords(now = Date.now()) {
  const yearAgo = now - 365 * 24 * 60 * 60 * 1000;
  await pool.query("DELETE FROM sessions WHERE expires_at <= $1", [now]);
  await pool.query("DELETE FROM login_attempts WHERE attempted_at < $1", [now - 15 * 60 * 1000]);
  await pool.query("DELETE FROM scan_history WHERE created_at < $1", [yearAgo]);
  await pool.query("DELETE FROM scan_usage WHERE created_at < $1", [yearAgo]);
  await pool.query("DELETE FROM promo_redemptions WHERE redeemed_at < $1", [yearAgo]);
  await pool.query("DELETE FROM security_audit_events WHERE event_at < $1", [yearAgo]);
  await pool.query("DELETE FROM cookie_consents WHERE expires_at <= $1", [now]);
}

const retentionSweep = setInterval(() => {
  void databaseReady().then(() => cleanExpiredRecords()).catch(() => {
    console.error("[QuickDPDP] Scheduled retention cleanup failed.");
  });
}, 24 * 60 * 60 * 1000);
retentionSweep.unref?.();

export const databaseProvider = "supabase-postgres" as const;

export async function recordSecurityAudit(userId: string | null, eventType: string, details: Record<string, string | number | boolean> = {}) {
  if (!/^[a-z][a-z0-9_.-]{1,63}$/.test(eventType)) throw new Error("Invalid audit event type.");
  const safeDetails = Object.fromEntries(Object.entries(details).filter(([key, value]) => /^[a-z][a-z0-9_]{0,31}$/i.test(key) && ["string", "number", "boolean"].includes(typeof value)).slice(0, 12));
  await dbRun("INSERT INTO security_audit_events(user_id,event_type,event_at,details) VALUES(?,?,?,?)", [userId, eventType, Date.now(), JSON.stringify(safeDetails)]);
}

export async function dbGet<T extends Row = Row>(query: string, values: DbValue[] = []): Promise<T | undefined> {
  await databaseReady();
  return queryableGet<T>(pool, query, values);
}

export async function dbAll<T extends Row = Row>(query: string, values: DbValue[] = []): Promise<T[]> {
  await databaseReady();
  return queryableAll<T>(pool, query, values);
}

export async function dbRun(query: string, values: DbValue[] = []): Promise<{ changes: number }> {
  await databaseReady();
  return queryableRun(pool, query, values);
}

export async function dbTransaction<T>(operation: (tx: Transaction) => Promise<T>): Promise<T> {
  await databaseReady();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await operation({
      get: <R extends Row = Row>(query: string, values: DbValue[] = []) => queryableGet<R>(client, query, values),
      all: <R extends Row = Row>(query: string, values: DbValue[] = []) => queryableAll<R>(client, query, values),
      run: (query: string, values: DbValue[] = []) => queryableRun(client, query, values),
    });
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => { /* Preserve the original database error. */ });
    throw error;
  } finally {
    client.release();
  }
}
