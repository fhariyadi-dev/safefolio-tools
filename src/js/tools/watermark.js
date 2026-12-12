import { replaceExtension, escapeHtml, formatBytes } from "../utils/format.js";
import { downloadBlob, downloadZip, loadImageElement, canvasToBlob } from "../utils/download.js";
import { bindDropzone, showToast, uid, UPLOAD_ICON_SVG } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

function drawWatermarkOnCanvas(canvas, img, opts) {
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d");

  if (opts.format === "image/jpeg") {
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0);

  const text = (opts.text || "").trim();
  if (!text) return;

  const baseSize = Math.max(14, Math.round((Math.min(canvas.width, canvas.height) * opts.sizePct) / 100));
  ctx.save();
  ctx.globalAlpha = opts.opacity / 100;
  ctx.fillStyle = opts.color;
  ctx.font = `600 ${baseSize}px "Instrument Sans", -apple-system, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
  ctx.shadowBlur = Math.max(2, baseSize * 0.08);

  if (opts.position === "tile") {
    ctx.textAlign = "center";
    const rad = (opts.angle * Math.PI) / 180;
    const textWidth = ctx.measureText(text).width;
    const stepX = Math.max(textWidth + baseSize * 2.2, baseSize * 4);
    const stepY = Math.max(baseSize * 3.4, 80);
    const diag = Math.hypot(canvas.width, canvas.height);

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    for (let y = -diag; y <= diag; y += stepY) {
      for (let x = -diag; x <= diag; x += stepX) {
        ctx.fillText(text, x, y);
      }
    }
  } else {
    const pad = Math.round(Math.min(canvas.width, canvas.height) * 0.05);
    let x = canvas.width / 2;
    let y = canvas.height / 2;
    ctx.textAlign = "center";

    if (opts.position === "bottom-right") {
      x = canvas.width - pad;
      y = canvas.height - pad - baseSize * 0.5;
      ctx.textAlign = "right";
    } else if (opts.position === "bottom-left") {
      x = pad;
      y = canvas.height - pad - baseSize * 0.5;
      ctx.textAlign = "left";
    } else if (opts.position === "top-right") {
      x = canvas.width - pad;
      y = pad + baseSize * 0.5;
      ctx.textAlign = "right";
    } else if (opts.position === "top-left") {
      x = pad;
      y = pad + baseSize * 0.5;
      ctx.textAlign = "left";
    }

    ctx.translate(x, y);
    ctx.rotate((opts.angle * Math.PI) / 180);
    ctx.fillText(text, 0, 0);
  }

  ctx.restore();
}

export function createWatermarkTool({ onCountChange } = {}) {
  const state = {
    items: [],
    previewIdx: 0,
    text: "CONFIDENTIAL — VERIFICATION ONLY",
    position: "tile",
    sizePct: 5,
    opacity: 34,
    angle: -28,
    color: "#FFFFFF",
    format: "image/jpeg",
    exporting: false,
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
      showToast(L("Choose PNG, JPEG, or WebP images to watermark.", "Pilih gambar PNG, JPEG, atau WebP untuk diberi watermark."), "error");
      return;
    }

    for (const file of images) {
      try {
        const loaded = await loadImageElement(file);
        state.items.push({
          id: uid("wm"),
          file,
          name: file.name || `image-${Date.now()}.png`,
          size: file.size,
          img: loaded.img,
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

  function updatePreviewCanvas() {
    const canvas = container?.querySelector("#wmPreviewCanvas");
    const active = state.items[state.previewIdx];
    if (!canvas || !active) return;
    drawWatermarkOnCanvas(canvas, active.img, state);
  }

  async function exportAll() {
    if (!state.items.length || state.exporting) return;
    state.exporting = true;
    render();

    const ext = state.format === "image/png" ? "png" : state.format === "image/webp" ? "webp" : "jpg";
    const quality = state.format === "image/png" ? undefined : 0.92;
    const outputs = [];

    try {
      for (const item of state.items) {
        const offscreen = document.createElement("canvas");
        drawWatermarkOnCanvas(offscreen, item.img, state);
        const blob = await canvasToBlob(offscreen, state.format, quality);
        outputs.push({
          name: replaceExtension(`${item.name.replace(/\.[^.]+$/, "")}-watermarked`, ext),
          blob,
        });
      }

      if (outputs.length === 1) {
        downloadBlob(outputs[0].blob, outputs[0].name);
        showToast(`${L("Downloaded", "Diunduh")} ${outputs[0].name}`);
      } else {
        await downloadZip(outputs, "safefolio-watermarked.zip");
        showToast(`${L("Downloaded ZIP with", "ZIP diunduh berisi")} ${outputs.length} ${L("watermarked images", "gambar ber-watermark")}`);
      }
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      state.exporting = false;
      render();
    }
  }

  function render() {
    if (!container) return;
    if (state.previewIdx >= state.items.length) state.previewIdx = 0;

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("Batch watermark", "Watermark massal")}</h1>
          <p class="tool-desc">${L("Stamp a text mark or repeating diagonal pattern across one or many images with live preview before exporting.", "Pasang stempel teks di sudut atau pola diagonal penuh ke satu maupun banyak gambar sekaligus dengan pratinjau langsung.")}</p>
        </div>
        ${state.items.length ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear">${L("Clear images", "Hapus gambar")}</button>
          </div>
        ` : ""}
      </div>

      <div class="dropzone ${state.items.length ? "is-compact" : ""}" id="wmDropzone">
        <input type="file" id="wmInput" accept="image/*" multiple aria-label="${L("Choose images to watermark", "Pilih gambar untuk diberi watermark")}">
        ${UPLOAD_ICON_SVG}
        <div>
          <p class="dropzone-title">${state.items.length ? L("Add more images to batch", "Tambah gambar lagi ke batch") : L("Drop images here to add a watermark", "Seret gambar ke sini untuk memberi watermark")}</p>
          <p class="dropzone-hint">${L("Great for ID verification copies, drafts, or client proofs — or press Ctrl+V", "Cocok untuk salinan KTP verifikasi, draf, atau pratinjau klien — atau tekan Ctrl+V")}</p>
        </div>
        <span class="dropzone-cta">${L("Choose images", "Pilih gambar")}</span>
      </div>

      ${state.items.length ? `
        <div class="preview-split">
          <div class="preview-canvas-wrap">
            <div class="field-head">
              <span class="metric-label">${L("Live preview", "Pratinjau langsung")} (${state.previewIdx + 1}/${state.items.length}: ${escapeHtml(state.items[state.previewIdx].name)})</span>
              <span class="mono-metric">${state.items[state.previewIdx].width}×${state.items[state.previewIdx].height}</span>
            </div>
            <div class="preview-canvas-box">
              <canvas id="wmPreviewCanvas"></canvas>
            </div>
            ${state.items.length > 1 ? `
              <div class="action-group">
                <button type="button" class="btn btn-secondary btn-sm" data-action="prev">${L("Previous", "Sebelumnya")}</button>
                <button type="button" class="btn btn-secondary btn-sm" data-action="next">${L("Next", "Berikutnya")}</button>
                <span class="metric-label">${state.items.length} ${L("images queued", "gambar di antrean")} (${formatBytes(state.items.reduce((a, b) => a + b.size, 0))})</span>
              </div>
            ` : ""}
          </div>

          <div class="preview-controls-stack">
            <div class="field">
              <label for="wmText">${L("Watermark text", "Teks watermark")}</label>
              <input type="text" id="wmText" class="input" value="${escapeHtml(state.text)}" placeholder="${L("For verification only", "Khusus untuk verifikasi")}">
            </div>

            <div class="field">
              <label for="wmPosition">${L("Placement", "Posisi")}</label>
              <select id="wmPosition" class="select">
                <option value="tile" ${state.position === "tile" ? "selected" : ""}>${L("Tiled pattern (full coverage)", "Pola berulang (penuh)")}</option>
                <option value="center" ${state.position === "center" ? "selected" : ""}>${L("Center", "Tengah")}</option>
                <option value="bottom-right" ${state.position === "bottom-right" ? "selected" : ""}>${L("Bottom right", "Kanan bawah")}</option>
                <option value="bottom-left" ${state.position === "bottom-left" ? "selected" : ""}>${L("Bottom left", "Kiri bawah")}</option>
                <option value="top-right" ${state.position === "top-right" ? "selected" : ""}>${L("Top right", "Kanan atas")}</option>
                <option value="top-left" ${state.position === "top-left" ? "selected" : ""}>${L("Top left", "Kiri atas")}</option>
              </select>
            </div>

            <div class="field">
              <div class="field-head">
                <label for="wmOpacity">${L("Opacity", "Transparansi")}</label>
                <span class="field-value" id="wmOpacityVal">${state.opacity}%</span>
              </div>
              <input type="range" id="wmOpacity" class="range" min="8" max="100" value="${state.opacity}">
            </div>

            <div class="field">
              <div class="field-head">
                <label for="wmSize">${L("Font scale", "Ukuran teks")}</label>
                <span class="field-value" id="wmSizeVal">${state.sizePct}%</span>
              </div>
              <input type="range" id="wmSize" class="range" min="2" max="14" step="0.5" value="${state.sizePct}">
            </div>

            <div class="field">
              <div class="field-head">
                <label for="wmAngle">${L("Rotation", "Sudut putar")}</label>
                <span class="field-value" id="wmAngleVal">${state.angle}°</span>
              </div>
              <input type="range" id="wmAngle" class="range" min="-60" max="60" value="${state.angle}">
            </div>

            <div class="field">
              <label for="wmColor">${L("Color &amp; output format", "Warna &amp; format keluaran")}</label>
              <div class="color-input-wrap">
                <input type="color" id="wmColor" class="color-swatch" value="${state.color}" aria-label="${L("Watermark text color", "Warna teks watermark")}">
                <select id="wmFormat" class="select">
                  <option value="image/jpeg" ${state.format === "image/jpeg" ? "selected" : ""}>JPEG</option>
                  <option value="image/webp" ${state.format === "image/webp" ? "selected" : ""}>WebP</option>
                  <option value="image/png" ${state.format === "image/png" ? "selected" : ""}>PNG</option>
                </select>
              </div>
            </div>

            <button type="button" class="btn btn-primary" data-action="export" ${state.exporting ? "disabled" : ""}>
              ${state.exporting ? L("Rendering...", "Merender...") : state.items.length > 1 ? `${L("Apply & download ZIP", "Terapkan & unduh ZIP")} (${state.items.length})` : L("Download watermarked image", "Unduh gambar ber-watermark")}
            </button>
          </div>
        </div>
      ` : ""}
    `;

    bindDropzone(
      container.querySelector("#wmDropzone"),
      container.querySelector("#wmInput"),
      addFiles
    );

    if (!state.items.length) return;

    updatePreviewCanvas();

    container.querySelector("[data-action='clear']")?.addEventListener("click", () => {
      cleanupUrls();
      state.items = [];
      state.previewIdx = 0;
      notifyCount();
      render();
    });

    container.querySelector("[data-action='prev']")?.addEventListener("click", () => {
      state.previewIdx = (state.previewIdx - 1 + state.items.length) % state.items.length;
      render();
    });

    container.querySelector("[data-action='next']")?.addEventListener("click", () => {
      state.previewIdx = (state.previewIdx + 1) % state.items.length;
      render();
    });

    const textEl = container.querySelector("#wmText");
    const posEl = container.querySelector("#wmPosition");
    const opEl = container.querySelector("#wmOpacity");
    const sizeEl = container.querySelector("#wmSize");
    const angleEl = container.querySelector("#wmAngle");
    const colorEl = container.querySelector("#wmColor");
    const formatEl = container.querySelector("#wmFormat");

    textEl.addEventListener("input", () => {
      state.text = textEl.value;
      updatePreviewCanvas();
    });
    posEl.addEventListener("change", () => {
      state.position = posEl.value;
      updatePreviewCanvas();
    });
    opEl.addEventListener("input", () => {
      state.opacity = Number(opEl.value);
      container.querySelector("#wmOpacityVal").textContent = `${state.opacity}%`;
      updatePreviewCanvas();
    });
    sizeEl.addEventListener("input", () => {
      state.sizePct = Number(sizeEl.value);
      container.querySelector("#wmSizeVal").textContent = `${state.sizePct}%`;
      updatePreviewCanvas();
    });
    angleEl.addEventListener("input", () => {
      state.angle = Number(angleEl.value);
      container.querySelector("#wmAngleVal").textContent = `${state.angle}°`;
      updatePreviewCanvas();
    });
    colorEl.addEventListener("input", () => {
      state.color = colorEl.value;
      updatePreviewCanvas();
    });
    formatEl.addEventListener("change", () => {
      state.format = formatEl.value;
      updatePreviewCanvas();
    });

    container.querySelector("[data-action='export']")?.addEventListener("click", exportAll);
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
