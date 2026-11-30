export interface ProviderSettings {
  scraper: "crawl4ai" | "firecrawl";
  scraperKey: string;
  scraperBase: string;
  aiBase: string;
  aiKey: string;
  aiModel: string;
}

export const defaultProviders: ProviderSettings = {
  scraper: "firecrawl", scraperKey: "", scraperBase: "https://api.firecrawl.dev/v2",
  aiBase: "https://api.groq.com/openai/v1", aiKey: "", aiModel: "openai/gpt-oss-120b",
};
