/// <reference types="vite/client" />
import type { PdfReaderAPI } from "./shared/types";

declare global {
  interface Window {
    pdfReaderAPI: PdfReaderAPI;
  }
}
