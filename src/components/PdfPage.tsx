import React, { useEffect, useRef, useState } from "react";
import { TextLayer, type PDFDocumentProxy, type RenderTask } from "pdfjs-dist";
import { CSS_UNITS } from "../pdf/pdfWorker";

interface PdfPageProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  scale: number;
  defaultSize: { widthPoints: number; heightPoints: number };
  isActiveRegion: boolean;
  registerPageRef: (pageNumber: number, el: HTMLDivElement | null) => void;
}

export const PdfPage: React.FC<PdfPageProps> = React.memo(
  ({
    pdfDoc,
    pageNumber,
    scale,
    defaultSize,
    isActiveRegion,
    registerPageRef,
  }) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const textLayerRef = useRef<HTMLDivElement | null>(null);

    const [pagePoints, setPagePoints] = useState(defaultSize);
    const [renderStatus, setRenderStatus] = useState<"idle" | "rendering" | "done">("idle");

    const viewportScale = scale * CSS_UNITS;
    const cssWidth = Math.floor(pagePoints.widthPoints * viewportScale);
    const cssHeight = Math.floor(pagePoints.heightPoints * viewportScale);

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
        setRenderStatus("idle");
        return;
      }

      let cancelled = false;
      let renderTask: RenderTask | null = null;
      let textLayerInstance: TextLayer | null = null;

      const renderPage = async () => {
        setRenderStatus("rendering");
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

          const viewport = page.getViewport({ scale: viewportScale });
          if (!canvas || !textLayerEl || cancelled) return;

          const outputScale = window.devicePixelRatio || 1;
          const targetWidth = Math.floor(viewport.width);
          const targetHeight = Math.floor(viewport.height);

          canvas.width = Math.floor(viewport.width * outputScale);
          canvas.height = Math.floor(viewport.height * outputScale);
          canvas.style.width = `${targetWidth}px`;
          canvas.style.height = `${targetHeight}px`;

          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);

          const transform =
            outputScale !== 1
              ? [outputScale, 0, 0, outputScale, 0, 0]
              : undefined;

          renderTask = page.render({
            canvasContext: ctx,
            canvas,
            transform,
            viewport,
          });

          await renderTask.promise;
          if (cancelled) return;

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

          setRenderStatus("done");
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
            setRenderStatus("idle");
          }
        }
      };

      void renderPage();

      return () => {
        cancelled = true;
        renderTask?.cancel();
        textLayerInstance?.cancel();
      };
    }, [pdfDoc, pageNumber, viewportScale, isActiveRegion]);

    const handleMouseDown = () => {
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
        className="pdf-page"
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
      >
        <canvas ref={canvasRef} className="pdf-canvas" />
        <div ref={textLayerRef} className="textLayer" />
        {renderStatus !== "done" && (
          <div className="pdf-page-placeholder">Page {pageNumber}</div>
        )}
      </div>
    );
  }
);

PdfPage.displayName = "PdfPage";
