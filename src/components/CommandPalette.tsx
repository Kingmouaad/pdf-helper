import React, { useEffect, useRef, useState } from "react";
import type { SavedWord } from "../shared/types";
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
  onGoToPage: (page: number) => void;
  onJumpToWord: (word: SavedWord) => void;
  onClose: () => void;
}

const MAX_PER_GROUP = 20;

function flatten(nodes: OutlineNode[]): OutlineNode[] {
  return nodes.flatMap((n) => [n, ...flatten(n.items)]);
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  commands,
  outline,
  totalPages,
  onGoToPage,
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

  const q = query.trim().toLowerCase();
  const matches = (...texts: Array<string | undefined>) =>
    texts.some((t) => t?.toLowerCase().includes(q));
  const pageQuery = Number(/^(?:p(?:age)?\s*)?(\d+)$/.exec(q)?.[1]);

  const items: PaletteCommand[] = [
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
        placeholder="Page number, chapter, saved word or command"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={handleKeyDown}
        autoFocus
        role="combobox"
        aria-label="Search words, pages, chapters"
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
            {item.hint && <span className={MUTED_TINY}>{item.hint}</span>}
          </li>
        ))}
      </ul>
      {items.length === 0 && <div className={`p-4 ${MUTED}`}>No matches</div>}
    </dialog>
  );
};
