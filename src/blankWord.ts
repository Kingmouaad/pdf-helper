/** Regex sources for a saved word plus its regular English inflections. */
function inflections(word: string): string[] {
  const escape = (s: string) =>
    s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const w = escape(word);
  const forms = [`${w}(?:s|es|ed|ing|er|est)?`];
  if (/e$/i.test(word)) {
    forms.push(`${w}(?:d|r|st)`, `${escape(word.slice(0, -1))}ing`);
  }
  if (/[^aeiou]y$/i.test(word)) {
    forms.push(`${escape(word.slice(0, -1))}(?:ies|ied|ier|iest)`);
  }
  if (/[^aeiou][aeiou][^aeiouwxy]$/i.test(word)) {
    forms.push(`${w}${word.slice(-1)}(?:ed|ing|er|est)`);
  }
  return forms;
}

/**
 * Splits `sentence` around every occurrence of the saved word: odd indices are the
 * matches to hide, even indices the text between them. Null if the word isn't there.
 * ponytail: suffix rules only; irregular forms are covered by `selectedText`.
 */
export function blankWord(
  sentence: string,
  { word, selectedText }: { word: string; selectedText: string }
): string[] | null {
  const forms = [selectedText, word]
    .map((s) => s.trim())
    .filter(Boolean)
    .flatMap(inflections);
  if (forms.length === 0) return null;
  const parts = sentence.split(
    new RegExp(
      `(?<![\\p{L}\\p{N}])(${forms.join("|")})(?![\\p{L}\\p{N}])`,
      "iu"
    )
  );
  return parts.length > 1 ? parts : null;
}
