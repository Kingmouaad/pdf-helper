import { describe, expect, it } from "vitest";
import {
  parseWikipediaQueryResponse,
  WikipediaTranslatorProvider,
} from "../electron/dictionary/wikipediaProvider";

describe("parseWikipediaQueryResponse", () => {
  it("extracts Wikipedia summary and target-language title from langlinks", () => {
    const sample = {
      query: {
        pages: {
          "5739": {
            pageid: 5739,
            title: "Compiler",
            langlinks: [{ lang: "ar", "*": "مصرف (حوسبة)" }],
            extract:
              "In computing, a compiler is software that translates source code.",
          },
        },
      },
    };

    const res = parseWikipediaQueryResponse(sample, "ar");
    expect(res).not.toBeNull();
    expect(res?.wikiTitle).toBe("Compiler");
    expect(res?.wikiTranslatedTitle).toBe("مصرف (حوسبة)");
    expect(res?.wikiExtract).toContain("translates source code");
  });

  it("skips missing or disambiguation pages", () => {
    expect(
      parseWikipediaQueryResponse(
        { query: { pages: { "-1": { missing: "" } } } },
        "ar"
      )
    ).toBeNull();
    expect(
      parseWikipediaQueryResponse(
        {
          query: {
            pages: {
              "1": {
                pageid: 1,
                title: "Test",
                pageprops: { disambiguation: "" },
                extract: "Test may refer to:",
              },
            },
          },
        },
        "ar"
      )
    ).toBeNull();
  });
});

describe("WikipediaTranslatorProvider", () => {
  it("combines Wikimedia MinT translation with Wikipedia extract and caches results", async () => {
    let calls = 0;
    const mockFetch: typeof fetch = async (input) => {
      calls++;
      const url = String(input);
      if (url.includes("translate.wmcloud.org")) {
        return new Response(
          JSON.stringify({ translation: "مترجم" }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          query: {
            pages: {
              "5739": {
                pageid: 5739,
                title: "Compiler",
                langlinks: [{ lang: "ar", "*": "مصرف (حوسبة)" }],
                extract: "A compiler translates high-level code into machine code.",
              },
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    };

    const provider = new WikipediaTranslatorProvider(mockFetch);
    const first = await provider.lookup("compiler", "ar");
    expect(first?.translation).toBe("مترجم");
    expect(first?.wikiTitle).toBe("Compiler");
    expect(first?.wikiTranslatedTitle).toBe("مصرف (حوسبة)");
    expect(calls).toBe(2);

    const second = await provider.lookup("compiler", "ar");
    expect(second?.translation).toBe("مترجم");
    expect(calls).toBe(2);
  });
});
