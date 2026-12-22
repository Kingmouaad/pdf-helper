import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type {
  AIStateSnapshot,
  AIToolResult,
  ReviewEvent,
  ReviewGrade,
  SavedWord,
} from "../shared/types";
import { blankWord } from "../blankWord";
import { KNOWN_SEEN } from "../pdf/hashiya";
import { byWord, LEARNED_AFTER, pickToday, wordState } from "../review";
import { privacyNotice } from "./AskAIPanel";

const CARD =
  "flex min-w-0 flex-[2_1_320px] flex-col justify-between gap-[18px] rounded-[18px] bg-paper p-7 text-paper-ink";
const MAIN_BTN =
  "h-11 flex-auto cursor-pointer rounded-xl bg-paper-ink px-1.5 py-px font-semibold text-paper focus-visible:outline-paper-mark disabled:cursor-default disabled:opacity-50";
const SIDE_BTN =
  "h-11 flex-auto cursor-pointer rounded-xl border border-paper-ink px-1.5 py-px font-semibold focus-visible:outline-paper-mark disabled:cursor-default disabled:opacity-50";

export const cleanError = (err: unknown) =>
  err instanceof Error
    ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, "")
    : "The request failed.";

/** Optional: use the word in a sentence of your own, and the AI corrects it. */
const SentencePractice: React.FC<{ word: string; saved: SavedWord; aiState: AIStateSnapshot }> = ({
  word,
  saved,
  aiState,
}) => {
  const [open, setOpen] = useState(false);
  const [sentence, setSentence] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Extract<AIToolResult, { tool: "sentence" }> | null>(null);
  const requestRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (requestRef.current) void window.pdfReaderAPI.cancelAIRequest(requestRef.current);
      requestRef.current = null;
    },
    []
  );

  const { providers, settings } = aiState;
  const provider = providers.find((p) => p.id === settings.activeProviderId) ?? providers[0];
  if (!provider) return null;

  const check = async () => {
    const id = crypto.randomUUID();
    requestRef.current = id;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await window.pdfReaderAPI.runAITool(id, {
        tool: "sentence",
        word,
        selection: sentence,
        pageContext: saved.contextSentence,
        pageNumber: saved.pageNumber,
        targetLanguage: settings.targetLanguage || "ar",
      });
      if (requestRef.current !== id) return;
      if (response.result.tool === "sentence") setResult(response.result);
    } catch (err) {
      if (requestRef.current !== id) return;
      setError(cleanError(err));
    }
    requestRef.current = null;
    setBusy(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        className="cursor-pointer self-start text-paper-muted underline focus-visible:outline-paper-mark"
        onClick={() => setOpen(true)}
      >
        Write your own sentence
      </button>
    );
  }
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (sentence.trim() && !busy) void check();
      }}
    >
      <div className="flex gap-2">
        <input
          type="text"
          className="h-10 min-w-0 flex-auto rounded-lg border border-paper-muted bg-transparent px-2.5 focus-visible:outline-paper-mark"
          aria-label={`Your sentence with ${word}`}
          placeholder={`A sentence with “${word}”`}
          maxLength={500}
          value={sentence}
          onChange={(e) => setSentence(e.target.value)}
          autoFocus
        />
        <button
          type="submit"
          className="h-10 cursor-pointer rounded-lg border border-paper-ink px-3 font-semibold focus-visible:outline-paper-mark disabled:cursor-default disabled:opacity-50"
          disabled={busy || !sentence.trim()}
        >
          {busy ? "Checking…" : "Check"}
        </button>
      </div>
      <div className="text-xs text-paper-muted">{privacyNotice(provider, providers).text}</div>
      <div aria-live="polite">
        {error && <span className="text-paper-mark">{error}</span>}
        {result && (
          <>
            <p className="font-serif text-lg">
              <strong>{result.correct ? "Correct." : "Better:"}</strong> {result.corrected}
            </p>
            <p className="mt-1 text-paper-muted">{result.explanation}</p>
          </>
        )}
      </div>
    </form>
  );
};

interface TodaysReviewProps {
  words: SavedWord[];
  reviews: ReviewEvent[];
  aiState: AIStateSnapshot;
  onAnswered: (event: ReviewEvent) => void;
}

/** One card at a time. Every answer is saved and decides when the word comes back. */
export const TodaysReview: React.FC<TodaysReviewProps> = ({ words, reviews, aiState, onAnswered }) => {
  // Chosen once: words edited in the drawer must not move the cards during a review.
  const [cards] = useState(() => pickToday(words, reviews, new Date()));
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const shownAtRef = useRef(Date.now());
  const touchedRef = useRef(false);

  const card = cards[index];

  // The pressed button is gone: move the focus to the card, so Space, 1 and 2 keep working.
  useEffect(() => {
    if (touchedRef.current) cardRef.current?.focus({ preventScroll: true });
  }, [index, revealed]);

  const reveal = () => {
    touchedRef.current = true;
    setRevealed(true);
  };

  const answer = async (grade: ReviewGrade) => {
    if (saving || !card) return;
    touchedRef.current = true;
    const { key, ids } = card.entry;
    const event: ReviewEvent = {
      wordKey: key,
      grade,
      reviewedAt: new Date().toISOString(),
      seconds: Math.min(60, Math.round((Date.now() - shownAtRef.current) / 1000)),
    };
    setSaving(true);
    try {
      await window.pdfReaderAPI.addReview(event);
    } catch (err) {
      console.warn("Saving the answer failed:", err);
      setNotice("Your answer was not saved. Try again.");
      setSaving(false);
      return;
    }

    const state = wordState([...(byWord(reviews).get(key) ?? []), event]);
    // A real answer is better than the guess the margin notes make from reading.
    const seenCount =
      grade === "again" ? 0 : state.streak >= LEARNED_AFTER ? KNOWN_SEEN : undefined;
    if (seenCount !== undefined) {
      for (const id of ids) {
        window.pdfReaderAPI
          .updateWord(id, { seenCount })
          .catch((err) => console.warn("Updating the margin note failed:", err));
      }
    }
    setNotice(
      state.hard ? `“${key}” is hard. Try a better translation. It rests for ${state.wait} days.` : null
    );
    onAnswered(event);
    shownAtRef.current = Date.now();
    setRevealed(false);
    setIndex(index + 1);
    setSaving(false);
  };

  // Layout effect: a key pressed right after a card changes must meet the new handler.
  useLayoutEffect(() => {
    if (!card) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as Element;
      if (
        target.closest("input, textarea, select") ||
        document.querySelector("dialog[open], [data-modal]")
      ) {
        return;
      }
      if (e.code === "Space") {
        if (target.closest("button, a")) return; // native click
        e.preventDefault(); // never scroll the page
        if (!revealed) reveal();
      } else if (revealed && (e.key === "1" || e.key === "2")) {
        e.preventDefault();
        void answer(e.key === "1" ? "again" : "good");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const tomorrow = useMemo(() => {
    if (card) return 0;
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
    return pickToday(words, reviews, next).length;
  }, [card, words, reviews]);

  if (!card) {
    if (words.length === 0) return null;
    return (
      <section ref={cardRef} tabIndex={-1} className={`${CARD} outline-none`} aria-label="Today's review">
        <span className="text-paper-muted">Today's review</span>
        <div role="status">
          <p className="font-serif text-2xl leading-[1.5]">
            {cards.length > 0 ? "Done for today." : "Nothing to review today."}
          </p>
          <p className="mt-1 text-paper-muted">
            {tomorrow === 0 ? "No words" : tomorrow === 1 ? "1 word" : `${tomorrow} words`} tomorrow.
          </p>
        </div>
        <span className="text-paper-mark">{notice}</span>
      </section>
    );
  }

  const { entry, saved } = card;
  const parts = blankWord(saved.contextSentence, saved);
  const blank = card.face === "blank" && parts !== null;
  const meaning = saved.meaningInContext || saved.definition;
  const translation = entry.translation && (
    <span
      className="font-arabic text-2xl font-bold text-paper-mark"
      dir={saved.translationLang === "ar" ? "rtl" : "auto"}
      lang={saved.translationLang}
    >
      {entry.translation}
    </span>
  );

  return (
    <section ref={cardRef} tabIndex={-1} className={`${CARD} outline-none`} aria-label="Today's review">
      <div className="flex justify-between text-paper-muted">
        <span>{blank ? "Which word is missing?" : "What does this word mean?"}</span>
        <span>
          {index + 1} of {cards.length} today
        </span>
      </div>
      <div aria-live="polite">
        {!blank && <p className="mb-2 font-serif text-[22px] font-bold">{saved.word}</p>}
        {saved.contextSentence && (
          <p className="font-serif text-2xl leading-[1.5] wrap-anywhere" dir="auto">
            “
            {(parts ?? [saved.contextSentence]).map((part, i) =>
              i % 2 === 0 ? (
                part
              ) : !blank || revealed ? (
                <mark key={i} className="border-b-2 border-paper-mark bg-transparent text-paper-mark">{part}</mark>
              ) : (
                <span key={i} className="inline-block w-[110px] border-b-2 border-paper-mark" role="img" aria-label="blank" />
              )
            )}
            ”
          </p>
        )}
        {blank && translation && <div className="mt-3.5 text-end">{translation}</div>}
        {revealed && (
          <div className="mt-3.5 flex flex-wrap items-baseline justify-between gap-2">
            {blank && <strong className="font-serif text-[22px]">{saved.word}</strong>}
            {!blank && translation}
            {meaning && <span className="text-lg leading-[1.5]">{meaning}</span>}
            {!blank && !translation && !meaning && (
              <span className="text-paper-muted">No meaning is saved for this word.</span>
            )}
          </div>
        )}
      </div>
      {revealed && <SentencePractice key={entry.key} word={saved.word} saved={saved} aiState={aiState} />}
      <div className="flex flex-col gap-2">
        {notice && (
          <span className="text-paper-mark" role="status">
            {notice}
          </span>
        )}
        {revealed ? (
          <div className="flex gap-2">
            <button type="button" className={SIDE_BTN} disabled={saving} onClick={() => void answer("again")}>
              Again · 1
            </button>
            <button type="button" className={MAIN_BTN} disabled={saving} onClick={() => void answer("good")}>
              Good · 2
            </button>
          </div>
        ) : (
          <button type="button" className={MAIN_BTN} onClick={reveal}>
            {blank ? "Show word" : "Show meaning"} · Space
          </button>
        )}
      </div>
    </section>
  );
};
