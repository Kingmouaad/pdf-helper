import { describe, expect, it } from "vitest";
import { parseFreeDictionaryResponse } from "../electron/dictionary/freeDictionaryProvider";

describe("parseFreeDictionaryResponse", () => {
  it("extracts IPA, audio URL, and definitions across phonetics entries", () => {
    const sample = [
      {
        word: "propagate",
        phonetics: [
          {
            audio: "//api.dictionaryapi.dev/media/pronunciations/en/propagate-ca.mp3",
          },
          {
            text: "/ˈpɹɒpəˌɡeɪt/",
            audio: "",
          },
        ],
        meanings: [
          {
            partOfSpeech: "verb",
            definitions: [
              {
                definition: "To transmit or spread through a medium.",
                example: "Updates propagate asynchronously across replicas.",
              },
            ],
          },
        ],
      },
    ];

    const entry = parseFreeDictionaryResponse(sample, "propagate");
    expect(entry).not.toBeNull();
    expect(entry?.word).toBe("propagate");
    expect(entry?.ipa).toBe("/ˈpɹɒpəˌɡeɪt/");
    expect(entry?.audioUrl).toBe(
      "https://api.dictionaryapi.dev/media/pronunciations/en/propagate-ca.mp3"
    );
    expect(entry?.meanings[0]?.partOfSpeech).toBe("verb");
    expect(entry?.meanings[0]?.definitions[0]?.definition).toContain("transmit or spread");
  });

  it("returns null for empty or non-array responses", () => {
    expect(parseFreeDictionaryResponse([], "unknown")).toBeNull();
    expect(parseFreeDictionaryResponse({ title: "No Definitions Found" }, "unknown")).toBeNull();
  });
});
