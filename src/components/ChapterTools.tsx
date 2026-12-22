import React, { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { SelectionContext } from "../shared/types";
import { rankWords, type ChapterWord } from "../chapterWords";
import { pageText } from "../pdf/pageContext";
import type { ChapterSpan } from "../pdf/viewerUtils";
import { btn, MUTED_TINY } from "./ui";

interface ChapterToolsProps {
  pdfDoc: PDFDocumentProxy;
  chapter: ChapterSpan;
  documentTitle: string;
  documentPath: string;
  /** Bumped by the app when the vocabulary changes. */
  vocabNonce: number;
  onPickWord: (selection: SelectionContext) => void;
  onCheckChapter: () => void;
}

const savedKeys = async () =>
  (await window.pdfReaderAPI.listWords()).flatMap((w) => [
    w.word.trim().toLowerCase(),
    w.selectedText.trim().toLowerCase(),
  ]);

/** Under the current chapter in the contents list: words to learn before it, questions after it. */
export const ChapterTools: React.FC<ChapterToolsProps> = ({
  pdfDoc,
  chapter,
  documentTitle,
  documentPath,
  vocabNonce,
  onPickWord,
  onCheckChapter,
}) => {
  const [words, setWords] = useState<ChapterWord[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // A word saved from the popup leaves the list.
  useEffect(() => {
    if (!words?.length) return;
    let cancelled = false;
    savedKeys().then(
      (keys) => {
        if (!cancelled) setWords((prev) => prev?.filter((w) => !keys.includes(w.word)) ?? null);
      },
      () => {}
    );
    return () => {
      cancelled = true;
    };
  }, [vocabNonce]);

  const load = async () => {
    try {
      const pages: Array<{ page: number; text: string }> = [];
      for (let page = chapter.start; page <= chapter.end; page++) {
        setStatus(`Reading page ${page - chapter.start + 1} of ${chapter.end - chapter.start + 1}…`);
        const text = await pageText(pdfDoc, page);
        if (!aliveRef.current) return; // the book or the list was closed
        pages.push({ page, text });
      }
      const hidden = new Set([
        ...(await savedKeys()),
        ...(await window.pdfReaderAPI.listKnownWords()),
      ]);
      const ranked = await rankWords(pages, hidden);
      if (!aliveRef.current) return;
      setWords(ranked);
      setStatus(ranked.length ? null : "No new words are repeated in this chapter.");
    } catch (err) {
      if (!aliveRef.current) return;
      console.warn("Reading the chapter failed:", err);
      setStatus("This chapter could not be read.");
    }
  };

  const markKnown = async (word: string) => {
    try {
      await window.pdfReaderAPI.addKnownWord(word);
      setWords((prev) => prev?.filter((w) => w.word !== word) ?? null);
    } catch (err) {
      console.warn("Saving a known word failed:", err);
      setStatus("Could not save that. Try again.");
    }
  };

  const pick = (w: ChapterWord, el: HTMLElement) => {
    const { left, top, right, bottom, width, height } = el.getBoundingClientRect();
    onPickWord({
      selectedText: w.form,
      normalizedText: w.form,
      lemma: w.word,
      kind: "word",
      sentence: w.sentence,
      paragraph: w.sentence,
      pageNumber: w.page,
      documentTitle,
      documentPath,
      anchorRect: { left, top, right, bottom, width, height },
    });
  };

  const reading = status?.startsWith("Reading");

  return (
    <div className="flex flex-col gap-2 px-3 pb-2.5">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={btn("ghost", "xs")} disabled={reading} onClick={() => void load()}>
          Key words
        </button>
        <button type="button" className={btn("ghost", "xs")} onClick={onCheckChapter}>
          Check this chapter
        </button>
      </div>
      {status && (
        <div className={MUTED_TINY} role="status">
          {status}
        </div>
      )}
      {words && words.length > 0 && (
        <>
          <ul aria-label="Key words of this chapter">
            {words.map((w) => (
              <li key={w.word} className="border-t border-line py-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    className="min-w-0 cursor-pointer truncate text-left font-serif text-lg hover:text-accent"
                    title="Look up and save"
                    onClick={(e) => pick(w, e.currentTarget)}
                  >
                    {w.word}
                  </button>
                  <span className={`ms-auto shrink-0 ${MUTED_TINY}`}>{w.count} times</span>
                  <button
                    type="button"
                    className={`shrink-0 ${btn("ghost", "xs")}`}
                    aria-label={`I know ${w.word}`}
                    onClick={() => void markKnown(w.word)}
                  >
                    I know it
                  </button>
                </div>
                <p className="mt-1 line-clamp-2 text-xs leading-[1.4] text-muted">{w.sentence}</p>
              </li>
            ))}
          </ul>
          <p className={MUTED_TINY}>
            Common words with a special meaning, like “state”, are not listed.
          </p>
        </>
      )}
    </div>
  );
};
