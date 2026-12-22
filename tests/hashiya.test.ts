import { describe, expect, it } from "vitest";
import {
  buildEntries,
  claimSeen,
  filterWords,
  findMatches,
  KNOWN_SEEN,
  lemmaMap,
  markLevel,
} from "../src/pdf/hashiya";
import type { SavedWord } from "../src/shared/types";

const word = (overrides: Partial<SavedWord>): SavedWord => ({
  id: "1",
  word: "propagate",
  selectedText: "propagating",
  translation: "ينشر",
  translationLang: "ar",
  contextSentence: "s",
  documentTitle: "d.pdf",
  pageNumber: 1,
  savedAt: "2026-12-01T00:00:00.000Z",
  ...overrides,
});

const matched = async (text: string, words: SavedWord[]) =>
  findMatches(text, buildEntries(words), await lemmaMap(text)).map((m) =>
    text.slice(m.start, m.end)
  );

describe("hashiya matching", () => {
  it("matches inflections by base form", async () => {
    expect(await matched("It Propagates, then propagated. Propane.", [word({})])).toEqual([
      "Propagates",
      "propagated",
    ]);
  });

  it("matches phrases across spacing and case, on whole words only", async () => {
    const phrase = word({ word: "write ahead log", selectedText: "Write Ahead Log" });
    expect(await matched("The write  ahead LOG, not write ahead logic.", [phrase])).toEqual([
      "write  ahead LOG",
    ]);
  });

  it("skips words that are already known", async () => {
    expect(await matched("propagate", [word({ seenCount: KNOWN_SEEN })])).toEqual([]);
  });

  it("merges repeated saves: newest translation, first sentence, least seen", () => {
    const [entry] = buildEntries([
      word({ id: "2", translation: "new", contextSentence: "later", seenCount: 0 }),
      word({ id: "1", translation: "old", contextSentence: "first", seenCount: KNOWN_SEEN }),
    ]);
    expect(entry).toMatchObject({
      ids: ["2", "1"],
      translation: "new",
      sentence: "first",
      seen: 0,
    });
  });
});

describe("hashiya fading and seen counting", () => {
  it("fades from new to no mark", () => {
    expect([0, 2, 3, 5, 6, KNOWN_SEEN - 1, KNOWN_SEEN].map(markLevel)).toEqual([
      "new",
      "new",
      "learning",
      "learning",
      "faint",
      "faint",
      null,
    ]);
  });

  it("counts a word once per day", () => {
    const first = claimSeen(null, "mon", ["a", "a", "b"]);
    expect(first.fresh).toEqual(["a", "b"]);
    const again = claimSeen(first.ledger, "mon", ["b", "c"]);
    expect(again.fresh).toEqual(["c"]);
    expect(claimSeen(again.ledger, "tue", ["a"]).fresh).toEqual(["a"]);
  });

  it("filters saved words by text and by book", () => {
    const list = [
      word({ id: "1", word: "quorum", selectedText: "quorum", documentTitle: "a.pdf" }),
      word({ id: "2", documentTitle: "b.pdf" }),
    ];
    const ids = (query: string, book = "") => filterWords(list, query, book).map((w) => w.id);
    expect(ids(" QUOR ")).toEqual(["1"]);
    expect(ids("ينشر", "b.pdf")).toEqual(["2"]);
    expect(ids("", "a.pdf")).toEqual(["1"]);
    expect(ids("100%")).toEqual([]);
  });
});
