import React, { useEffect, useState } from "react";
import type {
  AIStateSnapshot,
  DocumentReadingState,
  ReviewEvent,
  SavedWord,
} from "../shared/types";
import { useCovers } from "../pdf/covers";
import { dayOf, weekStats } from "../review";
import { Icon } from "./Icon";
import { LibraryChat } from "./LibraryChat";
import { TodaysReview } from "./TodaysReview";
import { btn, ERROR_BANNER } from "./ui";

interface WelcomeScreenProps {
  recentDocuments: DocumentReadingState[];
  aiState: AIStateSnapshot;
  errorMessage: string | null;
  onOpenDialog: () => void;
  onOpenRecent: (filePath: string) => void;
  onRemoveRecent: (filePath: string) => void;
  onOpenSettings: () => void;
}

const COVERS = ["#27483f", "#6b2e22", "#2b3658", "#4a3359", "#5c4318", "#1d4a56"];
const COVER =
  "flex h-[236px] flex-col overflow-hidden text-left font-serif leading-[1.25] wrap-anywhere text-paper";
const COVER_PLAIN = "justify-between rounded-[4px_10px_10px_4px]";
const COVER_IMAGE = "items-center justify-end";
/** Grid covers: room for the remove button above, and a small rise on hover. */
const COVER_LIFT =
  "transition-transform duration-150 ease-out group-hover:[transform:translateY(-3px)]";
const COVER_IMG =
  "max-h-full max-w-full rounded-[3px_8px_8px_3px] shadow-[0_6px_18px_rgba(0,0,0,0.35)]";
const LABEL = "text-base font-medium text-muted";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function coverColor(filePath: string): string {
  let hash = 0;
  for (let i = 0; i < filePath.length; i++) {
    hash = (hash * 31 + filePath.charCodeAt(i)) >>> 0;
  }
  return COVERS[hash % COVERS.length];
}

function bookTitle(doc: DocumentReadingState): string {
  return doc.fileName.replace(/\.pdf$/i, "");
}

function percentRead(doc: DocumentReadingState): number | null {
  return doc.totalPages
    ? Math.round(Math.min(1, doc.lastPage / doc.totalPages) * 100)
    : null;
}

function wordsOf(doc: DocumentReadingState, words: SavedWord[]): SavedWord[] {
  return words.filter((w) =>
    w.documentPath
      ? w.documentPath === doc.filePath
      : w.documentTitle === doc.fileName
  );
}

const count = (n: number) => `${n} ${n === 1 ? "word" : "words"}`;

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  recentDocuments,
  aiState,
  errorMessage,
  onOpenDialog,
  onOpenRecent,
  onRemoveRecent,
  onOpenSettings,
}) => {
  const [words, setWords] = useState<SavedWord[] | null>(null);
  const [reviews, setReviews] = useState<ReviewEvent[] | null>(null);
  const [today, setToday] = useState(() => dayOf(new Date()));

  useEffect(() => {
    window.pdfReaderAPI
      .listReviews()
      .then(setReviews)
      .catch((err) => console.warn("Could not load the review history:", err));
    // An app left open overnight gets the new day's cards.
    const onFocus = () => setToday(dayOf(new Date()));
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  useEffect(() => {
    const load = () => {
      window.pdfReaderAPI
        .listWords()
        .then(setWords)
        .catch((err) => console.warn("Could not load saved words:", err));
    };
    load();
    // Sent by the vocabulary drawer, which can be open next to this screen.
    window.addEventListener("words-changed", load);
    return () => window.removeEventListener("words-changed", load);
  }, []);

  const covers = useCovers(recentDocuments.map((d) => d.filePath));
  const latest = recentDocuments[0];
  const latestPercent = latest ? percentRead(latest) : null;
  const week = reviews && weekStats(reviews, new Date());
  const weekStart = new Date(Date.now() - WEEK_MS).toISOString();

  return (
    <main className="min-w-0 flex-auto overflow-auto bg-app px-6 py-10">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-9">
        <header className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          <h1 className="font-serif text-[clamp(36px,6vw,64px)] leading-none">Your library</h1>
          {latest && (
            <LibraryChat
              documents={recentDocuments}
              aiState={aiState}
              onOpenBook={onOpenRecent}
              onOpenSettings={onOpenSettings}
            />
          )}
          <button
            type="button"
            className={`col-start-3 justify-self-end ${btn("primary", "lg")}`}
            onClick={onOpenDialog}
          >
            Open PDF · Ctrl&nbsp;O
          </button>
        </header>

        {errorMessage && (
          <div className={`mb-4 ${ERROR_BANNER}`} role="alert">
            {errorMessage}
          </div>
        )}

        {!latest && (
          <p className="max-w-[56ch] text-lg leading-[1.6] text-muted">
            Read technical English books and turn every unfamiliar word into
            vocabulary you keep. Select a word to see its meaning, pronunciation
            and translation, then save it, review it here and export it.
          </p>
        )}

        <div className="flex flex-wrap items-stretch gap-5 empty:hidden">
          {latest && (
            <section className="flex min-w-0 flex-[3_1_480px] flex-wrap gap-7 rounded-[18px] border border-line bg-surface p-7" aria-label="Continue reading">
              {covers[latest.filePath] ? (
                <div className={`${COVER} ${COVER_IMAGE} w-[170px] shrink-0 text-2xl`} aria-hidden="true">
                  <img className={COVER_IMG} src={covers[latest.filePath]} alt="" />
                </div>
              ) : (
                <div
                  className={`${COVER} ${COVER_PLAIN} w-[170px] shrink-0 p-[18px] text-2xl`}
                  style={{ background: coverColor(latest.filePath) }}
                  aria-hidden="true"
                >
                  <span className="line-clamp-6">{bookTitle(latest)}</span>
                  <span className="h-0.5 w-10 shrink-0 bg-paper" />
                </div>
              )}
              <div className="flex min-w-0 flex-[1_1_240px] flex-col items-start justify-between gap-4">
                <div>
                  <div className={`mb-2 ${LABEL}`}>Continue reading</div>
                  <h2 className="mb-2 font-serif text-[30px] leading-[1.2] wrap-anywhere">
                    {bookTitle(latest)}
                  </h2>
                  <div className="text-muted">
                    Page {latest.lastPage}
                    {latest.totalPages ? ` of ${latest.totalPages}` : ""}
                    {words &&
                      ` · ${count(
                        wordsOf(latest, words).filter((w) => w.savedAt >= weekStart)
                          .length
                      )} saved this week`}
                  </div>
                </div>
                {latestPercent !== null && (
                  <div
                    className="h-1 self-stretch overflow-hidden rounded-[2px] bg-line"
                    role="progressbar"
                    aria-label={`${latestPercent}% read`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={latestPercent}
                  >
                    <span
                      className="block h-full bg-accent"
                      style={{ width: `${latestPercent}%` }}
                    />
                  </div>
                )}
                <button
                  type="button"
                  className="h-11 cursor-pointer rounded-xl border border-accent px-[22px] font-semibold text-accent hover:bg-accent-soft"
                  onClick={() => onOpenRecent(latest.filePath)}
                >
                  Resume at page {latest.lastPage}
                </button>
              </div>
            </section>
          )}
          {words && reviews && (
            <TodaysReview
              key={today}
              words={words}
              reviews={reviews}
              aiState={aiState}
              onAnswered={(event) => setReviews((prev) => [...(prev ?? []), event])}
            />
          )}
        </div>

        {week && (
          <p className="text-muted">
            This week: {week.answers} {week.answers === 1 ? "answer" : "answers"} on {week.days}{" "}
            {week.days === 1 ? "day" : "days"}, {week.minutes}{" "}
            {week.minutes === 1 ? "minute" : "minutes"}.
            {week.remembered > 0 && ` ${count(week.remembered)} remembered after a week or more.`}
          </p>
        )}

        <section aria-label="All books">
          {latest && <h2 className={`mb-3.5 ${LABEL}`}>All books</h2>}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-[22px]">
            {recentDocuments.map((doc) => {
              const percent = percentRead(doc);
              return (
                <div key={doc.filePath} className="relative min-w-0">
                  <button
                    type="button"
                    className="group flex w-full cursor-pointer flex-col gap-2.5 text-left"
                    onClick={() => onOpenRecent(doc.filePath)}
                    title={doc.fileName}
                  >
                    {covers[doc.filePath] ? (
                      <span className={`${COVER} ${COVER_IMAGE} ${COVER_LIFT} pt-10 text-[22px]`}>
                        <img
                          className={COVER_IMG}
                          src={covers[doc.filePath]}
                          alt={bookTitle(doc)}
                        />
                      </span>
                    ) : (
                      <span
                        className={`${COVER} ${COVER_PLAIN} ${COVER_LIFT} px-[18px] pt-10 pb-[18px] text-[22px]`}
                        style={{ background: coverColor(doc.filePath) }}
                      >
                        <span className="line-clamp-6">{bookTitle(doc)}</span>
                      </span>
                    )}
                    <span className="text-sm text-muted">
                      {percent !== null ? `${percent}%` : `Page ${doc.lastPage}`}
                      {words && ` · ${count(wordsOf(doc, words).length)}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="absolute top-2 right-2 grid size-[26px] cursor-pointer place-items-center rounded-md bg-black/55 text-paper hover:bg-black/60"
                    onClick={() => onRemoveRecent(doc.filePath)}
                    title="Remove from recent list"
                    aria-label={`Remove ${doc.fileName}`}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              );
            })}
            <button type="button" className="flex h-[236px] cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed border-line-strong p-4 text-muted hover:border-accent hover:bg-accent-soft" onClick={onOpenDialog}>
              <Icon name="upload" size={22} />
              Drop a PDF here or click to open
            </button>
          </div>
        </section>
      </div>
    </main>
  );
};
