import React from "react";
import type { OutlineNode } from "../pdf/viewerUtils";

interface OutlineSidebarProps {
  outline: OutlineNode[];
  currentPage: number;
  onSelectPage: (page: number) => void;
}

const OutlineItem: React.FC<{
  node: OutlineNode;
  depth: number;
  currentPage: number;
  onSelectPage: (page: number) => void;
}> = ({ node, depth, currentPage, onSelectPage }) => {
  const isCurrent = node.pageNumber !== null && node.pageNumber === currentPage;

  return (
    <li className="outline-item">
      <button
        type="button"
        className={`outline-link ${isCurrent ? "is-current" : ""}`}
        style={{ paddingLeft: `${12 + depth * 14}px` }}
        disabled={node.pageNumber === null}
        onClick={() => {
          if (node.pageNumber !== null) {
            onSelectPage(node.pageNumber);
          }
        }}
        title={node.title}
      >
        <span className="outline-title">{node.title}</span>
        {node.pageNumber !== null && (
          <span className="outline-page">{node.pageNumber}</span>
        )}
      </button>
      {node.items.length > 0 && (
        <ul className="outline-list">
          {node.items.map((child, idx) => (
            <OutlineItem
              key={`${depth}-${idx}-${child.title}`}
              node={child}
              depth={depth + 1}
              currentPage={currentPage}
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
  currentPage,
  onSelectPage,
}) => {
  return (
    <aside className="outline-sidebar" aria-label="Table of Contents">
      <div className="outline-header">Table of Contents</div>
      <ul className="outline-list outline-root">
        {outline.map((node, idx) => (
          <OutlineItem
            key={`0-${idx}-${node.title}`}
            node={node}
            depth={0}
            currentPage={currentPage}
            onSelectPage={onSelectPage}
          />
        ))}
      </ul>
    </aside>
  );
};
