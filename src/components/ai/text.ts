import type { AIToolName, AIToolResult, Diagram, DiagramItem } from "../../shared/types";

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

const itemText = (item: DiagramItem) => (item.note ? `${item.label}, ${item.note}` : item.label);

/** The same content as the picture, one box or row on each line. */
function diagramLines(d: Diagram): string[] {
  switch (d.shape) {
    case "flow": {
      const label = (id: string) => d.nodes.find((n) => n.id === id)?.label ?? id;
      return d.nodes.map((n) => {
        const next = d.edges
          .filter((e) => e.from === n.id)
          .map((e) => (e.label ? `if ${e.label}, go to ${label(e.to)}` : `then ${label(e.to)}`));
        const end = n.ok === undefined ? [] : [n.ok ? "this is a success" : "this is a failure"];
        return [itemText(n), ...next, ...end].join("; ");
      });
    }
    case "compare":
      return d.rows.map(
        (r) => `${r.label}: ${r.cells.map((c, i) => `${d.columns[i]}, ${c}`).join("; ")}`
      );
    case "tree":
      return d.branches.map((b) =>
        b.children.length > 0
          ? `${itemText(b)}. It has: ${b.children.map(itemText).join("; ")}`
          : itemText(b)
      );
    case "cycle":
      return [...d.items.map(itemText), `Then it starts again with ${d.items[0].label}`];
    case "list":
      return d.items.map(itemText);
  }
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
        picked === undefined
          ? ""
          : picked === result.correctIndex
            ? `Correct. ${result.explanation}`
            : `Option ${picked + 1} is not right. ${result.feedback?.[picked] ?? ""}`,
      ].join("\n");
    case "sentence":
      return result.corrected;
    case "draw":
      return [result.title, ...diagramLines(result)].join("\n");
  }
}
