import React, { useState } from "react";
import { useEscapeKey } from "../hooks/useEscapeKey";
import type { ExportOptions, ExportResult } from "../shared/types";
import {
  btn,
  CHECKBOX,
  ERROR_BANNER,
  FIELD_LABEL,
  FORM_GRID,
  INPUT,
  MODAL_BACKDROP,
  MODAL_BODY,
  MODAL_CARD,
  MODAL_HEADER,
  MODAL_TITLE,
  MUTED,
} from "./ui";

interface ExportModalProps {
  currentDocumentTitle: string | null;
  availableBooks: string[];
  selectedIds: string[];
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  currentDocumentTitle,
  availableBooks,
  selectedIds,
  onClose,
}) => {
  useEscapeKey(onClose);
  const [format, setFormat] = useState<"pdf" | "csv">("pdf");
  const [layout, setLayout] = useState<"table" | "cards">("table");
  const [scope, setScope] = useState<ExportOptions["scope"]>(
    selectedIds.length > 0 ? "selected" : "all"
  );
  const [documentTitle, setDocumentTitle] = useState(
    currentDocumentTitle || availableBooks[0] || ""
  );
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sortBy, setSortBy] = useState<ExportOptions["sortBy"]>("alphabetical");

  const [includeIpa, setIncludeIpa] = useState(true);
  const [includeDefinition, setIncludeDefinition] = useState(true);
  const [includeSentence, setIncludeSentence] = useState(true);
  const [includePage, setIncludePage] = useState(true);

  const [exporting, setExporting] = useState(false);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setExporting(true);
    setError(null);
    setResult(null);

    try {
      const res = await window.pdfReaderAPI.exportWords({
        format,
        layout,
        scope,
        sortBy,
        documentTitle: scope === "document" ? documentTitle : undefined,
        from: scope === "dateRange" && fromDate ? fromDate : undefined,
        to: scope === "dateRange" && toDate ? toDate : undefined,
        selectedIds: scope === "selected" ? selectedIds : undefined,
        include: {
          ipa: includeIpa,
          definition: includeDefinition,
          contextSentence: includeSentence,
          pageNumber: includePage,
        },
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className={MODAL_BACKDROP} data-modal="" onMouseDown={onClose}>
      <div
        className={`max-w-[540px] ${MODAL_CARD}`}
        data-ui="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Export Vocabulary"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={MODAL_HEADER}>
          <h2 className={MODAL_TITLE}>Export Vocabulary</h2>
          <button
            type="button"
            className={btn("ghost", "icon")}
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <form className={MODAL_BODY} onSubmit={(e) => void handleExport(e)}>
          <p className={`my-[1em] ${MUTED}`}>
            Exports saved words directly with zero AI or network calls. Arabic
            text uses bundled Noto Naskh Arabic RTL shaping.
          </p>

          <div className={FORM_GRID}>
            <div>
              <label className={FIELD_LABEL}>Format</label>
              <select
                className={INPUT}
                value={format}
                onChange={(e) =>
                  setFormat(e.target.value === "csv" ? "csv" : "pdf")
                }
              >
                <option value="pdf">PDF Document (.pdf)</option>
                <option value="csv">CSV for Anki (.csv)</option>
              </select>
            </div>

            {format === "pdf" && (
              <div>
                <label className={FIELD_LABEL}>PDF Layout</label>
                <select
                  className={INPUT}
                  value={layout}
                  onChange={(e) =>
                    setLayout(e.target.value === "cards" ? "cards" : "table")
                  }
                >
                  <option value="table">Table (repeating header)</option>
                  <option value="cards">Cards</option>
                </select>
              </div>
            )}

            <div>
              <label className={FIELD_LABEL}>Scope</label>
              <select
                className={INPUT}
                value={scope}
                onChange={(e) =>
                  setScope(e.target.value as ExportOptions["scope"])
                }
              >
                <option value="all">All saved words</option>
                <option value="document" disabled={availableBooks.length === 0}>
                  One book
                </option>
                <option value="dateRange">Date range</option>
                <option value="selected" disabled={selectedIds.length === 0}>
                  Selected words ({selectedIds.length})
                </option>
              </select>
            </div>

            <div>
              <label className={FIELD_LABEL}>Sort By</label>
              <select
                className={INPUT}
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as ExportOptions["sortBy"])
                }
              >
                <option value="alphabetical">Alphabetical (A–Z)</option>
                <option value="dateSaved">Date saved (newest)</option>
                <option value="pageNumber">Book & Page number</option>
              </select>
            </div>
          </div>

          {scope === "document" && (
            <div style={{ marginTop: "12px" }}>
              <label className={FIELD_LABEL}>Book</label>
              <select
                className={INPUT}
                value={documentTitle}
                onChange={(e) => setDocumentTitle(e.target.value)}
              >
                {availableBooks.map((book) => (
                  <option key={book} value={book}>
                    {book}
                  </option>
                ))}
              </select>
            </div>
          )}

          {scope === "dateRange" && (
            <div className={FORM_GRID} style={{ marginTop: "12px" }}>
              <div>
                <label className={FIELD_LABEL}>From Date</label>
                <input
                  type="date"
                  className={INPUT}
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                />
              </div>
              <div>
                <label className={FIELD_LABEL}>To Date</label>
                <input
                  type="date"
                  className={INPUT}
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                />
              </div>
            </div>
          )}

          <div style={{ marginTop: "14px" }}>
            <div className={FIELD_LABEL}>Include Columns</div>
            <div className="grid grid-cols-[1fr_1fr] gap-2">
              <label className={CHECKBOX}>
                <input
                  type="checkbox"
                  checked={includeIpa}
                  onChange={(e) => setIncludeIpa(e.target.checked)}
                />
                <span>IPA pronunciation</span>
              </label>
              <label className={CHECKBOX}>
                <input
                  type="checkbox"
                  checked={includeDefinition}
                  onChange={(e) => setIncludeDefinition(e.target.checked)}
                />
                <span>Definition / Meaning</span>
              </label>
              <label className={CHECKBOX}>
                <input
                  type="checkbox"
                  checked={includeSentence}
                  onChange={(e) => setIncludeSentence(e.target.checked)}
                />
                <span>Context sentence</span>
              </label>
              <label className={CHECKBOX}>
                <input
                  type="checkbox"
                  checked={includePage}
                  onChange={(e) => setIncludePage(e.target.checked)}
                />
                <span>Book & Page number</span>
              </label>
            </div>
          </div>

          {error && (
            <div className={`mb-4 ${ERROR_BANNER}`} style={{ marginTop: "12px" }}>
              {error}
            </div>
          )}

          {result?.filePath && (
            <div className="rounded-lg border border-[rgba(34,197,94,0.4)] bg-[rgba(22,163,74,0.15)] px-3 py-2.5 text-[12.5px] [word-break:break-word] text-[#bbf7d0]" style={{ marginTop: "12px" }}>
              Exported {result.exportedCount} words to{" "}
              <code>{result.filePath}</code>
            </div>
          )}

          <div className="flex justify-end gap-2" style={{ marginTop: "18px" }}>
            <button type="button" className={btn("ghost")} onClick={onClose}>
              Close
            </button>
            <button
              type="submit"
              className={btn("primary")}
              disabled={exporting}
            >
              {exporting ? "Generating…" : `Export ${format.toUpperCase()}…`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
