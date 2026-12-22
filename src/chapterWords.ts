/** The words to learn before a chapter: repeated in it, not common English, not known yet. */
import { splitSentences } from "./audio/pronunciation";
import { COMMON_WORDS } from "./commonWords";
import { lemmaMap } from "./pdf/hashiya";

const MAX_WORDS = 10;
const MIN_LENGTH = 4;
// Not next to a digit or "_": those are names in code.
const WORD = /(?<![\p{L}\p{N}_])\p{L}+(?:-\p{L}+)*(?![\p{L}\p{N}_])/gu;

export interface ChapterWord {
  word: string; // base form
  form: string; // as first met on the page
  count: number;
  page: number;
  sentence: string;
}

/** `hidden` holds saved and known words, in base form and lower case. */
export async function rankWords(
  pages: Array<{ page: number; text: string }>,
  hidden: Set<string>
): Promise<ChapterWord[]> {
  // Join words cut at the end of a line, and lines of one paragraph.
  const clean = pages.map(({ page, text }) => ({
    page,
    text: text.replace(/(\p{L})-[ \t]*\n\s*(?=\p{Ll})/gu, "$1").replace(/\s+/g, " "),
  }));
  const lemmas = await lemmaMap(clean.map((p) => p.text).join("\n"));
  const isCommon = (w: string) => COMMON_WORDS.has(w) || COMMON_WORDS.has(lemmas.get(w) ?? w);

  const found = new Map<string, { count: number; first?: { form: string; page: number; text: string } }>();
  for (const { page, text } of clean) {
    for (const [form] of text.matchAll(WORD)) {
      if (form.length < MIN_LENGTH || /\p{Ll}\p{Lu}/u.test(form)) continue; // camelCase is code
      const lower = form.toLowerCase();
      if (isCommon(lower) || lower.split("-").every(isCommon)) continue;
      const word = lemmas.get(lower) ?? lower;
      if (hidden.has(word) || hidden.has(lower)) continue;
      const entry = found.get(word) ?? { count: 0 };
      found.set(word, entry);
      entry.count++;
      // A word that always starts with a capital letter is probably a name.
      if (form === lower) entry.first ??= { form, page, text };
    }
  }

  return [...found]
    .filter(([, e]) => e.first && e.count >= 2)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, MAX_WORDS)
    .map(([word, { count, first }]) => {
      const { form, page, text } = first!;
      const whole = new RegExp(`(?<!\\p{L})${form}(?!\\p{L})`, "u");
      return {
        word,
        form,
        count,
        page,
        sentence: splitSentences(text, 600).find((s) => whole.test(s)) ?? "",
      };
    });
}
