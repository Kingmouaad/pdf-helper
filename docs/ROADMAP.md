# Roadmap: optimization and what we plan to build

Status: **partly built**. Section 1 is done, and so are the parts of sections 4 and 6 marked "Done". The rest is a proposal.

For learning features (review, quizzes, chapter preparation), see [README.md](README.md#what-is-built).

## 1. Done

| Area | Result |
| --- | --- |
| Performance | Entry bundle 2,401 KB -> ~720 KB (lazy lemmatizer lexicon), binary-search page tracking, debounced canvas re-render with a pixel cap, cached state writes, memoized viewer. See the README "Performance notes". |
| Reliability | Reading-state writes recover after a failed write; Escape closes dialogs; render errors are now logged instead of swallowed. |
| Styling | Moved from about 3,000 lines of CSS files to Tailwind 4 classes, with the same look. See the project guide. |
| Links in a PDF | Links inside a book jump to their place. Web and mail links open in the normal browser. |
| Search in a book | `Ctrl+F` finds text and marks it on the page. |
| AI tools | Quizzes with feedback and a checked quote, real diagrams, and a chat about the whole library. |
| Desktop build | `npm run pack` (unpacked app) and `npm run dist` (Windows NSIS installer) via `electron-builder`. Native ONNX/sharp modules are unpacked from the asar, the Kokoro model is cached in the user-data folder (the asar is read-only), and unused packages are excluded. |

## 2. Optimization backlog

Ordered by expected value. None of these is started.

| # | Idea | Why | Cost |
| --- | --- | --- | --- |
| 1 | Lemmatize in a Web Worker | Removes the one-off ~145 ms main-thread pause when the lexicon loads. | S |
| 2 | Cache dictionary / Wikipedia lookups (SQLite table) | Only AI answers are cached today; repeat selections hit the network. | S |
| 3 | `React.lazy` for the vocabulary drawer, export modal, AI settings | Trims startup JS further; they are rarely opened. | S |
| 4 | Trim `pdf_viewer.css` (165 KB) and drop the duplicate `woff` fonts | Smaller bundle; `woff2` is all that is downloaded. | S |
| 5 | SQLite FTS5 index for vocabulary search | `LIKE` over six columns is fine to ~10k words, not beyond. | M |
| 6 | Render only the visible pages' text layers at low zoom | Less DOM on long books. | M |
| 7 | Code signing + auto-update (`electron-updater`) | Removes the SmartScreen warning, ships fixes. | M |
| 8 | CI: `npm run build` + `npm test` on every push | Catches regressions before they reach `main`. | S |

## 3. Proposal: many PDFs open at once (Notion-style tabs)

**Goal:** open several books and switch between them without losing your place, like the tab strip in the Notion desktop app.

### Behaviour

- A tab strip across the top, **above** the toolbar. Each tab shows a short title and a close button; overflow scrolls horizontally.
- `Ctrl+O` opens a book in a new tab (or focuses it if it is already open). `Ctrl+W` closes, `Ctrl+Tab` / `Ctrl+Shift+Tab` cycle, `Ctrl+1..9` jump.
- Drag to reorder; middle-click closes; a dot marks a tab with unsaved reading position.
- Each tab remembers its own page, zoom and scroll offset. Reopening the app restores all tabs.

### Design

- **State:** `tabs: { id, filePath, page, zoomMode, zoomScale, scrollTop }[]` plus `activeTabId`. Persist it next to `reading-state.json` (extend the existing `ReadingStateStore`; the per-book position already exists).
- **Memory:** keep one `pdfDoc` per tab, but **only the active tab renders pages**. Destroy the `PDFDocumentProxy` of tabs idle for several minutes (LRU, cap ~5 live documents) and reopen them from the saved position on demand.
- **Rendering:** the existing virtualized `PdfViewer` already renders only pages near the viewport; mount one viewer, swap its `pdfDoc`, and restore `scrollTop`. Do **not** keep several viewers mounted.
- **Selection / vocabulary / Ask AI:** unchanged; they already work from the active document.
- **Smaller code, not a rewrite:** the work is mostly lifting `activeDoc` state in `App.tsx` into a list plus a `TabBar` component.

### Nice-to-have, later

- Colour-key a tab (Notion and Arc both do this) so related books stay visually grouped.
- **Peek:** Shift-click a reference or TOC entry to open it in an overlay over the current page, promote it to a tab if wanted (idea from Arc, and Sioyek's "portals").
- Split view: two books side by side (Tana's desktop app does tabs + split view).

## 4. Proposal: library page layout

The wrapping card grid is **done**. State of the other ideas, in order of value:

1. **Cover thumbnails. Done** (`src/pdf/covers.ts`; stored in `localStorage`, not the user-data folder). Render page 1 once and reuse it (Apple Books, StoryGraph and Calibre all lead with covers).
2. **Progress on each card. Done** (percent read).
3. **"Continue reading"** above the grid. **Done**, as one card for the last book (Readwise, Apple Books, mymind's "Top of Mind").
4. **Search + sort** (recent, title, progress) and **grid/list toggle** (Airtable-style view switch, Calibre). Not started.
5. **Pin / remove.** Remove is **done**; pin is not started.

Wireframe:

```
 Continue reading
 [ cover  p.124/480 ]  [ cover  p.12/300 ]
 ----------------------------------------------------------
 Library        [search....]   Sort: Recent v     [grid|list]
 [cover][cover][cover][cover][cover]
 [cover][cover][cover]               <- wraps to next row
```

## 5. Design research

**Method and honesty about it.** 33 product and award sites were fetched and read (the pages' text, not their pixels). Five returned nothing usable (Letterboxd 403, StoryGraph 403, Dribbble empty, Goodreads empty, Anytype empty). Fetching returns marketing-page text, so **colours, exact grid sizes and motion are not measured**; where a pattern below mentions them it is general knowledge of that product, not something this fetch showed. Treat this as input to a design review, not a pixel audit. Searching Awwwards directly returned only listing pages, so award-site styling is represented by Awwwards itself, Framer, Lusion, Stripe and Linear.

### What each site contributes

| Site | Takeaway for this app |
| --- | --- |
| Readwise Reader | Keyboard-first triage queue with a command palette. |
| Apple Books | Reading-goal ring and streak near the library header; large, short headlines. |
| Zotero | Smart collections that fill automatically from saved searches. |
| mymind | "Top of Mind" pinned area; auto-sorted spaces. |
| Are.na | Reusable, searchable channels that group items across sources. |
| Notion | Colour-key each document tab to its project. |
| Linear | A visible workflow stage; "Beta / coming soon" status tags. |
| Arc | Per-space theme colour; "Peek" overlay; drag a tab onto a group. |
| Obsidian | Multi-pane workspace; backlink count per document. |
| Heptabase | Highlights from many PDFs become linked cards on a shared canvas. |
| Raycast | Global command palette (jump to page, search, open book). |
| Figma | Category shelves with thumbnail previews. |
| Vercel | Short heading + one-line description + inline status tag on each item. |
| Stripe | Bento tiles; big-number-plus-link "key figures". |
| Superhuman | Docked context chat beside the content; type-to-act. |
| Things | Brief unfolding transition so you keep your place on a jump. |
| Bear | Foldable outline sidebar ("outline with focus"); per-section accent colours. |
| Craft | Sortable library table with Title/Author/Type columns and tags. |
| Framer | Three-step home strip; "Live" badge on recent items. |
| Lusion | Project cards with tag chips, filter by tag. |
| Anki | Each book's unfamiliar words become a deck; recall rating sets the next review. |
| RemNote | Highlight a term and instantly create a card linked to its source page. |
| Airtable | Numbered tabs to switch between cover grid and detailed list. |
| Cal.com | Troubleshooter panel that explains why something is missing. |
| Resend | Section index with one-line summaries. |
| Awwwards | Gallery cards: thumbnail + small type label + title + credit; stacked avatar row. |
| Calibre | A short "see it in action" entry in the library header. |
| SumatraPDF | Speed and restraint; user-remappable shortcuts and toolbar. |
| Sioyek | Portals (preview a reference without leaving your spot), one-character marks, searchable TOC/highlights. |
| Hypothes.is | Annotations anchored to exact text, with replies. |
| Paperpile | One-click capture into the library. |
| Adobe Acrobat | "Spaces": group related files and links into one workspace. |
| Tana | Pin books into named sidebar sections; tabs + split view; a "waiting on you" queue. |

### Patterns that appear repeatedly

1. **Dense, quiet chrome; content first.** A slim top bar, large short headings, generous space. (Linear, Notion, Things, Apple.)
2. **Wrapping card grids with a fixed card height**, thumbnail on top, tiny label, title, one meta line. (Awwwards, Lusion, Craft, Airtable gallery.)
3. **A "continue" row above the full library.** (Readwise, Apple Books, mymind.)
4. **Command palette + shortcuts.** (Raycast, Superhuman, Readwise, Sioyek.)
5. **Colour and pinning carry state**, not extra buttons. (Notion, Arc, Tana.)
6. **Reading and learning stay in one place**: highlight -> card -> review. (RemNote, Anki, Hypothes.is, Heptabase.)

### Layout that fits this app

Keep the current dark, quiet look. Three regions:

```
+--------------------------------------------------------------+
| [tab] [tab*] [tab] [+]                          (tab strip)   |
+--------------------------------------------------------------+
| Open  Library  Contents | title  p.7/40  - 150% +  Fit | AI .. |  toolbar
+---------+----------------------------------------------------+
| Outline |                    PDF pages                       |
| (fold)  |                (virtualized, one doc)              |
+---------+----------------------------------------------------+
   Library = full-width wrapping card grid with a "Continue reading" row
```

Why this fits: the strip adds multi-document work without a second window; the toolbar is already compact; the library becomes a gallery rather than a list; nothing changes about how a page is rendered, so the performance work stays valid.

## 6. Suggested order

1. Library grid wrap, cover thumbnails and progress. **Done.**
2. Tab strip with per-tab position restore and a live-document cap.
3. Command palette (`Ctrl+K`). **Done.**
4. Vocabulary review and Anki export. **Done** in a first version: a daily review with a schedule, and a CSV for Anki.
5. Peek / split view.
6. Packaging polish: icon, signing, auto-update, CI.

## 7. Risks and open questions

- **Memory with many open books.** Mitigated by the live-document cap and destroying idle documents.
- **Thumbnails for very large or scanned PDFs** can be slow to render; generate lazily and in the background.
- **Library covers** are cached by file path only. The cache still needs invalidation when a file changes (key by path + size + mtime).
- **Installer size** is dominated by Electron itself (~340 MB unpacked); the ONNX runtime adds ~70 MB. A user-data model cache keeps the installer from carrying the 80 MB voice model.
- **Unsigned installer** will trigger SmartScreen until signed.
