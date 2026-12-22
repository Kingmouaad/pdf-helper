import React, { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { SavedWord } from "../shared/types";
import { findOnPage, findPattern } from "../pdf/find";
import { pageText } from "../pdf/pageContext";
import type { OutlineNode } from "../pdf/viewerUtils";
import { MUTED, MUTED_TINY } from "./ui";

export interface PaletteCommand {
  label: string;
  hint?: string;
  run: () => void;
}

interface CommandPaletteProps {
  commands: PaletteCommand[];
  outline: OutlineNode[];
  /** 0 when no book is open. */
  totalPages: number;
  /** Set: search the text of this book instead of commands, chapters and words. */
  findIn: PDFDocumentProxy | null;
  onGoToPage: (page: number) => void;
  onFind: (page: number, query: string) => void;
  onJumpToWord: (word: SavedWord) => void;
  onClose: () => void;
}

const MAX_PER_GROUP = 20;
const MAX_FOUND_PAGES = 100;
const FIND_DELAY_MS = 200;

function flatten(nodes: OutlineNode[]): OutlineNode[] {
  return nodes.flatMap((n) => [n, ...flatten(n.items)]);
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  commands,
  outline,
  totalPages,
  findIn,
  onGoToPage,
  onFind,
  onJumpToWord,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [words, setWords] = useState<SavedWord[]>([]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    window.pdfReaderAPI.listWords().then(setWords, () => setWords([]));
  }, []);

  const [found, setFound] = useState<Array<{ page: number; snippet: string; count: number }>>([]);
  const [findStatus, setFindStatus] = useState("");

  // Page by page, so the first results show while the rest of the book is still read.
  useEffect(() => {
    if (!findIn) return;
    setFound([]);
    setFindStatus("");
    const pattern = findPattern(query);
    if (!pattern) return;
    let cancelled = false;
    const search = async () => {
      const hits: typeof found = [];
      let shownAt = performance.now();
      for (let page = 1; page <= findIn.numPages && hits.length < MAX_FOUND_PAGES; page++) {
        const hit = findOnPage(await pageText(findIn, page), pattern);
        if (cancelled) return;
        if (hit) hits.push({ page, ...hit });
        if (performance.now() - shownAt > 150) {
          shownAt = performance.now();
          setFound([...hits]);
          setFindStatus(`Searching page ${page} of ${findIn.numPages}…`);
        }
      }
      setFound(hits);
      setFindStatus(
        hits.length === 0
          ? "Not found in this book."
          : hits.length === MAX_FOUND_PAGES
            ? `The first ${MAX_FOUND_PAGES} pages with this text.`
            : `Found on ${hits.length} ${hits.length === 1 ? "page" : "pages"}.`
      );
    };
    const timer = window.setTimeout(() => {
      search().catch((err) => {
        console.warn("Searching the book failed:", err);
        if (!cancelled) setFindStatus("The search stopped because a page could not be read.");
      });
    }, FIND_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, findIn]);

  const q = query.trim().toLowerCase();
  const matches = (...texts: Array<string | undefined>) =>
    texts.some((t) => t?.toLowerCase().includes(q));
  const pageQuery = Number(/^(?:p(?:age)?\s*)?(\d+)$/.exec(q)?.[1]);

  const items: PaletteCommand[] = findIn
    ? found.map(({ page, snippet, count }) => ({
        label: snippet,
        hint: count > 1 ? `p. ${page} · ${count} times` : `p. ${page}`,
        run: () => onFind(page, query),
      }))
    : [
    ...(pageQuery >= 1 && pageQuery <= totalPages
      ? [{ label: `Go to page ${pageQuery}`, run: () => onGoToPage(pageQuery) }]
      : []),
    ...commands.filter((c) => matches(c.label)),
    ...flatten(outline)
      .filter((n) => n.pageNumber !== null && matches(n.title))
      .slice(0, MAX_PER_GROUP)
      .map((n) => ({
        label: n.title,
        hint: `Chapter · p. ${n.pageNumber}`,
        run: () => onGoToPage(n.pageNumber!),
      })),
    ...words
      .filter((w) => matches(w.word, w.selectedText, w.translation))
      .slice(0, MAX_PER_GROUP)
      .map((w) => ({
        label: w.translation ? `${w.word} · ${w.translation}` : w.word,
        hint: `Saved word · p. ${w.pageNumber}`,
        run: () => onJumpToWord(w),
      })),
  ];
  const index = Math.min(active, items.length - 1);

  useEffect(() => {
    listRef.current?.children[index]?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const choose = (item: PaletteCommand) => {
    dialogRef.current?.close(); // restores focus before the command moves it
    onClose();
    item.run();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (items.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((index + step + items.length) % items.length);
    } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (items[index]) choose(items[index]);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="mx-auto mt-[12vh] mb-auto w-[min(560px,calc(100%-32px))] rounded-2xl border border-line-strong bg-surface text-ink shadow-pop backdrop:bg-[rgba(8,10,14,0.6)]"
      aria-label="Search"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // backdrop
      }}
      onMouseUp={(e) => e.stopPropagation()}
    >
      <input
        type="text"
        className="h-[52px] w-full border-b border-line px-4 focus-visible:-outline-offset-2"
        placeholder={findIn ? "Search the text of this book" : "Page number, chapter, saved word or command"}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={handleKeyDown}
        autoFocus
        role="combobox"
        aria-label={findIn ? "Search this book" : "Search words, pages, chapters"}
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={items.length > 0 ? `palette-item-${index}` : undefined}
      />
      <ul ref={listRef} id="palette-list" className="max-h-[50vh] overflow-y-auto p-1.5 empty:hidden" role="listbox">
        {items.map((item, i) => (
          <li
            key={i}
            id={`palette-item-${i}`}
            role="option"
            className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl px-3 aria-selected:bg-accent-soft"
            aria-selected={i === index}
            onMouseMove={() => setActive(i)}
            onClick={() => choose(item)}
          >
            <span dir="auto">{item.label}</span>
            {item.hint && <span className={`shrink-0 ${MUTED_TINY}`}>{item.hint}</span>}
          </li>
        ))}
      </ul>
      {findIn ? (
        <div className={`p-4 empty:hidden ${MUTED}`} role="status">
          {findStatus}
        </div>
      ) : (
        items.length === 0 && <div className={`p-4 ${MUTED}`}>No matches</div>
      )}
    </dialog>
  );
};
