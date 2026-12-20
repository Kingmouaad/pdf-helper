import { describe, expect, it } from "vitest";
import { splitSentences } from "../src/audio/pronunciation";

describe("splitSentences", () => {
  it("splits by sentence and line", () => {
    expect(splitSentences("It waits. Then it retries!\nFirst item\nSecond item")).toEqual([
      "It waits.",
      "Then it retries!",
      "First item",
      "Second item",
    ]);
  });

  it("never sends Arabic to the English voice", () => {
    expect(splitSentences("Jitter helps (التذبذب).\nينتظر العميل مدة أطول.")).toEqual([
      "Jitter helps ( ).",
    ]);
    expect(splitSentences("   ")).toEqual([]);
  });

  it("cuts long sentences without losing words", () => {
    const long = `${"retry ".repeat(40).trim()}.`;
    const chunks = splitSentences(long, 50);
    expect(chunks.every((c) => c.length <= 50)).toBe(true);
    expect(chunks.join(" ")).toBe(long);
  });
});
