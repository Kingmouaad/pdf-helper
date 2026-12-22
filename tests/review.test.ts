import { describe, expect, it } from "vitest";
import { dayOf, pickToday, weekStats, wordState } from "../src/review";
import type { ReviewEvent, ReviewGrade, SavedWord } from "../src/shared/types";

/** Local noon, `n` days after 1 March 2026 (the range crosses summer time in most countries). */
const day = (n: number) => new Date(2026, 2, 1 + n, 12);
const word = (id: string, savedDay = 0, extra: Partial<SavedWord> = {}): SavedWord => ({
  id,
  word: id,
  selectedText: id,
  translationLang: "ar",
  contextSentence: `The ${id}.`,
  documentTitle: "b.pdf",
  pageNumber: 1,
  savedAt: day(savedDay).toISOString(),
  ...extra,
});
const answer = (wordKey: string, n: number, grade: ReviewGrade = "good", seconds = 10): ReviewEvent => ({
  wordKey,
  grade,
  reviewedAt: day(n).toISOString(),
  seconds,
});
const keys = (words: SavedWord[], reviews: ReviewEvent[], n: number) =>
  pickToday(words, reviews, day(n)).map((c) => c.entry.key);

describe("wordState", () => {
  it("waits 1, 3, 7, 16, 35, then 90 days, on exact calendar days", () => {
    const answers: ReviewEvent[] = [];
    let n = 0;
    const waits: number[] = [];
    for (let i = 0; i < 7; i++) {
      answers.push(answer("w", n));
      const { dueDay } = wordState(answers);
      waits.push(dueDay - dayOf(day(n)));
      n += waits[i];
    }
    expect(waits).toEqual([1, 3, 7, 16, 35, 90, 90]);
  });

  it("starts again after Again, and rests a word missed four times in a row", () => {
    expect(wordState([answer("w", 0), answer("w", 1), answer("w", 4, "again")])).toMatchObject({
      streak: 0,
      wait: 1,
      hard: false,
    });
    const misses = [0, 1, 2, 3].map((n) => answer("w", n, "again"));
    expect(wordState(misses)).toMatchObject({ wait: 35, hard: true });
    expect(wordState([...misses, answer("w", 38, "again")])).toMatchObject({ wait: 1, hard: false });
  });
});

describe("pickToday", () => {
  it("adds at most 5 new words a day, from the day after saving, without known ones", () => {
    const words = Array.from({ length: 8 }, (_, i) => word(`w${i}`));
    expect(keys(words, [], 0)).toEqual([]);
    expect(keys(words, [], 1)).toHaveLength(5);
    expect(keys(words, [answer("w0", 1), answer("w1", 1)], 1)).toEqual(["w2", "w3", "w4"]);
    expect(keys([word("known", 0, { seenCount: 9 })], [], 1)).toEqual([]);
  });

  it("asks at most 20 a day, counting answers already given, late words before new ones", () => {
    const late = Array.from({ length: 30 }, (_, i) => word(`late${i}`));
    const reviews = late.map((w) => answer(w.id, 0));
    const words = [word("new"), ...late];
    const first = keys(words, reviews, 5);
    expect(first).toHaveLength(20);
    expect(first).not.toContain("new");
    const after = [...reviews, ...first.slice(0, 12).map((k) => answer(k, 5))];
    expect(keys(words, after, 5)).toHaveLength(8);
  });

  it("puts words that are least late for their wait first", () => {
    const reviews = [
      answer("short", 0), // due on day 1
      ...[0, 1, 4, 11].map((n) => answer("long", n)), // due on day 27
    ];
    expect(keys([word("short"), word("long")], reviews, 30)).toEqual(["long", "short"]);
  });

  it("gives one card for a word saved twice, and changes its face and sentence", () => {
    const words = [
      word("b", 0, { word: "Quorum " }),
      word("a", 0, { word: "quorum", contextSentence: "Old." }),
    ];
    const shown = (reviews: ReviewEvent[], n: number) =>
      pickToday(words, reviews, day(n)).map((c) => `${c.entry.key} ${c.face} ${c.saved.id}`);
    expect(shown([], 1)).toEqual(["quorum blank b"]);
    expect(shown([answer("quorum", 1)], 2)).toEqual(["quorum meaning b"]);
    expect(shown([answer("quorum", 1), answer("quorum", 2)], 5)).toEqual(["quorum blank a"]);
  });

  it("does not revive deleted words", () => {
    expect(keys([], [answer("gone", 0)], 9)).toEqual([]);
  });
});

describe("weekStats", () => {
  it("counts the week, and remembers only Good answers after 7 days or more", () => {
    const reviews = [
      answer("kept", 0),
      answer("lost", 0),
      answer("quick", 9, "good", 60),
      answer("kept", 10, "good", 60),
      answer("lost", 10, "again", 60),
      answer("quick", 10, "good", 60),
    ];
    expect(weekStats(reviews, day(10))).toEqual({ answers: 4, days: 2, minutes: 4, remembered: 1 });
    expect(weekStats(reviews, day(30))).toBeNull();
  });
});
