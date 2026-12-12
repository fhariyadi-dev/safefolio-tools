# SafeFolio

**Private Image & PDF Workbench — 11 client-side tools, zero uploads, installable offline PWA.**

> **Live App (Desktop & Mobile PWA):** `https://fhariyadi-dev.github.io/safefolio-tools/`

SafeFolio is an open-source, zero-build workbench built for everyday image and PDF jobs where you never want sensitive documents—ID scans, bank statements, contracts, receipts, or personal photos—uploaded to unknown third-party servers.

Every engine (`pdf-lib`, `pdf.js`, `JSZip`) and every font file is vendored locally inside the repository. Disconnect from the internet and every tool continues to work.

---

## Features (11 Tools)

### Image Studio
- **Compress & Convert** — Batch re-encode images to WebP, JPEG, or PNG with adjustable quality, max-width resize, live byte savings bar, **interactive Before/After Compare Slider**, and ZIP export.
- **Redact & Crop** — Interactive canvas studio to **Blur**, **Pixelate**, or **Blackout** sensitive areas (ID numbers, bank accounts, addresses) with undo support, plus aspect-ratio cropping (`Free`, `1:1`, `16:9`, `4:3`, `3:4 ID Photo`).
- **EXIF & GPS Scrubber** — Pure JavaScript binary parser that flags hidden GPS coordinates, camera info, timestamps, and PNG text chunks, then strips metadata **losslessly** (no pixel re-compression for JPEG & PNG) and verifies the cleaned result.
- **Batch Watermark** — Stamp corner/center text or repeating diagonal patterns across batches with live canvas preview.

### PDF Studio
- **Compress PDF** — Shrink heavy scanned or image-rich PDFs with Strong / Balanced / Light presets, optional grayscale conversion, and metadata scrubbing.
- **Merge & Reorder PDFs** — Combine multiple PDFs with **drag-and-drop row reordering** and optional Author/Creator/Producer metadata removal.
- **Split, Extract & Rotate** — Render live page thumbnails, pick pages visually or by range (`1-3, 5`), rotate sideways pages 90°, and export either 1 PDF or split ZIP.
- **Watermark & Page Numbers** — Stamp diagonal text watermarks and automatic page numbering (`1 / N`, `Page 1 of N`, `Hal 1 / N`) across every page with live Page 1 preview.
- **PDF Metadata Inspector & Scrubber** — Reveal hidden Title, Author, Subject, Creator, Producer, and dates inside a PDF, then wipe or edit cleanly in one click.
- **Images to PDF** — Assemble images into A4 Portrait/Landscape, US Letter, or exact-fit PDFs with **drag-and-drop page reordering**.
- **PDF to Images** — Render PDF pages to PNG or JPEG at `1×` (72 DPI), `2×` (144 DPI), or `3×` (216 DPI) with ZIP export.

### Built-in Productivity & Privacy Polish
- **Clipboard Paste (`Ctrl+V` / `Cmd+V`)** — Paste screenshots directly from your clipboard into any image tool without saving temporary files first.
- **Light & Dark Mode** — Archival drafting light theme & low-glare darkroom theme.
- **Bilingual UI (`EN` / `ID`)** — Instant live switching between English and Bahasa Indonesia without losing loaded files.
- **Installable Offline PWA** — Service Worker (`sw.js`) caches the full app shell, fonts, and vendored libraries for true offline use.
- **Verifiable Zero-Upload Security** — Browser-enforced CSP (`connect-src 'self' blob: data:`) plus a built-in **Local-only verification** audit modal.

---

## Run Locally

No build step or `npm install` required. Serve the folder with any static HTTP server:

```bash
# Python 3
python3 -m http.server 8080

# Or Node / npx
npx serve .
```

Open `http://localhost:8080` in your browser.

---

## Deploy for Free

SafeFolio is pure static HTML, CSS, and ES Modules:
- **GitHub Pages**: Push this repo → *Settings → Pages → Deploy from branch (`main`, root `/`)*.
- **Vercel / Netlify / Cloudflare Pages**: Connect the repo with build command empty and output directory set to `.`.

---

## Credits & License

- Powered locally by [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT), [PDF.js](https://github.com/mozilla/pdf.js) (Apache-2.0), and [JSZip](https://github.com/Stuk/jszip) (MIT).
- Licensed under the [MIT License](./LICENSE).
