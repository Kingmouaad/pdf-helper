import React, { useState } from "react";
import type { AITerm, AIToolResult } from "../../shared/types";
import { AI_NOTE, aiBtn, answerTone } from "../ui";
import { DiagramCard } from "./DiagramCard";

const CARD = "flex flex-col gap-3 wrap-anywhere";
const HEADLINE = "font-serif text-xl leading-[1.45]";
interface ToolCardProps {
  result: AIToolResult;
  targetLanguage: string;
  picked?: number;
  onPick: (index: number) => void;
  /** Left out during a chapter check, which has its own next question. */
  onAskAnother?: (harder: boolean) => void;
  onExplainPart: (part: string) => void;
  busy: boolean;
  pageNumber: number;
  onSaveTerm: (term: AITerm) => Promise<void>;
}

const Translation: React.FC<{ text: string; lang: string }> = ({ text, lang }) =>
  text ? (
    <div className="rounded-xl bg-app px-3.5 py-2.5 font-arabic text-[19px] leading-[1.9] text-accent-hover" dir="auto" lang={lang}>
      {text}
    </div>
  ) : null;

const TermRow: React.FC<{
  term: AITerm;
  lang: string;
  onSave: (term: AITerm) => Promise<void>;
}> = ({ term, lang, onSave }) => {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  const save = async () => {
    setState("saving");
    try {
      await onSave(term);
      setState("saved");
    } catch (err) {
      console.warn("Saving the term failed:", err);
      setState("failed");
    }
  };

  return (
    <li className="flex items-center gap-3 border-t border-line py-1.5">
      <strong>{term.term}</strong>
      <span className="ms-auto font-arabic text-[17px]" dir="auto" lang={lang}>
        {term.translation}
      </span>
      <button
        type="button"
        className={aiBtn.term}
        disabled={state === "saving" || state === "saved"}
        onClick={() => void save()}
        aria-label={state === "saved" ? `${term.term} saved` : `Save ${term.term}`}
      >
        {state === "saved" ? "Saved" : state === "failed" ? "Retry" : "Save"}
      </button>
    </li>
  );
};

export const ToolCard: React.FC<ToolCardProps> = ({
  result,
  targetLanguage,
  picked,
  onPick,
  onAskAnother,
  onExplainPart,
  busy,
  pageNumber,
  onSaveTerm,
}) => {
  switch (result.tool) {
    case "explain-figure":
      return (
        <div className={CARD}>
          <h3 className={HEADLINE}>{result.summary}</h3>
          <ol className="list-decimal ps-5 leading-[1.9]">
            {result.points.map((point, i) => (
              <li key={i}>{point}</li>
            ))}
          </ol>
          <Translation text={result.translation} lang={targetLanguage} />
          {result.terms.length > 0 && (
            <div>
              <div className={AI_NOTE}>New words in this answer</div>
              <ul className="mt-1.5">
                {result.terms.map((term, i) => (
                  <TermRow key={i} term={term} lang={targetLanguage} onSave={onSaveTerm} />
                ))}
              </ul>
            </div>
          )}
        </div>
      );
    case "simplify":
      return (
        <div className={CARD}>
          <blockquote className="rounded-xl border border-line p-3.5 font-serif text-lg leading-[1.6] text-muted">{result.original}</blockquote>
          <div className={AI_NOTE}>In plain English</div>
          <p className={HEADLINE}>{result.plain}</p>
          <Translation text={result.translation} lang={targetLanguage} />
        </div>
      );
    case "quiz": {
      const correct = picked === result.correctIndex;
      return (
        <div className={CARD}>
          <h3 className={HEADLINE}>{result.question}</h3>
          {result.options.map((option, i) => (
            <button
              key={i}
              type="button"
              className={`${aiBtn.option} ${answerTone(picked === i ? correct : undefined)}`}
              aria-pressed={picked === i}
              onClick={() => onPick(i)}
            >
              {option}
            </button>
          ))}
          <div className="min-h-10" aria-live="polite">
            {picked === undefined
              ? ""
              : correct
                ? `Correct. ${result.explanation}`
                : ["Not quite.", result.feedback?.[picked], "Try again."].filter(Boolean).join(" ")}
            {correct && result.quote && (
              <figure className="mt-3 border-l-2 border-accent ps-3">
                <blockquote className="font-serif text-lg leading-[1.5]">“{result.quote}”</blockquote>
                <figcaption className={AI_NOTE}>From the book, near page {pageNumber}</figcaption>
              </figure>
            )}
          </div>
          {onAskAnother && (
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={aiBtn.accent} disabled={busy} onClick={() => onAskAnother(false)}>
                Another question
              </button>
              <button type="button" className={aiBtn.accent} disabled={busy} onClick={() => onAskAnother(true)}>
                Harder
              </button>
            </div>
          )}
        </div>
      );
    }
    case "sentence":
      return null; // shown on the review card
    case "draw":
      return <DiagramCard result={result} busy={busy} onExplainPart={onExplainPart} />;
  }
};
