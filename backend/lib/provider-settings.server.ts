import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { dbGet, dbRun } from "./database.server";
import { defaultProviders, type ProviderSettings } from "./providers";

export class ProviderSettingsError extends Error {}

export type PublicProviderSettings = Omit<ProviderSettings, "scraperKey" | "aiKey"> & {
  scraperConnected: boolean;
  aiConnected: boolean;
  scraperKeySource: "account" | "server" | null;
  aiKeySource: "account" | "server" | null;
};

type StoredProviderSettings = ProviderSettings;
type EncryptedRow = { encrypted_config: string; iv: string; auth_tag: string };
type SaveProviderSettings = Omit<ProviderSettings, "scraperKey" | "aiKey"> & {
  scraperKey: string;
  aiKey: string;
  clearScraperKey: boolean;
  clearAiKey: boolean;
};

function encryptionKey() {
  const configured = process.env.PROVIDER_SETTINGS_ENCRYPTION_KEY?.trim();
  if (!configured) throw new ProviderSettingsError("Provider-key encryption is not configured. Set PROVIDER_SETTINGS_ENCRYPTION_KEY on the server.");
  const key = /^[0-9a-f]{64}$/i.test(configured)
    ? Buffer.from(configured, "hex")
    : Buffer.from(configured, "base64");
  if (key.length !== 32) throw new ProviderSettingsError("PROVIDER_SETTINGS_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  return key;
}

function encryptSettings(settings: StoredProviderSettings) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(settings), "utf8"), cipher.final()]);
  return { encrypted_config: ciphertext.toString("base64"), iv: iv.toString("base64"), auth_tag: cipher.getAuthTag().toString("base64") };
}

function decryptSettings(row: EncryptedRow): StoredProviderSettings {
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(row.iv, "base64"));
    decipher.setAuthTag(Buffer.from(row.auth_tag, "base64"));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(row.encrypted_config, "base64")), decipher.final()]).toString("utf8");
    const value = JSON.parse(plaintext) as Partial<StoredProviderSettings>;
    if ((value.scraper !== "crawl4ai" && value.scraper !== "firecrawl") || typeof value.scraperBase !== "string" || typeof value.aiBase !== "string" || typeof value.aiModel !== "string" || typeof value.scraperKey !== "string" || typeof value.aiKey !== "string") throw new Error("Invalid encrypted settings payload");
    return value as StoredProviderSettings;
  } catch (error) {
    if (error instanceof ProviderSettingsError) throw error;
    throw new ProviderSettingsError("Saved provider settings could not be decrypted. Check that the server is using the original PROVIDER_SETTINGS_ENCRYPTION_KEY.");
  }
}

async function readSettings(userId: string): Promise<StoredProviderSettings> {
  const row = await dbGet<EncryptedRow>("SELECT encrypted_config,iv,auth_tag FROM user_provider_settings WHERE user_id=?", [userId]);
  return row ? decryptSettings(row) : { ...defaultProviders };
}

function environmentKey(settings: StoredProviderSettings, service: "scraper" | "ai") {
  if (service === "scraper") {
    if (settings.scraper === "crawl4ai" && settings.scraperBase === "https://api.crawl4ai.com") return process.env.CRAWL4AI_API_KEY || "";
    if (settings.scraper === "firecrawl" && settings.scraperBase === "https://api.firecrawl.dev/v2") return process.env.FIRECRAWL_API_KEY || "";
    return "";
  }
  return settings.aiBase === "https://api.groq.com/openai/v1" ? process.env.GROQ_API_KEY || "" : "";
}

export async function resolveProviderSettings(userId: string): Promise<ProviderSettings> {
  const settings = await readSettings(userId);
  return {
    ...settings,
    scraperKey: settings.scraperKey || environmentKey(settings, "scraper"),
    aiKey: settings.aiKey || environmentKey(settings, "ai"),
  };
}

export async function getPublicProviderSettings(userId: string): Promise<PublicProviderSettings> {
  const settings = await readSettings(userId);
  const scraperKeySource = settings.scraperKey ? "account" : environmentKey(settings, "scraper") ? "server" : null;
  const aiKeySource = settings.aiKey ? "account" : environmentKey(settings, "ai") ? "server" : null;
  return {
    scraper: settings.scraper,
    scraperBase: settings.scraperBase,
    aiBase: settings.aiBase,
    aiModel: settings.aiModel,
    scraperConnected: !!scraperKeySource,
    aiConnected: !!aiKeySource,
    scraperKeySource,
    aiKeySource,
  };
}

export async function saveProviderSettings(userId: string, input: SaveProviderSettings) {
  const current = await readSettings(userId);
  const next: StoredProviderSettings = {
    scraper: input.scraper,
    scraperBase: input.scraperBase.trim().replace(/\/$/, ""),
    scraperKey: input.clearScraperKey ? "" : input.scraperKey.trim() || current.scraperKey,
    aiBase: input.aiBase.trim().replace(/\/$/, ""),
    aiKey: input.clearAiKey ? "" : input.aiKey.trim() || current.aiKey,
    aiModel: input.aiModel.trim(),
  };
  const encrypted = encryptSettings(next);
  await dbRun(`INSERT INTO user_provider_settings(user_id,encrypted_config,iv,auth_tag,updated_at)
    VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET encrypted_config=excluded.encrypted_config,
    iv=excluded.iv,auth_tag=excluded.auth_tag,updated_at=excluded.updated_at`,
  [userId, encrypted.encrypted_config, encrypted.iv, encrypted.auth_tag, Date.now()]);
  return getPublicProviderSettings(userId);
}
