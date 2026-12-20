import React, { useState } from "react";
import type { AITerm, AIToolResult } from "../../shared/types";

interface ToolCardProps {
  result: AIToolResult;
  targetLanguage: string;
  picked?: number;
  onPick: (index: number) => void;
  onSaveTerm: (term: AITerm) => Promise<void>;
}

const Translation: React.FC<{ text: string; lang: string }> = ({ text, lang }) =>
  text ? (
    <div className="ai-translation-block" dir="auto" lang={lang}>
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
    <li className="ai-term">
      <strong>{term.term}</strong>
      <span className="ai-term-translation" dir="auto" lang={lang}>
        {term.translation}
      </span>
      <button
        type="button"
        className="ai-btn ai-btn-accent"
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
        <div className="ai-card">
          <h3 className="ai-headline">{result.summary}</h3>
          <ol className="ai-points">
            {result.points.map((point, i) => (
              <li key={i}>{point}</li>
            ))}
          </ol>
          <Translation text={result.translation} lang={targetLanguage} />
          {result.terms.length > 0 && (
            <div>
              <div className="ai-muted">New words in this answer</div>
              <ul className="ai-terms">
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
        <div className="ai-card">
          <blockquote className="ai-original">{result.original}</blockquote>
          <div className="ai-muted">In plain English</div>
          <p className="ai-headline">{result.plain}</p>
          <Translation text={result.translation} lang={targetLanguage} />
        </div>
      );
    case "quiz": {
      const correct = picked === result.correctIndex;
      return (
        <div className="ai-card">
          <h3 className="ai-headline">{result.question}</h3>
          {result.options.map((option, i) => (
            <button
              key={i}
              type="button"
              className={`ai-btn ai-option ${picked === i ? (correct ? "is-right" : "is-wrong") : ""}`}
              aria-pressed={picked === i}
              onClick={() => onPick(i)}
            >
              {option}
            </button>
          ))}
          <div className="ai-feedback" aria-live="polite">
            {picked === undefined
              ? ""
              : correct
                ? `Correct. ${result.explanation}`
                : "Not quite. Try again."}
          </div>
        </div>
      );
    }
    case "draw":
      return (
        <div className="ai-card">
          <h3 className="ai-headline">{result.title}</h3>
          <ol className="ai-steps">
            {result.steps.map((step, i) => (
              <li
                key={i}
                className={step.ok === true ? "is-right" : step.ok === false ? "is-wrong" : ""}
              >
                <div>{step.label}</div>
                {step.note && <div className="ai-muted">{step.note}</div>}
              </li>
            ))}
          </ol>
        </div>
      );
  }
};
