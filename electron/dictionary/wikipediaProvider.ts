import type { WikipediaTranslateResult } from "../../src/shared/types";

const USER_AGENT = "PDFVocabReader/0.1 (desktop reading app)";

interface WikipediaQueryResponse {
  query?: {
    pages?: Record<
      string,
      {
        pageid?: number;
        missing?: string;
        title?: string;
        extract?: string;
        pageprops?: { disambiguation?: string };
        langlinks?: Array<{ lang?: string; "*"?: string }>;
      }
    >;
  };
}

export function parseWikipediaQueryResponse(
  raw: unknown,
  targetLang: string
): Omit<WikipediaTranslateResult, "translation"> | null {
  if (!raw || typeof raw !== "object") return null;
  const pages = (raw as WikipediaQueryResponse).query?.pages;
  if (!pages || typeof pages !== "object") return null;

  for (const page of Object.values(pages)) {
    if (!page || "missing" in page || !page.pageid || !page.title) {
      continue;
    }
    if (page.pageprops && "disambiguation" in page.pageprops) {
      continue;
    }

    const extract =
      typeof page.extract === "string" ? page.extract.trim() : undefined;
    if (!extract) {
      continue;
    }

    const matchedLang = Array.isArray(page.langlinks)
      ? page.langlinks.find((l) => l.lang === targetLang)?.["*"]?.trim()
      : undefined;

    return {
      wikiTitle: page.title,
      wikiTranslatedTitle: matchedLang || undefined,
      wikiExtract: extract.length > 260 ? `${extract.slice(0, 257)}…` : extract,
      wikiUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`,
    };
  }

  return null;
}

export class WikipediaTranslatorProvider {
  private readonly cache = new Map<string, WikipediaTranslateResult | null>();
  private readonly maxCacheEntries = 500;
  private readonly fetchImpl: typeof fetch;

  constructor(fetchImpl: typeof fetch = fetch) {
    this.fetchImpl = fetchImpl;
  }

  async lookup(
    rawText: string,
    targetLang = "ar"
  ): Promise<WikipediaTranslateResult | null> {
    const cleanText = rawText.trim().replace(/\s+/g, " ");
    const lang = targetLang.trim().toLowerCase() || "ar";
    if (!cleanText) return null;

    const cacheKey = `${cleanText.toLowerCase()}::${lang}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey) ?? null;
    }

    const wordCount = cleanText.split(" ").length;
    const shouldQueryWiki = wordCount <= 4 && cleanText.length <= 60;

    const [mintRes, wikiRes] = await Promise.allSettled([
      this.fetchMintTranslation(cleanText, lang),
      shouldQueryWiki ? this.fetchWikipediaInfo(cleanText, lang) : Promise.resolve(null),
    ]);

    const translation =
      mintRes.status === "fulfilled" ? mintRes.value : undefined;
    const wikiInfo = wikiRes.status === "fulfilled" ? wikiRes.value : null;

    if (!translation && !wikiInfo) {
      return null;
    }

    const combined: WikipediaTranslateResult = {
      translation: translation || wikiInfo?.wikiTranslatedTitle,
      wikiTitle: wikiInfo?.wikiTitle,
      wikiTranslatedTitle: wikiInfo?.wikiTranslatedTitle,
      wikiExtract: wikiInfo?.wikiExtract,
      wikiUrl: wikiInfo?.wikiUrl,
    };

    this.remember(cacheKey, combined);
    return combined;
  }

  private async fetchMintTranslation(
    text: string,
    targetLang: string
  ): Promise<string | undefined> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await this.fetchImpl(
        "https://translate.wmcloud.org/api/translate",
        {
          method: "POST",
          headers: {
            "User-Agent": USER_AGENT,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            source_language: "en",
            target_language: targetLang,
            content: text,
            format: "text",
          }),
          signal: controller.signal,
        }
      );

      if (!res.ok) return undefined;
      const json = (await res.json()) as { translation?: string };
      return typeof json.translation === "string" && json.translation.trim()
        ? json.translation.trim()
        : undefined;
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchWikipediaInfo(
    term: string,
    targetLang: string
  ): Promise<Omit<WikipediaTranslateResult, "translation"> | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const url =
        `https://en.wikipedia.org/w/api.php?action=query` +
        `&titles=${encodeURIComponent(term)}` +
        `&prop=langlinks|extracts|pageprops` +
        `&exintro=1&explaintext=1&exsentences=2` +
        `&lllang=${encodeURIComponent(targetLang)}` +
        `&redirects=1&format=json`;

      const res = await this.fetchImpl(url, {
        headers: { "User-Agent": USER_AGENT },
        signal: controller.signal,
      });

      if (!res.ok) return null;
      const json = (await res.json()) as unknown;
      return parseWikipediaQueryResponse(json, targetLang);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private remember(key: string, value: WikipediaTranslateResult | null): void {
    if (this.cache.size >= this.maxCacheEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) {
        this.cache.delete(oldest);
      }
    }
    this.cache.set(key, value);
  }
}
