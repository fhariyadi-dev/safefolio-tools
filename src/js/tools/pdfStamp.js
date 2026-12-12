import { formatBytes, stripExtension, escapeHtml } from "../utils/format.js";
import { downloadBlob } from "../utils/download.js";
import { bindDropzone, showToast, UPLOAD_ICON_SVG } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

function hexToRgbTuple(hex) {
  const clean = (hex || "#1D4ED8").replace("#", "");
  const num = Number.parseInt(clean.length === 3
    ? clean.split("").map((c) => c + c).join("")
    : clean, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function formatPageNumber(format, pageNum, total) {
  if (format === "slash") return `${pageNum} / ${total}`;
  if (format === "page-of") return `Page ${pageNum} of ${total}`;
  if (format === "hal-of") return `Hal ${pageNum} / ${total}`;
  return `${pageNum}`;
}

export function createPdfStampTool({ onCountChange } = {}) {
  const state = {
    file: null,
    bytes: null,
    pageCount: 0,
    previewCanvas: null, // cached base page 1 canvas
    enableWatermark: true,
    wmText: "CONFIDENTIAL — COPY ONLY",
    wmOpacity: 24,
    wmSize: 42,
    wmAngle: 38,
    wmColor: "#1D4ED8",
    enableNumbers: true,
    numFormat: "slash", // "slash" | "page-of" | "hal-of" | "plain"
    numPos: "bottom-center", // "bottom-center" | "bottom-right" | "bottom-left" | "top-right"
    numSize: 11,
    exporting: false,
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
      showToast(L("Choose a PDF file to stamp.", "Pilih file PDF untuk diberi stempel atau nomor halaman."), "error");
      return;
    }

    try {
      const bytes = await file.arrayBuffer();
      const pdfDoc = await window.pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
      const page1 = await pdfDoc.getPage(1);
      const viewport = page1.getViewport({ scale: 1.15 });
      const base = document.createElement("canvas");
      base.width = Math.max(1, Math.floor(viewport.width));
      base.height = Math.max(1, Math.floor(viewport.height));
      const ctx = base.getContext("2d");
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, base.width, base.height);
      await page1.render({ canvasContext: ctx, viewport }).promise;

      state.file = file;
      state.bytes = bytes;
      state.pageCount = pdfDoc.numPages;
      state.previewCanvas = base;
      notifyCount();
      render();
    } catch (err) {
      showToast(`${L("Unable to open PDF", "Tidak dapat membuka PDF")}: ${err.message}`, "error");
    }
  }

  function drawPreview() {
    const canvas = container?.querySelector("#pdfStampPreview");
    if (!canvas || !state.previewCanvas) return;
    canvas.width = state.previewCanvas.width;
    canvas.height = state.previewCanvas.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(state.previewCanvas, 0, 0);

    const scaleRatio = canvas.width / 595; // approximate PDF point scaling

    if (state.enableWatermark && state.wmText.trim()) {
      ctx.save();
      ctx.globalAlpha = state.wmOpacity / 100;
      ctx.fillStyle = state.wmColor;
      ctx.font = `700 ${Math.round(state.wmSize * scaleRatio)}px Helvetica, Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((-state.wmAngle * Math.PI) / 180);
      ctx.fillText(state.wmText.trim(), 0, 0);
      ctx.restore();
    }

    if (state.enableNumbers) {
      const label = formatPageNumber(state.numFormat, 1, state.pageCount);
      const margin = Math.round(28 * scaleRatio);
      ctx.save();
      ctx.fillStyle = "#374350";
      ctx.font = `500 ${Math.max(10, Math.round(state.numSize * scaleRatio))}px Helvetica, Arial, sans-serif`;
      ctx.textBaseline = "middle";

      let x = canvas.width / 2;
      let y = canvas.height - margin;
      ctx.textAlign = "center";
      if (state.numPos === "bottom-right") {
        x = canvas.width - margin;
        ctx.textAlign = "right";
      } else if (state.numPos === "bottom-left") {
        x = margin;
        ctx.textAlign = "left";
      } else if (state.numPos === "top-right") {
        x = canvas.width - margin;
        y = margin;
        ctx.textAlign = "right";
      }
      ctx.fillText(label, x, y);
      ctx.restore();
    }
  }

  async function applyAndDownload() {
    if (!state.bytes || state.exporting) return;
    if (!state.enableWatermark && !state.enableNumbers) {
      showToast(L("Enable watermark or page numbers first.", "Aktifkan watermark atau nomor halaman terlebih dahulu."), "error");
      return;
    }

    state.exporting = true;
    render();

    try {
      const { PDFDocument, StandardFonts, rgb, degrees } = window.PDFLib;
      const pdfDoc = await PDFDocument.load(state.bytes);
      const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
      const regFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const pages = pdfDoc.getPages();
      const total = pages.length;
      const color = hexToRgbTuple(state.wmColor);
      const wmClean = state.wmText.trim();

      pages.forEach((page, idx) => {
        const { width, height } = page.getSize();

        if (state.enableWatermark && wmClean) {
          const textWidth = boldFont.widthOfTextAtSize(wmClean, state.wmSize);
          const rad = (state.wmAngle * Math.PI) / 180;
          const cx = width / 2;
          const cy = height / 2;
          const x = cx - (textWidth / 2) * Math.cos(rad);
          const y = cy - (textWidth / 2) * Math.sin(rad);

          page.drawText(wmClean, {
            x,
            y,
            size: state.wmSize,
            font: boldFont,
            color: rgb(color.r, color.g, color.b),
            opacity: state.wmOpacity / 100,
            rotate: degrees(state.wmAngle),
          });
        }

        if (state.enableNumbers) {
          const label = formatPageNumber(state.numFormat, idx + 1, total);
          const tw = regFont.widthOfTextAtSize(label, state.numSize);
          const margin = 28;
          let x = (width - tw) / 2;
          let y = margin;

          if (state.numPos === "bottom-right") {
            x = width - margin - tw;
          } else if (state.numPos === "bottom-left") {
            x = margin;
          } else if (state.numPos === "top-right") {
            x = width - margin - tw;
            y = height - margin - state.numSize;
          }

          page.drawText(label, {
            x,
            y,
            size: state.numSize,
            font: regFont,
            color: rgb(0.24, 0.28, 0.34),
            opacity: 0.9,
          });
        }
      });

      const outBytes = await pdfDoc.save();
      const outName = `${stripExtension(state.file.name)}-stamped.pdf`;
      downloadBlob(new Blob([outBytes], { type: "application/pdf" }), outName);
      showToast(`${L("Downloaded", "Diunduh")} ${outName}`);
    } catch (err) {
      showToast(`${L("Failed stamping PDF", "Gagal memberi stempel PDF")}: ${err.message}`, "error");
    } finally {
      state.exporting = false;
      render();
    }
  }

  function render() {
    if (!container) return;

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("PDF watermark &amp; page numbers", "Watermark &amp; nomor halaman PDF")}</h1>
          <p class="tool-desc">${L("Stamp diagonal text watermarks and automatic page numbering across every page of your PDF with live Page 1 preview.", "Tambahkan stempel teks diagonal dan penomoran halaman otomatis ke seluruh halaman PDF dengan pratinjau langsung.")}</p>
        </div>
        ${state.file ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear">${L("Close file", "Tutup file")}</button>
          </div>
        ` : ""}
      </div>

      ${!state.file ? `
        <div class="dropzone" id="pdfStampDropzone">
          <input type="file" id="pdfStampInput" accept="application/pdf,.pdf" aria-label="${L("Choose a PDF to watermark or number", "Pilih PDF untuk diberi watermark atau nomor")}">
          ${UPLOAD_ICON_SVG}
          <div>
            <p class="dropzone-title">${L("Drop a PDF here to add watermarks or page numbers", "Seret PDF ke sini untuk tambah watermark atau nomor halaman")}</p>
            <p class="dropzone-hint">${L("Perfect for contracts, verification copies, proposals, and theses — 100% local", "Cocok untuk kontrak, salinan verifikasi, proposal, dan laporan — 100% lokal")}</p>
          </div>
          <span class="dropzone-cta">${L("Choose PDF", "Pilih PDF")}</span>
        </div>
      ` : `
        <div class="preview-split">
          <div class="preview-canvas-wrap">
            <div class="field-head">
              <span class="metric-label">${L("Page 1 live preview", "Pratinjau langsung Halaman 1")} (${state.pageCount} ${L("pages total", "halaman")})</span>
              <span class="mono-metric">${formatBytes(state.file.size)}</span>
            </div>
            <div class="preview-canvas-box">
              <canvas id="pdfStampPreview"></canvas>
            </div>
          </div>

          <div class="preview-controls-stack">
            <label class="checkbox-row">
              <input type="checkbox" id="stampEnableWm" ${state.enableWatermark ? "checked" : ""}>
              <strong>${L("Text watermark", "Watermark teks")}</strong>
            </label>

            ${state.enableWatermark ? `
              <div class="field">
                <label for="stampText">${L("Watermark text", "Teks watermark")}</label>
                <input type="text" id="stampText" class="input" value="${escapeHtml(state.wmText)}">
              </div>

              <div class="field">
                <div class="field-head">
                  <label for="stampOpacity">${L("Opacity", "Transparansi")}</label>
                  <span class="field-value" id="stampOpacityVal">${state.wmOpacity}%</span>
                </div>
                <input type="range" id="stampOpacity" class="range" min="6" max="80" value="${state.wmOpacity}">
              </div>

              <div class="field">
                <div class="field-head">
                  <label for="stampSize">${L("Font size", "Ukuran font")}</label>
                  <span class="field-value" id="stampSizeVal">${state.wmSize} pt</span>
                </div>
                <input type="range" id="stampSize" class="range" min="16" max="84" value="${state.wmSize}">
              </div>

              <div class="field">
                <div class="field-head">
                  <label for="stampAngle">${L("Angle &amp; color", "Sudut &amp; warna")}</label>
                  <span class="field-value" id="stampAngleVal">${state.wmAngle}°</span>
                </div>
                <div class="color-input-wrap">
                  <input type="color" id="stampColor" class="color-swatch" value="${state.wmColor}">
                  <input type="range" id="stampAngle" class="range" min="-60" max="60" value="${state.wmAngle}">
                </div>
              </div>
            ` : ""}

            <hr style="border:none;border-top:1px solid var(--rule);margin:2px 0;">

            <label class="checkbox-row">
              <input type="checkbox" id="stampEnableNum" ${state.enableNumbers ? "checked" : ""}>
              <strong>${L("Page numbers", "Nomor halaman")}</strong>
            </label>

            ${state.enableNumbers ? `
              <div class="field">
                <label for="stampNumFormat">${L("Number format", "Format nomor")}</label>
                <select id="stampNumFormat" class="select">
                  <option value="slash" ${state.numFormat === "slash" ? "selected" : ""}>1 / ${state.pageCount}</option>
                  <option value="page-of" ${state.numFormat === "page-of" ? "selected" : ""}>Page 1 of ${state.pageCount}</option>
                  <option value="hal-of" ${state.numFormat === "hal-of" ? "selected" : ""}>Hal 1 / ${state.pageCount}</option>
                  <option value="plain" ${state.numFormat === "plain" ? "selected" : ""}>1, 2, 3…</option>
                </select>
              </div>

              <div class="field">
                <label for="stampNumPos">${L("Position", "Posisi")}</label>
                <select id="stampNumPos" class="select">
                  <option value="bottom-center" ${state.numPos === "bottom-center" ? "selected" : ""}>${L("Bottom center", "Bawah tengah")}</option>
                  <option value="bottom-right" ${state.numPos === "bottom-right" ? "selected" : ""}>${L("Bottom right", "Bawah kanan")}</option>
                  <option value="bottom-left" ${state.numPos === "bottom-left" ? "selected" : ""}>${L("Bottom left", "Bawah kiri")}</option>
                  <option value="top-right" ${state.numPos === "top-right" ? "selected" : ""}>${L("Top right", "Atas kanan")}</option>
                </select>
              </div>
            ` : ""}

            <button type="button" class="btn btn-primary" data-action="export" ${state.exporting ? "disabled" : ""}>
              ${state.exporting ? L("Applying...", "Menerapkan...") : L("Apply to all pages &amp; download", "Terapkan ke semua halaman &amp; unduh")}
            </button>
          </div>
        </div>
      `}
    `;

    if (!state.file) {
      bindDropzone(
        container.querySelector("#pdfStampDropzone"),
        container.querySelector("#pdfStampInput"),
        loadPdf
      );
      return;
    }

    drawPreview();

    container.querySelector("[data-action='clear']")?.addEventListener("click", () => {
      state.file = null;
      state.bytes = null;
      state.previewCanvas = null;
      notifyCount();
      render();
    });

    container.querySelector("#stampEnableWm").addEventListener("change", (e) => {
      state.enableWatermark = e.target.checked;
      render();
    });
    container.querySelector("#stampEnableNum").addEventListener("change", (e) => {
      state.enableNumbers = e.target.checked;
      render();
    });

    container.querySelector("#stampText")?.addEventListener("input", (e) => {
      state.wmText = e.target.value;
      drawPreview();
    });
    container.querySelector("#stampOpacity")?.addEventListener("input", (e) => {
      state.wmOpacity = Number(e.target.value);
      container.querySelector("#stampOpacityVal").textContent = `${state.wmOpacity}%`;
      drawPreview();
    });
    container.querySelector("#stampSize")?.addEventListener("input", (e) => {
      state.wmSize = Number(e.target.value);
      container.querySelector("#stampSizeVal").textContent = `${state.wmSize} pt`;
      drawPreview();
    });
    container.querySelector("#stampAngle")?.addEventListener("input", (e) => {
      state.wmAngle = Number(e.target.value);
      container.querySelector("#stampAngleVal").textContent = `${state.wmAngle}°`;
      drawPreview();
    });
    container.querySelector("#stampColor")?.addEventListener("input", (e) => {
      state.wmColor = e.target.value;
      drawPreview();
    });
    container.querySelector("#stampNumFormat")?.addEventListener("change", (e) => {
      state.numFormat = e.target.value;
      drawPreview();
    });
    container.querySelector("#stampNumPos")?.addEventListener("change", (e) => {
      state.numPos = e.target.value;
      drawPreview();
    });

    container.querySelector("[data-action='export']")?.addEventListener("click", applyAndDownload);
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
