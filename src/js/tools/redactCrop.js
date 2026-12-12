import { replaceExtension, stripExtension, escapeHtml, formatBytes } from "../utils/format.js";
import { downloadBlob, loadImageElement, canvasToBlob } from "../utils/download.js";
import { bindDropzone, showToast, UPLOAD_ICON_SVG } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

const RATIOS = [
  { id: "free", labelEn: "Free", labelId: "Bebas", ratio: null },
  { id: "1:1", labelEn: "1:1", labelId: "1:1", ratio: 1 },
  { id: "16:9", labelEn: "16:9", labelId: "16:9", ratio: 16 / 9 },
  { id: "4:3", labelEn: "4:3", labelId: "4:3", ratio: 4 / 3 },
  { id: "3:4", labelEn: "3:4 ID", labelId: "3:4 Pas Foto", ratio: 3 / 4 },
];

export function createRedactCropTool({ onCountChange } = {}) {
  const state = {
    originalImg: null,
    workingImg: null,
    fileName: "",
    fileSize: 0,
    mode: "redact", // "redact" | "crop"
    redactStyle: "blur", // "blur" | "pixelate" | "black"
    strength: 18,
    regions: [], // { x, y, w, h, style, strength } in image coords
    cropRatio: "free",
    cropRect: null, // { x, y, w, h } in image coords
    dragStart: null,
    dragCurrent: null,
    format: "image/png",
    exporting: false,
  };

  let container = null;

  function notifyCount() {
    onCountChange?.(state.workingImg ? 1 : 0);
  }

  async function loadImage(files) {
    const file = files.find((f) => f.type.startsWith("image/"));
    if (!file) {
      showToast(L("Choose an image file to redact or crop.", "Pilih file gambar untuk disensor atau di-crop."), "error");
      return;
    }

    try {
      const loaded = await loadImageElement(file);
      state.originalImg = loaded.img;
      state.workingImg = loaded.img;
      state.fileName = file.name || `screenshot-${Date.now()}.png`;
      state.fileSize = file.size;
      state.regions = [];
      state.cropRect = null;
      notifyCount();
      render();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function applyRedactionRegion(ctx, srcImg, r) {
    const x = Math.max(0, Math.floor(r.x));
    const y = Math.max(0, Math.floor(r.y));
    const w = Math.max(1, Math.min(srcImg.naturalWidth - x, Math.round(r.w)));
    const h = Math.max(1, Math.min(srcImg.naturalHeight - y, Math.round(r.h)));
    if (w < 2 || h < 2) return;

    if (r.style === "black") {
      ctx.save();
      ctx.fillStyle = "#0C1015";
      ctx.fillRect(x, y, w, h);
      ctx.restore();
      return;
    }

    if (r.style === "pixelate") {
      const block = Math.max(4, Math.round((Math.min(srcImg.naturalWidth, srcImg.naturalHeight) * r.strength) / 480));
      const smallW = Math.max(1, Math.ceil(w / block));
      const smallH = Math.max(1, Math.ceil(h / block));
      const tmp = document.createElement("canvas");
      tmp.width = smallW;
      tmp.height = smallH;
      const tctx = tmp.getContext("2d");
      tctx.drawImage(srcImg, x, y, w, h, 0, 0, smallW, smallH);

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, smallW, smallH, x, y, w, h);
      ctx.restore();
      return;
    }

    // Smooth heavy blur (using offscreen clipped blur canvas to avoid edge bleed)
    const blurPx = Math.max(6, Math.round((Math.min(srcImg.naturalWidth, srcImg.naturalHeight) * r.strength) / 420));
    const pad = blurPx * 2;
    const sx = Math.max(0, x - pad);
    const sy = Math.max(0, y - pad);
    const sw = Math.min(srcImg.naturalWidth - sx, w + pad * 2);
    const sh = Math.min(srcImg.naturalHeight - sy, h + pad * 2);

    const tmp = document.createElement("canvas");
    tmp.width = sw;
    tmp.height = sh;
    const tctx = tmp.getContext("2d");
    tctx.filter = `blur(${blurPx}px)`;
    tctx.drawImage(srcImg, sx, sy, sw, sh, 0, 0, sw, sh);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.drawImage(tmp, sx, sy);
    ctx.restore();
  }

  function renderCleanToCanvas(canvas) {
    const img = state.workingImg;
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    for (const r of state.regions) {
      applyRedactionRegion(ctx, img, r);
    }
    return ctx;
  }

  function drawPreview() {
    const canvas = container?.querySelector("#redactCanvas");
    if (!canvas || !state.workingImg) return;
    const ctx = renderCleanToCanvas(canvas);

    // Draw live drag preview for redaction
    if (state.mode === "redact" && state.dragStart && state.dragCurrent) {
      const rect = normalizeRect(state.dragStart, state.dragCurrent, null, canvas.width, canvas.height);
      applyRedactionRegion(ctx, state.workingImg, {
        ...rect,
        style: state.redactStyle,
        strength: state.strength,
      });
      ctx.save();
      ctx.strokeStyle = "#5284FF";
      ctx.lineWidth = Math.max(2, Math.round(canvas.width / 320));
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      ctx.restore();
    }

    // Draw crop dim overlay & active crop frame
    if (state.mode === "crop") {
      const rect = state.dragStart && state.dragCurrent
        ? normalizeRect(state.dragStart, state.dragCurrent, getActiveRatio(), canvas.width, canvas.height)
        : state.cropRect;

      if (rect && rect.w > 4 && rect.h > 4) {
        ctx.save();
        ctx.fillStyle = "rgba(12, 16, 21, 0.52)";
        ctx.beginPath();
        ctx.rect(0, 0, canvas.width, canvas.height);
        ctx.rect(rect.x, rect.y, rect.w, rect.h);
        ctx.fill("evenodd");

        const lw = Math.max(2, Math.round(canvas.width / 300));
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = lw;
        ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);

        // Rule-of-thirds subtle guides
        ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
        ctx.lineWidth = Math.max(1, lw / 2);
        for (const f of [1 / 3, 2 / 3]) {
          ctx.beginPath();
          ctx.moveTo(rect.x + rect.w * f, rect.y);
          ctx.lineTo(rect.x + rect.w * f, rect.y + rect.h);
          ctx.moveTo(rect.x, rect.y + rect.h * f);
          ctx.lineTo(rect.x + rect.w, rect.y + rect.h * f);
          ctx.stroke();
        }
        ctx.restore();

        const dimEl = container?.querySelector("#cropDimMetric");
        if (dimEl) dimEl.textContent = `${Math.round(rect.w)} × ${Math.round(rect.h)} px`;
      }
    }
  }

  function getActiveRatio() {
    return RATIOS.find((r) => r.id === state.cropRatio)?.ratio || null;
  }

  function normalizeRect(a, b, aspectRatio, maxW, maxH) {
    let dx = b.x - a.x;
    let dy = b.y - a.y;

    if (aspectRatio) {
      const signX = dx < 0 ? -1 : 1;
      const signY = dy < 0 ? -1 : 1;
      const absW = Math.abs(dx);
      const absH = Math.abs(dy);
      if (absW / aspectRatio > absH) {
        dy = signY * (absW / aspectRatio);
      } else {
        dx = signX * (absH * aspectRatio);
      }
    }

    let x = dx < 0 ? a.x + dx : a.x;
    let y = dy < 0 ? a.y + dy : a.y;
    let w = Math.abs(dx);
    let h = Math.abs(dy);

    x = Math.max(0, Math.min(maxW, x));
    y = Math.max(0, Math.min(maxH, y));
    w = Math.min(maxW - x, w);
    h = Math.min(maxH - y, h);
    return { x, y, w, h };
  }

  function setPresetCropRect(ratioId) {
    state.cropRatio = ratioId;
    if (!state.workingImg) return;
    const imgW = state.workingImg.naturalWidth;
    const imgH = state.workingImg.naturalHeight;
    const ratio = getActiveRatio();
    if (!ratio) {
      state.cropRect = { x: Math.round(imgW * 0.1), y: Math.round(imgH * 0.1), w: Math.round(imgW * 0.8), h: Math.round(imgH * 0.8) };
    } else {
      let w = imgW * 0.86;
      let h = w / ratio;
      if (h > imgH * 0.86) {
        h = imgH * 0.86;
        w = h * ratio;
      }
      state.cropRect = {
        x: Math.round((imgW - w) / 2),
        y: Math.round((imgH - h) / 2),
        w: Math.round(w),
        h: Math.round(h),
      };
    }
    render();
  }

  async function commitCrop() {
    if (!state.workingImg || !state.cropRect || state.cropRect.w < 8 || state.cropRect.h < 8) {
      showToast(L("Drag across the image to select a crop region first.", "Seret di atas gambar untuk memilih area crop terlebih dulu."), "error");
      return;
    }

    const fullCanvas = document.createElement("canvas");
    renderCleanToCanvas(fullCanvas);

    const r = state.cropRect;
    const cropped = document.createElement("canvas");
    cropped.width = Math.max(1, Math.round(r.w));
    cropped.height = Math.max(1, Math.round(r.h));
    const cctx = cropped.getContext("2d");
    cctx.drawImage(fullCanvas, r.x, r.y, r.w, r.h, 0, 0, cropped.width, cropped.height);

    const blob = await canvasToBlob(cropped, "image/png");
    const loaded = await loadImageElement(blob);
    state.workingImg = loaded.img;
    state.regions = [];
    state.cropRect = null;
    state.mode = "redact";
    render();
    showToast(`${L("Cropped to", "Berhasil di-crop ke")} ${cropped.width}×${cropped.height} px`);
  }

  async function exportImage() {
    if (!state.workingImg || state.exporting) return;
    state.exporting = true;
    render();

    try {
      const outCanvas = document.createElement("canvas");
      renderCleanToCanvas(outCanvas);
      const quality = state.format === "image/png" ? undefined : 0.93;
      const ext = state.format === "image/jpeg" ? "jpg" : state.format === "image/webp" ? "webp" : "png";
      const blob = await canvasToBlob(outCanvas, state.format, quality);
      const filename = replaceExtension(`${stripExtension(state.fileName)}-edited`, ext);
      downloadBlob(blob, filename);
      showToast(`${L("Downloaded", "Diunduh")} ${filename}`);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      state.exporting = false;
      render();
    }
  }

  function bindCanvasDrawing(canvas) {
    if (!canvas) return;
    const toImageCoords = (e) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      return {
        x: Math.max(0, Math.min(canvas.width, (e.clientX - rect.left) * scaleX)),
        y: Math.max(0, Math.min(canvas.height, (e.clientY - rect.top) * scaleY)),
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      state.dragStart = toImageCoords(e);
      state.dragCurrent = state.dragStart;
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!state.dragStart) return;
      state.dragCurrent = toImageCoords(e);
      drawPreview();
    });

    const finishDrag = () => {
      if (!state.dragStart || !state.dragCurrent) return;
      const rect = normalizeRect(
        state.dragStart,
        state.dragCurrent,
        state.mode === "crop" ? getActiveRatio() : null,
        canvas.width,
        canvas.height
      );
      state.dragStart = null;
      state.dragCurrent = null;

      if (rect.w > 6 && rect.h > 6) {
        if (state.mode === "redact") {
          state.regions.push({ ...rect, style: state.redactStyle, strength: state.strength });
          render();
        } else {
          state.cropRect = rect;
          render();
        }
      } else {
        drawPreview();
      }
    };

    canvas.addEventListener("pointerup", finishDrag);
    canvas.addEventListener("pointercancel", finishDrag);
  }

  function render() {
    if (!container) return;

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("Redact &amp; crop image", "Sensor &amp; crop gambar")}</h1>
          <p class="tool-desc">${L("Drag over sensitive details (IDs, bank numbers, addresses) to blur, pixelate, or blackout — and crop to exact aspect ratios completely offline.", "Seret di atas data sensitif (NIK, rekening, alamat, plat nomor) untuk blur, pikselasi, atau blok hitam — plus crop dengan rasio presisi secara offline.")}</p>
        </div>
        ${state.workingImg ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-action="reset">${L("Reset original", "Reset asli")}</button>
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="close">${L("Close image", "Tutup gambar")}</button>
          </div>
        ` : ""}
      </div>

      ${!state.workingImg ? `
        <div class="dropzone" id="redactDropzone">
          <input type="file" id="redactInput" accept="image/*" aria-label="${L("Choose an image to redact or crop", "Pilih gambar untuk disensor atau di-crop")}">
          ${UPLOAD_ICON_SVG}
          <div>
            <p class="dropzone-title">${L("Drop a screenshot, ID scan, or photo here", "Seret screenshot, scan dokumen, atau foto ke sini")}</p>
            <p class="dropzone-hint">${L("PNG, JPEG, WebP — or press Ctrl+V to paste directly from clipboard", "PNG, JPEG, WebP — atau tekan Ctrl+V untuk tempel langsung dari clipboard")}</p>
          </div>
          <span class="dropzone-cta">${L("Choose image", "Pilih gambar")}</span>
        </div>
      ` : `
        <div class="preview-split">
          <div class="preview-canvas-wrap">
            <div class="field-head">
              <span class="metric-label">
                ${state.mode === "redact"
                  ? L("Click & drag on the image to mask sensitive areas", "Klik & seret di gambar untuk menyensor area sensitif")
                  : L("Drag on the image or pick a preset ratio below to crop", "Seret di gambar atau pilih preset rasio untuk memotong")}
              </span>
              <span class="mono-metric" id="cropDimMetric">${state.workingImg.naturalWidth} × ${state.workingImg.naturalHeight} px</span>
            </div>
            <div class="preview-canvas-box is-interactive">
              <canvas id="redactCanvas"></canvas>
            </div>
            <div class="field-head">
              <span class="metric-label">${escapeHtml(state.fileName)} · ${formatBytes(state.fileSize)}</span>
              <span class="badge badge-neutral">${state.regions.length} ${L("redaction mask(s)", "area sensor")}</span>
            </div>
          </div>

          <div class="preview-controls-stack">
            <div class="studio-tabs" role="tablist">
              <button type="button" class="studio-tab ${state.mode === "redact" ? "is-active" : ""}" data-mode="redact">${L("Redact / Blur", "Sensor / Blur")}</button>
              <button type="button" class="studio-tab ${state.mode === "crop" ? "is-active" : ""}" data-mode="crop">${L("Crop", "Potong / Crop")}</button>
            </div>

            ${state.mode === "redact" ? `
              <div class="field">
                <label>${L("Mask style", "Gaya sensor")}</label>
                <div class="pill-group">
                  <button type="button" class="pill-btn ${state.redactStyle === "blur" ? "is-active" : ""}" data-style="blur">${L("Blur", "Blur")}</button>
                  <button type="button" class="pill-btn ${state.redactStyle === "pixelate" ? "is-active" : ""}" data-style="pixelate">${L("Pixelate", "Pikselasi")}</button>
                  <button type="button" class="pill-btn ${state.redactStyle === "black" ? "is-active" : ""}" data-style="black">${L("Blackout", "Blok hitam")}</button>
                </div>
              </div>

              ${state.redactStyle !== "black" ? `
                <div class="field">
                  <div class="field-head">
                    <label for="redactStrength">${L("Intensity", "Kekuatan")}</label>
                    <span class="field-value" id="redactStrengthVal">${state.strength}</span>
                  </div>
                  <input type="range" id="redactStrength" class="range" min="6" max="36" value="${state.strength}">
                </div>
              ` : ""}

              <div class="action-group">
                <button type="button" class="btn btn-secondary btn-sm" data-action="undo" ${!state.regions.length ? "disabled" : ""}>${L("Undo last", "Batalkan terakhir")}</button>
                <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear-masks" ${!state.regions.length ? "disabled" : ""}>${L("Clear masks", "Hapus semua sensor")}</button>
              </div>
            ` : `
              <div class="field">
                <label>${L("Aspect ratio preset", "Preset rasio aspek")}</label>
                <div class="pill-group">
                  ${RATIOS.map((r) => `
                    <button type="button" class="pill-btn ${state.cropRatio === r.id ? "is-active" : ""}" data-ratio="${r.id}">${L(r.labelEn, r.labelId)}</button>
                  `).join("")}
                </div>
              </div>

              <button type="button" class="btn btn-secondary" data-action="apply-crop" ${!state.cropRect ? "disabled" : ""}>
                ${L("Apply crop", "Terapkan crop")}
              </button>
            `}

            <div class="field">
              <label for="redactFormat">${L("Export format", "Format ekspor")}</label>
              <select id="redactFormat" class="select">
                <option value="image/png" ${state.format === "image/png" ? "selected" : ""}>PNG (lossless)</option>
                <option value="image/jpeg" ${state.format === "image/jpeg" ? "selected" : ""}>JPEG</option>
                <option value="image/webp" ${state.format === "image/webp" ? "selected" : ""}>WebP</option>
              </select>
            </div>

            <button type="button" class="btn btn-primary" data-action="export" ${state.exporting ? "disabled" : ""}>
              ${state.exporting ? L("Exporting...", "Mengekspor...") : L("Download edited image", "Unduh gambar hasil edit")}
            </button>
          </div>
        </div>
      `}
    `;

    if (!state.workingImg) {
      bindDropzone(
        container.querySelector("#redactDropzone"),
        container.querySelector("#redactInput"),
        loadImage
      );
      return;
    }

    const canvas = container.querySelector("#redactCanvas");
    drawPreview();
    bindCanvasDrawing(canvas);

    container.querySelector("[data-action='close']")?.addEventListener("click", () => {
      state.originalImg = null;
      state.workingImg = null;
      state.regions = [];
      state.cropRect = null;
      notifyCount();
      render();
    });

    container.querySelector("[data-action='reset']")?.addEventListener("click", () => {
      state.workingImg = state.originalImg;
      state.regions = [];
      state.cropRect = null;
      render();
      showToast(L("Restored original image", "Gambar dikembalikan ke asli"));
    });

    container.querySelectorAll("[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mode = btn.dataset.mode;
        if (state.mode === "crop" && !state.cropRect) {
          setPresetCropRect(state.cropRatio);
          return;
        }
        render();
      });
    });

    container.querySelectorAll("[data-style]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.redactStyle = btn.dataset.style;
        render();
      });
    });

    const strengthEl = container.querySelector("#redactStrength");
    strengthEl?.addEventListener("input", () => {
      state.strength = Number(strengthEl.value);
      const valEl = container.querySelector("#redactStrengthVal");
      if (valEl) valEl.textContent = String(state.strength);
    });

    container.querySelector("[data-action='undo']")?.addEventListener("click", () => {
      state.regions.pop();
      render();
    });

    container.querySelector("[data-action='clear-masks']")?.addEventListener("click", () => {
      state.regions = [];
      render();
    });

    container.querySelectorAll("[data-ratio]").forEach((btn) => {
      btn.addEventListener("click", () => setPresetCropRect(btn.dataset.ratio));
    });

    container.querySelector("[data-action='apply-crop']")?.addEventListener("click", commitCrop);

    container.querySelector("#redactFormat")?.addEventListener("change", (e) => {
      state.format = e.target.value;
    });

    container.querySelector("[data-action='export']")?.addEventListener("click", exportImage);
  }

  return {
    acceptsImages: true,
    handleFiles: loadImage,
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
