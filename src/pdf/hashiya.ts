/** Hashiya: margin notes for saved words met again while reading. */
import type { SavedWord } from "../shared/types";
import { lemmatizeWord } from "./lemmatizer";

export type MarkLevel = "new" | "learning" | "faint";

/** seenCount at which a word counts as known: no underline, no note. */
export const KNOWN_SEEN = 9;

export function markLevel(seen: number): MarkLevel | null {
  if (seen < 3) return "new";
  if (seen < 6) return "learning";
  return seen < KNOWN_SEEN ? "faint" : null;
}

export interface WordEntry {
  key: string; // lowercased lemma or phrase
  ids: string[];
  forms: string[];
  translation?: string;
  sentence: string;
  seen: number;
}

/** Merge repeated saves of one word. Expects newest first, as listWords returns them. */
export function buildEntries(words: SavedWord[]): WordEntry[] {
  const byKey = new Map<string, WordEntry>();
  for (const w of words) {
    const key = w.word.trim().toLowerCase();
    if (!key) continue;
    let e = byKey.get(key);
    if (!e) {
      e = { key, ids: [], forms: [key], sentence: "", seen: Infinity };
      byKey.set(key, e);
    }
    e.ids.push(w.id);
    const selected = w.selectedText.trim().toLowerCase();
    if (selected && !e.forms.includes(selected)) e.forms.push(selected);
    e.translation ||= w.translation; // newest translation
    e.sentence = w.contextSentence || e.sentence; // first saved sentence
    e.seen = Math.min(e.seen, w.seenCount ?? 0); // saving again revives the word
  }
  return [...byKey.values()];
}

/** Words of one book ("" for all) that have the text in any of their fields. */
export function filterWords(words: SavedWord[], query: string, book: string): SavedWord[] {
  const q = query.trim().toLowerCase();
  return words.filter(
    (w) =>
      (!book || w.documentTitle === book) &&
      (!q ||
        [w.word, w.selectedText, w.translation, w.contextSentence, w.definition, w.documentTitle].some(
          (field) => field?.toLowerCase().includes(q)
        ))
  );
}

const TOKEN = /\p{L}+(?:['’-]\p{L}+)*/gu;

export async function lemmaMap(text: string): Promise<Map<string, string>> {
  const tokens = new Set(Array.from(text.matchAll(TOKEN), (m) => m[0].toLowerCase()));
  return new Map(
    await Promise.all(
      Array.from(tokens, async (t) => [t, await lemmatizeWord(t)] as const)
    )
  );
}

export interface Match {
  entry: WordEntry;
  start: number;
  end: number;
}

export function findMatches(
  text: string,
  entries: WordEntry[],
  lemmas: Map<string, string>
): Match[] {
  const single = new Map<string, WordEntry>();
  const matches: Match[] = [];
  for (const entry of entries) {
    if (!markLevel(entry.seen)) continue;
    for (const form of entry.forms) {
      if (!/\s/.test(form)) {
        single.set(form, entry);
        continue;
      }
      const body = form
        .split(/\s+/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("\\s+");
      for (const m of text.matchAll(new RegExp(`(?<!\\p{L})${body}(?!\\p{L})`, "giu"))) {
        matches.push({ entry, start: m.index, end: m.index + m[0].length });
      }
    }
  }
  for (const m of text.matchAll(TOKEN)) {
    const token = m[0].toLowerCase();
    const entry = single.get(token) ?? single.get(lemmas.get(token) ?? token);
    if (entry) matches.push({ entry, start: m.index, end: m.index + m[0].length });
  }
  return matches.sort((a, b) => a.start - b.start);
}

export interface SeenLedger {
  day: string;
  keys: string[];
}

/** At most one "seen" per word per day: returns the keys not yet claimed on `day`. */
export function claimSeen(
  ledger: SeenLedger | null,
  day: string,
  keys: string[]
): { ledger: SeenLedger; fresh: string[] } {
  const known = ledger?.day === day ? ledger.keys : [];
  const fresh = [...new Set(keys)].filter((k) => !known.includes(k));
  return { ledger: { day, keys: [...known, ...fresh] }, fresh };
}

/**
 * Flatten a pdf.js text layer to a string, keeping a way back to DOM ranges. Read-only.
 * ponytail: words hyphenated across a line break are not rejoined, so they are not matched.
 */
export function indexTextLayer(layer: HTMLElement) {
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  const chunks: { start: number; node: Node }[] = [];
  let text = "";
  let right = 0; // rightmost edge of any text, in client pixels
  let prev: DOMRect | null = null;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const value = node.textContent;
    if (!value || !node.parentElement) continue;
    const rect = node.parentElement.getBoundingClientRect();
    if (value.trim()) right = Math.max(right, rect.right);
    // New line or visible gap: separate words. Kerning splits inside a word stay joined.
    if (
      prev &&
      (Math.abs(rect.top - prev.top) > rect.height * 0.5 ||
        rect.left - prev.right > rect.height * 0.15)
    ) {
      text += " ";
    }
    chunks.push({ start: text.length, node });
    text += value;
    prev = rect;
  }

  const locate = (offset: number) => {
    let i = chunks.length - 1;
    while (i > 0 && chunks[i].start > offset) i--;
    return { node: chunks[i].node, offset: offset - chunks[i].start };
  };

  const range = (start: number, end: number): Range => {
    const from = locate(start);
    const to = locate(end - 1);
    const r = document.createRange();
    r.setStart(from.node, from.offset);
    r.setEnd(to.node, to.offset + 1);
    return r;
  };

  return { text, right, range };
}
