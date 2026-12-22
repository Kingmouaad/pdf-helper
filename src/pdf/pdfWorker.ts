import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export const CSS_UNITS = 96 / 72;

export { pdfjsLib };

/** Open PDF bytes with the fonts and decoders the app ships. */
export function loadPdf(data: Uint8Array) {
  return pdfjsLib.getDocument({
    data,
    cMapUrl: "./pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "./pdfjs/standard_fonts/",
    iccUrl: "./pdfjs/iccs/",
    wasmUrl: "./pdfjs/wasm/",
    useSystemFonts: true,
  });
}
