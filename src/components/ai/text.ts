import type { AIToolName, AIToolResult } from "../../shared/types";

/** The tools of the Ask AI panel. "sentence" belongs to the review card. */
export type PanelTool = Exclude<AIToolName, "sentence">;

export const TOOL_LABELS: Record<PanelTool, string> = {
  "explain-figure": "Explain figure",
  draw: "Draw it",
  simplify: "Simplify",
  quiz: "Quiz me",
};

export const TOOL_QUESTIONS: Record<PanelTool, string> = {
  "explain-figure": "What does this figure show?",
  draw: "Draw this for me",
  simplify: "Say it more simply",
  quiz: "Test me on this page",
};

/** Plain text for the voice; line breaks stay so list items remain separate sentences. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/^\s*\|?[\s:|-]*--[\s:|-]*$/gm, "")
    .replace(/^\s*\|(.*?)\|?\s*$/gm, "$1.")
    .replace(/\s*\|\s*/g, ", ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/^(#{1,3}|>|[-*•]|\d+[.)])\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .trim();
}

/** The English part of a card (never the translation): read aloud and sent as chat history. */
export function resultToText(result: AIToolResult, picked?: number): string {
  switch (result.tool) {
    case "explain-figure":
      return [result.summary, ...result.points].join("\n");
    case "simplify":
      return result.plain;
    case "quiz":
      return [
        result.question,
        ...result.options.map((option, i) => `Option ${i + 1}: ${option}`),
        // Never give the answer away before it has been found.
        picked === result.correctIndex ? `Correct. ${result.explanation}` : "",
      ].join("\n");
    case "sentence":
      return result.corrected;
    case "draw":
      return [
        result.title,
        ...result.steps.map((s) => (s.note ? `${s.label}, ${s.note}` : s.label)),
      ].join("\n");
  }
}
