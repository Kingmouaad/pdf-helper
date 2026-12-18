import { describe, expect, it } from "vitest";
import {
  classifySelection,
  lemmatizeWord,
  normalizeSelectionText,
} from "../src/pdf/lemmatizer";
import { extractSentenceAndParagraph } from "../src/pdf/selectionContext";

describe("lemmatizer & selection classification", () => {
  it("normalizes punctuation and whitespace", () => {
    expect(normalizeSelectionText('  "propagating," ')).toBe("propagating");
    expect(normalizeSelectionText("eventual\n  consistency.")).toBe("eventual consistency");
  });

  it("classifies single words vs multi-word phrases", () => {
    expect(classifySelection("propagating")).toBe("word");
    expect(classifySelection("thread-safe")).toBe("word");
    expect(classifySelection("eventual consistency")).toBe("phrase");
  });

  it("lemmatizes English inflections accurately", async () => {
    expect(await lemmatizeWord("propagating")).toBe("propagate");
    expect(await lemmatizeWord("replicated")).toBe("replicate");
    expect(await lemmatizeWord("matrices")).toBe("matrix");
    expect(await lemmatizeWord("retries")).toBe("retry");
    expect(await lemmatizeWord("better")).toBe("good");
    expect(await lemmatizeWord("Eventual Consistency")).toBe("eventual consistency"); // phrases skip the lexicon
  });
});

describe("extractSentenceAndParagraph", () => {
  it("extracts containing sentence and paragraph while respecting abbreviations", () => {
    const text = [
      "First paragraph introduces distributed state.",
      "Consensus algorithms (e.g. Raft and Paxos) keep nodes aligned. Propagating mutations safely requires quorum acknowledgment. Otherwise stale reads happen.",
      "Third paragraph discusses snapshots.",
    ].join("\n\n");

    const target = "Propagating";
    const start = text.indexOf(target);
    const { sentence, paragraph } = extractSentenceAndParagraph(text, start, target.length);

    expect(sentence).toBe("Propagating mutations safely requires quorum acknowledgment.");
    expect(paragraph).toContain("Consensus algorithms (e.g. Raft and Paxos)");
    expect(paragraph).toContain("Otherwise stale reads happen.");
    expect(paragraph).not.toContain("Third paragraph");
  });
});
