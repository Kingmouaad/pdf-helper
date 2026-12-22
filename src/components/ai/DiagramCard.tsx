import React, { useLayoutEffect, useRef, useState } from "react";
import type { AIToolResult, DiagramItem, FlowEdge } from "../../shared/types";
import { AI_NOTE, aiBtn, answerTone, MODAL_HEADER, MODAL_TITLE } from "../ui";
import { Icon } from "../Icon";
import { layoutCycle, layoutFlow, roundedPath, type Layout } from "./layout";

type DrawResult = Extract<AIToolResult, { tool: "draw" }>;

interface PartProps {
  busy: boolean;
  onExplainPart: (part: string) => void;
}

const PART =
  "cursor-pointer text-start wrap-anywhere hover:enabled:bg-surface-hover disabled:cursor-default";
const BOX = `${PART} w-full rounded-xl border px-3 py-2`;

const PartText: React.FC<{ item: DiagramItem; ok?: boolean }> = ({ item, ok }) => (
  <>
    <span className="block font-medium">
      {ok !== undefined && (
        <span role="img" aria-label={ok ? "Success:" : "Failure:"} className={ok ? "text-[#5bc08a]" : "text-danger"}>
          {ok ? "✓ " : "✗ "}
        </span>
      )}
      {item.label}
    </span>
    {item.note && <span className={`mt-0.5 block ${AI_NOTE}`}>{item.note}</span>}
  </>
);

const partOf = (item: DiagramItem) => (item.note ? `"${item.label}" (${item.note})` : `"${item.label}"`);

/** Boxes placed by the layout, with the arrows drawn behind them. */
const Canvas: React.FC<
  PartProps & {
    items: Array<DiagramItem & { ok?: boolean }>;
    edges?: FlowEdge[];
    layout: (width: number, heights?: number[]) => Layout;
  }
> = ({ items, edges, layout, busy, onExplainPart }) => {
  const ref = useRef<HTMLDivElement>(null);
  const markerId = React.useId();
  const [size, setSize] = useState<{ width: number; heights: number[] }>({ width: 400, heights: [] });
  const { boxes, routes, width, height } = layout(size.width, size.heights);

  // The text decides how high a box is, so the arrows wait for the browser to wrap it.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const parts = [...root.querySelectorAll<HTMLElement>("li")];
    const measure = () => {
      const next = { width: root.clientWidth, heights: parts.map((p) => p.offsetHeight) };
      setSize((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    [root, ...parts].forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [items]);

  return (
    <div ref={ref} className="overflow-x-auto">
      <div className="relative" style={{ width, height }}>
        <svg className="absolute inset-0 text-muted" width={width} height={height} aria-hidden="true">
          <marker id={markerId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M0 0 8 4 0 8z" fill="currentColor" />
          </marker>
          {routes.map((points, i) => (
            <path key={i} d={roundedPath(points)} fill="none" stroke="currentColor" strokeWidth="1.5" markerEnd={`url(#${markerId})`} />
          ))}
        </svg>
        <ol>
          {items.map((item, i) => {
            const { x, y, w, outs } = boxes[i];
            const labels = outs.map((o) => edges?.[o].label);
            return (
              <li key={i} className="absolute" style={{ left: x, top: y, width: w }}>
                <button
                  type="button"
                  className={`${BOX} ${item.label.endsWith("?") ? "border-accent bg-accent-soft" : item.ok === undefined ? "border-line-strong bg-surface" : answerTone(item.ok)}`}
                  disabled={busy}
                  onClick={() => onExplainPart(partOf(item))}
                >
                  <PartText item={item} ok={item.ok} />
                </button>
                {/* Each arrow starts under its own answer. */}
                {labels.some(Boolean) && (
                  <div className="flex">
                    {labels.map((label, k) => (
                      <span key={k} className="flex-[1_1_0] px-1 pt-1 text-center text-xs font-semibold text-accent wrap-anywhere">
                        {label}
                      </span>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
};

const Item: React.FC<PartProps & { item: DiagramItem }> = ({ item, busy, onExplainPart }) => (
  <button type="button" className={`${BOX} border-line-strong bg-surface`} disabled={busy} onClick={() => onExplainPart(partOf(item))}>
    <PartText item={item} />
  </button>
);

const DiagramView: React.FC<PartProps & { result: DrawResult }> = ({ result, ...part }) => {
  switch (result.shape) {
    case "flow":
      return (
        <Canvas
          {...part}
          items={result.nodes}
          edges={result.edges}
          layout={(width, heights) => layoutFlow(result.nodes.map((n) => n.id), result.edges, width, heights)}
        />
      );
    case "cycle":
      return (
        <Canvas
          {...part}
          items={result.items}
          layout={(width, heights) => layoutCycle(result.items.length, width, heights)}
        />
      );
    case "compare":
      return (
        <table className="w-full table-fixed border-separate border-spacing-1.5">
          <thead>
            <tr>
              {result.columns.map((column, i) => (
                <th key={i} scope="col" className="rounded-xl border border-accent bg-accent-soft p-2 align-middle font-semibold wrap-anywhere">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          {result.rows.map((row, i) => (
            <tbody key={i}>
              {/* Above its cells, not beside them: four columns must fit in the panel. */}
              <tr>
                <th scope="rowgroup" colSpan={result.columns.length} className="px-1 pt-2 text-start text-xs font-semibold text-accent">
                  {row.label}
                </th>
              </tr>
              <tr className="h-px">
                {row.cells.map((cell, k) => (
                  <td key={k} className="h-[inherit] p-0 align-top">
                    <button
                      type="button"
                      className={`${BOX} flex h-full items-start border-line-strong bg-surface`}
                      disabled={part.busy}
                      onClick={() => part.onExplainPart(`"${row.label}" of ${result.columns[k]}: ${cell}`)}
                    >
                      {cell}
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          ))}
        </table>
      );
    case "tree":
      return (
        <ul className="flex flex-col gap-3 border-l-2 border-line-strong">
          {result.branches.map((branch, i) => (
            <li key={i} className="relative ps-5 before:absolute before:top-5 before:left-0 before:w-5 before:border-t-2 before:border-line-strong before:content-['']">
              <Item {...part} item={branch} />
              {branch.children.length > 0 && (
                <ul className="ms-4 flex flex-col gap-1.5 border-l-2 border-line-strong pt-1.5">
                  {branch.children.map((child, k) => (
                    <li key={k} className="relative ps-4 before:absolute before:top-5 before:left-0 before:w-4 before:border-t-2 before:border-line-strong before:content-['']">
                      <Item {...part} item={child} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      );
    case "list":
      return (
        <ul className="flex flex-col gap-1.5">
          {result.items.map((item, i) => (
            <li key={i}>
              <Item {...part} item={item} />
            </li>
          ))}
        </ul>
      );
  }
};

export const DiagramCard: React.FC<PartProps & { result: DrawResult }> = ({ result, busy, onExplainPart }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [large, setLarge] = useState(false);

  useLayoutEffect(() => {
    if (large) dialogRef.current?.showModal();
  }, [large]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-serif text-xl leading-[1.45] wrap-anywhere">{result.title}</h3>
        <button type="button" className={aiBtn.plain} onClick={() => setLarge(true)}>
          <Icon name="fit" /> Enlarge
        </button>
      </div>
      <DiagramView result={result} busy={busy} onExplainPart={onExplainPart} />
      <div className={AI_NOTE}>Press any part to have it explained.</div>
      {large && (
        <dialog
          ref={dialogRef}
          className="m-auto max-h-[90vh] w-[min(960px,calc(100%-32px))] overflow-y-auto rounded-2xl border border-line-strong bg-surface text-lg text-ink shadow-pop backdrop:bg-[rgba(8,10,14,0.7)]"
          aria-label={result.title}
          onClose={() => setLarge(false)}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLarge(false); // backdrop
          }}
        >
          <div className={`sticky top-0 z-10 bg-surface ${MODAL_HEADER}`}>
            <div className={MODAL_TITLE}>{result.title}</div>
            <button type="button" className={aiBtn.plain} onClick={() => setLarge(false)} aria-label="Close the diagram">
              <Icon name="close" />
            </button>
          </div>
          <div className="p-5">
            <DiagramView
              result={result}
              busy={busy}
              onExplainPart={(part) => {
                setLarge(false);
                onExplainPart(part);
              }}
            />
          </div>
        </dialog>
      )}
    </div>
  );
};
