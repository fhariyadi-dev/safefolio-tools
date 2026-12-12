# SafeFolio

Simple offline image and PDF tools that run directly in your browser. Files never leave your device.

> **Live App:** https://safefolio-tools.vercel.app

Built for everyday image and PDF tasks (compressing photos, blurring IDs, removing EXIF/GPS data, merging or shrinking PDFs) without uploading personal documents to external servers.

## What's Included

### Images
- **Compress & Convert**: Batch convert and resize PNG, JPG, WebP, or AVIF with a before/after compare slider and ZIP download.
- **Blur & Crop**: Drag over sensitive areas to blur, pixelate, or block them out, and crop to common aspect ratios (`1:1`, `16:9`, `4:3`, `3:4`).
- **Remove EXIF & GPS**: Inspect camera info, dates, and GPS coordinates, then strip metadata without re-compressing JPG/PNG pixels.
- **Watermark Images**: Add corner text or tiled diagonal watermarks with a live preview.

### PDF
- **Compress PDF**: Reduce size on large scanned or image-heavy PDFs for email and upload forms.
- **Merge PDF**: Combine multiple PDFs and drag rows to reorder them.
- **Split & Rotate**: Preview pages, pick specific pages or ranges (`1-3, 5`), rotate sideways scans, and export.
- **PDF Watermark**: Stamp text watermarks and page numbers across all pages with a Page 1 preview.
- **PDF Info & Clean**: View, edit, or wipe Title, Author, Creator, and Producer metadata.
- **Images to PDF**: Pack images into A4, US Letter, or exact-fit PDFs with drag-and-drop ordering.
- **PDF to Images**: Export PDF pages as PNG or JPG at `1x`, `2x`, or `3x` scale.

### Extras
- **Local History (IndexedDB)**: Keeps your last 15 exported files inside your own browser so you can re-download them anytime.
- **Clipboard Paste (`Ctrl+V`)**: Paste screenshots straight into image tools.
- **Light & Dark Mode** + **English / Bahasa Indonesia** toggle.
- **Installable PWA**: Works on Android, iOS, and Desktop even without an internet connection.

## Run Locally

No build step required. Serve the folder with any static server:

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080` in your browser.

## Install on Mobile

Open https://safefolio-tools.vercel.app on your phone, then tap **Install app** (Android Chrome) or **Share → Add to Home Screen** (iOS Safari) to use SafeFolio offline.

## Credits & License

- Uses [pdf-lib](https://github.com/Hopding/pdf-lib) (MIT), [PDF.js](https://github.com/mozilla/pdf.js) (Apache-2.0), [JSZip](https://github.com/Stuk/jszip) (MIT), and [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans) (OFL).
- Licensed under the [MIT License](./LICENSE).
