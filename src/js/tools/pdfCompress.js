import { formatBytes, formatSavings, stripExtension, escapeHtml } from "../utils/format.js";
import { downloadBlob, canvasToBlob } from "../utils/download.js";
import { bindDropzone, showToast, UPLOAD_ICON_SVG } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

const PRESETS = {
  strong: { scale: 1.35, quality: 0.52 },
  balanced: { scale: 1.75, quality: 0.72 },
  light: { scale: 2.2, quality: 0.85 },
};

export function createPdfCompressTool({ onCountChange } = {}) {
  const state = {
    file: null,
    bytes: null,
    pageCount: 0,
    preset: "balanced",
    grayscale: false,
    scrubMeta: true,
    compressing: false,
    progress: "",
    outputBlob: null,
    outputName: "",
  };

  let container = null;

  function notifyCount() {
    onCountChange?.(state.file ? 1 : 0);
  }

  async function loadPdf(files) {
    const file = files.find(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    if (!file) {
      showToast(L("Choose a valid PDF file to compress.", "Pilih file PDF yang valid untuk dikompres."), "error");
      return;
    }

    try {
      const bytes = await file.arrayBuffer();
      const doc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
      state.file = file;
      state.bytes = bytes;
      state.pageCount = doc.numPages;
      state.outputBlob = null;
      state.outputName = `${stripExtension(file.name)}-compressed.pdf`;
      notifyCount();
      render();
    } catch (err) {
      showToast(`${L("Unable to read PDF", "Tidak dapat membaca PDF")}: ${err.message}`, "error");
    }
  }

  async function runCompression() {
    if (!state.bytes || state.compressing) return;
    state.compressing = true;
    state.outputBlob = null;
    state.progress = L("Preparing compression...", "Menyiapkan kompresi...");
    render();

    try {
      const { scale, quality } = PRESETS[state.preset] || PRESETS.balanced;
      const srcPdf = await window.pdfjsLib.getDocument({ data: state.bytes.slice(0) }).promise;
      const { PDFDocument } = window.PDFLib;
      const outDoc = await PDFDocument.create();

      for (let i = 1; i <= srcPdf.numPages; i += 1) {
        state.progress = `${L("Compressing page", "Mengompres halaman")} ${i} / ${srcPdf.numPages}...`;
        const progEl = container?.querySelector("#pdfCompProgress");
        if (progEl) progEl.textContent = state.progress;

        const page = await srcPdf.getPage(i);
        const origViewport = page.getViewport({ scale: 1 });
        const renderViewport = page.getViewport({ scale });

        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(renderViewport.width));
        canvas.height = Math.max(1, Math.floor(renderViewport.height));
        const ctx = canvas.getContext("2d");

        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;

        if (state.grayscale) {
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const data = imgData.data;
          for (let p = 0; p < data.length; p += 4) {
            const lum = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
            data[p] = lum;
            data[p + 1] = lum;
            data[p + 2] = lum;
          }
          ctx.putImageData(imgData, 0, 0);
        }

        const jpegBlob = await canvasToBlob(canvas, "image/jpeg", quality);
        const jpgBytes = await jpegBlob.arrayBuffer();
        const embedded = await outDoc.embedJpg(jpgBytes);

        // Preserve exact physical PDF page dimensions (in points)
        const outPage = outDoc.addPage([origViewport.width, origViewport.height]);
        outPage.drawImage(embedded, {
          x: 0,
          y: 0,
          width: origViewport.width,
          height: origViewport.height,
        });
      }

      if (state.scrubMeta) {
        outDoc.setTitle("");
        outDoc.setAuthor("");
        outDoc.setSubject("");
        outDoc.setKeywords([]);
        outDoc.setCreator("");
        outDoc.setProducer("");
      }

      const outBytes = await outDoc.save({ useObjectStreams: true });
      state.outputBlob = new Blob([outBytes], { type: "application/pdf" });
      showToast(L("PDF compression complete", "Kompresi PDF selesai"));
    } catch (err) {
      showToast(`${L("Compression failed", "Kompresi gagal")}: ${err.message}`, "error");
    } finally {
      state.compressing = false;
      state.progress = "";
      render();
    }
  }

  function render() {
    if (!container) return;
    const savings = state.outputBlob ? formatSavings(state.file.size, state.outputBlob.size) : null;

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("Compress PDF", "Kompres PDF")}</h1>
          <p class="tool-desc">${L("Shrink heavy scanned or image-rich PDFs to meet upload limits (job portals, forms, email) entirely inside your browser.", "Kecilkan ukuran PDF hasil scan atau dokumen bergambar agar lolos batas upload (lamaran kerja, formulir, email) secara lokal.")}</p>
        </div>
        ${state.file ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear">${L("Close file", "Tutup file")}</button>
          </div>
        ` : ""}
      </div>

      ${!state.file ? `
        <div class="dropzone" id="pdfCompDropzone">
          <input type="file" id="pdfCompInput" accept="application/pdf,.pdf" aria-label="${L("Choose a PDF to compress", "Pilih PDF untuk dikompres")}">
          ${UPLOAD_ICON_SVG}
          <div>
            <p class="dropzone-title">${L("Drop a PDF here to shrink its file size", "Seret file PDF ke sini untuk dikecilkan ukurannya")}</p>
            <p class="dropzone-hint">${L("Best for scanned documents, decks, and photo-heavy PDFs — 0 B uploaded", "Paling efektif untuk dokumen scan, slide, dan PDF bergambar — 0 B diunggah")}</p>
          </div>
          <span class="dropzone-cta">${L("Choose PDF", "Pilih PDF")}</span>
        </div>
      ` : `
        <div class="controls-panel">
          <div class="field">
            <label for="pdfCompPreset">${L("Compression level", "Tingkat kompresi")}</label>
            <select id="pdfCompPreset" class="select">
              <option value="strong" ${state.preset === "strong" ? "selected" : ""}>${L("Strong — smallest file (forms / ≤ 1 MB)", "Kuat — ukuran terkecil (formulir / ≤ 1 MB)")}</option>
              <option value="balanced" ${state.preset === "balanced" ? "selected" : ""}>${L("Balanced — sharp & compact (recommended)", "Seimbang — tajam & ringkas (disarankan)")}</option>
              <option value="light" ${state.preset === "light" ? "selected" : ""}>${L("Light — high clarity (print safe)", "Ringan — detail tinggi (aman cetak)")}</option>
            </select>
          </div>

          <div class="field">
            <label>${L("Extra savings", "Penghematan ekstra")}</label>
            <label class="checkbox-row">
              <input type="checkbox" id="pdfCompGray" ${state.grayscale ? "checked" : ""}>
              <span>${L("Convert pages to grayscale", "Ubah halaman ke hitam-putih")}</span>
            </label>
          </div>

          <div class="field">
            <label>${L("Privacy cleanup", "Pembersihan privasi")}</label>
            <label class="checkbox-row">
              <input type="checkbox" id="pdfCompScrub" ${state.scrubMeta ? "checked" : ""}>
              <span>${L("Strip Author &amp; Creator metadata", "Hapus metadata Author &amp; Creator")}</span>
            </label>
          </div>
        </div>

        <div class="summary-strip">
          <div class="summary-metrics">
            <div class="metric-pair">
              <span class="metric-label">${L("Document", "Dokumen")}</span>
              <span class="metric-val">${escapeHtml(state.file.name)} (${state.pageCount}p)</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Original", "Asli")}</span>
              <span class="metric-val">${formatBytes(state.file.size)}</span>
            </div>
            ${state.outputBlob ? `
              <div class="metric-pair">
                <span class="metric-label">${L("Compressed", "Hasil")}</span>
                <span class="metric-val">${formatBytes(state.outputBlob.size)}</span>
              </div>
              <div class="metric-pair">
                <span class="metric-label">${L("Difference", "Selisih")}</span>
                <span class="metric-val ${savings.isSmaller ? "text-emerald" : "text-amber"}">${savings.label}</span>
              </div>
            ` : ""}
            ${state.compressing ? `<span class="progress-note" id="pdfCompProgress">${escapeHtml(state.progress)}</span>` : ""}
          </div>

          <div class="action-group">
            <button type="button" class="btn btn-primary" data-action="compress" ${state.compressing ? "disabled" : ""}>
              ${state.compressing ? L("Compressing...", "Mengompres...") : state.outputBlob ? L("Re-compress", "Kompres ulang") : L("Compress PDF", "Kompres PDF")}
            </button>
            ${state.outputBlob ? `
              <button type="button" class="btn btn-secondary" data-action="download">${L("Download compressed PDF", "Unduh PDF terkompres")}</button>
            ` : ""}
          </div>
        </div>

        ${savings && !savings.isSmaller ? `
          <div class="info-banner">
            ${L("This PDF is already highly optimized (likely pure vector text). Try the Strong preset or Grayscale mode, or keep your original file.", "PDF ini sudah sangat ringan (kemungkinan besar teks vektor murni). Coba preset Kuat atau mode Hitam-Putih, atau gunakan file aslinya.")}
          </div>
        ` : `
          <div class="info-banner">
            ${L("Note: Client-side compression flattens pages into compressed images so embedded fonts and heavy scans shrink dramatically.", "Catatan: Kompresi lokal merender ulang halaman menjadi gambar terkompresi sehingga scan dokumen berukuran besar bisa menyusut drastis.")}
          </div>
        `}
      `}
    `;

    if (!state.file) {
      bindDropzone(
        container.querySelector("#pdfCompDropzone"),
        container.querySelector("#pdfCompInput"),
        loadPdf
      );
      return;
    }

    container.querySelector("[data-action='clear']")?.addEventListener("click", () => {
      state.file = null;
      state.bytes = null;
      state.outputBlob = null;
      notifyCount();
      render();
    });

    container.querySelector("#pdfCompPreset").addEventListener("change", (e) => {
      state.preset = e.target.value;
    });
    container.querySelector("#pdfCompGray").addEventListener("change", (e) => {
      state.grayscale = e.target.checked;
    });
    container.querySelector("#pdfCompScrub").addEventListener("change", (e) => {
      state.scrubMeta = e.target.checked;
    });

    container.querySelector("[data-action='compress']")?.addEventListener("click", runCompression);
    container.querySelector("[data-action='download']")?.addEventListener("click", () => {
      if (state.outputBlob) {
        downloadBlob(state.outputBlob, state.outputName);
        showToast(`${L("Downloaded", "Diunduh")} ${state.outputName}`);
      }
    });
  }

  return {
    rerender: render,
    mount(el) {
      container = el;
      render();
    },
    unmount() {
      container = null;
    },
  };
}
