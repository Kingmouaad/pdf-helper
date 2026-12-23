import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { TextLayer, type PDFDocumentProxy, type RenderTask } from "pdfjs-dist";
import { CSS_UNITS } from "../pdf/pdfWorker";
import { findPattern } from "../pdf/find";
import { linkAt, readLinks, type PageLink } from "../pdf/links";
import {
  findMatches,
  indexTextLayer,
  KNOWN_SEEN,
  lemmaMap,
  markLevel,
  type WordEntry,
} from "../pdf/hashiya";

/** Wait this long after the last zoom/resize tick before re-rasterizing the canvas. */
const RERENDER_DEBOUNCE_MS = 140;
/** Cap backing-store size (4096²) so high zoom on HiDPI screens can't exhaust GPU memory. */
const MAX_CANVAS_PIXELS = 16_777_216;
/** A page must stay on screen this long before its saved words count as seen. */
const SEEN_AFTER_MS = 4000;
/** Narrower than this, the right margin can't hold a note: show it on hover only. */
const MIN_NOTE_WIDTH = 56;
/** Longest side of a captured figure. */
const MAX_FIGURE_SIDE = 1280;
/** A link waits this long, so a double-click can still select the word inside it. */
const LINK_DELAY_MS = 300;

/** A note's colour fades as the word is learned (--mark-* come from the page theme). */
const NOTE_INK = {
  new: "[--ink:var(--mark-strong)]",
  learning: "[--ink:var(--mark-mid)]",
  faint: "[--ink:var(--mark-faint)]",
};
const CARD_BTN =
  "cursor-pointer rounded-lg border border-line-strong px-2.5 py-1.5 hover:bg-surface-hover";

interface PlacedNote {
  entry: WordEntry;
  rects: DOMRect[]; // page-relative boxes of the word, for hover in narrow margins
  left: number;
  top: number;
  width: number;
  height: number;
  hidden: boolean;
}

interface HashiyaProps {
  pageRef: React.RefObject<HTMLDivElement | null>;
  layerRef: React.RefObject<HTMLDivElement | null>;
  /** A new object each time the text layer is ready; null while it is not. */
  ready: object | null;
  pageWidth: number;
  pageHeight: number;
  fontSize: number;
  entries: WordEntry[];
  onSeen: (keys: string[]) => void;
  onSetSeen: (key: string, seen: number) => void;
}

/** Ink underlines and margin notes for saved words. Never modifies the text layer. */
const HashiyaNotes: React.FC<HashiyaProps> = ({
  pageRef,
  layerRef,
  ready,
  pageWidth,
  pageHeight,
  fontSize,
  entries,
  onSeen,
  onSetSeen,
}) => {
  const [index, setIndex] = useState<
    (ReturnType<typeof indexTextLayer> & { lemmas: Map<string, string> }) | null
  >(null);
  const [notes, setNotes] = useState<PlacedNote[]>([]);
  // Which hover-only card is open, and over which occurrence of the word.
  const [open, setOpen] = useState<{ key: string; rect: DOMRect } | null>(null);

  useEffect(() => {
    const layer = layerRef.current;
    const page = pageRef.current;
    if (!ready || !layer || !page) return;
    let cancelled = false;
    const found = indexTextLayer(layer);
    const right = found.right - page.getBoundingClientRect().left;
    if (found.text.trim()) {
      void lemmaMap(found.text).then((lemmas) => {
        if (!cancelled) setIndex({ ...found, right, lemmas });
      });
    }
    return () => {
      cancelled = true;
      setIndex(null);
    };
  }, [ready, layerRef, pageRef]);

  useLayoutEffect(() => {
    const page = pageRef.current;
    if (!index || !page || !CSS.highlights) return;

    const origin = page.getBoundingClientRect();
    const added: [Highlight, Range][] = [];
    const placed = new Map<string, PlacedNote>();
    const noteLeft = index.right + 8;
    const noteWidth = pageWidth - noteLeft - 4;
    const height = Math.round(fontSize * 1.7);

    for (const { entry, start, end } of findMatches(index.text, entries, index.lemmas)) {
      const range = index.range(start, end);
      const name = `hashiya-${markLevel(entry.seen)}`;
      let highlight = CSS.highlights.get(name);
      if (!highlight) CSS.highlights.set(name, (highlight = new Highlight()));
      highlight.add(range);
      added.push([highlight, range]);

      const rects = Array.from(
        range.getClientRects(),
        (r) => new DOMRect(r.left - origin.left, r.top - origin.top, r.width, r.height)
      );
      if (!rects.length) continue;
      const existing = placed.get(entry.key);
      if (existing) {
        existing.rects.push(...rects);
        continue;
      }
      const [first] = rects;
      const hidden = noteWidth < MIN_NOTE_WIDTH || !entry.translation;
      placed.set(entry.key, {
        entry,
        rects,
        hidden,
        left: hidden ? first.left : noteLeft,
        top: hidden ? first.top : first.top + (first.height - height) / 2,
        width: hidden ? first.width : noteWidth,
        height: hidden ? first.height : height,
      });
    }

    // Push notes down so neighbouring lines don't overlap in the margin.
    let bottom = 0;
    const next = [...placed.values()].sort((a, b) => a.top - b.top);
    for (const note of next) {
      if (note.hidden) continue;
      note.top = Math.max(note.top, bottom);
      bottom = note.top + note.height;
    }
    setNotes(next);

    return () => {
      for (const [highlight, range] of added) highlight.delete(range);
      setNotes([]);
    };
  }, [index, entries, pageRef, pageWidth, fontSize]);

  // Count a "seen" only after the page sat in the middle of the window for a while.
  const keys = notes.map((n) => n.entry.key).join("\n");
  useEffect(() => {
    const page = pageRef.current;
    if (!keys || !page) return;
    let timer: number | undefined;
    const observer = new IntersectionObserver(
      ([latest]) => {
        window.clearTimeout(timer);
        if (!latest.isIntersecting) return;
        timer = window.setTimeout(() => {
          if (document.visibilityState === "visible") onSeen(keys.split("\n"));
        }, SEEN_AFTER_MS);
      },
      { rootMargin: "-25% 0px" }
    );
    observer.observe(page);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, [keys, pageRef, onSeen]);

  // Highlights get no pointer events, so a word with no visible note is hit-tested on hover.
  useEffect(() => {
    const page = pageRef.current;
    if (!page || !notes.some((n) => n.hidden)) return;
    const onMove = (e: MouseEvent) => {
      if (e.buttons || (e.target as Element).closest('[data-ui="note"]')) return;
      const origin = page.getBoundingClientRect();
      const x = e.clientX - origin.left;
      const y = e.clientY - origin.top;
      for (const note of notes) {
        if (!note.hidden) continue;
        const rect = note.rects.find(
          (r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
        );
        if (rect) {
          setOpen((prev) => (prev?.rect === rect ? prev : { key: note.entry.key, rect }));
          return;
        }
      }
      setOpen(null);
    };
    const onLeave = () => setOpen(null);
    page.addEventListener("mousemove", onMove);
    page.addEventListener("mouseleave", onLeave);
    return () => {
      page.removeEventListener("mousemove", onMove);
      page.removeEventListener("mouseleave", onLeave);
    };
  }, [notes, pageRef]);

  const cardWidth = Math.min(260, pageWidth - 16);

  return (
    <>
      {notes.map((note) => {
        const { entry, hidden } = note;
        const isOpen = open?.key === entry.key;
        // A hover-only box follows the hovered occurrence so its card opens right there.
        const { left, top, width, height } =
          hidden && isOpen
            ? { left: open.rect.x, top: open.rect.y, width: open.rect.width, height: open.rect.height }
            : note;
        const met = entry.seen + 1;
        const cardLeft = Math.max(8, Math.min(left, pageWidth - cardWidth - 8)) - left;
        const level = markLevel(entry.seen) ?? "new";
        const opensUp = top + height + 200 > pageHeight;
        return (
          <div
            key={entry.key}
            data-ui="note"
            className={`group/note absolute select-none focus-within:z-5 hover:z-5 ${NOTE_INK[level]} ${
              isOpen ? "z-5" : "z-3"
            } ${hidden ? "pointer-events-none" : ""}`}
            style={{ left, top, width, height, fontSize }}
          >
            <button
              type="button"
              className={`block size-full cursor-default truncate pr-1.5 text-start font-arabic leading-[1.6] ${
                level === "new" ? "font-bold" : ""
              } ${hidden ? "text-transparent" : "border-r border-(--ink)/35 text-(--ink)"}`}
              dir="auto"
              aria-label={`Saved word ${entry.key}: ${entry.translation ?? "no translation"}`}
            >
              {entry.translation}
            </button>
            <div
              className={`pointer-events-auto absolute flex flex-wrap gap-2 rounded-xl border border-line-strong bg-surface p-3 text-sm leading-[1.5] text-ink shadow-pop group-focus-within/note:visible ${
                opensUp ? "bottom-full" : "top-full"
              } ${isOpen ? "visible" : "invisible"} ${hidden ? "" : "group-hover/note:visible"}`}
              style={{ left: cardLeft, width: cardWidth }}
            >
              <div className="w-full">
                <strong>{entry.key}</strong>{" "}
                <span className="text-muted">
                  met {met} {met === 1 ? "time" : "times"}
                </span>
              </div>
              {entry.translation && (
                <div className="w-full" dir="auto">
                  {entry.translation}
                </div>
              )}
              <div className="line-clamp-4 w-full font-serif" dir="auto">
                {entry.sentence}
              </div>
              <button
                type="button"
                className={CARD_BTN}
                onClick={() => onSetSeen(entry.key, KNOWN_SEEN)}
              >
                I know this
              </button>
              <button
                type="button"
                className={CARD_BTN}
                onClick={() => onSetSeen(entry.key, 0)}
              >
                Still learning
              </button>
            </div>
          </div>
        );
      })}
    </>
  );
};

/** Paints the text found by Ctrl+F on this page. */
const FoundText: React.FC<{
  layerRef: React.RefObject<HTMLDivElement | null>;
  ready: object | null;
  query: string;
}> = ({ layerRef, ready, query }) => {
  useEffect(() => {
    const layer = layerRef.current;
    const pattern = findPattern(query);
    if (!ready || !layer || !pattern || !CSS.highlights) return;
    let highlight = CSS.highlights.get("found");
    if (!highlight) CSS.highlights.set("found", (highlight = new Highlight()));
    highlight.priority = 1; // above the underlines of saved words
    const { text, range } = indexTextLayer(layer);
    const ranges = Array.from(text.matchAll(pattern), (m) => range(m.index, m.index + m[0].length));
    for (const r of ranges) highlight.add(r);
    return () => {
      for (const r of ranges) highlight.delete(r);
    };
  }, [layerRef, ready, query]);
  return null;
};

type Box = { x: number; y: number; w: number; h: number };

/** Drag a box over the page; the region is cropped from the canvas (CSS filters don't apply). */
const FigureSelector: React.FC<{
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  onCapture: (imageDataUrl: string) => void;
}> = ({ canvasRef, onCapture }) => {
  const startRef = useRef<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<Box | null>(null);

  const boxTo = (e: React.PointerEvent<HTMLDivElement>): Box | null => {
    const start = startRef.current;
    if (!start) return null;
    const bounds = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(e.clientX - bounds.left, bounds.width));
    const y = Math.max(0, Math.min(e.clientY - bounds.top, bounds.height));
    return {
      x: Math.min(x, start.x),
      y: Math.min(y, start.y),
      w: Math.abs(x - start.x),
      h: Math.abs(y - start.y),
    };
  };

  const crop = (area: Box, cssWidth: number) => {
    const source = canvasRef.current;
    if (!source?.width || area.w < 8 || area.h < 8) return;
    const ratio = source.width / cssWidth;
    const sw = area.w * ratio;
    const sh = area.h * ratio;
    const shrink = Math.min(1, MAX_FIGURE_SIDE / Math.max(sw, sh));
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(sw * shrink));
    out.height = Math.max(1, Math.round(sh * shrink));
    out
      .getContext("2d")
      ?.drawImage(source, area.x * ratio, area.y * ratio, sw, sh, 0, 0, out.width, out.height);
    onCapture(out.toDataURL("image/png"));
  };

  const reset = () => {
    startRef.current = null;
    setBox(null);
  };

  return (
    <div
      className="absolute inset-0 z-10 cursor-crosshair touch-none select-none"
      data-figure-select=""
      role="application"
      aria-label="Drag a box around the figure. Press Escape to cancel."
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault(); // no text selection, no compatibility mouse events
        e.currentTarget.setPointerCapture(e.pointerId);
        const bounds = e.currentTarget.getBoundingClientRect();
        startRef.current = { x: e.clientX - bounds.left, y: e.clientY - bounds.top };
      }}
      onPointerMove={(e) => {
        const next = boxTo(e);
        if (next) setBox(next);
      }}
      onPointerUp={(e) => {
        const area = boxTo(e);
        reset();
        if (area) crop(area, e.currentTarget.getBoundingClientRect().width);
      }}
      onPointerCancel={reset}
    >
      {box && (
        <div
          className="absolute border-2 border-dashed border-accent bg-accent-soft"
          style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
        />
      )}
    </div>
  );
};

interface PdfPageProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  defaultSize: { widthPoints: number; heightPoints: number };
  isActiveRegion: boolean;
  registerPageRef: (pageNumber: number, el: HTMLDivElement | null) => void;
  entries: WordEntry[];
  onSeen: (keys: string[]) => void;
  onSetSeen: (key: string, seen: number) => void;
  /** Present only while the user is picking a figure. */
  onFigureCaptured?: (imageDataUrl: string, pageNumber: number) => void;
  onFollowLink: (link: PageLink, fromPage: number) => void;
  /** Text to mark on the page; empty for none. */
  findQuery: string;
}

export const PdfPage: React.FC<PdfPageProps> = React.memo(
  ({
    pdfDoc,
    pageNumber,
    scale,
    defaultSize,
    isActiveRegion,
    registerPageRef,
    entries,
    onSeen,
    onSetSeen,
    onFigureCaptured,
    onFollowLink,
    findQuery,
  }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const textLayerRef = useRef<HTMLDivElement | null>(null);

    const [pagePoints, setPagePoints] = useState(defaultSize);
    /** What is on screen: null for nothing yet. Stays while a new size is drawn. */
    const [rendered, setRendered] = useState<{ scale: number } | null>(null);
    const textReady = rendered?.scale === scale ? rendered : null;

    // Layout follows `scale` instantly (cheap CSS); the expensive canvas + text-layer
    // render follows `renderScale`, which settles after zoom/resize stops changing.
    const viewportScale = scale * CSS_UNITS;
    const cssWidth = Math.floor(pagePoints.widthPoints * viewportScale);
    const cssHeight = Math.floor(pagePoints.heightPoints * viewportScale);

    const [renderScale, setRenderScale] = useState(scale);
    useEffect(() => {
      const timer = window.setTimeout(() => setRenderScale(scale), RERENDER_DEBOUNCE_MS);
      return () => window.clearTimeout(timer);
    }, [scale]);
    const renderViewportScale = renderScale * CSS_UNITS;

    useEffect(() => {
      registerPageRef(pageNumber, containerRef.current);
      return () => registerPageRef(pageNumber, null);
    }, [pageNumber, registerPageRef]);

    useEffect(() => {
      const canvas = canvasRef.current;
      const textLayerEl = textLayerRef.current;

      if (!isActiveRegion) {
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
        if (textLayerEl) {
          textLayerEl.replaceChildren();
        }
        setRendered(null);
        return;
      }

      let cancelled = false;
      let renderTask: RenderTask | null = null;
      let textLayerInstance: TextLayer | null = null;

      const renderPage = async () => {
        try {
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          if (
            Math.abs(baseViewport.width - pagePoints.widthPoints) > 0.5 ||
            Math.abs(baseViewport.height - pagePoints.heightPoints) > 0.5
          ) {
            setPagePoints({
              widthPoints: baseViewport.width,
              heightPoints: baseViewport.height,
            });
          }

          const viewport = page.getViewport({ scale: renderViewportScale });
          if (!canvas || !textLayerEl || cancelled) return;

          let outputScale = window.devicePixelRatio || 1;
          const pixels = viewport.width * viewport.height * outputScale * outputScale;
          if (pixels > MAX_CANVAS_PIXELS) {
            outputScale *= Math.sqrt(MAX_CANVAS_PIXELS / pixels);
          }

          // Drawn on a second canvas, so the old picture stays until the new one is complete.
          const next = document.createElement("canvas");
          next.width = Math.floor(viewport.width * outputScale);
          next.height = Math.floor(viewport.height * outputScale);
          const ctx = next.getContext("2d");
          if (!ctx) return;

          const transform =
            outputScale !== 1
              ? [outputScale, 0, 0, outputScale, 0, 0]
              : undefined;

          renderTask = page.render({
            canvasContext: ctx,
            canvas: next,
            transform,
            viewport,
          });

          await renderTask.promise;
          if (cancelled) return;
          // Display size comes from CSS (the canvas is 100% of the page box).
          canvas.width = next.width;
          canvas.height = next.height;
          canvas.getContext("2d")?.drawImage(next, 0, 0);
          next.width = 0; // free its memory now

          textLayerEl.replaceChildren();
          textLayerInstance = new TextLayer({
            textContentSource: page.streamTextContent({
              includeMarkedContent: true,
              disableNormalization: true,
            }),
            container: textLayerEl,
            viewport,
          });

          await textLayerInstance.render();
          if (cancelled) return;

          const endOfContent = document.createElement("div");
          endOfContent.className = "endOfContent";
          textLayerEl.append(endOfContent);

          setRendered({ scale: renderScale });
        } catch (err) {
          if (
            err &&
            typeof err === "object" &&
            "name" in err &&
            err.name === "RenderingCancelledException"
          ) {
            return;
          }
          if (!cancelled) {
            console.error(`Failed to render page ${pageNumber}`, err);
            setRendered(null);
          }
        }
      };

      void renderPage();

      return () => {
        cancelled = true;
        renderTask?.cancel();
        textLayerInstance?.cancel();
      };
    }, [pdfDoc, pageNumber, renderViewportScale, isActiveRegion]);

    const [links, setLinks] = useState<PageLink[]>([]);
    const followTimerRef = useRef<number | undefined>(undefined);
    const pressedAtRef = useRef({ x: 0, y: 0 });
    useEffect(() => {
      if (!isActiveRegion) return;
      let cancelled = false;
      pdfDoc
        .getPage(pageNumber)
        .then(readLinks)
        .then(
          (found) => {
            if (!cancelled) setLinks(found);
          },
          (err) => console.error(`Failed to read links on page ${pageNumber}`, err)
        );
      return () => {
        cancelled = true;
        window.clearTimeout(followTimerRef.current);
        setLinks([]);
      };
    }, [pdfDoc, pageNumber, isActiveRegion]);

    // The link areas let the mouse through to the text, so clicks are matched by position.
    const linkUnder = (e: React.MouseEvent) => {
      if ((e.target as Element).closest('[data-ui="note"], [data-figure-select], [data-pdf-link]')) return undefined;
      const box = e.currentTarget.getBoundingClientRect();
      return linkAt(links, (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
    };

    const handleClick = (e: React.MouseEvent) => {
      const link = linkUnder(e);
      // A drag is for selecting text, not a click on the link.
      const moved = Math.hypot(e.clientX - pressedAtRef.current.x, e.clientY - pressedAtRef.current.y);
      if (!link || moved > 4 || e.detail > 1 || !window.getSelection()?.isCollapsed) return;
      followTimerRef.current = window.setTimeout(
        () => onFollowLink(link, pageNumber),
        LINK_DELAY_MS
      );
    };

    const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
      const link = e.buttons ? undefined : linkUnder(e);
      e.currentTarget.toggleAttribute("data-on-link", Boolean(link));
      e.currentTarget.title = link?.url ?? "";
    };

    const handleMouseDown = (e: React.MouseEvent) => {
      pressedAtRef.current = { x: e.clientX, y: e.clientY };
      window.clearTimeout(followTimerRef.current);
      const el = textLayerRef.current;
      if (!el) return;
      el.classList.add("selecting");
      const cleanup = () => {
        el.classList.remove("selecting");
        window.removeEventListener("mouseup", cleanup);
      };
      window.addEventListener("mouseup", cleanup, { once: true });
    };

    const handleMouseUp = () => {
      textLayerRef.current?.classList.remove("selecting");
    };

    return (
      <div
        ref={containerRef}
        data-page-number={pageNumber}
        className="relative shrink-0 overflow-hidden [content-visibility:auto] bg-(--paper) shadow-[0_6px_24px_var(--color-shade)] data-on-link:cursor-pointer"
        style={
          {
            width: `${cssWidth}px`,
            height: `${cssHeight}px`,
            "--scale-factor": viewportScale,
            "--user-unit": 1,
            "--total-scale-factor": "calc(var(--scale-factor) * var(--user-unit))",
            "--scale-round-x": "1px",
            "--scale-round-y": "1px",
          } as React.CSSProperties
        }
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onClick={handleClick}
        onMouseMove={handleMouseMove}
      >
        <canvas ref={canvasRef} className="size-full in-data-[page-theme=night]:[filter:invert(0.88)_hue-rotate(180deg)] in-data-[page-theme=sepia]:mix-blend-multiply" />
        {/* Hidden while the size changes: laying it out again costs more than all the rest. */}
        <div ref={textLayerRef} className="textLayer" hidden={!textReady} />
        {links.map((link, i) => (
          // For keyboard users; the mouse is handled by the page above.
          <button
            key={i}
            type="button"
            className="pointer-events-none absolute z-3"
            data-pdf-link=""
            aria-label={link.url ?? "Go to the linked place in this book"}
            style={{
              left: `${link.left * 100}%`,
              top: `${link.top * 100}%`,
              width: `${link.width * 100}%`,
              height: `${link.height * 100}%`,
            }}
            onClick={() => onFollowLink(link, pageNumber)}
          />
        ))}
        {entries.length > 0 && (
          <HashiyaNotes
            pageRef={containerRef}
            layerRef={textLayerRef}
            ready={textReady}
            pageWidth={cssWidth}
            pageHeight={cssHeight}
            fontSize={Math.round(Math.max(11, Math.min(19, 11 * viewportScale)))}
            entries={entries}
            onSeen={onSeen}
            onSetSeen={onSetSeen}
          />
        )}
        {findQuery && isActiveRegion && (
          <FoundText
            layerRef={textLayerRef}
            ready={textReady}
            query={findQuery}
          />
        )}
        {onFigureCaptured && (
          <FigureSelector
            canvasRef={canvasRef}
            onCapture={(url) => onFigureCaptured(url, pageNumber)}
          />
        )}
        {!rendered && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#f5f6f8] text-base text-[#7a8290]">Page {pageNumber}</div>
        )}
      </div>
    );
  }
);

PdfPage.displayName = "PdfPage";
