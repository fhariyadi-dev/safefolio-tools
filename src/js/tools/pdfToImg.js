import { formatBytes, stripExtension, parsePageRanges, escapeHtml } from "../utils/format.js";
import { downloadBlob, downloadZip, canvasToBlob } from "../utils/download.js";
import { bindDropzone, showToast, UPLOAD_ICON_SVG } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

export function createPdfToImgTool({ onCountChange } = {}) {
  const state = {
    file: null,
    bytes: null,
    pageCount: 0,
    format: "image/png",
    scale: 2,
    rangeInput: "",
    rendered: [],
    rendering: false,
    progressText: "",
  };

  let container = null;

  function notifyCount() {
    onCountChange?.(state.rendered.length || (state.file ? state.pageCount : 0));
  }

  function cleanupRendered() {
    for (const item of state.rendered) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    state.rendered = [];
  }

  async function loadPdf(files) {
    const file = files.find(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    if (!file) {
      showToast(L("Choose a PDF file to render as images.", "Pilih file PDF untuk dirender menjadi gambar."), "error");
      return;
    }

    cleanupRendered();
    try {
      const bytes = await file.arrayBuffer();
      const pdfDoc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
      state.file = file;
      state.bytes = bytes;
      state.pageCount = pdfDoc.numPages;
      state.rangeInput = pdfDoc.numPages > 1 ? `1-${pdfDoc.numPages}` : "1";
      notifyCount();
      render();
    } catch (err) {
      showToast(`${L("Unable to read PDF", "Tidak dapat membaca PDF")}: ${err.message}`, "error");
    }
  }

  async function renderPages() {
    if (!state.bytes || state.rendering) return;

    const parsed = parsePageRanges(state.rangeInput || `1-${state.pageCount}`, state.pageCount);
    if (parsed.error) {
      showToast(parsed.error, "error");
      return;
    }

    cleanupRendered();
    state.rendering = true;
    state.progressText = `${L("Rendering", "Merender")} 0 / ${parsed.pages.length}...`;
    render();

    const ext = state.format === "image/jpeg" ? "jpg" : "png";
    const quality = state.format === "image/jpeg" ? 0.92 : undefined;
    const stem = stripExtension(state.file.name);
    const padLen = String(state.pageCount).length;

    try {
      const pdfDoc = await window.pdfjsLib.getDocument({ data: state.bytes.slice(0) }).promise;

      for (let i = 0; i < parsed.pages.length; i += 1) {
        const pageNum = parsed.pages[i];
        state.progressText = `${L("Rendering page", "Merender halaman")} ${pageNum} (${i + 1} / ${parsed.pages.length})...`;
        const progEl = container?.querySelector("#p2iProgress");
        if (progEl) progEl.textContent = state.progressText;

        const page = await pdfDoc.getPage(pageNum);
        const viewport = page.getViewport({ scale: state.scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext("2d");

        if (state.format === "image/jpeg") {
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        await page.render({ canvasContext: ctx, viewport }).promise;
        const blob = await canvasToBlob(canvas, state.format, quality);
        const previewUrl = URL.createObjectURL(blob);

        state.rendered.push({
          pageNum,
          name: `${stem}-page-${String(pageNum).padStart(padLen, "0")}.${ext}`,
          blob,
          previewUrl,
          width: canvas.width,
          height: canvas.height,
        });
      }

      notifyCount();
      showToast(`${L("Rendered", "Berhasil merender")} ${state.rendered.length} ${L("pages", "halaman")}`);
    } catch (err) {
      showToast(`${L("Render failed", "Render gagal")}: ${err.message}`, "error");
    } finally {
      state.rendering = false;
      state.progressText = "";
      render();
    }
  }

  function render() {
    if (!container) return;

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("PDF to images", "PDF ke gambar")}</h1>
          <p class="tool-desc">${L("Render PDF pages into high-resolution PNG or JPEG images inside your browser, ready to download individually or as a ZIP.", "Render halaman PDF menjadi gambar PNG atau JPEG beresolusi tinggi di browser, siap diunduh satuan maupun ZIP.")}</p>
        </div>
        ${state.file ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear">${L("Close file", "Tutup file")}</button>
          </div>
        ` : ""}
      </div>

      ${!state.file ? `
        <div class="dropzone" id="p2iDropzone">
          <input type="file" id="p2iInput" accept="application/pdf,.pdf" aria-label="${L("Choose a PDF file to render as images", "Pilih file PDF untuk dirender ke gambar")}">
          ${UPLOAD_ICON_SVG}
          <div>
            <p class="dropzone-title">${L("Drop a PDF here to convert pages into images", "Seret PDF ke sini untuk mengubah halaman jadi gambar")}</p>
            <p class="dropzone-hint">${L("Choose 1×, 2×, or 3× scale for crisp slides, previews, or posts", "Pilih skala 1×, 2×, atau 3× untuk slide, pratinjau, atau postingan tajam")}</p>
          </div>
          <span class="dropzone-cta">${L("Choose PDF", "Pilih PDF")}</span>
        </div>
      ` : `
        <div class="controls-panel">
          <div class="field">
            <label for="p2iFormat">${L("Image format", "Format gambar")}</label>
            <select id="p2iFormat" class="select">
              <option value="image/png" ${state.format === "image/png" ? "selected" : ""}>${L("PNG (crisp text & diagrams)", "PNG (teks & diagram tajam)")}</option>
              <option value="image/jpeg" ${state.format === "image/jpeg" ? "selected" : ""}>${L("JPEG (smaller file size)", "JPEG (ukuran lebih kecil)")}</option>
            </select>
          </div>

          <div class="field">
            <label for="p2iScale">${L("Resolution scale", "Skala resolusi")}</label>
            <select id="p2iScale" class="select">
              <option value="1" ${state.scale === 1 ? "selected" : ""}>1× (72 DPI — ${L("fast preview", "pratinjau cepat")})</option>
              <option value="2" ${state.scale === 2 ? "selected" : ""}>2× (144 DPI — ${L("balanced", "seimbang")})</option>
              <option value="3" ${state.scale === 3 ? "selected" : ""}>3× (216 DPI — ${L("print sharp", "tajam cetak")})</option>
            </select>
          </div>

          <div class="field">
            <label for="p2iRange">${L("Pages", "Halaman")} (1–${state.pageCount})</label>
            <input type="text" id="p2iRange" class="input" value="${escapeHtml(state.rangeInput)}" placeholder="1-${state.pageCount}">
          </div>
        </div>

        <div class="summary-strip">
          <div class="summary-metrics">
            <div class="metric-pair">
              <span class="metric-label">${L("Document", "Dokumen")}</span>
              <span class="metric-val">${escapeHtml(state.file.name)}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Total pages", "Total halaman")}</span>
              <span class="metric-val">${state.pageCount}</span>
            </div>
            ${state.rendering ? `<span class="progress-note" id="p2iProgress">${escapeHtml(state.progressText)}</span>` : ""}
          </div>

          <div class="action-group">
            <button type="button" class="btn btn-primary" data-action="render" ${state.rendering ? "disabled" : ""}>
              ${state.rendering ? L("Rendering...", "Merender...") : L("Render pages", "Render halaman")}
            </button>
            ${state.rendered.length ? `
              <button type="button" class="btn btn-secondary" data-action="download-all">
                ${state.rendered.length > 1 ? `${L("Download ZIP", "Unduh ZIP")} (${state.rendered.length})` : L("Download image", "Unduh gambar")}
              </button>
            ` : ""}
          </div>
        </div>

        ${state.rendered.length ? `
          <div class="page-grid">
            ${state.rendered.map((item) => `
              <div class="page-card">
                <div class="page-thumb-btn">
                  <img src="${item.previewUrl}" alt="${L("Rendered page", "Halaman")} ${item.pageNum}">
                </div>
                <div class="page-card-foot">
                  <span class="page-num">P.${item.pageNum} · ${formatBytes(item.blob.size)}</span>
                  <button type="button" class="btn btn-secondary btn-sm" data-download-page="${item.pageNum}">${L("Save", "Simpan")}</button>
                </div>
              </div>
            `).join("")}
          </div>
        ` : ""}
      `}
    `;

    if (!state.file) {
      bindDropzone(
        container.querySelector("#p2iDropzone"),
        container.querySelector("#p2iInput"),
        loadPdf
      );
      return;
    }

    container.querySelector("[data-action='clear']")?.addEventListener("click", () => {
      cleanupRendered();
      state.file = null;
      state.bytes = null;
      state.pageCount = 0;
      notifyCount();
      render();
    });

    container.querySelector("#p2iFormat").addEventListener("change", (e) => { state.format = e.target.value; });
    container.querySelector("#p2iScale").addEventListener("change", (e) => { state.scale = Number(e.target.value); });
    container.querySelector("#p2iRange").addEventListener("input", (e) => { state.rangeInput = e.target.value; });

    container.querySelector("[data-action='render']")?.addEventListener("click", renderPages);

    container.querySelector("[data-action='download-all']")?.addEventListener("click", async () => {
      if (!state.rendered.length) return;
      if (state.rendered.length === 1) {
        downloadBlob(state.rendered[0].blob, state.rendered[0].name);
        showToast(`${L("Downloaded", "Diunduh")} ${state.rendered[0].name}`);
        return;
      }
      await downloadZip(
        state.rendered.map((r) => ({ name: r.name, blob: r.blob })),
        `${stripExtension(state.file.name)}-images.zip`
      );
      showToast(`${L("Downloaded ZIP with", "ZIP diunduh berisi")} ${state.rendered.length} ${L("rendered images", "gambar halaman")}`);
    });

    container.querySelectorAll("[data-download-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = state.rendered.find((r) => r.pageNum === Number(btn.dataset.downloadPage));
        if (item) {
          downloadBlob(item.blob, item.name);
          showToast(`${L("Downloaded", "Diunduh")} ${item.name}`);
        }
      });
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
