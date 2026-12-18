import type { SelectionKind } from "../shared/types";

type Wink = typeof import("wink-lemmatizer");
let winkPromise: Promise<Wink> | null = null;

/**
 * The English lexicon behind wink-lemmatizer is ~1.7 MB minified and costs ~145 ms of
 * main-thread time to evaluate, so it lives in its own chunk, loaded on first use
 * (or warmed at idle by the app) instead of at startup.
 */
export function loadLemmatizer(): Promise<Wink> {
  winkPromise ??= import("wink-lemmatizer").then(
    (mod) => (mod as unknown as { default?: Wink }).default ?? mod
  );
  return winkPromise;
}

/**
 * Clean up selected PDF text (collapse whitespace, join soft-hyphen line breaks, trim punctuation).
 */
export function normalizeSelectionText(raw: string): string {
  const collapsed = raw
    // Rejoin words broken across PDF line endings with a soft/hard hyphen followed by newline
    .replace(/-\s*\r?\n\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();

  // Strip surrounding quotes/brackets/trailing punctuation, keeping internal hyphens/apostrophes
  return collapsed.replace(/^[\s"'`“”‘’([{<.,;:!?]+|[\s"'`“”‘’)\]}>.,;:!?]+$/g, "");
}

export function classifySelection(normalized: string): SelectionKind {
  if (!normalized) {
    return "word";
  }
  const tokens = normalized.split(/\s+/).filter(Boolean);
  return tokens.length <= 1 ? "word" : "phrase";
}

/**
 * Lemmatize a single English word to its base dictionary form (e.g. "propagating" -> "propagate").
 * Phrases are returned lowercased with whitespace normalized.
 */
export async function lemmatizeWord(rawWord: string): Promise<string> {
  const clean = normalizeSelectionText(rawWord).toLowerCase();
  if (!clean || clean.includes(" ")) {
    return clean;
  }

  // Strip possessive 's / ’s before lemmatizing
  const base = clean.replace(/['’]s$/, "");

  let wink: Wink;
  try {
    wink = await loadLemmatizer();
  } catch {
    winkPromise = null; // let the next selection retry; meanwhile fall back to the surface form
    return base;
  }

  const verbForm = wink.verb(base);
  const nounForm = wink.noun(base);
  const adjForm = wink.adjective(base);

  // Prefer verb for -ing / -ed inflections when wink-lemmatizer recognizes a verb change
  if (/(?:ing|ed)$/.test(base) && verbForm !== base) {
    return verbForm;
  }

  // Prefer noun for plural -s/-es/-ies unless verb changed and noun didn't
  if (/(?:ies|ses|xes|zes|ches|shes|s)$/.test(base)) {
    if (nounForm !== base) {
      return nounForm;
    }
    if (verbForm !== base) {
      return verbForm;
    }
  }

  // Prefer adjective for comparatives/superlatives (-er, -est, irregulars like better/best)
  if (adjForm !== base && (/(?:er|est)$/.test(base) || (verbForm === base && nounForm === base))) {
    return adjForm;
  }

  if (verbForm !== base) return verbForm;
  if (nounForm !== base) return nounForm;
  if (adjForm !== base) return adjForm;

  return base;
}
