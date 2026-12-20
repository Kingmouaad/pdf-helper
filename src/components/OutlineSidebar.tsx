import React from "react";
import type { ChapterSpan, OutlineNode } from "../pdf/viewerUtils";

interface OutlineSidebarProps {
  outline: OutlineNode[];
  currentPage: number;
  chapter: ChapterSpan | undefined;
  onSelectPage: (page: number) => void;
}

const OutlineItem: React.FC<
  Omit<OutlineSidebarProps, "outline"> & { node: OutlineNode; depth: number }
> = ({ node, depth, currentPage, chapter, onSelectPage }) => {
  const isCurrent = node.pageNumber !== null && node.pageNumber === currentPage;
  const isChapter = node === chapter?.node;
  const pagesLeft = chapter ? chapter.end - currentPage : 0;
  const indent = { paddingLeft: `${12 + depth * 14}px` };

  return (
    <li className={`outline-item ${isChapter ? "is-chapter" : ""}`}>
      <button
        type="button"
        className={`outline-link ${isCurrent ? "is-current" : ""}`}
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
        <span className="outline-title">{node.title}</span>
        {node.pageNumber !== null && (
          <span className="outline-page">{node.pageNumber}</span>
        )}
      </button>
      {isChapter && (
        <div className="outline-left" style={indent}>
          {pagesLeft === 0
            ? "Last page of this chapter"
            : `${pagesLeft} ${pagesLeft === 1 ? "page" : "pages"} left`}
        </div>
      )}
      {node.items.length > 0 && (
        <ul className="outline-list">
          {node.items.map((child, idx) => (
            <OutlineItem
              key={`${depth}-${idx}-${child.title}`}
              node={child}
              depth={depth + 1}
              currentPage={currentPage}
              chapter={chapter}
              onSelectPage={onSelectPage}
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
    <aside className="outline-sidebar" aria-label="Table of Contents">
      <div className="outline-header">Table of Contents</div>
      <ul className="outline-list outline-root">
        {outline.map((node, idx) => (
          <OutlineItem key={`0-${idx}-${node.title}`} node={node} depth={0} {...rest} />
        ))}
      </ul>
    </aside>
  );
};
