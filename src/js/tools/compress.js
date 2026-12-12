import { formatBytes, formatSavings, replaceExtension, escapeHtml } from "../utils/format.js";
import { downloadBlob, downloadZip, loadImageElement, canvasToBlob } from "../utils/download.js";
import { bindDropzone, showToast, uid, openCompareModal, UPLOAD_ICON_SVG } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

const FORMAT_EXT = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

export function createCompressTool({ onCountChange } = {}) {
  const state = {
    items: [],
    format: "image/webp",
    quality: 82,
    maxWidth: 0,
    processing: false,
  };

  let container = null;

  function notifyCount() {
    onCountChange?.(state.items.length);
  }

  function cleanupItemUrls(item) {
    if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
    if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
  }

  function cleanupUrls() {
    for (const item of state.items) cleanupItemUrls(item);
  }

  async function addFiles(files) {
    const imageFiles = files.filter((f) => f.type.startsWith("image/"));
    if (!imageFiles.length) {
      showToast(L("Only image files (PNG, JPEG, WebP, AVIF, GIF) are supported here.", "Hanya file gambar (PNG, JPEG, WebP, AVIF, GIF) yang didukung di sini."), "error");
      return;
    }

    for (const file of imageFiles) {
      try {
        const loaded = await loadImageElement(file);
        state.items.push({
          id: uid("img"),
          file,
          name: file.name || `clipboard-${Date.now()}.png`,
          originalSize: file.size,
          width: loaded.width,
          height: loaded.height,
          thumbUrl: loaded.url,
          outputBlob: null,
          outputUrl: null,
          outputName: null,
          outputWidth: null,
          outputHeight: null,
          status: "ready",
        });
      } catch (err) {
        showToast(err.message, "error");
      }
    }

    notifyCount();
    render();
    await processAll();
  }

  async function processAll() {
    if (!state.items.length || state.processing) return;
    state.processing = true;
    render();

    const ext = FORMAT_EXT[state.format] || "webp";
    const quality = state.format === "image/png" ? undefined : state.quality / 100;

    for (const item of state.items) {
      try {
        const loaded = await loadImageElement(item.file);
        try {
          let targetW = loaded.width;
          let targetH = loaded.height;
          if (state.maxWidth > 0 && targetW > state.maxWidth) {
            const scale = state.maxWidth / targetW;
            targetW = Math.round(targetW * scale);
            targetH = Math.round(targetH * scale);
          }

          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");

          if (state.format === "image/jpeg") {
            ctx.fillStyle = "#FFFFFF";
            ctx.fillRect(0, 0, targetW, targetH);
          }
          ctx.drawImage(loaded.img, 0, 0, targetW, targetH);

          const blob = await canvasToBlob(canvas, state.format, quality);
          if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
          item.outputBlob = blob;
          item.outputUrl = URL.createObjectURL(blob);
          item.outputName = replaceExtension(item.name, ext);
          item.outputWidth = targetW;
          item.outputHeight = targetH;
          item.status = "done";
        } finally {
          loaded.revoke();
        }
      } catch (err) {
        item.status = "error";
        showToast(`${L("Failed on", "Gagal memproses")} ${item.name}: ${err.message}`, "error");
      }
    }

    state.processing = false;
    render();
  }

  function render() {
    if (!container) return;

    const doneItems = state.items.filter((i) => i.outputBlob);
    const totalOrig = doneItems.reduce((acc, i) => acc + i.originalSize, 0);
    const totalOut = doneItems.reduce((acc, i) => acc + i.outputBlob.size, 0);
    const totalSave = formatSavings(totalOrig, totalOut);

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("Compress &amp; convert images", "Kompres &amp; konversi gambar")}</h1>
          <p class="tool-desc">${L("Re-encode PNG, JPEG, or WebP in batches, compare quality before downloading, and strip hidden EXIF metadata on export.", "Kompres massal PNG, JPEG, atau WebP, bandingkan kualitas sebelum unduh, dan bersihkan metadata EXIF secara otomatis.")}</p>
        </div>
        ${state.items.length ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear">${L("Clear queue", "Bersihkan antrean")}</button>
          </div>
        ` : ""}
      </div>

      <div class="dropzone ${state.items.length ? "is-compact" : ""}" id="compressDropzone">
        <input type="file" id="compressInput" accept="image/*" multiple aria-label="${L("Choose images to compress", "Pilih gambar untuk dikompres")}">
        ${UPLOAD_ICON_SVG}
        <div>
          <p class="dropzone-title">${state.items.length ? L("Add more images", "Tambah gambar lagi") : L("Drop images here or choose files", "Seret gambar ke sini atau pilih file")}</p>
          <p class="dropzone-hint">${L("PNG, JPEG, WebP, AVIF — or press Ctrl+V to paste a screenshot", "PNG, JPEG, WebP, AVIF — atau tekan Ctrl+V untuk tempel screenshot")}</p>
        </div>
        <span class="dropzone-cta">${L("Choose images", "Pilih gambar")}</span>
      </div>

      <div class="controls-panel">
        <div class="field">
          <label for="compressFormat">${L("Output format", "Format keluaran")}</label>
          <select id="compressFormat" class="select">
            <option value="image/webp" ${state.format === "image/webp" ? "selected" : ""}>${L("WebP (best compression)", "WebP (kompresi terbaik)")}</option>
            <option value="image/jpeg" ${state.format === "image/jpeg" ? "selected" : ""}>${L("JPEG (universal photos)", "JPEG (foto universal)")}</option>
            <option value="image/png" ${state.format === "image/png" ? "selected" : ""}>${L("PNG (lossless graphics)", "PNG (grafis tanpa hilang kualitas)")}</option>
          </select>
        </div>

        <div class="field">
          <div class="field-head">
            <label for="compressQuality">${L("Quality", "Kualitas")}</label>
            <span class="field-value" id="compressQualityVal">${state.format === "image/png" ? "Lossless" : `${state.quality}%`}</span>
          </div>
          <input type="range" id="compressQuality" class="range" min="15" max="100" value="${state.quality}" ${state.format === "image/png" ? "disabled" : ""}>
        </div>

        <div class="field">
          <label for="compressMaxWidth">${L("Max width (px)", "Lebar maksimum (px)")}</label>
          <select id="compressMaxWidth" class="select">
            <option value="0" ${state.maxWidth === 0 ? "selected" : ""}>${L("Keep original size", "Pertahankan ukuran asli")}</option>
            <option value="2560" ${state.maxWidth === 2560 ? "selected" : ""}>2560 px (2K)</option>
            <option value="1920" ${state.maxWidth === 1920 ? "selected" : ""}>1920 px (Full HD)</option>
            <option value="1280" ${state.maxWidth === 1280 ? "selected" : ""}>1280 px (Web)</option>
            <option value="800" ${state.maxWidth === 800 ? "selected" : ""}>800 px (Thumbnail)</option>
          </select>
        </div>
      </div>

      ${state.items.length ? `
        <div class="summary-strip">
          <div class="summary-metrics">
            <div class="metric-pair">
              <span class="metric-label">${L("Files", "File")}</span>
              <span class="metric-val">${doneItems.length} / ${state.items.length}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Original", "Asli")}</span>
              <span class="metric-val">${formatBytes(totalOrig)}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Compressed", "Hasil")}</span>
              <span class="metric-val">${formatBytes(totalOut)}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Difference", "Selisih")}</span>
              <span class="metric-val ${totalSave.isSmaller ? "text-emerald" : "text-amber"}">${totalSave.label}</span>
            </div>
          </div>

          <div class="action-group">
            <button type="button" class="btn btn-secondary" data-action="reprocess" ${state.processing ? "disabled" : ""}>
              ${state.processing ? L("Compressing...", "Mengompres...") : L("Re-apply", "Terapkan ulang")}
            </button>
            <button type="button" class="btn btn-primary" data-action="download-all" ${!doneItems.length || state.processing ? "disabled" : ""}>
              ${doneItems.length > 1 ? `${L("Download ZIP", "Unduh ZIP")} (${doneItems.length})` : L("Download image", "Unduh gambar")}
            </button>
          </div>
        </div>

        <div class="file-list">
          ${state.items.map((item) => {
            const savings = item.outputBlob ? formatSavings(item.originalSize, item.outputBlob.size) : null;
            return `
              <div class="file-row">
                <div class="file-thumb"><img src="${item.thumbUrl}" alt=""></div>
                <div class="file-meta">
                  <div class="file-name">${escapeHtml(item.outputName || item.name)}</div>
                  <div class="file-sub">
                    <span class="mono-metric">${item.outputWidth || item.width}×${item.outputHeight || item.height}</span>
                    <span class="mono-metric">${formatBytes(item.originalSize)}${item.outputBlob ? ` → ${formatBytes(item.outputBlob.size)}` : ""}</span>
                    ${savings ? `<span class="badge ${savings.isSmaller ? "badge-clean" : "badge-warn"}">${savings.label}</span>` : `<span class="badge badge-neutral">${L("Processing", "Memproses")}</span>`}
                  </div>
                  ${savings ? `
                    <div class="savings-bar" title="${savings.ratioWidth}%">
                      <div class="savings-bar-fill" style="width:${savings.ratioWidth}%"></div>
                    </div>
                  ` : ""}
                </div>
                <div class="file-actions">
                  <button type="button" class="btn btn-ghost btn-sm" data-compare="${item.id}" ${!item.outputUrl ? "disabled" : ""}>${L("Compare", "Bandingkan")}</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-download="${item.id}" ${!item.outputBlob ? "disabled" : ""}>${L("Download", "Unduh")}</button>
                  <button type="button" class="icon-btn" data-remove="${item.id}" aria-label="${L("Remove", "Hapus")} ${escapeHtml(item.name)}">
                    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>
                  </button>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      ` : ""}
    `;

    bindDropzone(
      container.querySelector("#compressDropzone"),
      container.querySelector("#compressInput"),
      addFiles
    );

    const formatEl = container.querySelector("#compressFormat");
    const qualityEl = container.querySelector("#compressQuality");
    const qualityValEl = container.querySelector("#compressQualityVal");
    const maxWidthEl = container.querySelector("#compressMaxWidth");

    formatEl.addEventListener("change", () => {
      state.format = formatEl.value;
      processAll();
    });

    qualityEl.addEventListener("input", () => {
      state.quality = Number(qualityEl.value);
      qualityValEl.textContent = `${state.quality}%`;
    });
    qualityEl.addEventListener("change", () => processAll());

    maxWidthEl.addEventListener("change", () => {
      state.maxWidth = Number(maxWidthEl.value);
      processAll();
    });

    container.querySelector("[data-action='clear']")?.addEventListener("click", () => {
      cleanupUrls();
      state.items = [];
      notifyCount();
      render();
    });

    container.querySelector("[data-action='reprocess']")?.addEventListener("click", () => processAll());

    container.querySelector("[data-action='download-all']")?.addEventListener("click", async () => {
      const ready = state.items.filter((i) => i.outputBlob);
      if (!ready.length) return;
      if (ready.length === 1) {
        downloadBlob(ready[0].outputBlob, ready[0].outputName);
        showToast(`${L("Downloaded", "Diunduh")} ${ready[0].outputName}`);
        return;
      }
      await downloadZip(
        ready.map((i) => ({ name: i.outputName, blob: i.outputBlob })),
        "safefolio-compressed-images.zip"
      );
      showToast(`${L("Downloaded ZIP with", "ZIP diunduh berisi")} ${ready.length} ${L("images", "gambar")}`);
    });

    container.querySelectorAll("[data-compare]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = state.items.find((i) => i.id === btn.dataset.compare);
        if (!item?.outputUrl) return;
        const sav = formatSavings(item.originalSize, item.outputBlob.size);
        openCompareModal({
          title: item.outputName || item.name,
          metaLine: `${item.outputWidth}×${item.outputHeight} · ${formatBytes(item.originalSize)} → ${formatBytes(item.outputBlob.size)} (${sav.label})`,
          beforeUrl: item.thumbUrl,
          afterUrl: item.outputUrl,
          beforeLabel: `${L("Original", "Asli")} · ${formatBytes(item.originalSize)}`,
          afterLabel: `${L("Compressed", "Hasil")} · ${formatBytes(item.outputBlob.size)} (${sav.label})`,
        });
      });
    });

    container.querySelectorAll("[data-download]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = state.items.find((i) => i.id === btn.dataset.download);
        if (item?.outputBlob) {
          downloadBlob(item.outputBlob, item.outputName);
          showToast(`${L("Downloaded", "Diunduh")} ${item.outputName}`);
        }
      });
    });

    container.querySelectorAll("[data-remove]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = state.items.findIndex((i) => i.id === btn.dataset.remove);
        if (idx >= 0) {
          cleanupItemUrls(state.items[idx]);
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
