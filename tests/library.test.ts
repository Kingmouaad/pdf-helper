import type { PDFDocumentProxy } from "pdfjs-dist";
import { describe, expect, it } from "vitest";
import { buildChatMessages } from "../electron/ai/openaiCompatibleProvider";
import { bookName, libraryContext, LIBRARY_BUDGET, readBook, recentMessages } from "../src/pdf/library";

const book = (n: number, size: number) => ({
  fileName: `Book number ${n}.pdf`,
  lastPage: 3,
  totalPages: 100,
  info: { title: "", author: "", chapters: [`Chapter ${n}`], text: "x".repeat(size) },
});

describe("bookName", () => {
  it("removes what download sites add, and keeps the rest", () => {
    expect(bookName("_OceanofPDF.com_Learning_Data_Science_-_Sam_Lau.pdf")).toBe("Learning Data Science - Sam Lau");
    expect(bookName("Hands-On ML (Early Release)_bibis.ir (1).pdf")).toBe("Hands-On ML (Early Release)");
    expect(bookName("Designing Data-Intensive Applications, 2nd Edition.pdf")).toBe(
      "Designing Data-Intensive Applications, 2nd Edition"
    );
    expect(bookName("(1).pdf")).toBe("(1)");
  });
});

describe("libraryContext", () => {
  it("keeps all 30 books inside the budget", () => {
    const context = libraryContext(Array.from({ length: 30 }, (_, i) => book(i + 1, 5000)));
    expect(context.length).toBeLessThanOrEqual(LIBRARY_BUDGET);
    for (let n = 1; n <= 30; n++) {
      expect(context).toContain(`Book number ${n}\n`);
      expect(context).toContain(`Chapter ${n}\n`);
    }
  });

  it("gives the unused share of short books to long ones", () => {
    const [short, a, b] = libraryContext([book(1, 10), book(2, 5000), book(3, 5000)], 3000).split("\n\n");
    expect(short).toMatch(/x{10}$/);
    expect(a.length).toBeGreaterThan(1300);
    expect(Math.abs(a.length - b.length)).toBeLessThanOrEqual(1);
  });

  it("still names a book whose file is gone", () => {
    const context = libraryContext([{ ...book(1, 0), info: null }]);
    expect(context).toContain("Book number 1");
    expect(context).toContain("could not be read");
  });
});

describe("readBook", () => {
  const pdf = (pages: string[], outline: unknown) =>
    ({
      numPages: pages.length,
      getMetadata: async () => ({ info: { Title: "T" } }),
      getOutline: async () => outline,
      getPage: async (p: number) => ({ getTextContent: async () => ({ items: [{ str: pages[p - 1] }] }) }),
    }) as unknown as PDFDocumentProxy;
  const node = (title: string, items: unknown[] = []) => ({ title, items });

  it("puts praise and copyright pages last and reads at most 10 pages", async () => {
    const pages = ["Praise for X", "All rights reserved", "Preface text", ...Array(20).fill("more")];
    const { text } = await readBook(pdf(pages, null));
    expect(text.split("\n")).toEqual(["Preface text", ...Array(7).fill("more"), "Praise for X", "All rights reserved"]);
  });

  it("takes chapters from below a few parts, without cover and index", async () => {
    const outline = [node("Book", [node("Cover"), node("Part I", [node("1. Trees")]), node("Indexing"), node("Part I Conclusion"), node("Index")])];
    expect((await readBook(pdf(["a"], outline))).chapters).toEqual(["Part I", "1. Trees", "Indexing"]);
  });
});

it("recentMessages keeps the last answered turns and cuts long answers", () => {
  const turns = ["a", "", "b", "c", "d".repeat(9000)].map((answer, i) => ({ question: `q${i}`, answer }));
  const messages = recentMessages(turns);
  expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user", "assistant"]);
  expect(messages[0].content).toBe("q2");
  expect(messages[5].content.length).toBe(1500);
});

describe("library prompt", () => {
  const ask = (content: string) =>
    buildChatMessages({ library: true, pageContext: "MY BOOKS", messages: [{ role: "user", content }] });

  it("is about the library, not a page, and names the answer language", () => {
    const [system, user] = ask("Which first?");
    expect(system.content).toContain("--- LIBRARY ---\nMY BOOKS\n--- END LIBRARY ---");
    expect(system.content).not.toContain("PAGE CONTEXT");
    expect(system.content).not.toContain("Answer in Arabic");
    expect(user).toEqual({ role: "user", content: "Which first?" });
    expect(ask("أي كتاب أقرأ أولا؟")[0].content).toContain("Answer in Arabic");
  });
});
