import type {
  DictionaryEntry,
  DictionaryMeaning,
  DictionaryProvider,
} from "../../src/shared/types";

interface FreeDictPhonetic {
  text?: string;
  audio?: string;
}

interface FreeDictDefinition {
  definition?: string;
  example?: string;
}

interface FreeDictMeaning {
  partOfSpeech?: string;
  definitions?: FreeDictDefinition[];
}

interface FreeDictApiEntry {
  word?: string;
  phonetic?: string;
  phonetics?: FreeDictPhonetic[];
  meanings?: FreeDictMeaning[];
}

export function parseFreeDictionaryResponse(
  raw: unknown,
  fallbackWord: string
): DictionaryEntry | null {
  if (!Array.isArray(raw) || raw.length === 0) {
    return null;
  }

  let ipa: string | undefined;
  let audioUrl: string | undefined;
  const meanings: DictionaryMeaning[] = [];
  let canonicalWord = fallbackWord;

  for (const item of raw as FreeDictApiEntry[]) {
    if (!item || typeof item !== "object") continue;
    if (canonicalWord === fallbackWord && typeof item.word === "string" && item.word.trim()) {
      canonicalWord = item.word.trim();
    }
    if (!ipa && typeof item.phonetic === "string" && item.phonetic.trim()) {
      ipa = item.phonetic.trim();
    }
    if (Array.isArray(item.phonetics)) {
      for (const p of item.phonetics) {
        if (!ipa && typeof p?.text === "string" && p.text.trim()) {
          ipa = p.text.trim();
        }
        if (!audioUrl && typeof p?.audio === "string" && p.audio.trim()) {
          const cleanUrl = p.audio.trim();
          audioUrl = cleanUrl.startsWith("//") ? `https:${cleanUrl}` : cleanUrl;
        }
      }
    }
    if (Array.isArray(item.meanings)) {
      for (const m of item.meanings) {
        if (!m || typeof m.partOfSpeech !== "string" || !Array.isArray(m.definitions)) {
          continue;
        }
        const defs = m.definitions
          .filter((d): d is FreeDictDefinition & { definition: string } =>
            Boolean(d && typeof d.definition === "string" && d.definition.trim())
          )
          .slice(0, 4)
          .map((d) => ({
            definition: d.definition.trim(),
            example:
              typeof d.example === "string" && d.example.trim()
                ? d.example.trim()
                : undefined,
          }));
        if (defs.length > 0) {
          meanings.push({
            partOfSpeech: m.partOfSpeech.trim(),
            definitions: defs,
          });
        }
      }
    }
  }

  if (meanings.length === 0 && !ipa && !audioUrl) {
    return null;
  }

  return {
    word: canonicalWord,
    ipa,
    audioUrl,
    meanings,
  };
}

export class FreeDictionaryProvider implements DictionaryProvider {
  private readonly cache = new Map<string, DictionaryEntry | null>();
  private readonly maxCacheEntries = 500;

  async lookup(word: string): Promise<DictionaryEntry | null> {
    const key = word.trim().toLowerCase();
    if (!key || /\s/.test(key)) {
      return null;
    }

    if (this.cache.has(key)) {
      return this.cache.get(key) ?? null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
      const response = await fetch(
        `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(key)}`,
        { signal: controller.signal }
      );

      if (response.status === 404) {
        this.remember(key, null);
        return null;
      }

      if (!response.ok) {
        throw new Error(`Dictionary API HTTP ${response.status}`);
      }

      const json = (await response.json()) as unknown;
      const entry = parseFreeDictionaryResponse(json, key);
      this.remember(key, entry);
      return entry;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private remember(key: string, entry: DictionaryEntry | null): void {
    if (this.cache.size >= this.maxCacheEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) {
        this.cache.delete(oldest);
      }
    }
    this.cache.set(key, entry);
  }
}
