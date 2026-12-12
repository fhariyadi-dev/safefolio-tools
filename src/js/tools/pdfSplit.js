import { formatBytes, stripExtension, parsePageRanges, escapeHtml } from "../utils/format.js";
import { downloadBlob, downloadZip } from "../utils/download.js";
import { bindDropzone, showToast, UPLOAD_ICON_SVG } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

export function createPdfSplitTool({ onCountChange } = {}) {
  const state = {
    file: null,
    bytes: null,
    pages: [],
    rangeInput: "",
    loading: false,
    exporting: false,
  };

  let container = null;

  function notifyCount() {
    onCountChange?.(state.file ? state.pages.length : 0);
  }

  async function loadPdf(files) {
    const file = files.find(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    if (!file) {
      showToast(L("Choose a valid PDF file.", "Pilih file PDF yang valid."), "error");
      return;
    }

    state.loading = true;
    state.file = file;
    state.pages = [];
    render();

    try {
      const bytes = await file.arrayBuffer();
      state.bytes = bytes;

      const pdfDoc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
      const total = pdfDoc.numPages;

      state.pages = Array.from({ length: total }, (_, idx) => ({
        num: idx + 1,
        selected: true,
        rotation: 0,
        thumbDataUrl: null,
      }));
      state.rangeInput = total > 1 ? `1-${total}` : "1";
      state.loading = false;
      notifyCount();
      render();

      for (let i = 1; i <= total; i += 1) {
        const page = await pdfDoc.getPage(i);
        const viewport = page.getViewport({ scale: 0.45 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext("2d");
        await page.render({ canvasContext: ctx, viewport }).promise;

        const target = state.pages[i - 1];
        if (!target) break;
        target.thumbDataUrl = canvas.toDataURL("image/jpeg", 0.78);

        const imgEl = container?.querySelector(`img[data-page-thumb="${i}"]`);
        if (imgEl) imgEl.src = target.thumbDataUrl;
      }
    } catch (err) {
      state.file = null;
      state.bytes = null;
      state.pages = [];
      state.loading = false;
      notifyCount();
      render();
      showToast(`${L("Unable to open PDF", "Tidak dapat membuka PDF")}: ${err.message}`, "error");
    }
  }

  function applyRangeSelection() {
    const parsed = parsePageRanges(state.rangeInput, state.pages.length);
    if (parsed.error) {
      showToast(parsed.error, "error");
      return;
    }
    const chosen = new Set(parsed.pages);
    state.pages.forEach((p) => { p.selected = chosen.has(p.num); });
    render();
  }

  function syncRangeTextFromSelection() {
    const nums = state.pages.filter((p) => p.selected).map((p) => p.num);
    if (!nums.length) {
      state.rangeInput = "";
      return;
    }
    const parts = [];
    let start = nums[0];
    let prev = nums[0];
    for (let i = 1; i <= nums.length; i += 1) {
      if (nums[i] === prev + 1) {
        prev = nums[i];
      } else {
        parts.push(start === prev ? `${start}` : `${start}-${prev}`);
        start = nums[i];
        prev = nums[i];
      }
    }
    state.rangeInput = parts.join(", ");
  }

  async function exportExtracted(mode) {
    const selected = state.pages.filter((p) => p.selected);
    if (!selected.length || state.exporting) {
      showToast(L("Select at least one page to export.", "Pilih minimal satu halaman untuk diekspor."), "error");
      return;
    }

    state.exporting = true;
    render();

    try {
      const { PDFDocument, degrees } = window.PDFLib;
      const srcDoc = await PDFDocument.load(state.bytes);
      const stem = stripExtension(state.file.name);

      if (mode === "single") {
        const outDoc = await PDFDocument.create();
        const indices = selected.map((p) => p.num - 1);
        const copied = await outDoc.copyPages(srcDoc, indices);
        copied.forEach((page, i) => {
          const extraRot = selected[i].rotation;
          if (extraRot) {
            const current = page.getRotation().angle || 0;
            page.setRotation(degrees((current + extraRot) % 360));
          }
          outDoc.addPage(page);
        });
        const outBytes = await outDoc.save();
        const filename = `${stem}-extracted.pdf`;
        downloadBlob(new Blob([outBytes], { type: "application/pdf" }), filename);
        showToast(`${L("Exported", "Berhasil mengekspor")} ${selected.length} ${L("pages to", "halaman ke")} ${filename}`);
      } else {
        const zipEntries = [];
        for (const item of selected) {
          const singleDoc = await PDFDocument.create();
          const [copied] = await singleDoc.copyPages(srcDoc, [item.num - 1]);
          if (item.rotation) {
            const current = copied.getRotation().angle || 0;
            copied.setRotation(degrees((current + item.rotation) % 360));
          }
          singleDoc.addPage(copied);
          const singleBytes = await singleDoc.save();
          const pad = String(item.num).padStart(String(state.pages.length).length, "0");
          zipEntries.push({
            name: `${stem}-page-${pad}.pdf`,
            blob: new Blob([singleBytes], { type: "application/pdf" }),
          });
        }
        await downloadZip(zipEntries, `${stem}-split-pages.zip`);
        showToast(`${L("Split into", "Dipecah menjadi")} ${zipEntries.length} ${L("PDFs (ZIP)", "PDF terpisah (ZIP)")}`);
      }
    } catch (err) {
      showToast(`${L("Export failed", "Ekspor gagal")}: ${err.message}`, "error");
    } finally {
      state.exporting = false;
      render();
    }
  }

  function render() {
    if (!container) return;
    const selectedCount = state.pages.filter((p) => p.selected).length;

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("Split, extract &amp; rotate PDF", "Pisah, ekstrak &amp; putar PDF")}</h1>
          <p class="tool-desc">${L("Inspect every page visually, rotate sideways scans, and extract specific pages into a clean PDF or separate files.", "Lihat thumbnail tiap halaman, putar halaman miring, lalu ekstrak halaman terpilih menjadi 1 PDF atau file terpisah.")}</p>
        </div>
        ${state.file ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear">${L("Close file", "Tutup file")}</button>
          </div>
        ` : ""}
      </div>

      ${!state.file ? `
        <div class="dropzone" id="splitDropzone">
          <input type="file" id="splitInput" accept="application/pdf,.pdf" aria-label="${L("Choose a PDF file to split or rotate", "Pilih PDF untuk dipisah atau diputar")}">
          ${UPLOAD_ICON_SVG}
          <div>
            <p class="dropzone-title">${L("Drop a PDF here to view pages", "Seret PDF ke sini untuk melihat semua halaman")}</p>
            <p class="dropzone-hint">${L("Thumbnails render locally using vendored pdf.js — no upload required", "Thumbnail dirender lokal memakai pdf.js — tanpa upload ke server")}</p>
          </div>
          <span class="dropzone-cta">${L("Choose PDF", "Pilih PDF")}</span>
        </div>
      ` : state.loading ? `
        <div class="summary-strip">
          <span class="progress-note">${L("Rendering page previews for", "Merender pratinjau halaman untuk")} ${escapeHtml(state.file.name)}...</span>
        </div>
      ` : `
        <div class="controls-panel">
          <div class="field">
            <label for="splitRange">${L("Page range (e.g. 1-3, 5)", "Rentang halaman (misal 1-3, 5)")}</label>
            <div class="color-input-wrap">
              <input type="text" id="splitRange" class="input" value="${escapeHtml(state.rangeInput)}" placeholder="1-3, 5">
              <button type="button" class="btn btn-secondary" data-action="apply-range">${L("Apply", "Terapkan")}</button>
            </div>
          </div>

          <div class="field">
            <label>${L("Quick selection &amp; rotation", "Pilihan cepat &amp; rotasi")}</label>
            <div class="action-group">
              <button type="button" class="btn btn-secondary btn-sm" data-action="select-all">${L("Select all", "Pilih semua")}</button>
              <button type="button" class="btn btn-secondary btn-sm" data-action="select-none">${L("Clear", "Kosongkan")}</button>
              <button type="button" class="btn btn-secondary btn-sm" data-action="rotate-selected">${L("Rotate selected 90°", "Putar pilihan 90°")}</button>
            </div>
          </div>
        </div>

        <div class="summary-strip">
          <div class="summary-metrics">
            <div class="metric-pair">
              <span class="metric-label">${L("Document", "Dokumen")}</span>
              <span class="metric-val">${escapeHtml(state.file.name)}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Selected", "Dipilih")}</span>
              <span class="metric-val">${selectedCount} / ${state.pages.length}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("File size", "Ukuran")}</span>
              <span class="metric-val">${formatBytes(state.file.size)}</span>
            </div>
          </div>

          <div class="action-group">
            <button type="button" class="btn btn-secondary" data-action="export-zip" ${!selectedCount || state.exporting ? "disabled" : ""}>
              ${L("Split to ZIP", "Pecah ke ZIP")}
            </button>
            <button type="button" class="btn btn-primary" data-action="export-single" ${!selectedCount || state.exporting ? "disabled" : ""}>
              ${state.exporting ? L("Exporting...", "Mengekspor...") : L("Extract as 1 PDF", "Ekstrak jadi 1 PDF")}
            </button>
          </div>
        </div>

        <div class="page-grid">
          ${state.pages.map((p) => `
            <div class="page-card ${p.selected ? "is-selected" : ""}">
              <button type="button" class="page-thumb-btn" data-toggle-page="${p.num}" aria-pressed="${p.selected}" title="${L("Toggle page", "Pilih halaman")} ${p.num}">
                <img
                  data-page-thumb="${p.num}"
                  src="${p.thumbDataUrl || ""}"
                  alt="${L("Page", "Halaman")} ${p.num}"
                  style="transform: rotate(${p.rotation}deg);"
                >
              </button>
              <div class="page-card-foot">
                <span class="page-num">${L("Page", "Hal")} ${p.num}${p.rotation ? ` (${p.rotation}°)` : ""}</span>
                <button type="button" class="icon-btn" data-rotate-page="${p.num}" title="${L("Rotate 90°", "Putar 90°")}" aria-label="${L("Rotate page", "Putar halaman")} ${p.num}">
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 10a5.5 5.5 0 1 1-1.6-3.9"/><path d="M15.5 4v3.5H12"/></svg>
                </button>
              </div>
            </div>
          `).join("")}
        </div>
      `}
    `;

    if (!state.file) {
      bindDropzone(
        container.querySelector("#splitDropzone"),
        container.querySelector("#splitInput"),
        loadPdf
      );
      return;
    }

    container.querySelector("[data-action='clear']")?.addEventListener("click", () => {
      state.file = null;
      state.bytes = null;
      state.pages = [];
      notifyCount();
      render();
    });

    if (state.loading) return;

    const rangeEl = container.querySelector("#splitRange");
    rangeEl.addEventListener("input", () => { state.rangeInput = rangeEl.value; });
    rangeEl.addEventListener("keydown", (e) => { if (e.key === "Enter") applyRangeSelection(); });

    container.querySelector("[data-action='apply-range']")?.addEventListener("click", applyRangeSelection);
    container.querySelector("[data-action='select-all']")?.addEventListener("click", () => {
      state.pages.forEach((p) => { p.selected = true; });
      syncRangeTextFromSelection();
      render();
    });
    container.querySelector("[data-action='select-none']")?.addEventListener("click", () => {
      state.pages.forEach((p) => { p.selected = false; });
      syncRangeTextFromSelection();
      render();
    });
    container.querySelector("[data-action='rotate-selected']")?.addEventListener("click", () => {
      state.pages.forEach((p) => { if (p.selected) p.rotation = (p.rotation + 90) % 360; });
      render();
    });

    container.querySelector("[data-action='export-single']")?.addEventListener("click", () => exportExtracted("single"));
    container.querySelector("[data-action='export-zip']")?.addEventListener("click", () => exportExtracted("zip"));

    container.querySelectorAll("[data-toggle-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const page = state.pages[Number(btn.dataset.togglePage) - 1];
        if (page) {
          page.selected = !page.selected;
          syncRangeTextFromSelection();
          render();
        }
      });
    });

    container.querySelectorAll("[data-rotate-page]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const page = state.pages[Number(btn.dataset.rotatePage) - 1];
        if (page) {
          page.rotation = (page.rotation + 90) % 360;
          render();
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
