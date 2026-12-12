import { formatBytes, escapeHtml } from "../utils/format.js";
import { downloadBlob, loadImageElement, canvasToBlob } from "../utils/download.js";
import { bindDropzone, bindDragReorder, showToast, uid, UPLOAD_ICON_SVG, DRAG_HANDLE_SVG } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

const PAGE_SIZES = {
  fit: null,
  "a4-portrait": [595.28, 841.89],
  "a4-landscape": [841.89, 595.28],
  letter: [612, 792],
};

export function createImgToPdfTool({ onCountChange } = {}) {
  const state = {
    items: [],
    pageSize: "a4-portrait",
    margin: 24,
    outputName: "safefolio-images.pdf",
    building: false,
  };

  let container = null;

  function notifyCount() {
    onCountChange?.(state.items.length);
  }

  function cleanupUrls() {
    for (const item of state.items) {
      if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
    }
  }

  async function addFiles(files) {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) {
      showToast(L("Only image files can be converted to PDF.", "Hanya file gambar yang dapat dikonversi ke PDF."), "error");
      return;
    }

    for (const file of images) {
      try {
        const loaded = await loadImageElement(file);
        state.items.push({
          id: uid("i2p"),
          file,
          name: file.name || `image-${Date.now()}.png`,
          size: file.size,
          width: loaded.width,
          height: loaded.height,
          thumbUrl: loaded.url,
        });
      } catch (err) {
        showToast(err.message, "error");
      }
    }

    notifyCount();
    render();
  }

  function reorderItem(fromIdx, toIdx) {
    if (fromIdx < 0 || toIdx < 0 || fromIdx >= state.items.length || toIdx >= state.items.length) return;
    const [moved] = state.items.splice(fromIdx, 1);
    state.items.splice(toIdx, 0, moved);
    render();
  }

  async function embedAnyImage(pdfDoc, item) {
    if (item.file.type === "image/jpeg") {
      return pdfDoc.embedJpg(await item.file.arrayBuffer());
    }
    if (item.file.type === "image/png") {
      return pdfDoc.embedPng(await item.file.arrayBuffer());
    }
    const loaded = await loadImageElement(item.file);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = loaded.width;
      canvas.height = loaded.height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(loaded.img, 0, 0);
      const jpgBlob = await canvasToBlob(canvas, "image/jpeg", 0.92);
      return pdfDoc.embedJpg(await jpgBlob.arrayBuffer());
    } finally {
      loaded.revoke();
    }
  }

  async function buildPdf() {
    if (!state.items.length || state.building) return;
    state.building = true;
    render();

    try {
      const { PDFDocument } = window.PDFLib;
      const pdfDoc = await PDFDocument.create();
      const preset = PAGE_SIZES[state.pageSize];
      const margin = Number(state.margin) || 0;

      for (const item of state.items) {
        const embedded = await embedAnyImage(pdfDoc, item);
        const imgW = embedded.width;
        const imgH = embedded.height;

        if (!preset) {
          const page = pdfDoc.addPage([imgW + margin * 2, imgH + margin * 2]);
          page.drawImage(embedded, { x: margin, y: margin, width: imgW, height: imgH });
        } else {
          const [pageW, pageH] = preset;
          const availW = Math.max(20, pageW - margin * 2);
          const availH = Math.max(20, pageH - margin * 2);
          const scale = Math.min(availW / imgW, availH / imgH);
          const drawW = imgW * scale;
          const drawH = imgH * scale;
          const x = (pageW - drawW) / 2;
          const y = (pageH - drawH) / 2;

          const page = pdfDoc.addPage([pageW, pageH]);
          page.drawImage(embedded, { x, y, width: drawW, height: drawH });
        }
      }

      const outBytes = await pdfDoc.save();
      const cleanName = state.outputName.trim().toLowerCase().endsWith(".pdf")
        ? state.outputName.trim()
        : `${state.outputName.trim() || "safefolio-images"}.pdf`;

      downloadBlob(new Blob([outBytes], { type: "application/pdf" }), cleanName);
      showToast(`${L("Created", "Berhasil membuat")} ${cleanName} (${state.items.length} ${L("pages", "halaman")})`);
    } catch (err) {
      showToast(`${L("PDF creation failed", "Gagal membuat PDF")}: ${err.message}`, "error");
    } finally {
      state.building = false;
      render();
    }
  }

  function render() {
    if (!container) return;

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("Images to PDF", "Gambar ke PDF")}</h1>
          <p class="tool-desc">${L("Pack scanned receipts, photos, or screenshots into a single print-ready PDF — drag rows directly to reorder pages.", "Susun scan kwitansi, foto, atau screenshot menjadi satu file PDF siap cetak — seret baris langsung untuk mengatur urutan halaman.")}</p>
        </div>
        ${state.items.length ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear">${L("Clear list", "Bersihkan daftar")}</button>
          </div>
        ` : ""}
      </div>

      <div class="dropzone ${state.items.length ? "is-compact" : ""}" id="i2pDropzone">
        <input type="file" id="i2pInput" accept="image/*" multiple aria-label="${L("Choose images to convert to PDF", "Pilih gambar untuk diubah ke PDF")}">
        ${UPLOAD_ICON_SVG}
        <div>
          <p class="dropzone-title">${state.items.length ? L("Add more images", "Tambah gambar lagi") : L("Drop images here to assemble a PDF", "Seret gambar ke sini untuk dirangkai menjadi PDF")}</p>
          <p class="dropzone-hint">${L("PNG, JPEG, WebP, AVIF — drag rows to reorder, or press Ctrl+V", "PNG, JPEG, WebP, AVIF — seret baris untuk urutkan, atau tekan Ctrl+V")}</p>
        </div>
        <span class="dropzone-cta">${L("Choose images", "Pilih gambar")}</span>
      </div>

      ${state.items.length ? `
        <div class="controls-panel">
          <div class="field">
            <label for="i2pSize">${L("Page size", "Ukuran halaman")}</label>
            <select id="i2pSize" class="select">
              <option value="a4-portrait" ${state.pageSize === "a4-portrait" ? "selected" : ""}>A4 Portrait</option>
              <option value="a4-landscape" ${state.pageSize === "a4-landscape" ? "selected" : ""}>A4 Landscape</option>
              <option value="letter" ${state.pageSize === "letter" ? "selected" : ""}>US Letter</option>
              <option value="fit" ${state.pageSize === "fit" ? "selected" : ""}>${L("Fit to each image", "Sesuaikan ukuran tiap gambar")}</option>
            </select>
          </div>

          <div class="field">
            <label for="i2pMargin">${L("Page margin", "Margin halaman")}</label>
            <select id="i2pMargin" class="select">
              <option value="0" ${state.margin === 0 ? "selected" : ""}>${L("None (edge to edge)", "Tanpa margin")}</option>
              <option value="24" ${state.margin === 24 ? "selected" : ""}>${L("Small (8 mm)", "Kecil (8 mm)")}</option>
              <option value="48" ${state.margin === 48 ? "selected" : ""}>${L("Medium (17 mm)", "Sedang (17 mm)")}</option>
            </select>
          </div>

          <div class="field">
            <label for="i2pName">${L("Output filename", "Nama file keluaran")}</label>
            <input type="text" id="i2pName" class="input" value="${escapeHtml(state.outputName)}">
          </div>
        </div>

        <div class="summary-strip">
          <div class="summary-metrics">
            <div class="metric-pair">
              <span class="metric-label">${L("Pages", "Halaman")}</span>
              <span class="metric-val">${state.items.length}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Input size", "Ukuran input")}</span>
              <span class="metric-val">${formatBytes(state.items.reduce((a, b) => a + b.size, 0))}</span>
            </div>
          </div>

          <button type="button" class="btn btn-primary" data-action="build" ${state.building ? "disabled" : ""}>
            ${state.building ? L("Building PDF...", "Membuat PDF...") : `${L("Create PDF", "Buat PDF")} (${state.items.length})`}
          </button>
        </div>

        <div class="file-list" id="i2pFileList">
          ${state.items.map((item, idx) => `
            <div class="file-row is-draggable" draggable="true" data-drag-index="${idx}">
              ${DRAG_HANDLE_SVG}
              <div class="file-thumb"><img src="${item.thumbUrl}" alt=""></div>
              <div class="file-meta">
                <div class="file-name">${escapeHtml(item.name)}</div>
                <div class="file-sub">
                  <span class="mono-metric">${item.width}×${item.height}</span>
                  <span class="mono-metric">${formatBytes(item.size)}</span>
                  <span class="badge badge-neutral">${L("Page", "Hal")} ${idx + 1}</span>
                </div>
              </div>
              <div class="file-actions">
                <button type="button" class="icon-btn" data-up="${idx}" ${idx === 0 ? "disabled" : ""} aria-label="${L("Move up", "Geser ke atas")}">
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15V5M5 10l5-5 5 5"/></svg>
                </button>
                <button type="button" class="icon-btn" data-down="${idx}" ${idx === state.items.length - 1 ? "disabled" : ""} aria-label="${L("Move down", "Geser ke bawah")}">
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 5v10M5 10l5 5 5-5"/></svg>
                </button>
                <button type="button" class="icon-btn" data-remove="${item.id}" aria-label="${L("Remove", "Hapus")}">
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>
                </button>
              </div>
            </div>
          `).join("")}
        </div>
      ` : ""}
    `;

    bindDropzone(
      container.querySelector("#i2pDropzone"),
      container.querySelector("#i2pInput"),
      addFiles
    );

    if (!state.items.length) return;

    bindDragReorder(container.querySelector("#i2pFileList"), reorderItem);

    container.querySelector("#i2pSize").addEventListener("change", (e) => {
      state.pageSize = e.target.value;
    });
    container.querySelector("#i2pMargin").addEventListener("change", (e) => {
      state.margin = Number(e.target.value);
    });
    container.querySelector("#i2pName").addEventListener("input", (e) => {
      state.outputName = e.target.value;
    });

    container.querySelector("[data-action='clear']")?.addEventListener("click", () => {
      cleanupUrls();
      state.items = [];
      notifyCount();
      render();
    });
    container.querySelector("[data-action='build']")?.addEventListener("click", buildPdf);

    container.querySelectorAll("[data-up]").forEach((btn) => {
      btn.addEventListener("click", () => reorderItem(Number(btn.dataset.up), Number(btn.dataset.up) - 1));
    });
    container.querySelectorAll("[data-down]").forEach((btn) => {
      btn.addEventListener("click", () => reorderItem(Number(btn.dataset.down), Number(btn.dataset.down) + 1));
    });
    container.querySelectorAll("[data-remove]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = state.items.findIndex((i) => i.id === btn.dataset.remove);
        if (idx >= 0) {
          if (state.items[idx].thumbUrl) URL.revokeObjectURL(state.items[idx].thumbUrl);
          state.items.splice(idx, 1);
          notifyCount();
          render();
        }
      });
    });
  }

  return {
    acceptsImages: true,
    handleFiles: addFiles,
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
