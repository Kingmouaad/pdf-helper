import { useEffect, useState } from "react";
import { loadPdf } from "./pdfWorker";

// ponytail: covers live in localStorage (about 60 KB a book, and at most 20 books are listed).
const KEY = "cover2:";
/** Covers drawn before the fonts inside PDFs loaded correctly. */
const OLD_KEY = "cover:";
/** Twice the widest cover on screen, so it stays sharp. */
const COVER_WIDTH = 400;

/** Picture of the book's first page as a data URL, or null if the file can't be read. */
async function makeCover(filePath: string): Promise<string | null> {
  const opened = await window.pdfReaderAPI.openPdfPath(filePath);
  if (!opened) return null;
  const task = loadPdf(opened.data);
  try {
    const page = await (await task.promise).getPage(1);
    const scale = COVER_WIDTH / page.getViewport({ scale: 1 }).width;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const canvasContext = canvas.getContext("2d", { willReadFrequently: true }); // reading it back stays fast
    if (!canvasContext) return null;
    await page.render({ canvas, canvasContext, viewport }).promise;
    return canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    await task.destroy();
  }
}

/** Covers by file path. Missing ones are made one book at a time, once, then remembered. */
export function useCovers(filePaths: string[]): Record<string, string> {
  const [covers, setCovers] = useState<Record<string, string>>({});
  const list = filePaths.join("\n");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (const filePath of list ? list.split("\n") : []) {
        localStorage.removeItem(OLD_KEY + filePath);
        let cover = localStorage.getItem(KEY + filePath);
        if (!cover) {
          try {
            cover = await makeCover(filePath);
            if (cover) localStorage.setItem(KEY + filePath, cover);
          } catch (err) {
            console.warn(`No cover for ${filePath}:`, err); // the coloured cover stays
          }
        }
        if (cancelled) return;
        if (cover) {
          const url = cover;
          setCovers((prev) => ({ ...prev, [filePath]: url }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [list]);

  return covers;
}
