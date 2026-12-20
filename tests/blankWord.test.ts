import { describe, expect, it } from "vitest";
import { blankWord } from "../src/blankWord";

const blank = (sentence: string, word: string, selectedText = word) =>
  blankWord(sentence, { word, selectedText })
    ?.map((part, i) => (i % 2 ? "_" : part))
    .join("") ?? null;

describe("blankWord", () => {
  it("hides inflected forms of the lemma, every occurrence", () => {
    expect(blank("Propagating writes propagates errors.", "propagate")).toBe(
      "_ writes _ errors."
    );
    expect(blank("It retries; one retried.", "retry")).toBe("It _; one _.");
    expect(blank("We stopped, then stops.", "stop")).toBe("We _, then _.");
  });

  it("uses the selected text for irregular forms and phrases", () => {
    expect(blank("The test ran twice.", "run", "ran")).toBe("The test _ twice.");
    expect(blank("We carried  out tests.", "carried out")).toBe("We _ tests.");
    expect(blank("Written in C++ today.", "C++")).toBe("Written in _ today.");
  });

  it("returns null when the sentence does not contain the word", () => {
    expect(blank("A category of errors.", "cat")).toBeNull();
    expect(blank("Nothing here.", "quorum")).toBeNull();
    expect(blank("Anything.", "", "")).toBeNull();
  });
});
