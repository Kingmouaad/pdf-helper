/** Shortest text worth searching for. */
export const MIN_FIND = 2;

/** Matches the typed text, any case, across line breaks. Null when it is too short. */
export function findPattern(query: string): RegExp | null {
  const words = query.trim().split(/\s+/);
  if (words.join(" ").length < MIN_FIND) return null;
  return new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "giu");
}

/** The first match on a page with some text around it, and how many there are. */
export function findOnPage(text: string, pattern: RegExp): { snippet: string; count: number } | null {
  const hits = [...text.matchAll(pattern)];
  if (hits.length === 0) return null;
  const start = hits[0].index;
  const end = start + hits[0][0].length;
  const from = Math.max(0, start - 40);
  const to = Math.min(text.length, end + 60);
  const snippet = text.slice(from, to).replace(/\s+/g, " ").trim();
  return {
    snippet: `${from > 0 ? "…" : ""}${snippet}${to < text.length ? "…" : ""}`,
    count: hits.length,
  };
}
