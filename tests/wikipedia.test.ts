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

describe("Wikipedia thumbnail", () => {
  const thumb = "https://upload.wikimedia.org/thumb/compiler.png";

  async function lookupWith(source: string, image: () => Response) {
    const requested: string[] = [];
    const provider = new WikipediaTranslatorProvider(async (input) => {
      const url = String(input);
      requested.push(url);
      if (url.includes("translate.wmcloud.org")) {
        return Response.json({ translation: "مترجم" });
      }
      if (url.includes("en.wikipedia.org")) {
        const page = {
          pageid: 1,
          title: "Compiler",
          extract: "A compiler translates code.",
          thumbnail: { source },
        };
        return Response.json({ query: { pages: { "1": page } } });
      }
      return image();
    });
    return { result: await provider.lookup("compiler", "ar"), requested };
  }

  const png = (bytes: number, type = "image/png") => () =>
    new Response(new Uint8Array(bytes).fill(1), {
      headers: { "content-type": type },
    });

  it("asks for a thumbnail and returns it as a data: URL", async () => {
    const { result, requested } = await lookupWith(thumb, png(3));
    expect(requested.some((u) => u.includes("pageimages"))).toBe(true);
    expect(result?.imageDataUrl).toBe("data:image/png;base64,AQEB");
  });

  it("never requests an image outside https upload.wikimedia.org", async () => {
    for (const source of [
      "http://upload.wikimedia.org/a.png",
      "https://upload.wikimedia.org.evil.test/a.png",
      "https://evil.test/a.png",
      "not a url",
    ]) {
      const { result, requested } = await lookupWith(source, png(3));
      expect(requested).not.toContain(source);
      expect(result?.imageDataUrl).toBeUndefined();
      expect(result?.translation).toBe("مترجم");
    }
  });

  it("drops a bad image but keeps the translation", async () => {
    for (const image of [
      png(3, "image/svg+xml"),
      png(3, "text/html"),
      png(200_001),
      () => new Response("no", { status: 404 }),
      (): Response => {
        throw new Error("network down");
      },
    ]) {
      const { result } = await lookupWith(thumb, image);
      expect(result?.imageDataUrl).toBeUndefined();
      expect(result?.translation).toBe("مترجم");
      expect(result?.wikiTitle).toBe("Compiler");
    }
  });
});
