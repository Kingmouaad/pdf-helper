import React from "react";
import type { ChapterSpan, OutlineNode } from "../pdf/viewerUtils";

interface OutlineSidebarProps {
  outline: OutlineNode[];
  currentPage: number;
  chapter: ChapterSpan | undefined;
  onSelectPage: (page: number) => void;
  /** Shown under the current chapter. */
  chapterTools: React.ReactNode;
}

const OutlineItem: React.FC<
  Omit<OutlineSidebarProps, "outline"> & { node: OutlineNode; depth: number }
> = ({ node, depth, currentPage, chapter, onSelectPage, chapterTools }) => {
  const isCurrent = node.pageNumber !== null && node.pageNumber === currentPage;
  const isChapter = node === chapter?.node;
  const pagesLeft = chapter ? chapter.end - currentPage : 0;
  const indent = { paddingLeft: `${12 + depth * 14}px` };

  return (
    <li>
      <button
        type="button"
        className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left [font-family:revert] text-sm leading-[normal] text-ink ${
          isChapter || isCurrent ? "bg-accent-soft" : ""
        } ${isChapter ? "" : "hover:enabled:bg-surface-hover"}`}
        style={indent}
        disabled={node.pageNumber === null}
        onClick={() => {
          if (node.pageNumber !== null) {
            onSelectPage(node.pageNumber);
          }
        }}
        title={node.title}
        aria-current={isChapter ? "location" : undefined}
      >
        <span className="truncate">{node.title}</span>
        {node.pageNumber !== null && (
          <span className="shrink-0 text-xs text-muted">{node.pageNumber}</span>
        )}
      </button>
      {isChapter && (
        <div className="pt-0.5 pb-1.5 text-xs text-accent" style={indent}>
          {pagesLeft === 0
            ? "Last page of this chapter"
            : `${pagesLeft} ${pagesLeft === 1 ? "page" : "pages"} left`}
        </div>
      )}
      {isChapter && chapterTools}
      {node.items.length > 0 && (
        <ul>
          {node.items.map((child, idx) => (
            <OutlineItem
              key={`${depth}-${idx}-${child.title}`}
              node={child}
              depth={depth + 1}
              currentPage={currentPage}
              chapter={chapter}
              onSelectPage={onSelectPage}
              chapterTools={chapterTools}
            />
          ))}
        </ul>
      )}
    </li>
  );
};

export const OutlineSidebar: React.FC<OutlineSidebarProps> = ({
  outline,
  ...rest
}) => {
  return (
    <aside className="flex min-h-0 w-[270px] shrink-0 flex-col border-r border-line bg-surface in-data-focus:hidden" data-ui="outline" aria-label="Table of Contents">
      <div className="border-b border-line px-3.5 py-3 text-xs font-semibold tracking-[0.05em] text-muted uppercase">Table of Contents</div>
      <ul className="flex-auto overflow-y-auto py-2">
        {outline.map((node, idx) => (
          <OutlineItem key={`0-${idx}-${node.title}`} node={node} depth={0} {...rest} />
        ))}
      </ul>
    </aside>
  );
};
