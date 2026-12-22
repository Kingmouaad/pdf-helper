import React, { useState } from "react";
import type { AITerm, AIToolResult } from "../../shared/types";
import { AI_NOTE, aiBtn } from "../ui";

const CARD = "flex flex-col gap-3 wrap-anywhere";
const HEADLINE = "font-serif text-xl leading-[1.45]";
/** Every step after the first hangs from the one above by a short line. */
const STEP =
  "relative rounded-xl border px-3.5 py-2.5 not-first:mt-5 not-first:before:absolute not-first:before:bottom-full not-first:before:left-5 not-first:before:h-[21px] not-first:before:border-l-2 not-first:before:border-line-strong not-first:before:content-['']";

/** Border and fill of a quiz option or a diagram step. */
const answerTone = (ok: boolean | undefined) =>
  ok === undefined
    ? "border-line-strong"
    : ok
      ? "border-[#3e8563] bg-[#14241c]"
      : "border-[#b4472e] bg-[#2a1a16]";

interface ToolCardProps {
  result: AIToolResult;
  targetLanguage: string;
  picked?: number;
  onPick: (index: number) => void;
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
                : "Not quite. Try again."}
          </div>
        </div>
      );
    }
    case "sentence":
      return null; // shown on the review card
    case "draw":
      return (
        <div className={CARD}>
          <h3 className={HEADLINE}>{result.title}</h3>
          <ol>
            {result.steps.map((step, i) => (
              <li
                key={i}
                className={`${STEP} ${answerTone(step.ok)}`}
              >
                <div>{step.label}</div>
                {step.note && <div className={AI_NOTE}>{step.note}</div>}
              </li>
            ))}
          </ol>
        </div>
      );
  }
};
