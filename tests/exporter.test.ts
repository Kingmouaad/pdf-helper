import { describe, expect, it } from "vitest";
import {
  buildCsvContent,
  buildExportHtml,
  selectAndSortWordsForExport,
} from "../electron/export/exporter";
import type { ExportOptions, SavedWord } from "../src/shared/types";

const sampleWords: SavedWord[] = [
  {
    id: "1",
    word: "quorum",
    selectedText: "quorum",
    partOfSpeech: "noun",
    ipa: "/ˈkwɔːɹəm/",
    definition: "Minimum number of members.",
    meaningInContext: "Minimum nodes required to commit.",
    translation: "نصاب",
    translationLang: "ar",
    contextSentence: "A quorum must agree.",
    documentTitle: "ddia.pdf",
    pageNumber: 31,
    savedAt: "2026-12-08T10:00:00.000Z",
  },
  {
    id: "2",
    word: "amortize",
    selectedText: "amortized",
    partOfSpeech: "verb",
    translation: undefined, // dictionary-only mode without translation
    translationLang: "ar",
    contextSentence: "The cost is amortized over N operations.",
    documentTitle: "algorithms.pdf",
    pageNumber: 14,
    savedAt: "2026-12-08T11:00:00.000Z",
  },
];

const baseOptions: ExportOptions = {
  format: "pdf",
  scope: "all",
  sortBy: "alphabetical",
  layout: "table",
  include: {
    ipa: true,
    definition: true,
    contextSentence: true,
    pageNumber: true,
  },
};

describe("exporter helpers", () => {
  it("filters by scope and sorts alphabetically / by pageNumber", () => {
    const sorted = selectAndSortWordsForExport(sampleWords, baseOptions);
    expect(sorted.map((w) => w.word)).toEqual(["amortize", "quorum"]);

    const docOnly = selectAndSortWordsForExport(sampleWords, {
      ...baseOptions,
      scope: "document",
      documentTitle: "ddia.pdf",
    });
    expect(docOnly).toHaveLength(1);
    expect(docOnly[0]?.word).toBe("quorum");

    const selectedOnly = selectAndSortWordsForExport(sampleWords, {
      ...baseOptions,
      scope: "selected",
      selectedIds: ["2"],
    });
    expect(selectedOnly).toHaveLength(1);
    expect(selectedOnly[0]?.word).toBe("amortize");
  });

  it("renders HTML with RTL Arabic cells, repeating thead, and handles empty translations", () => {
    const html = buildExportHtml(sampleWords, baseOptions, {});
    expect(html).toContain('dir="rtl">نصاب</div>');
    expect(html).toContain("display: table-header-group");
    expect(html).toContain("break-inside: avoid");
    expect(html).toContain("amortize");
    expect(html).toContain("—");
  });

  it("produces UTF-8 BOM CSV for Anki", () => {
    const csv = buildCsvContent(sampleWords, { ...baseOptions, format: "csv" });
    expect(csv.startsWith("\uFEFFWord,Selected,Part of Speech,Translation")).toBe(true);
    expect(csv).toContain("quorum,quorum,noun,نصاب");
  });

  it("never lets a word from a PDF run as an Excel formula", () => {
    const word = { ...sampleWords[0], word: '=HYPERLINK("http://evil.test")', translation: "-1+cmd" };
    const csv = buildCsvContent([word], { ...baseOptions, format: "csv" });
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.test"")"`);
    expect(csv).toContain(",'-1+cmd");
  });
});
