import React, { useEffect, useMemo, useState } from "react";
import type { DocumentReadingState, SavedWord } from "../shared/types";
import { blankWord } from "../blankWord";
import { useCovers } from "../pdf/covers";
import { Icon } from "./Icon";
import "../styles/library.css";

interface WelcomeScreenProps {
  recentDocuments: DocumentReadingState[];
  errorMessage: string | null;
  onOpenDialog: () => void;
  onOpenRecent: (filePath: string) => void;
  onRemoveRecent: (filePath: string) => void;
}

const COVERS = ["#27483f", "#6b2e22", "#2b3658", "#4a3359", "#5c4318", "#1d4a56"];
const REVIEW_LIMIT = 10;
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

/** One saved word at a time: its sentence with the word blanked. No scheduling. */
const TodaysReview: React.FC<{ words: SavedWord[] }> = ({ words }) => {
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);

  // ponytail: the 10 newest words that can be blanked; add scheduling if users ask.
  const cards = useMemo(
    () =>
      words
        .flatMap((w) => {
          const parts = blankWord(w.contextSentence, w);
          return parts ? [{ saved: w, parts }] : [];
        })
        .slice(0, REVIEW_LIMIT),
    [words]
  );

  const advance = () => {
    if (revealed) setIndex((i) => (i + 1) % cards.length);
    setRevealed(!revealed);
  };

  useEffect(() => {
    if (cards.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      // Leave Space alone in fields, on buttons (native click) and behind modals.
      const target = e.target as Element;
      if (
        target.closest("input, textarea, select, button, a") ||
        document.querySelector(".modal-backdrop")
      ) {
        return;
      }
      e.preventDefault();
      advance();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (cards.length === 0) return null;
  const position = index % cards.length;
  const { saved, parts } = cards[position];

  return (
    <section className="lib-review" aria-label="Today's review">
      <div className="lib-review-head">
        <span>Today's review</span>
        <span>
          {position + 1} of {cards.length}
        </span>
      </div>
      <div aria-live="polite">
        <p className="lib-sentence" dir="auto">
          “
          {parts.map((part, i) =>
            i % 2 === 0 ? (
              part
            ) : revealed ? (
              <mark key={i}>{part}</mark>
            ) : (
              <span key={i} className="lib-blank" role="img" aria-label="blank" />
            )
          )}
          ”
        </p>
        {revealed && (
          <div className="lib-answer">
            <strong>{saved.word}</strong>
            {saved.translation && (
              <span
                className="lib-answer-translation"
                dir={saved.translationLang === "ar" ? "rtl" : "auto"}
                lang={saved.translationLang}
              >
                {saved.translation}
              </span>
            )}
          </div>
        )}
      </div>
      <button type="button" className="lib-review-btn" onClick={advance}>
        {revealed ? "Next" : "Show word"} · Space
      </button>
    </section>
  );
};

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  recentDocuments,
  errorMessage,
  onOpenDialog,
  onOpenRecent,
  onRemoveRecent,
}) => {
  const [words, setWords] = useState<SavedWord[] | null>(null);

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
  const weekStart = new Date(Date.now() - WEEK_MS).toISOString();

  return (
    <main className="library">
      <div className="library-inner">
        <header className="lib-header">
          <h1>Your library</h1>
          <button
            type="button"
            className="btn btn-primary btn-large"
            onClick={onOpenDialog}
          >
            Open PDF · Ctrl O
          </button>
        </header>

        {errorMessage && (
          <div className="error-banner" role="alert">
            {errorMessage}
          </div>
        )}

        {!latest && (
          <p className="lib-intro">
            Read technical English books and turn every unfamiliar word into
            vocabulary you keep. Select a word to see its meaning, pronunciation
            and translation, then save it, review it here and export it.
          </p>
        )}

        <div className="lib-top">
          {latest && (
            <section className="lib-continue" aria-label="Continue reading">
              {covers[latest.filePath] ? (
                <div className="lib-cover lib-cover-large lib-cover-image" aria-hidden="true">
                  <img src={covers[latest.filePath]} alt="" />
                </div>
              ) : (
                <div
                  className="lib-cover lib-cover-large"
                  style={{ background: coverColor(latest.filePath) }}
                  aria-hidden="true"
                >
                  <span>{bookTitle(latest)}</span>
                  <span className="lib-cover-rule" />
                </div>
              )}
              <div className="lib-continue-body">
                <div>
                  <div className="lib-label">Continue reading</div>
                  <h2>{bookTitle(latest)}</h2>
                  <div className="lib-continue-meta">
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
                    className="lib-progress"
                    role="progressbar"
                    aria-label={`${latestPercent}% read`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={latestPercent}
                  >
                    <span style={{ width: `${latestPercent}%` }} />
                  </div>
                )}
                <button
                  type="button"
                  className="lib-resume"
                  onClick={() => onOpenRecent(latest.filePath)}
                >
                  Resume at page {latest.lastPage}
                </button>
              </div>
            </section>
          )}
          {words && <TodaysReview words={words} />}
        </div>

        <section aria-label="All books">
          {latest && <h2 className="lib-label">All books</h2>}
          <div className="lib-grid">
            {recentDocuments.map((doc) => {
              const percent = percentRead(doc);
              return (
                <div key={doc.filePath} className="lib-book">
                  <button
                    type="button"
                    className="lib-book-open"
                    onClick={() => onOpenRecent(doc.filePath)}
                    title={doc.fileName}
                  >
                    {covers[doc.filePath] ? (
                      <span className="lib-cover lib-cover-image">
                        <img src={covers[doc.filePath]} alt={bookTitle(doc)} />
                      </span>
                    ) : (
                      <span
                        className="lib-cover"
                        style={{ background: coverColor(doc.filePath) }}
                      >
                        <span>{bookTitle(doc)}</span>
                      </span>
                    )}
                    <span className="lib-book-meta">
                      {percent !== null ? `${percent}%` : `Page ${doc.lastPage}`}
                      {words && ` · ${count(wordsOf(doc, words).length)}`}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="lib-book-remove"
                    onClick={() => onRemoveRecent(doc.filePath)}
                    title="Remove from recent list"
                    aria-label={`Remove ${doc.fileName}`}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              );
            })}
            <button type="button" className="lib-drop" onClick={onOpenDialog}>
              <Icon name="upload" size={22} />
              Drop a PDF here or click to open
            </button>
          </div>
        </section>
      </div>
    </main>
  );
};
