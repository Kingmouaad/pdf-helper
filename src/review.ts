/** Daily review: which words to ask today, worked out from the saved answers. No React, no database. */
import { buildEntries, KNOWN_SEEN, type WordEntry } from "./pdf/hashiya";
import type { ReviewEvent, SavedWord } from "./shared/types";

/** Days to wait after 1, 2, 3... Good answers in a row. */
const WAITS = [1, 3, 7, 16, 35, 90];
const DAILY_LIMIT = 20;
const NEW_LIMIT = 5;
/** This many Again answers in a row: the word rests instead of coming back tomorrow. */
const HARD_AFTER = 4;
const REST_DAYS = 35;
/** Good answers in a row after which the margin note disappears. */
export const LEARNED_AFTER = 4;

/** Day number on the local calendar, so a clock change (summer time) never moves a date. */
export const dayOf = (d: Date) =>
  Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);

export interface WordState {
  count: number;
  /** Good answers in a row. */
  streak: number;
  /** The word was just missed too often and now rests. */
  hard: boolean;
  wait: number;
  dueDay: number;
}

/** `answers` are those of one word, oldest first, and never empty. */
export function wordState(answers: ReviewEvent[]): WordState {
  let streak = 0;
  let misses = 0;
  for (const { grade } of answers) {
    streak = grade === "good" ? streak + 1 : 0;
    misses = grade === "good" ? 0 : misses + 1;
  }
  const hard = misses > 0 && misses % HARD_AFTER === 0;
  const wait = streak ? WAITS[Math.min(streak, WAITS.length) - 1] : hard ? REST_DAYS : 1;
  const last = new Date(answers[answers.length - 1].reviewedAt);
  return { count: answers.length, streak, hard, wait, dueDay: dayOf(last) + wait };
}

export function byWord(reviews: ReviewEvent[]): Map<string, ReviewEvent[]> {
  const map = new Map<string, ReviewEvent[]>();
  for (const r of reviews) {
    const list = map.get(r.wordKey);
    if (list) list.push(r);
    else map.set(r.wordKey, [r]);
  }
  return map;
}

export interface ReviewCard {
  entry: WordEntry;
  /** The saved row whose sentence is shown this time. */
  saved: SavedWord;
  /** blank: find the word. meaning: see the word, remember what it means. */
  face: "blank" | "meaning";
}

/** Today's cards. `words` newest first (as listWords gives them), `reviews` oldest first. */
export function pickToday(words: SavedWord[], reviews: ReviewEvent[], now: Date): ReviewCard[] {
  const today = dayOf(now);
  const history = byWord(reviews);
  const rows = new Map(words.map((w) => [w.id, w]));

  let left = DAILY_LIMIT;
  let newLeft = NEW_LIMIT;
  for (const answers of history.values()) {
    if (dayOf(new Date(answers[answers.length - 1].reviewedAt)) === today) left--;
    if (dayOf(new Date(answers[0].reviewedAt)) === today) newLeft--;
  }

  const late: Array<{ entry: WordEntry; lateness: number }> = [];
  const fresh: WordEntry[] = [];
  for (const entry of buildEntries(words)) {
    const answers = history.get(entry.key);
    if (answers) {
      const { dueDay, wait } = wordState(answers);
      if (dueDay <= today) late.push({ entry, lateness: (today - dueDay) / wait });
    } else {
      const firstSaved = rows.get(entry.ids[entry.ids.length - 1])!.savedAt;
      if (dayOf(new Date(firstSaved)) < today && entry.seen < KNOWN_SEEN) fresh.push(entry);
    }
  }

  // Least late for its waiting time first: probably still in memory, so a quick win.
  late.sort((a, b) => a.lateness - b.lateness);
  const due = late.slice(0, Math.max(0, left)).map((l) => l.entry);
  const added = fresh.slice(0, Math.max(0, Math.min(newLeft, left - due.length)));

  return [...due, ...added].map((entry) => {
    const count = history.get(entry.key)?.length ?? 0;
    return {
      entry,
      face: count % 2 === 0 ? "blank" : "meaning",
      // Both faces of one sentence, then the next sentence.
      saved: rows.get(entry.ids[Math.floor(count / 2) % entry.ids.length])!,
    };
  });
}

export interface WeekStats {
  answers: number;
  days: number;
  minutes: number;
  /** Words whose latest answer is Good after 7 days or more without seeing the card. */
  remembered: number;
}

/** The last 7 days, or null when nothing was reviewed in them. */
export function weekStats(reviews: ReviewEvent[], now: Date): WeekStats | null {
  const day = (r: ReviewEvent) => dayOf(new Date(r.reviewedAt));
  const week = reviews.filter((r) => day(r) > dayOf(now) - 7);
  if (week.length === 0) return null;
  let remembered = 0;
  for (const answers of byWord(reviews).values()) {
    const [previous, last] = answers.slice(-2);
    if (last?.grade === "good" && day(last) - day(previous) >= 7) remembered++;
  }
  return {
    answers: week.length,
    days: new Set(week.map(day)).size,
    minutes: Math.max(1, Math.round(week.reduce((sum, r) => sum + r.seconds, 0) / 60)),
    remembered,
  };
}
