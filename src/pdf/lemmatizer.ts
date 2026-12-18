import winkLemmatizer from "wink-lemmatizer";
import type { SelectionKind } from "../shared/types";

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
export function lemmatizeWord(rawWord: string): string {
  const clean = normalizeSelectionText(rawWord).toLowerCase();
  if (!clean || clean.includes(" ")) {
    return clean;
  }

  // Strip possessive 's / ’s before lemmatizing
  const base = clean.replace(/['’]s$/, "");

  const verbForm = winkLemmatizer.verb(base);
  const nounForm = winkLemmatizer.noun(base);
  const adjForm = winkLemmatizer.adjective(base);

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
