# PDF-TURKİSHMAFİABOSS

**English** | [Türkçe](README.tr.md)

<p align="center"><img src="docs/before-after.png" alt="A paragraph edited inside a PDF" width="760"></p>

<p align="center"><b>Click a paragraph in any PDF, retype it, done. Free, offline, no watermark, no account.</b></p>

<p align="center"><a href="https://github.com/babanas331/pdf-turkishmafiaboss/releases/latest"><b>⬇️ Download for Windows (portable .zip)</b></a></p>

## Why use it?

- 💸 **Free and open source.** The "edit text" button in most PDF apps is behind a subscription. Here it is free, with no watermark and no sign-up.
- 🧹 **Clean results.** Old text is truly deleted, not hidden under a white box, so copy-paste and search still give the right text.
- 🇹🇷 **Turkish-first.** ç ğ ı İ ö ş ü always render, search treats i/İ/ı correctly, and UYAP `.udf` court documents open directly.
- 🔒 **Private.** Everything runs on your computer. Only the reading tools (translate, define, read aloud) may go online, and translation also works offline.
- 🧰 **One window for everything**: PDF, Word, PowerPoint, Excel and UDF in tabs, plus OCR, signatures and page tools.

**A free desktop PDF editor for Windows that actually edits text.**

Most free PDF tools can only cover old text with a white box and type on top. This one deletes the old text for real (a true PDF redaction) and rewrites it in a matching font, so the file stays clean, searchable and copyable. Around that core it has OCR for scans, signatures, annotations, page tools, a built-in Word-style editor, and it opens Word, PowerPoint, Excel and UYAP `.udf` files. Everything lives in one tabbed window.

> UI and code comments are in Turkish. Built with Electron + MuPDF (WebAssembly).

---

## ✏️ Real text editing

- **Click and retype**: click any line in an existing PDF and type the new text right there.
- **Paragraph mode**: whole paragraphs are detected from the page geometry, so you edit a paragraph as one block. Wrapping, left/right/centre alignment and **justify** are supported, and mixed bold or italic runs inside a paragraph are kept. Table borders are detected, so text stays inside its cell.
- **Line mode**: for headings, numbers, form fields and single lines.
- **Real deletion**: the old text is removed with a PDF redaction, not hidden under a white box.
- **Font matching**: the original font is matched to an installed Windows font and embedded as Type0 / Identity-H, so **Turkish characters (ç ğ ı İ ö ş ü) always work**.
- Bold, italic, underline, colour and size from the toolbar. Unlimited **undo / redo** (Ctrl+Z / Ctrl+Y) through MuPDF's journal.

## 🔍 OCR for scanned documents

- One click to recognise the text on a scanned page with **tesseract.js** (Turkish + English).
- An invisible text layer is added, so a scanned page becomes **searchable, selectable and editable** like a normal PDF.

## 🖊️ Annotations and signatures

- **Highlight**, sticky **notes**, freehand **pen**, **shapes** (rectangle, ellipse, line, arrow), **free text**.
- An **eraser** that can delete a whole stroke or just part of one.
- Move, resize and recolour any annotation, and delete it with the Delete key.
- **Signatures**: draw one, or create one from a photo of your signature. Signatures are saved and can be stamped onto any page with one click.

## 📄 Page tools

- Add blank pages, **delete**, **move up / down**, **rotate**.
- **Insert another PDF** into the current one (merging).
- Open **password-protected** PDFs.
- Thumbnail side panel: drag its edge to resize it or close it, with a small button to bring it back.

## 🗂️ Tabs and sessions

- **WPS-style tabs** in the title bar, each with a PDF / Word / PPT / Excel badge.
- Drag tabs to reorder them. Right-click menu: close, close others, close to the right, close all, show in folder.
- Ctrl+W, Ctrl+Tab and middle-click to close. Opening a file that is already open jumps to its tab.
- Each tab keeps its own zoom, scroll position and undo history.
- **Session restore**: reopening the app brings back your tabs, pages and the active tab.

## 🔎 Search that understands Turkish

- Ctrl+F, Enter / Shift+Enter, F3.
- Ignores case, **Turkish i / İ / ı / I differences** and accents, so "istanbul" finds "İSTANBUL". A "match exactly" option is available.

## 📝 Office, Word and UYAP files

- Opens **.docx, .pptx, .xlsx** (converted with LibreOffice in the background). Conversions are cached, so opening the same file again takes about 10 ms instead of about 3 s.
- **Built-in Word-style editor** in its own "W" tabs: write from scratch or open a .docx, then save as **.docx or PDF**. A PDF can also be turned into an editable Word document.
- **UYAP `.udf`** (the Turkish e-court document format) files open directly, with paragraphs, tables, images and formatting.

## 📚 Reading tools

- **Translate** a page or a selection: online when connected, or with a local model offline.
- **Define**: right-click a word, then "Araştır" (Research) to get its meaning.
- **Summarise** a page locally.
- **Read aloud**.

## 🆕 New documents

- Blank, **lined**, **grid** or **dotted** pages, and a **Paint** canvas for quick drawings.
- Turn an image into a one-page PDF.

## 🎨 Look and feel

- Light / dark theme, an accent colour, and your own photo on the start screen.
- The title bar is themed together with the app.
- A small **"Game"** button with two tiny canvas games (a runner and a shooting range) for boring moments 🙂

---

## Screenshots

| Editing a paragraph (Turkish characters) | Light theme |
|---|---|
| ![editing](docs/editing.png) | ![light](docs/light-theme.png) |

| Start screen |
|---|
| ![start](docs/start.png) |

---

## Tech stack

| Part | Library |
|---|---|
| App shell | **Electron 45** |
| PDF engine | **mupdf.js** (MuPDF compiled to WebAssembly) |
| OCR | **tesseract.js 7** + `tessdata/tur`, `tessdata/eng` |
| Office conversion | **LibreOffice** headless (`vendor/lo`, or an installed copy) |
| Word I/O | **mammoth** (docx → HTML), **docx** (→ .docx) |
| UDF | **JSZip** + **@xmldom/xmldom** |
| Offline translation | **@huggingface/transformers** (optional en↔tr model in `vendor/mt`) |

**Code map**: `src/main.js` (main process, one engine per tab) · `src/engine.js` (text extraction, redaction, rewriting) · `src/paragraph.js` (paragraph detection and wrapping) · `src/rules.js` (table lines) · `src/annots.js` · `src/textsearch.js` · `src/udf.js` · `src/wordio.js` · `src/tools.js` · `src/renderer/*` (UI, each feature in its own file).

## Run

```bash
npm install
npm start
```

LibreOffice is only needed for Office files. Put a portable copy in `vendor/lo` or install it normally.

Build an exe:

```bash
npx @electron/packager . "PDF-TURKISHMAFIABOSS" --platform=win32 --arch=x64 --out=dist --overwrite --ignore="^/vendor" --extra-resource=vendor/lo
```

Tests: `node test/run.js` (set `PS_PDF` to a sample PDF).

## Known limits

- Paragraph boundaries are a heuristic, so they can occasionally split or merge wrongly.
- A paragraph that grows can overlap the text below it (the app warns you).
- Paragraphs do not flow from one page to the next.
- If a font is not embedded in the PDF, the closest Windows font is used.

## License

**AGPL-3.0**, see [LICENSE](LICENSE). The app links the MuPDF engine (`mupdf` npm package), which is AGPL-3.0, so the whole app uses the same license. Bundled `tessdata` files come from the Tesseract project (Apache-2.0).
