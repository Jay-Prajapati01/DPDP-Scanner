import { DatabaseSync } from "node:sqlite";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { Pool } = pg;
const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const projectRoot = resolve(backendRoot, "..");
try { process.loadEnvFile(resolve(backendRoot, ".env")); } catch { /* require env from caller instead */ }

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is missing. Put the Supabase Session Pooler connection string in backend/.env first.");
if (!/^postgres(?:ql)?:\/\//i.test(databaseUrl)) throw new Error("DATABASE_URL must be a PostgreSQL connection string.");

const sqlitePath = resolve(backendRoot, "data/cleardata.sqlite");
const migrationDirectory = resolve(projectRoot, "supabase/migrations");
if (!existsSync(sqlitePath)) throw new Error("Local SQLite database was not found; no rows were imported.");

const tables = ["users", "sessions", "promo_codes", "promo_redemptions", "login_attempts", "scan_usage", "user_provider_settings"];
const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
const pool = new Pool({ connectionString: databaseUrl, max: 1, ssl: { ca: readFileSync(resolve(backendRoot, "certs/supabase-root.crt"), "utf8"), rejectUnauthorized: true } });

try {
  for (const name of readdirSync(migrationDirectory).filter((file) => file.endsWith(".sql")).sort()) {
    await pool.query(readFileSync(resolve(migrationDirectory, name), "utf8"));
  }
  const destinationCounts = await pool.query(`SELECT
    (SELECT COUNT(*) FROM public.users) AS users,
    (SELECT COUNT(*) FROM public.sessions) AS sessions,
    (SELECT COUNT(*) FROM public.promo_codes) AS promo_codes,
    (SELECT COUNT(*) FROM public.promo_redemptions) AS promo_redemptions,
    (SELECT COUNT(*) FROM public.login_attempts) AS login_attempts,
    (SELECT COUNT(*) FROM public.scan_usage) AS scan_usage,
    (SELECT COUNT(*) FROM public.user_provider_settings) AS user_provider_settings`);
  if (Object.values(destinationCounts.rows[0]).some((count) => Number(count) > 0)) {
    throw new Error("The Supabase database already contains ClearData rows. Import stopped without changing any data; use an empty project or review a deliberate merge first.");
  }

  const sourceTables = new Set(sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((row) => row.name));
  const rowSets = new Map(tables.map((table) => [table, sourceTables.has(table) ? sqlite.prepare(`SELECT * FROM "${table}"`).all() : []]));
  const sourceCounts = Object.fromEntries([...rowSets].map(([table, rows]) => [table, rows.length]));
  await pool.query("BEGIN");
  try {
    for (const table of tables) {
      const rows = rowSets.get(table);
      if (!rows?.length) continue;
      const columns = sqlite.prepare(`PRAGMA table_info("${table}")`).all().map((column) => column.name);
      const columnList = columns.map((column) => `"${column}"`).join(", ");
      const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
      const insert = `INSERT INTO public."${table}" (${columnList}) VALUES (${placeholders})`;
      for (const row of rows) await pool.query(insert, columns.map((column) => row[column] ?? null));
    }
    await pool.query(`SELECT setval(pg_get_serial_sequence('public.scan_usage', 'id'),
      COALESCE((SELECT MAX(id) FROM public.scan_usage), 1),
      EXISTS (SELECT 1 FROM public.scan_usage))`);
    await pool.query("COMMIT");
  } catch (error) {
    await pool.query("ROLLBACK");
    throw error;
  }
  console.log(`SQLite rows imported successfully: ${tables.map((table) => `${table}=${sourceCounts[table]}`).join(", ")}`);
  console.log("The local SQLite file was left unchanged as a backup.");
} finally {
  sqlite.close();
  await pool.end();
}
