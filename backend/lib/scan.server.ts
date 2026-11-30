import * as cheerio from "cheerio";
import { HIGHLIGHT_SCRIPT } from "./dpdp/highlight-script";
import type { ProviderSettings } from "./providers";
import type { PageFindings, PageKind, PageSignals, ScannedPage, SiteContext, TargetInfo } from "./dpdp/types";
import { explainBackendError } from "./public-error";

export class UserFacingError extends Error {}
export class TemporaryScanError extends UserFacingError {}

export function providerError(status: number, detail: string, retryAfter: string | null): string {
  const retry = retryAfter && /^\d+$/.test(retryAfter) ? ` Try again in ${retryAfter} seconds.` : " Wait for other requests to finish, then try again.";
  if (status === 429) {
    if (/concurren|requests at a time|calls running|parallel/i.test(detail)) return `The scraping or AI provider reports that its concurrent request limit is full.${retry} Other scans or services using the same key may occupy those slots.`;
    if (/credit|quota|exhaust|balance/i.test(detail)) return "The provider reports that its credit or quota limit has been reached. Check your provider account and usage.";
    return `The provider is limiting requests (HTTP 429).${retry} Check its usage dashboard if the problem continues.`;
  }
  if (status === 401 || status === 403) return `The provider rejected the API key or denied access (HTTP ${status}). Check the key, account permissions and selected provider.`;
  if (status === 402) return "The provider reports insufficient credits or a payment requirement (HTTP 402). Check your account balance.";
  if (status === 404) return "The provider endpoint or model was not found (HTTP 404). Check the base URL and, for AI, the model ID.";
  return `The provider request failed (HTTP ${status}). Check the provider status and configuration.`;
}

async function request(base: string, path: string, key: string, body: unknown) {
  if (!key) throw new UserFacingError("Add the API key in Provider settings.");
  const u = new URL(base);
  if (u.protocol !== "https:" || u.username || u.password || !/^[a-z0-9.-]+$/i.test(u.hostname) || /^[0-9.]+$/.test(u.hostname) || /(^localhost$|\.(local|internal|test)$)/i.test(u.hostname)) throw new UserFacingError("Provider URL must be a public HTTPS address.");
  const providerDns = await dnsLookup(u.hostname);
  if (!providerDns.ok || providerDns.ips.some(isPrivateIp)) throw new UserFacingError("Provider URL must resolve only to public network addresses.");
  const res = await fetch(`${base.replace(/\/$/, "")}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000), redirect: "error" }).catch(() => {
    throw new TemporaryScanError("The server could not reach the provider or the request timed out. Check the provider status and try again.");
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 5000);
    const service = path === "/chat/completions" ? "AI provider" : "Scraping provider";
    const operation = path === "/tools/scan" || path === "/map" ? "page discovery" : path === "/chat/completions" ? "AI analysis" : "page scraping";
    const message = `${service} (${u.hostname}), ${operation}: ${providerError(res.status, detail, res.headers.get("retry-after"))}`;
    const temporary = res.status >= 500 || res.status === 408 || (res.status === 429 && !/credit|quota|exhaust|balance/i.test(detail));
    if (temporary) throw new TemporaryScanError(message);
    throw new UserFacingError(message);
  }
  return res.json();
}

// ---------- URL validation ----------
export function normalizeUrl(raw: string): URL {
  let s = raw.trim();
  if (!s) throw new UserFacingError("Please enter a website URL.");
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  let u: URL;
  try { u = new URL(s); } catch { throw new UserFacingError("That doesn't look like a valid URL. Enter the address of a real website."); }
  const host = u.hostname.toLowerCase();
  if (u.username || u.password) throw new UserFacingError("Website URLs must not contain a username or password.");
  if (/(^|\.)example\.(com|net|org)$/.test(host)) throw new UserFacingError("This is a reserved example domain used for documentation, not a website to assess. Enter a real website URL.");
  if (!/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host) && !/^xn--/.test(host)) {
    throw new UserFacingError("That domain name is not valid. Enter the address of a real website.");
  }
  if (/^(localhost|.*\.local|.*\.internal|.*\.test|.*\.example|.*\.invalid)$/i.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    throw new UserFacingError("Only public websites can be scanned.");
  }
  u.hash = "";
  return u;
}

async function dnsLookup(host: string): Promise<{ ok: boolean; ips: string[]; nx: boolean }> {
  const ips: string[] = [];
  let nx = false;
  for (const type of ["A", "AAAA"]) {
    try {
      const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`, { headers: { accept: "application/dns-json" } });
      const j = (await r.json()) as { Status: number; Answer?: { type: number; data: string }[] };
      if (j.Status === 3) nx = true;
      for (const a of j.Answer ?? []) if (a.type === 1 || a.type === 28) ips.push(a.data);
    } catch { /* ignore one resolver failure */ }
  }
  return { ok: ips.length > 0, ips, nx };
}

function isPrivateIp(ip: string) {
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)?.slice(1).map(Number);
  if (v4) {
  const [a = 0, b = 0, c = 0] = v4;
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19 || b === 51 && c === 100)) ||
      (a === 203 && b === 0 && c === 113);
  }
  return /^(::1$|::ffff:|fc|fd|fe[89ab])/i.test(ip);
}

async function fetchPublicPage(start: URL): Promise<{ response: Response; ips: string[] }> {
  let current = start;
  for (let hop = 0; hop <= 5; hop++) {
    const dns = await dnsLookup(current.hostname);
    if (!dns.ok || dns.ips.some(isPrivateIp)) throw new UserFacingError("This website or its redirect points to a private or unreachable network address and cannot be scanned.");
    const response = await fetch(current.toString(), {
      redirect: "manual",
      signal: AbortSignal.timeout(12000),
      headers: { "user-agent": "Mozilla/5.0 (compatible; QuickDPDPScanner/1.0)", accept: "text/html,*/*" },
    });
    if (response.status < 300 || response.status >= 400) return { response, ips: dns.ips };
    const location = response.headers.get("location");
    if (!location || hop === 5) throw new UserFacingError("The website redirected too many times or returned an invalid redirect.");
    let next: URL;
    try { next = normalizeUrl(new URL(location, current).toString()); }
    catch (e) { if (e instanceof UserFacingError) throw e; throw new UserFacingError("The website redirected to an invalid address."); }
    if (current.protocol === "https:" && next.protocol !== "https:") throw new UserFacingError("The website redirects from HTTPS to an insecure connection, so it cannot be validated safely.");
    current = next;
  }
  throw new UserFacingError("The website redirected too many times.");
}

const PARKED = /(this domain (is|may be) for sale|buy this domain|domain is parked|parked free|parkingcrew|sedoparking|hugedomains|dan\.com|afternic|godaddy\.com\/domainsearch|domain has expired|future home of|website coming soon|account suspended)/i;

export async function validateTarget(raw: string): Promise<TargetInfo> {
  const u = normalizeUrl(raw);
  const dns = await dnsLookup(u.hostname);
  if (!dns.ok) {
    throw new UserFacingError(dns.nx
      ? `“${u.hostname}” does not exist — no DNS record was found. Please check the spelling and enter a valid URL.`
      : `“${u.hostname}” has no reachable address. Please enter a valid, live website URL.`);
  }
  if (dns.ips.some(isPrivateIp)) throw new UserFacingError("This domain points to a private network address and cannot be scanned.");

  let result: { response: Response; ips: string[] } | null = null;
  for (const scheme of [u.protocol]) {
    const attempt = new URL(u.toString()); attempt.protocol = scheme;
    try { result = await fetchPublicPage(attempt); break; }
    catch (e) { if (e instanceof UserFacingError) throw e; result = null; }
  }
  const res = result?.response ?? null;
  if (!res) throw new TemporaryScanError(`“${u.hostname}” did not respond. Try again when the website is reachable.`);
  if (res.status >= 500) throw new TemporaryScanError(`“${u.hostname}” returned HTTP ${res.status}. Try again when the website is working.`);
  if (res.status === 404 || res.status === 410) throw new UserFacingError(`That page was not found (error ${res.status}). Please enter a valid URL.`);
  if (res.status >= 400) throw new UserFacingError(`The website returned HTTP ${res.status}, so its content could not be validated. It may require access or block automated requests.`);
  const body = res.status < 400 ? (await res.text()).slice(0, 200_000) : "";
  const visible = body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  if (PARKED.test(visible) && visible.length < 6000) {
    throw new UserFacingError(`“${u.hostname}” looks like a parked or for-sale domain with no real website. Please enter the URL of a live project.`);
  }
  const finalUrl = res.url || u.toString();
  const f = normalizeUrl(finalUrl);
  return {
    inputUrl: raw, finalUrl, origin: f.origin, hostname: f.hostname,
    https: f.protocol === "https:", hsts: !!res.headers.get("strict-transport-security"),
    statusCode: res.status, ips: (result?.ips ?? dns.ips).slice(0, 4),
  };
}

// ---------- Discovery ----------
const KIND_RULES: [PageKind, RegExp][] = [
  ["privacy", /privacy|data-protection|dpdp|personal-data/i],
  ["cookie", /cookie/i],
  ["grievance", /grievance|redressal|dpo/i],
  ["terms", /terms|conditions|legal|tos\b/i],
  ["signup", /sign-?up|register|login|sign-?in|account|checkout|get-started|demo|contact-sales/i],
  ["contact", /contact|support|help/i],
  ["about", /about|company|mission/i],
];

export function classify(url: string, origin: string): PageKind {
  const path = url.replace(origin, "").split("?")[0] ?? "";
  if (path === "" || path === "/") return "home";
  for (const [k, re] of KIND_RULES) if (re.test(path)) return k;
  return "other";
}

export function extractPageLinks(html: string, baseUrl: string): string[] {
  const $ = cheerio.load(html);
  const links = new Set<string>();
  $("a[href], link[rel='sitemap'][href]").each((_, node) => {
    const href = $(node).attr("href");
    if (!href) return;
    try {
      const url = new URL(href, baseUrl);
      url.hash = "";
      if (["http:", "https:"].includes(url.protocol)) links.add(url.toString());
    } catch { /* ignore malformed and non-URL links */ }
  });
  return [...links];
}

export async function discoverPages(target: TargetInfo, maxPages: number, providers: ProviderSettings) {
  let links: string[] = [];
  try {
    if (providers.scraper === "crawl4ai") {
      const r = await request(providers.scraperBase, "/tools/scan", providers.scraperKey, { domain: target.hostname, max_urls: 300 }) as { rows?: { url: string }[] };
      links = (r.rows ?? []).map((l) => l.url);
    } else {
      const r = await request(providers.scraperBase, "/map", providers.scraperKey, { url: target.origin, limit: 300, includeSubdomains: false }) as { links?: ({url: string} | string)[] };
      links = (r.links ?? []).map((l) => typeof l === "string" ? l : l.url);
    }
  } catch {
    // A crawler map outage should not prevent checking the same-site links we can read from the homepage.
  }

  // Use the site's own server-rendered links as a fallback and as a cross-check. This matters for
  // small apps, localhost previews and tunnels where a third-party crawler map can return zero URLs.
  try {
    const { response } = await fetchPublicPage(new URL(target.finalUrl));
    const contentType = response.headers.get("content-type") ?? "";
    if (response.ok && /text\/html/i.test(contentType)) {
      const html = (await response.text()).slice(0, 2_000_000);
      links.push(...extractPageLinks(html, target.finalUrl));
    }
  } catch {
    // URL validation already succeeded; keep any provider-discovered results if this extra request fails.
  }

  const sameSite = [...new Set(links)].filter((l) => { try { const url = new URL(l); return ["http:", "https:"].includes(url.protocol) && url.hostname.replace(/^www\./, "") === target.hostname.replace(/^www\./, ""); } catch { return false; } });
  const priority: PageKind[] = ["privacy", "cookie", "grievance", "terms", "signup", "contact", "about", "other"];
  const chosen = new Map<string, PageKind>([[target.finalUrl, "home"]]);
  for (const kind of priority) {
    const perKind = kind === "privacy" || kind === "contact" ? 2 : kind === "signup" ? 3 : kind === "other" ? maxPages : 1;
    const matches = sameSite
      .filter((l) => classify(l, new URL(l).origin) === kind && !/\.(pdf|jpg|png|xml)$/i.test(l) && new URL(l).pathname.split("/").filter(Boolean).length <= (kind === "other" ? 1 : 2) && !/blog|news|updates|article|post/i.test(new URL(l).pathname))
      .sort((a, b) => a.length - b.length)
      .filter((l) => !/\/(hi|ta|te|bn|mr|fr|de|es)\//.test(l) || kind === "privacy");
    for (const m of matches.slice(0, perKind)) if (chosen.size < maxPages && !chosen.has(m)) chosen.set(m, kind);
  }
  return { totalDiscovered: sameSite.length, pages: [...chosen].map(([url, kind]) => ({ url, kind })) };
}

// ---------- Page scan ----------
const TRACKERS: [string, RegExp][] = [
  ["Google Analytics", /google-analytics\.com|googletagmanager\.com\/gtag\/js|gtag\(\s*['"]config/i],
  ["Google Tag Manager", /googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{4,}/],
  ["Google Ads / DoubleClick", /googleadservices\.com|doubleclick\.net|googlesyndication\.com/i],
  ["Meta Pixel", /connect\.facebook\.net\/[^"']*fbevents|fbq\(\s*['"]init/i],
  ["Hotjar", /static\.hotjar\.com|hotjar\.com\/c\/hotjar/i],
  ["Microsoft Clarity", /clarity\.ms\/tag/i],
  ["LinkedIn Insight", /snap\.licdn\.com/i],
  ["TikTok Pixel", /analytics\.tiktok\.com/i],
  ["X/Twitter Pixel", /static\.ads-twitter\.com/i],
  ["Mixpanel", /cdn\.mxpnl\.com|mixpanel\.init/i],
  ["Segment", /cdn\.segment\.com/i],
  ["Amplitude", /cdn\.amplitude\.com/i],
  ["Yandex Metrica", /mc\.yandex\.ru/i],
  ["MoEngage", /moengage/i],
  ["CleverTap", /clevertap/i],
  ["WebEngage", /webengage/i],
];
const CMPS: [string, RegExp][] = [
  ["OneTrust", /cdn\.cookielaw\.org|optanon|onetrust/i], ["Cookiebot", /consent\.cookiebot\.com|cookiebot/i],
  ["CookieYes", /cookieyes/i], ["Didomi", /didomi/i], ["Usercentrics", /usercentrics/i], ["Osano", /osano/i],
  ["Termly", /termly/i], ["iubenda", /iubenda/i], ["Complianz", /complianz/i], ["Quantcast Choice", /quantcast\.mgr|choice\.quantcast/i],
  ["TrustArc", /trustarc/i], ["Klaro", /klaro/i], ["Google Consent Mode", /gtag\(\s*['"]consent['"]\s*,\s*['"]default/i],
];
const INDIAN_LANGS: [string, RegExp][] = [
  ["Hindi", /हिन्दी|हिंदी|\bhindi\b/i], ["Bengali", /বাংলা|\bbengali\b/i], ["Tamil", /தமிழ்|\btamil\b/i], ["Telugu", /తెలుగు|\btelugu\b/i],
  ["Marathi", /मराठी|\bmarathi\b/i], ["Gujarati", /ગુજરાતી|\bgujarati\b/i], ["Kannada", /ಕನ್ನಡ|\bkannada\b/i], ["Malayalam", /മലയാളം|\bmalayalam\b/i],
  ["Odia", /ଓଡ଼ିଆ|\bodia\b/i], ["Punjabi", /ਪੰਜਾਬੀ|\bpunjabi\b/i], ["Assamese", /অসমীয়া|\bassamese\b/i], ["Urdu", /اردو|\burdu\b/i],
];

export function extractSignals(rawHtml: string): PageSignals {
  const scripts = rawHtml.match(/<script\b[^>]*>[\s\S]*?<\/script>|<script\b[^>]*\/?>/gi) ?? [];
  const trackers: string[] = [], gated: string[] = [];
  for (const [name, re] of TRACKERS) {
    const hits = scripts.filter((s) => re.test(s));
    if (!hits.length) continue;
    trackers.push(name);
    if (hits.every((s) => /type=["']text\/plain["']|data-cookieconsent|data-cookiecategory|class=["'][^"']*optanon-category/i.test(s))) gated.push(name);
  }
  const consentModeDefault = /gtag\(\s*['"]consent['"]\s*,\s*['"]default['"][\s\S]{0,200}denied/i.test(rawHtml);
  if (consentModeDefault) for (const t of trackers) if (/Google/.test(t) && !gated.includes(t)) gated.push(t);
  const cmps = CMPS.filter(([, re]) => re.test(rawHtml)).map(([n]) => n);
  const htmlLang = /<html[^>]*\blang=["']([^"']+)/i.exec(rawHtml)?.[1] ?? "";
  const hreflangs = [...rawHtml.matchAll(/hreflang=["']([^"']+)/gi)].map((m) => m[1] ?? "").filter(Boolean);
  const visible = rawHtml.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ");
  const langLinks = (visible.match(/<(a|option|button|li)[^>]*>[^<]{1,30}<\//gi) ?? []).join(" ");
  const indian = INDIAN_LANGS.filter(([, re]) => re.test(langLinks)).map(([n]) => n);
  for (const h of hreflangs) {
    const code = h.toLowerCase().split("-")[0];
    const map: Record<string, string> = { hi: "Hindi", bn: "Bengali", ta: "Tamil", te: "Telugu", mr: "Marathi", gu: "Gujarati", kn: "Kannada", ml: "Malayalam", or: "Odia", pa: "Punjabi", as: "Assamese", ur: "Urdu" };
    const n = code ? map[code] : undefined;
    if (n && !indian.includes(n)) indian.push(n);
  }
  return { trackers, gatedTrackers: gated, cmps, htmlLang, hreflangs: [...new Set(hreflangs)].slice(0, 12), indianLanguages: indian };
}

const EMPTY_FINDINGS: PageFindings = { checkboxes: [], forms: [], banner: null, privacyLinks: [] };

function htmlFindings(html: string, url: string): PageFindings {
  const $ = cheerio.load(html);
  const privacyLinks: PageFindings["privacyLinks"] = [];
  $("a").each((_, a) => { const text = $(a).text().trim(); const href = $(a).attr("href"); if (href && text.length < 80 && /privacy|data protection|cookie policy|grievance/i.test(text)) { try { privacyLinks.push({ text, href: new URL(href, url).href }); } catch {} } });
  return { checkboxes: [], forms: [], banner: null, privacyLinks: privacyLinks.slice(0, 6) };
}
export async function scanPage(url: string, kind: PageKind, providers: ProviderSettings, retryTemporaryErrors = false): Promise<ScannedPage> {
  try {
    let html = "", markdown = "", title = url, statusCode = 200;
    if (providers.scraper === "crawl4ai") {
      const r = await request(providers.scraperBase, "/tools/scrape", providers.scraperKey, { url, format: "both", engine: "browser-light", timeout: 60 }) as { data?: { ok?: boolean; html?: string; markdown?: string } };
      if (!r.data || r.data.ok === false) throw new UserFacingError("The provider could not load this page.");
      html = r.data.html ?? ""; markdown = r.data.markdown ?? "";
    } else {
      const r = await request(providers.scraperBase, "/scrape", providers.scraperKey, { url, formats: ["markdown", "rawHtml"], onlyMainContent: false, timeout: 60000, location: { country: "IN", languages: ["en-IN"] }, actions: [ { type: "wait", milliseconds: 2500 }, { type: "executeJavascript", script: HIGHLIGHT_SCRIPT }, { type: "screenshot", fullPage: true } ] }) as { success?: boolean; data?: { rawHtml?: string; markdown?: string; metadata?: {title?: string; statusCode?: number}; actions?: { screenshots?: string[]; javascriptReturns?: {value?: unknown}[] } } };
      if (!r.data || r.success === false) throw new UserFacingError("The provider could not load this page.");
      html = r.data.rawHtml ?? ""; markdown = r.data.markdown ?? ""; title = r.data.metadata?.title ?? url; statusCode = r.data.metadata?.statusCode ?? 200;
      const result = r.data.actions?.javascriptReturns?.[0]?.value;
      let findings: PageFindings;
      try { findings = (typeof result === "string" ? JSON.parse(result) : result) as PageFindings; } catch { throw new UserFacingError("Firecrawl returned an invalid browser inspection result."); }
      if (!findings || !Array.isArray(findings.forms) || !Array.isArray(findings.checkboxes) || !Array.isArray(findings.privacyLinks)) throw new UserFacingError("Firecrawl did not return the browser inspection results needed for this page.");
      const screenshot = r.data.actions?.screenshots?.[0];
      if (!html || !screenshot) throw new UserFacingError("Firecrawl did not return the page HTML or annotated screenshot.");
      return { url, kind, title, statusCode, screenshot, markdown: markdown.slice(0, ["privacy", "cookie", "terms", "grievance"].includes(kind) ? 60000 : 12000), findings, signals: extractSignals(html) };
    }
    if (!html) throw new UserFacingError("Provider returned no HTML; page evidence is unavailable.");
    title = cheerio.load(html)("title").first().text().trim() || title;
    return { url, kind, title, statusCode, screenshot: null, markdown: markdown.slice(0, 60000), findings: htmlFindings(html, url), signals: extractSignals(html), visualUnavailable: true };
  } catch (e) {
    if (retryTemporaryErrors && e instanceof TemporaryScanError) throw e;
    return { url, kind, title: url, statusCode: 0, screenshot: null, markdown: "", findings: EMPTY_FINDINGS, signals: { trackers: [], gatedTrackers: [], cmps: [], htmlLang: "", hreflangs: [], indianLanguages: [] }, error: e instanceof UserFacingError ? e.message : explainBackendError(e, "This page could not be scanned. Check the provider settings and try again.") };
  }
}

// ---------- AI site understanding ----------
export async function analyzeSite(hostname: string, pages: { url: string; kind: string; title: string; text: string }[], providers: ProviderSettings): Promise<SiteContext | null> {
  if (!providers.aiKey || !providers.aiModel) return null;
  const corpus = pages.map((p) => `### ${p.kind} — ${p.url}\nTitle: ${p.title}\n${p.text.slice(0,5000)}`).join("\n\n").slice(0, 30000);
  const prompt = `Describe this website using only the supplied page evidence. Return JSON with purpose, sector, vision, personalDataObserved (array of short strings), and reasoning. Do not assess legal compliance, infer whether the audience is children, invent facts, assign Significant Data Fiduciary status, or create legal citations. SDF status is a government determination and cannot be inferred from a website. Website: ${hostname}\n${corpus}`;
  try {
    const r = await request(providers.aiBase, "/chat/completions", providers.aiKey, { model: providers.aiModel, messages: [{ role: "system", content: "Return only valid JSON. Be factual and do not invent evidence." }, { role: "user", content: prompt }], response_format: { type: "json_object" } }) as { choices?: { message?: { content?: string } }[] };
    const parsed = JSON.parse(r.choices?.[0]?.message?.content ?? "null");
    if (!parsed || typeof parsed.purpose !== "string" || !Array.isArray(parsed.personalDataObserved)) return null;
    return {
      purpose: parsed.purpose,
      sector: typeof parsed.sector === "string" ? parsed.sector : "Not determined from scanned pages",
      vision: typeof parsed.vision === "string" ? parsed.vision : "Not determined from scanned pages",
      personalDataObserved: parsed.personalDataObserved.filter((item: unknown): item is string => typeof item === "string").slice(0, 20),
      targetsChildren: false,
      likelySignificantDataFiduciary: false,
      reasoning: typeof parsed.reasoning === "string" ? parsed.reasoning : "Description inferred from publicly scanned page content.",
      checklist: [],
    };
  } catch (e) {
    if (e instanceof UserFacingError) throw e;
    throw new UserFacingError(explainBackendError(e, "The AI provider returned an invalid or unreadable response. Check the model and provider settings."));
  }
}
