import { formatBytes, escapeHtml } from "../utils/format.js";
import { downloadBlob } from "../utils/download.js";
import { bindDropzone, bindDragReorder, showToast, uid, UPLOAD_ICON_SVG, DRAG_HANDLE_SVG } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

export function createPdfMergeTool({ onCountChange } = {}) {
  const state = {
    files: [],
    outputName: "safefolio-merged.pdf",
    scrubMeta: true,
    merging: false,
  };

  let container = null;

  function notifyCount() {
    onCountChange?.(state.files.length);
  }

  async function addFiles(fileList) {
    const pdfs = fileList.filter(
      (f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    if (!pdfs.length) {
      showToast(L("Only PDF files can be added here.", "Hanya file PDF yang bisa ditambahkan di sini."), "error");
      return;
    }

    const { PDFDocument } = window.PDFLib;
    for (const file of pdfs) {
      try {
        const bytes = await file.arrayBuffer();
        const doc = await PDFDocument.load(bytes);
        state.files.push({
          id: uid("pdf"),
          file,
          name: file.name,
          size: file.size,
          bytes,
          pageCount: doc.getPageCount(),
        });
      } catch {
        showToast(`${L("Could not read", "Tidak bisa membaca")} ${file.name}. ${L("It may be encrypted or corrupted.", "Mungkin terenkripsi atau rusak.")}`, "error");
      }
    }

    notifyCount();
    render();
  }

  function reorderFile(fromIdx, toIdx) {
    if (fromIdx < 0 || toIdx < 0 || fromIdx >= state.files.length || toIdx >= state.files.length) return;
    const [moved] = state.files.splice(fromIdx, 1);
    state.files.splice(toIdx, 0, moved);
    render();
  }

  async function mergePdfs() {
    if (state.files.length < 2 || state.merging) return;
    state.merging = true;
    render();

    try {
      const { PDFDocument } = window.PDFLib;
      const merged = await PDFDocument.create();

      for (const entry of state.files) {
        const src = await PDFDocument.load(entry.bytes);
        const copiedPages = await merged.copyPages(src, src.getPageIndices());
        for (const page of copiedPages) {
          merged.addPage(page);
        }
      }

      if (state.scrubMeta) {
        merged.setTitle("");
        merged.setAuthor("");
        merged.setSubject("");
        merged.setKeywords([]);
        merged.setProducer("");
        merged.setCreator("");
      }

      const outBytes = await merged.save();
      const blob = new Blob([outBytes], { type: "application/pdf" });
      const cleanName = state.outputName.trim().toLowerCase().endsWith(".pdf")
        ? state.outputName.trim()
        : `${state.outputName.trim() || "safefolio-merged"}.pdf`;

      downloadBlob(blob, cleanName);
      showToast(`${L("Merged", "Berhasil menggabungkan")} ${state.files.length} PDF → ${cleanName}`);
    } catch (err) {
      showToast(`${L("Merge failed", "Gagal menggabungkan")}: ${err.message}`, "error");
    } finally {
      state.merging = false;
      render();
    }
  }

  function render() {
    if (!container) return;

    const totalPages = state.files.reduce((acc, f) => acc + f.pageCount, 0);
    const totalBytes = state.files.reduce((acc, f) => acc + f.size, 0);

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("Merge &amp; reorder PDFs", "Gabung &amp; urutkan PDF")}</h1>
          <p class="tool-desc">${L("Combine multiple PDF documents in the exact order you want — drag rows directly to reorder, with optional metadata scrubbing.", "Gabungkan banyak dokumen PDF sesuai urutan yang diinginkan — seret kartu langsung untuk ubah urutan, plus hapus metadata opsional.")}</p>
        </div>
        ${state.files.length ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear">${L("Clear queue", "Bersihkan antrean")}</button>
          </div>
        ` : ""}
      </div>

      <div class="dropzone ${state.files.length ? "is-compact" : ""}" id="mergeDropzone">
        <input type="file" id="mergeInput" accept="application/pdf,.pdf" multiple aria-label="${L("Choose PDF files to merge", "Pilih file PDF untuk digabung")}">
        ${UPLOAD_ICON_SVG}
        <div>
          <p class="dropzone-title">${state.files.length ? L("Add more PDF files", "Tambah file PDF lainnya") : L("Drop two or more PDFs here to combine them", "Seret dua atau lebih PDF ke sini untuk digabungkan")}</p>
          <p class="dropzone-hint">${L("Drag and drop rows to reorder — merged entirely inside your browser", "Seret dan lepas baris untuk mengubah urutan — diproses 100% di browser")}</p>
        </div>
        <span class="dropzone-cta">${L("Choose PDFs", "Pilih PDF")}</span>
      </div>

      ${state.files.length ? `
        <div class="controls-panel">
          <div class="field">
            <label for="mergeOutputName">${L("Output filename", "Nama file keluaran")}</label>
            <input type="text" id="mergeOutputName" class="input" value="${escapeHtml(state.outputName)}" placeholder="safefolio-merged.pdf">
          </div>

          <div class="field">
            <label>${L("Privacy cleanup", "Pembersihan privasi")}</label>
            <label class="checkbox-row">
              <input type="checkbox" id="mergeScrubMeta" ${state.scrubMeta ? "checked" : ""}>
              <span>${L("Strip Author, Creator &amp; Producer metadata", "Hapus metadata Author, Creator &amp; Producer")}</span>
            </label>
          </div>
        </div>

        <div class="summary-strip">
          <div class="summary-metrics">
            <div class="metric-pair">
              <span class="metric-label">${L("Documents", "Dokumen")}</span>
              <span class="metric-val">${state.files.length}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Total pages", "Total halaman")}</span>
              <span class="metric-val">${totalPages}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Input size", "Ukuran input")}</span>
              <span class="metric-val">${formatBytes(totalBytes)}</span>
            </div>
          </div>

          <button type="button" class="btn btn-primary" data-action="merge" ${state.files.length < 2 || state.merging ? "disabled" : ""}>
            ${state.merging ? L("Merging...", "Menggabungkan...") : state.files.length < 2 ? L("Add 1 more PDF", "Tambah 1 PDF lagi") : `${L("Merge", "Gabungkan")} ${state.files.length} PDF`}
          </button>
        </div>

        <div class="file-list" id="mergeFileList">
          ${state.files.map((item, idx) => `
            <div class="file-row is-draggable" draggable="true" data-drag-index="${idx}">
              ${DRAG_HANDLE_SVG}
              <div class="file-thumb">PDF</div>
              <div class="file-meta">
                <div class="file-name">${escapeHtml(item.name)}</div>
                <div class="file-sub">
                  <span class="mono-metric">${item.pageCount} ${L(item.pageCount !== 1 ? "pages" : "page", "halaman")}</span>
                  <span class="mono-metric">${formatBytes(item.size)}</span>
                  <span class="badge badge-neutral">#${idx + 1}</span>
                </div>
              </div>
              <div class="file-actions">
                <button type="button" class="icon-btn" data-up="${idx}" ${idx === 0 ? "disabled" : ""} aria-label="${L("Move up", "Geser ke atas")}" title="${L("Move up", "Geser ke atas")}">
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15V5M5 10l5-5 5 5"/></svg>
                </button>
                <button type="button" class="icon-btn" data-down="${idx}" ${idx === state.files.length - 1 ? "disabled" : ""} aria-label="${L("Move down", "Geser ke bawah")}" title="${L("Move down", "Geser ke bawah")}">
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 5v10M5 10l5 5 5-5"/></svg>
                </button>
                <button type="button" class="icon-btn" data-remove="${item.id}" aria-label="${L("Remove", "Hapus")} ${escapeHtml(item.name)}" title="${L("Remove", "Hapus")}">
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>
                </button>
              </div>
            </div>
          `).join("")}
        </div>
      ` : ""}
    `;

    bindDropzone(
      container.querySelector("#mergeDropzone"),
      container.querySelector("#mergeInput"),
      addFiles
    );

    if (!state.files.length) return;

    bindDragReorder(container.querySelector("#mergeFileList"), reorderFile);

    container.querySelector("#mergeOutputName").addEventListener("input", (e) => {
      state.outputName = e.target.value;
    });
    container.querySelector("#mergeScrubMeta").addEventListener("change", (e) => {
      state.scrubMeta = e.target.checked;
    });

    container.querySelector("[data-action='clear']")?.addEventListener("click", () => {
      state.files = [];
      notifyCount();
      render();
    });

    container.querySelector("[data-action='merge']")?.addEventListener("click", mergePdfs);

    container.querySelectorAll("[data-up]").forEach((btn) => {
      btn.addEventListener("click", () => reorderFile(Number(btn.dataset.up), Number(btn.dataset.up) - 1));
    });
    container.querySelectorAll("[data-down]").forEach((btn) => {
      btn.addEventListener("click", () => reorderFile(Number(btn.dataset.down), Number(btn.dataset.down) + 1));
    });
    container.querySelectorAll("[data-remove]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.files = state.files.filter((f) => f.id !== btn.dataset.remove);
        notifyCount();
        render();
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
