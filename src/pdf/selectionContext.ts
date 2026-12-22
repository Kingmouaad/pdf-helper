import type { SelectionContext } from "../shared/types";
import { classifySelection, lemmatizeWord, normalizeSelectionText } from "./lemmatizer";

const MAX_CONTEXT_LENGTH = 800;

/**
 * Given full page text and the [start, end) character span of the user's selection,
 * extract the containing sentence and paragraph.
 */
export function extractSentenceAndParagraph(
  pageText: string,
  selectionStart: number,
  selectionLength: number
): { sentence: string; paragraph: string } {
  if (!pageText) {
    return { sentence: "", paragraph: "" };
  }

  const safeStart = Math.max(0, Math.min(selectionStart, pageText.length));
  const safeEnd = Math.max(safeStart, Math.min(safeStart + selectionLength, pageText.length));

  // Find paragraph boundaries around the selection (\n\n)
  let paraStart = pageText.lastIndexOf("\n\n", safeStart);
  paraStart = paraStart === -1 ? 0 : paraStart + 2;

  let paraEnd = pageText.indexOf("\n\n", safeEnd);
  if (paraEnd === -1) {
    paraEnd = pageText.length;
  }

  const rawParagraph = pageText.slice(paraStart, paraEnd);
  const paragraph = rawParagraph.replace(/\s+/g, " ").trim().slice(0, MAX_CONTEXT_LENGTH);

  // Compute selection offset within rawParagraph to locate sentence boundaries
  const localStart = safeStart - paraStart;
  const localEnd = safeEnd - paraStart;

  const isSentenceBoundary = (text: string, idx: number): boolean => {
    const ch = text[idx];
    if (ch !== "." && ch !== "!" && ch !== "?") return false;
    const next = text[idx + 1];
    if (next && !/\s|["'”’)\]]/.test(next)) return false;

    // Avoid splitting common technical abbreviations (e.g., i.e., Fig., vs., et al.)
    const prefix = text.slice(Math.max(0, idx - 6), idx + 1);
    if (/(?:\be\.g\.|\bi\.e\.|\bfig\.|\bvs\.|\bet al\.|\bno\.|\bsec\.)$/i.test(prefix)) {
      return false;
    }
    return true;
  };

  let sentStart = 0;
  for (let i = localStart - 1; i >= 0; i--) {
    if (isSentenceBoundary(rawParagraph, i)) {
      sentStart = i + 1;
      break;
    }
  }

  let sentEnd = rawParagraph.length;
  for (let i = localEnd; i < rawParagraph.length; i++) {
    if (isSentenceBoundary(rawParagraph, i)) {
      sentEnd = i + 1;
      break;
    }
  }

  const sentence = rawParagraph
    .slice(sentStart, sentEnd)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_CONTEXT_LENGTH);

  return {
    sentence: sentence || paragraph,
    paragraph: paragraph || sentence,
  };
}

/**
 * Reconstruct page text with paragraph breaks (\n\n) from a pdf.js .textLayer element,
 * and determine the character offsets of the given DOM Range inside that reconstructed text.
 */
function buildTextLayerMap(
  textLayerEl: HTMLElement,
  range: Range
): { fullText: string; startOffset: number; endOffset: number } {
  const spans = Array.from(textLayerEl.querySelectorAll("span")).filter(
    (el) => !el.classList.contains("endOfContent") && el.textContent
  );

  if (spans.length === 0) {
    const fallback = textLayerEl.textContent ?? "";
    return { fullText: fallback, startOffset: 0, endOffset: 0 };
  }

  let fullText = "";
  let startOffset = -1;
  let endOffset = -1;
  let prevRect: DOMRect | null = null;

  const walker = document.createTreeWalker(textLayerEl, NodeFilter.SHOW_TEXT);
  const textNodeOffsets = new Map<Node, { start: number; text: string }>();

  let currentSpan: Element | null = null;
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const text = node.textContent ?? "";
    if (!text) continue;

    const parentEl = node.parentElement;
    if (parentEl?.closest(".endOfContent")) continue;

    const spanEl = parentEl?.closest("span") ?? parentEl;
    if (spanEl && spanEl !== currentSpan) {
      const rect = spanEl.getBoundingClientRect();
      if (prevRect && fullText.length > 0) {
        const lineHeight = Math.max(prevRect.height, rect.height, 10);
        const verticalDelta = rect.top - prevRect.bottom;
        if (verticalDelta > lineHeight * 0.75) {
          fullText += "\n\n";
        } else if (rect.top > prevRect.top + lineHeight * 0.5) {
          if (!fullText.endsWith("-") && !fullText.endsWith(" ")) {
            fullText += " ";
          }
        } else if (
          !fullText.endsWith(" ") &&
          !fullText.endsWith("-") &&
          !text.startsWith(" ") &&
          rect.left - prevRect.right > 1.5
        ) {
          fullText += " ";
        }
      }
      prevRect = rect;
      currentSpan = spanEl;
    }

    const start = fullText.length;
    fullText += text;
    textNodeOffsets.set(node, { start, text });
  }

  const resolveBoundaryNode = (
    container: Node,
    offset: number,
    isEnd: boolean
  ): { node: Node; offset: number } | null => {
    if (container.nodeType === Node.TEXT_NODE) {
      return { node: container, offset };
    }
    const childNodes = container.childNodes;
    if (!childNodes.length) return null;
    const clampedIdx = Math.max(
      0,
      Math.min(isEnd ? offset - 1 : offset, childNodes.length - 1)
    );
    const targetChild = childNodes[clampedIdx];
    const subWalker = document.createTreeWalker(targetChild, NodeFilter.SHOW_TEXT);
    let picked: Node | null = null;
    let candidate: Node | null;
    while ((candidate = subWalker.nextNode())) {
      picked = candidate;
      if (!isEnd) break;
    }
    if (!picked) return null;
    return {
      node: picked,
      offset: isEnd ? (picked.textContent?.length ?? 0) : 0,
    };
  };

  const resolvedStart = resolveBoundaryNode(
    range.startContainer,
    range.startOffset,
    false
  );
  const resolvedEnd = resolveBoundaryNode(
    range.endContainer,
    range.endOffset,
    true
  );

  const startInfo = resolvedStart ? textNodeOffsets.get(resolvedStart.node) : undefined;
  if (startInfo && resolvedStart) {
    startOffset = startInfo.start + resolvedStart.offset;
  } else {
    const idx = fullText.indexOf(range.toString());
    startOffset = idx >= 0 ? idx : 0;
  }

  const endInfo = resolvedEnd ? textNodeOffsets.get(resolvedEnd.node) : undefined;
  if (endInfo && resolvedEnd) {
    endOffset = endInfo.start + resolvedEnd.offset;
  } else {
    endOffset = startOffset + range.toString().length;
  }

  return {
    fullText,
    startOffset: Math.max(0, startOffset),
    endOffset: Math.max(startOffset, endOffset),
  };
}

/** All DOM reads happen synchronously before the (lazy-loaded) lemmatizer is awaited. */
export async function extractSelectionFromWindow(
  selection: Selection | null,
  documentTitle: string,
  documentPath: string
): Promise<SelectionContext | null> {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null;
  }

  const rawText = selection.toString();
  const normalizedText = normalizeSelectionText(rawText);
  if (!normalizedText || normalizedText.length > 160) {
    return null;
  }

  // Must contain at least one Unicode letter to avoid triggering on pure numbers/symbols
  if (!/\p{L}/u.test(normalizedText)) {
    return null;
  }

  const range = selection.getRangeAt(0);
  const anchorNode =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? (range.commonAncestorContainer as HTMLElement)
      : range.commonAncestorContainer.parentElement;

  const textLayerEl = anchorNode?.closest(".textLayer") as HTMLElement | null;
  const pageEl = anchorNode?.closest("[data-page-number]") as HTMLElement | null;
  if (!textLayerEl || !pageEl) {
    return null;
  }

  const pageNumberAttr = pageEl.getAttribute("data-page-number");
  const pageNumber = pageNumberAttr ? Number.parseInt(pageNumberAttr, 10) : 1;

  const rect = range.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    return null;
  }

  const { fullText, startOffset, endOffset } = buildTextLayerMap(textLayerEl, range);
  const { sentence, paragraph } = extractSentenceAndParagraph(
    fullText,
    startOffset,
    Math.max(1, endOffset - startOffset)
  );

  const kind = classifySelection(normalizedText);
  const lemma =
    kind === "word" ? await lemmatizeWord(normalizedText) : normalizedText.toLowerCase();

  return {
    selectedText: normalizedText,
    normalizedText,
    lemma,
    kind,
    sentence: sentence || normalizedText,
    paragraph: paragraph || sentence || normalizedText,
    pageNumber: Number.isNaN(pageNumber) ? 1 : pageNumber,
    documentTitle,
    documentPath,
    anchorRect: {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
      width: rect.width,
      height: rect.height,
    },
  };
}
