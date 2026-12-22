import { useEffect, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { ChatMessage, DocumentReadingState } from "../shared/types";
import { pageText } from "./pageContext";
import { loadPdf } from "./pdfWorker";

/** What the library chat knows about one book. */
export interface BookInfo {
  title: string;
  author: string;
  chapters: string[];
  /** Text of the first pages, the useful ones first. */
  text: string;
}

const KEY = "book:";
const FIRST_PAGES = 10;
// ponytail: kept in localStorage next to the covers (at most about 8 KB a book, a cover is 60 KB).
const MAX_TEXT = 5000;
const MAX_CHAPTERS = 40;

/** For all books together: leaves room for the talk and the answer in an 8192-token model. */
export const LIBRARY_BUDGET = 12000;
const HISTORY_TURNS = 3;
const HISTORY_ANSWER = 1500;

const tidy = (text: string) => text.replace(/[\s\u200b]+/g, " ").trim();

const clip = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;

/** The file name without what download sites add to it. */
export function bookName(fileName: string): string {
  const base = fileName.replace(/\.pdf$/i, "");
  const clean = base
    .replace(/_/g, " ")
    .replace(/\(\d+\)/g, " ")
    .replace(/\b[\w-]+\.(com|org|ir)\b/gi, " ");
  return clip(tidy(clean) || base, 120);
}

const NOT_A_CHAPTER =
  /^([a-z]\. )?(cover|(half )?title( page)?|copyright\b.*|(brief )?(table of )?contents|dedication|praise\b.*|preface\b.*|foreword\b.*|acknowledge?ments?|index|glossary|bibliography|references|about the auth.*|colophon|(part \w+ )?conclusion)$/i;
const LEGAL_OR_PRAISE =
  /all rights reserved|registered trademark|errors or omissions|errata|^praise for|^dedication|^(brief )?(table of )?contents/i;

export async function readBook(pdfDoc: PDFDocumentProxy): Promise<BookInfo> {
  const info = (await pdfDoc.getMetadata()).info as { Title?: string; Author?: string };

  let nodes = (await pdfDoc.getOutline()) ?? [];
  while (nodes.length === 1 && nodes[0].items.length > 0) nodes = nodes[0].items;
  // A few entries are parts, or long chapters: the level below says more.
  if (nodes.length < 8) nodes = nodes.flatMap((n) => [n, ...n.items]);
  const chapters = nodes
    .map((n) => clip(tidy(n.title), 80))
    .filter((t) => t && !NOT_A_CHAPTER.test(t))
    .slice(0, MAX_CHAPTERS);

  const useful: string[] = [];
  const rest: string[] = [];
  for (let p = 1; p <= Math.min(FIRST_PAGES, pdfDoc.numPages); p++) {
    const text = tidy(await pageText(pdfDoc, p));
    // Moved to the end, not dropped: the first page of a paper has a copyright line too.
    if (text) (LEGAL_OR_PRAISE.test(text) ? rest : useful).push(text);
  }

  return {
    title: clip(tidy(info.Title ?? ""), 120),
    author: clip(tidy(info.Author ?? ""), 80),
    chapters,
    text: [...useful, ...rest].join("\n").slice(0, MAX_TEXT),
  };
}

export type LibraryBook = Pick<DocumentReadingState, "fileName" | "lastPage" | "totalPages"> & {
  info?: BookInfo | null;
};

function describe({ fileName, lastPage, totalPages, info }: LibraryBook, index: number): string {
  const name = bookName(fileName);
  const sameTitle = info && name.toLowerCase().includes(info.title.slice(0, 20).toLowerCase());
  return [
    `## Book ${index + 1}: ${name}`,
    info && !sameTitle && `Title in the file: ${info.title}`,
    info?.author && `Author: ${info.author}`,
    `The reader is on page ${lastPage}${totalPages ? ` of ${totalPages}` : ""}`,
    !info?.text && !info?.chapters.length && "Only the name is known: the file could not be read.",
    info && info.chapters.length > 0 && `Chapters of ${name}: ${info.chapters.join("; ")}`,
    info?.text && `First pages: ${info.text}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Every book is in it. The budget is shared equally, and short books give away what they don't use. */
export function libraryContext(books: LibraryBook[], budget = LIBRARY_BUDGET): string {
  const texts = books.map(describe);
  let left = budget - 2 * (books.length - 1); // blank lines between books
  const shortestFirst = texts.map((_, i) => i).sort((a, b) => texts[a].length - texts[b].length);
  shortestFirst.forEach((i, n) => {
    texts[i] = clip(texts[i], Math.floor(left / (texts.length - n)));
    left -= texts[i].length;
  });
  return texts.join("\n\n");
}

/** The last exchanges only, long answers cut, so a long talk still fits next to the books. */
export function recentMessages(turns: Array<{ question: string; answer: string }>): ChatMessage[] {
  return turns
    .filter((t) => t.answer)
    .slice(-HISTORY_TURNS)
    .flatMap((t) => [
      { role: "user" as const, content: t.question },
      { role: "assistant" as const, content: clip(t.answer, HISTORY_ANSWER) },
    ]);
}

async function loadBook(filePath: string): Promise<BookInfo | null> {
  const known = localStorage.getItem(KEY + filePath);
  if (known) return JSON.parse(known) as BookInfo;
  const opened = await window.pdfReaderAPI.openPdfPath(filePath);
  if (!opened) return null;
  const task = loadPdf(opened.data);
  try {
    const info = await readBook(await task.promise);
    try {
      localStorage.setItem(KEY + filePath, JSON.stringify(info));
    } catch (err) {
      console.warn("No room to remember this book, it is read again next time:", err);
    }
    return info;
  } finally {
    await task.destroy();
  }
}

/** By file path; null when the file can't be read, missing while it is still to be read. */
export function useBookInfos(filePaths: string[]): Record<string, BookInfo | null> {
  const [infos, setInfos] = useState<Record<string, BookInfo | null>>({});
  const list = filePaths.join("\n");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (const filePath of list ? list.split("\n") : []) {
        const info = await loadBook(filePath).catch((err) => {
          console.warn(`Could not read ${filePath}:`, err);
          return null;
        });
        if (cancelled) return;
        setInfos((prev) => ({ ...prev, [filePath]: info }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [list]);

  return infos;
}
