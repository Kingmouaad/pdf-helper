import { BrowserWindow, dialog } from "electron";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type {
  ExportOptions,
  ExportResult,
  SavedWord,
  WordRepository,
} from "../../src/shared/types";

export interface BundledFontData {
  arabicRegular?: string;
  arabicBold?: string;
  latinRegular?: string;
  latinBold?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeCsvCell(value: string): string {
  // Excel runs a cell that starts with one of these as a formula, and the text can come from any PDF.
  const safe = value.replace(/\r?\n/g, " ").replace(/^[=+\-@\t\r]/, "'$&");
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function hasArabicChars(text: string): boolean {
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
}

export function selectAndSortWordsForExport(
  allWords: SavedWord[],
  options: ExportOptions
): SavedWord[] {
  let filtered = allWords;

  if (options.scope === "document" && options.documentTitle) {
    filtered = filtered.filter((w) => w.documentTitle === options.documentTitle);
  } else if (options.scope === "dateRange") {
    filtered = filtered.filter((w) => {
      if (options.from && w.savedAt < options.from) return false;
      if (options.to) {
        const toEnd =
          options.to.length === 10 ? `${options.to}T23:59:59.999Z` : options.to;
        if (w.savedAt > toEnd) return false;
      }
      return true;
    });
  } else if (options.scope === "selected") {
    const idSet = new Set(options.selectedIds ?? []);
    filtered = filtered.filter((w) => idSet.has(w.id));
  }

  const sorted = [...filtered];
  if (options.sortBy === "alphabetical") {
    sorted.sort((a, b) => a.word.localeCompare(b.word));
  } else if (options.sortBy === "pageNumber") {
    sorted.sort(
      (a, b) =>
        a.documentTitle.localeCompare(b.documentTitle) ||
        a.pageNumber - b.pageNumber ||
        a.word.localeCompare(b.word)
    );
  } else {
    sorted.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  }

  return sorted;
}

export function buildCsvContent(
  words: SavedWord[],
  options: ExportOptions
): string {
  const headers = ["Word", "Selected", "Part of Speech", "Translation"];
  if (options.include.ipa) headers.push("IPA");
  if (options.include.definition) headers.push("Meaning / Definition");
  if (options.include.contextSentence) headers.push("Context Sentence");
  if (options.include.pageNumber) headers.push("Book", "Page");

  const lines = [headers.map(escapeCsvCell).join(",")];

  for (const w of words) {
    const meaning = w.meaningInContext || w.definition || "";
    const row = [
      w.word,
      w.selectedText,
      w.partOfSpeech || "",
      w.translation || "",
    ];
    if (options.include.ipa) row.push(w.ipa || "");
    if (options.include.definition) row.push(meaning);
    if (options.include.contextSentence) row.push(w.contextSentence || "");
    if (options.include.pageNumber) {
      row.push(w.documentTitle || "", String(w.pageNumber));
    }
    lines.push(row.map(escapeCsvCell).join(","));
  }

  // UTF-8 BOM ensures Excel & Anki read Arabic characters cleanly
  return `\uFEFF${lines.join("\r\n")}`;
}

async function tryReadFontAsDataUrl(filePath: string): Promise<string | undefined> {
  try {
    const buf = await fs.readFile(filePath);
    return `data:font/woff2;base64,${buf.toString("base64")}`;
  } catch {
    return undefined;
  }
}

export async function loadBundledArabicFonts(): Promise<BundledFontData> {
  const candidates = [
    path.join(
      process.cwd(),
      "node_modules",
      "@fontsource",
      "noto-naskh-arabic",
      "files"
    ),
    path.join(
      __dirname,
      "../../../node_modules/@fontsource/noto-naskh-arabic/files"
    ),
  ];

  let fontDir: string | null = null;
  for (const dir of candidates) {
    try {
      await fs.access(dir);
      fontDir = dir;
      break;
    } catch {
      // try next
    }
  }

  if (!fontDir) return {};

  const [arabicRegular, arabicBold, latinRegular, latinBold] =
    await Promise.all([
      tryReadFontAsDataUrl(
        path.join(fontDir, "noto-naskh-arabic-arabic-400-normal.woff2")
      ),
      tryReadFontAsDataUrl(
        path.join(fontDir, "noto-naskh-arabic-arabic-700-normal.woff2")
      ),
      tryReadFontAsDataUrl(
        path.join(fontDir, "noto-naskh-arabic-latin-400-normal.woff2")
      ),
      tryReadFontAsDataUrl(
        path.join(fontDir, "noto-naskh-arabic-latin-700-normal.woff2")
      ),
    ]);

  return { arabicRegular, arabicBold, latinRegular, latinBold };
}

function buildFontFaceCss(fonts: BundledFontData): string {
  const blocks: string[] = [];
  if (fonts.arabicRegular) {
    blocks.push(`
      @font-face {
        font-family: "Noto Naskh Arabic";
        font-style: normal;
        font-weight: 400;
        src: url("${fonts.arabicRegular}") format("woff2");
        unicode-range: U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0898-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFC;
      }
    `);
  }
  if (fonts.arabicBold) {
    blocks.push(`
      @font-face {
        font-family: "Noto Naskh Arabic";
        font-style: normal;
        font-weight: 700;
        src: url("${fonts.arabicBold}") format("woff2");
        unicode-range: U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0898-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFC;
      }
    `);
  }
  if (fonts.latinRegular) {
    blocks.push(`
      @font-face {
        font-family: "Noto Naskh Arabic";
        font-style: normal;
        font-weight: 400;
        src: url("${fonts.latinRegular}") format("woff2");
        unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
      }
    `);
  }
  if (fonts.latinBold) {
    blocks.push(`
      @font-face {
        font-family: "Noto Naskh Arabic";
        font-style: normal;
        font-weight: 700;
        src: url("${fonts.latinBold}") format("woff2");
        unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+2074, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
      }
    `);
  }
  return blocks.join("\n");
}

export function buildExportHtml(
  words: SavedWord[],
  options: ExportOptions,
  fonts: BundledFontData
): string {
  const dateLabel = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const scopeLabel =
    options.scope === "document" && options.documentTitle
      ? `Book: ${options.documentTitle}`
      : options.scope === "dateRange"
        ? `Date range: ${options.from || "start"} to ${options.to || "now"}`
        : options.scope === "selected"
          ? "Selected words"
          : "All saved vocabulary";

  const layout = options.layout ?? "table";

  const renderTranslation = (w: SavedWord): string => {
    const text = w.translation?.trim() || "—";
    const isRtl = w.translationLang === "ar" || hasArabicChars(text);
    const dir = isRtl ? "rtl" : "ltr";
    return `<div class="translation-cell" dir="${dir}">${escapeHtml(text)}</div>`;
  };

  const bodyContent =
    words.length === 0
      ? `<p class="empty">No saved words matched this export filter.</p>`
      : layout === "cards"
        ? `<div class="cards-grid">
            ${words
              .map((w) => {
                const meaning = w.meaningInContext || w.definition || "";
                return `<article class="vocab-card">
                  <div class="card-top">
                    <div class="card-word-block">
                      <span class="word-main">${escapeHtml(w.word)}</span>
                      ${w.partOfSpeech ? `<span class="pos-pill">${escapeHtml(w.partOfSpeech)}</span>` : ""}
                      ${options.include.ipa && w.ipa ? `<span class="ipa">${escapeHtml(w.ipa)}</span>` : ""}
                    </div>
                    ${renderTranslation(w)}
                  </div>
                  ${options.include.definition && meaning ? `<div class="card-meaning">${escapeHtml(meaning)}</div>` : ""}
                  ${options.include.contextSentence && w.contextSentence ? `<div class="card-sentence">“${escapeHtml(w.contextSentence)}”</div>` : ""}
                  ${options.include.pageNumber ? `<div class="card-meta">${escapeHtml(w.documentTitle)} · Page ${w.pageNumber}</div>` : ""}
                </article>`;
              })
              .join("\n")}
          </div>`
        : `<table>
            <thead>
              <tr>
                <th style="width: 18%;">Word</th>
                <th style="width: 10%;">POS</th>
                ${options.include.ipa ? `<th style="width: 12%;">IPA</th>` : ""}
                <th style="width: 20%;">Translation</th>
                ${options.include.definition ? `<th>Meaning / Definition</th>` : ""}
                ${options.include.contextSentence ? `<th>Context Sentence</th>` : ""}
                ${options.include.pageNumber ? `<th style="width: 12%;">Source</th>` : ""}
              </tr>
            </thead>
            <tbody>
              ${words
                .map((w) => {
                  const meaning = w.meaningInContext || w.definition || "—";
                  return `<tr>
                    <td>
                      <div class="word-main">${escapeHtml(w.word)}</div>
                      ${
                        w.selectedText.toLowerCase() !== w.word.toLowerCase()
                          ? `<div class="selected-form">${escapeHtml(w.selectedText)}</div>`
                          : ""
                      }
                    </td>
                    <td><span class="pos-text">${escapeHtml(w.partOfSpeech || "—")}</span></td>
                    ${options.include.ipa ? `<td><span class="ipa">${escapeHtml(w.ipa || "—")}</span></td>` : ""}
                    <td>${renderTranslation(w)}</td>
                    ${options.include.definition ? `<td>${escapeHtml(meaning)}</td>` : ""}
                    ${options.include.contextSentence ? `<td class="sentence-cell">${escapeHtml(w.contextSentence || "—")}</td>` : ""}
                    ${options.include.pageNumber ? `<td class="source-cell">${escapeHtml(w.documentTitle)}<br/>p. ${w.pageNumber}</td>` : ""}
                  </tr>`;
                })
                .join("\n")}
            </tbody>
          </table>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Vocabulary Export</title>
  <style>
    ${buildFontFaceCss(fonts)}

    @page {
      size: A4;
      margin: 14mm 12mm;
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      color: #161b22;
      font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, "Noto Naskh Arabic", sans-serif;
      font-size: 10.5pt;
      line-height: 1.45;
      background: #ffffff;
    }

    .export-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-bottom: 2px solid #24292f;
      padding-bottom: 8px;
      margin-bottom: 14px;
    }

    .export-header h1 {
      margin: 0;
      font-size: 17pt;
      font-weight: 700;
      color: #0f172a;
    }

    .export-meta {
      text-align: right;
      font-size: 9pt;
      color: #475569;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }

    thead {
      display: table-header-group;
    }

    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    th {
      background: #f1f5f9;
      color: #1e293b;
      font-size: 9pt;
      font-weight: 700;
      text-align: left;
      padding: 7px 8px;
      border-top: 1px solid #cbd5e1;
      border-bottom: 2px solid #94a3b8;
    }

    td {
      padding: 7px 8px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
      overflow-wrap: break-word;
      word-break: break-word;
      font-size: 9.5pt;
    }

    tbody tr:nth-child(even) {
      background: #f8fafc;
    }

    .word-main {
      font-weight: 700;
      color: #0f172a;
    }

    .selected-form {
      font-size: 8.5pt;
      color: #64748b;
    }

    .pos-text,
    .pos-pill {
      font-size: 8.5pt;
      color: #475569;
    }

    .pos-pill {
      background: #e2e8f0;
      padding: 1px 6px;
      border-radius: 4px;
    }

    .ipa {
      font-family: "Segoe UI", "DejaVu Sans", sans-serif;
      color: #334155;
      font-size: 9pt;
    }

    .translation-cell {
      font-family: "Noto Naskh Arabic", "Tahoma", "Segoe UI", sans-serif;
      font-size: 11.5pt;
      line-height: 1.6;
      color: #0f172a;
      unicode-bidi: isolate;
    }

    .translation-cell[dir="rtl"] {
      text-align: right;
    }

    .sentence-cell {
      color: #334155;
      font-size: 9pt;
    }

    .source-cell {
      font-size: 8.5pt;
      color: #475569;
    }

    .cards-grid {
      display: flex;
      flex-direction: column;
      gap: 9px;
    }

    .vocab-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 9px 11px;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .card-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      margin-bottom: 4px;
    }

    .card-word-block {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }

    .card-meaning {
      font-size: 9.5pt;
      color: #1e293b;
      margin-top: 3px;
    }

    .card-sentence {
      font-size: 9pt;
      color: #475569;
      margin-top: 3px;
    }

    .card-meta {
      font-size: 8pt;
      color: #64748b;
      margin-top: 4px;
    }

    .empty {
      color: #64748b;
      font-style: italic;
    }
  </style>
</head>
<body>
  <header class="export-header">
    <div>
      <h1>Vocabulary List</h1>
      <div style="font-size: 9pt; color: #475569;">${escapeHtml(scopeLabel)}</div>
    </div>
    <div class="export-meta">
      <div>${escapeHtml(dateLabel)}</div>
      <div><strong>${words.length}</strong> ${words.length === 1 ? "word" : "words"}</div>
    </div>
  </header>
  ${bodyContent}
</body>
</html>`;
}

export class PdfExporter {
  constructor(private readonly repository: WordRepository) {}

  async export(
    options: ExportOptions,
    ownerWindow?: BrowserWindow | null
  ): Promise<ExportResult> {
    const allWords = await this.repository.list();
    const words = selectAndSortWordsForExport(allWords, options);

    const ext = options.format === "csv" ? "csv" : "pdf";
    const defaultName = `vocabulary-${new Date().toISOString().slice(0, 10)}.${ext}`;
    const dialogOpts: Electron.SaveDialogOptions = {
      title:
        options.format === "csv"
          ? "Export Vocabulary as CSV (Anki)"
          : "Export Vocabulary as PDF",
      defaultPath: defaultName,
      filters:
        options.format === "csv"
          ? [{ name: "CSV Files", extensions: ["csv"] }]
          : [{ name: "PDF Files", extensions: ["pdf"] }],
    };

    const saveResult = ownerWindow
      ? await dialog.showSaveDialog(ownerWindow, dialogOpts)
      : await dialog.showSaveDialog(dialogOpts);

    if (saveResult.canceled || !saveResult.filePath) {
      return { filePath: null, exportedCount: 0 };
    }

    if (options.format === "csv") {
      const csv = buildCsvContent(words, options);
      await fs.writeFile(saveResult.filePath, csv, "utf8");
      return { filePath: saveResult.filePath, exportedCount: words.length };
    }

    const fonts = await loadBundledArabicFonts();
    const html = buildExportHtml(words, options, fonts);
    await this.renderHtmlToPdfFile(html, saveResult.filePath);

    return { filePath: saveResult.filePath, exportedCount: words.length };
  }

  async renderHtmlToPdfFile(html: string, outputPath: string): Promise<void> {
    const tempHtmlPath = path.join(
      os.tmpdir(),
      `vocab-export-${Date.now()}-${Math.random().toString(16).slice(2)}.html`
    );
    await fs.writeFile(tempHtmlPath, html, "utf8");

    const printWin = new BrowserWindow({
      show: false,
      width: 1000,
      height: 1200,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    try {
      await printWin.loadFile(tempHtmlPath);
      await printWin.webContents.executeJavaScript("document.fonts.ready");
      const pdfBytes = await printWin.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
      });
      await fs.writeFile(outputPath, pdfBytes);
    } finally {
      if (!printWin.isDestroyed()) {
        printWin.destroy();
      }
      await fs.rm(tempHtmlPath, { force: true }).catch(() => undefined);
    }
  }
}
