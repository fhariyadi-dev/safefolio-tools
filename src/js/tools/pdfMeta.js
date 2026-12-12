import { formatBytes, stripExtension, escapeHtml } from "../utils/format.js";
import { downloadBlob } from "../utils/download.js";
import { bindDropzone, showToast, UPLOAD_ICON_SVG } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

function readMetaFields(doc) {
  const safeDate = (fn) => {
    try {
      const d = fn();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 19).replace("T", " ") : "";
    } catch {
      return "";
    }
  };
  return {
    title: doc.getTitle() || "",
    author: doc.getAuthor() || "",
    subject: doc.getSubject() || "",
    keywords: doc.getKeywords() || "",
    creator: doc.getCreator() || "",
    producer: doc.getProducer() || "",
    created: safeDate(() => doc.getCreationDate()),
    modified: safeDate(() => doc.getModificationDate()),
  };
}

export function createPdfMetaTool({ onCountChange } = {}) {
  const state = {
    file: null,
    bytes: null,
    pageCount: 0,
    meta: null,
    editTitle: "",
    editAuthor: "",
    editSubject: "",
    scrubbedBlob: null,
    verifiedClean: false,
    working: false,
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
      showToast(L("Choose a PDF file to inspect metadata.", "Pilih file PDF untuk memeriksa metadata."), "error");
      return;
    }

    try {
      const bytes = await file.arrayBuffer();
      const { PDFDocument } = window.PDFLib;
      const doc = await PDFDocument.load(bytes);
      const meta = readMetaFields(doc);

      state.file = file;
      state.bytes = bytes;
      state.pageCount = doc.getPageCount();
      state.meta = meta;
      state.editTitle = meta.title;
      state.editAuthor = meta.author;
      state.editSubject = meta.subject;
      state.scrubbedBlob = null;
      state.verifiedClean = false;
      notifyCount();
      render();
    } catch {
      showToast(L("Could not read this PDF. It may be encrypted or damaged.", "PDF tidak bisa dibaca. Kemungkinan terenkripsi atau rusak."), "error");
    }
  }

  async function saveMetadata({ scrubAll }) {
    if (!state.bytes || state.working) return;
    state.working = true;
    render();

    try {
      const { PDFDocument } = window.PDFLib;
      const doc = await PDFDocument.load(state.bytes);

      if (scrubAll) {
        doc.setTitle("");
        doc.setAuthor("");
        doc.setSubject("");
        doc.setKeywords([]);
        doc.setCreator("");
        doc.setProducer("");
      } else {
        doc.setTitle(state.editTitle.trim());
        doc.setAuthor(state.editAuthor.trim());
        doc.setSubject(state.editSubject.trim());
        doc.setKeywords([]);
        doc.setCreator("");
        doc.setProducer("");
      }

      const outBytes = await doc.save({ updateFieldAppearances: false });
      const verifyDoc = await PDFDocument.load(outBytes);
      state.meta = readMetaFields(verifyDoc);
      state.editTitle = state.meta.title;
      state.editAuthor = state.meta.author;
      state.editSubject = state.meta.subject;
      state.scrubbedBlob = new Blob([outBytes], { type: "application/pdf" });
      state.verifiedClean = scrubAll;

      const outName = `${stripExtension(state.file.name)}-${scrubAll ? "clean" : "updated"}.pdf`;
      downloadBlob(state.scrubbedBlob, outName);
      showToast(scrubAll
        ? L("Scrubbed all PDF metadata & downloaded", "Seluruh metadata PDF dihapus & diunduh")
        : L("Saved updated PDF metadata", "Metadata PDF berhasil diperbarui & diunduh"));
    } catch (err) {
      showToast(`${L("Failed updating PDF", "Gagal memperbarui PDF")}: ${err.message}`, "error");
    } finally {
      state.working = false;
      render();
    }
  }

  function render() {
    if (!container) return;

    const entries = state.meta
      ? [
          { key: L("Title", "Judul"), val: state.meta.title },
          { key: L("Author", "Penulis / Author"), val: state.meta.author },
          { key: L("Subject", "Subjek"), val: state.meta.subject },
          { key: L("Keywords", "Kata kunci"), val: state.meta.keywords },
          { key: L("Creator app", "Aplikasi pembuat"), val: state.meta.creator },
          { key: L("PDF producer", "PDF producer"), val: state.meta.producer },
          { key: L("Created date", "Tanggal dibuat"), val: state.meta.created },
          { key: L("Modified date", "Tanggal diubah"), val: state.meta.modified },
        ]
      : [];
    const filledCount = entries.filter((e) => e.val).length;

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("PDF metadata inspector &amp; scrubber", "Pemeriksa &amp; penghapus metadata PDF")}</h1>
          <p class="tool-desc">${L("Reveal hidden author names, software fingerprints, and timestamps stored inside a PDF, then wipe them in one click.", "Ungkap nama penulis, jejak software, dan tanggal tersembunyi di dalam PDF, lalu bersihkan dalam satu klik.")}</p>
        </div>
        ${state.file ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear">${L("Close file", "Tutup file")}</button>
          </div>
        ` : ""}
      </div>

      ${!state.file ? `
        <div class="dropzone" id="pdfMetaDropzone">
          <input type="file" id="pdfMetaInput" accept="application/pdf,.pdf" aria-label="${L("Choose a PDF to inspect metadata", "Pilih PDF untuk periksa metadata")}">
          ${UPLOAD_ICON_SVG}
          <div>
            <p class="dropzone-title">${L("Drop a PDF here to inspect hidden document metadata", "Seret PDF ke sini untuk memindai metadata tersembunyi")}</p>
            <p class="dropzone-hint">${L("Checks Title, Author, Creator software, Producer, and Dates locally", "Memeriksa Judul, Author, aplikasi pembuat, Producer, dan tanggal secara lokal")}</p>
          </div>
          <span class="dropzone-cta">${L("Inspect PDF", "Periksa PDF")}</span>
        </div>
      ` : `
        <div class="summary-strip">
          <div class="summary-metrics">
            <div class="metric-pair">
              <span class="metric-label">${L("Document", "Dokumen")}</span>
              <span class="metric-val">${escapeHtml(state.file.name)} (${state.pageCount}p)</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("File size", "Ukuran")}</span>
              <span class="metric-val">${formatBytes(state.file.size)}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Populated fields", "Field terisi")}</span>
              <span class="metric-val ${state.verifiedClean ? "text-emerald" : filledCount > 0 ? "text-amber" : "text-emerald"}">
                ${state.verifiedClean ? L("Verified clean", "Terverifikasi bersih") : `${filledCount} / ${entries.length}`}
              </span>
            </div>
          </div>

          <button type="button" class="btn btn-primary" data-action="scrub-all" ${state.working ? "disabled" : ""}>
            ${state.working ? L("Scrubbing...", "Membersihkan...") : L("Scrub all &amp; download", "Hapus semua &amp; unduh")}
          </button>
        </div>

        <div class="file-list">
          <div class="exif-card">
            <div class="field-head">
              <strong>${L("Detected PDF metadata", "Metadata PDF yang terdeteksi")}</strong>
              <span class="badge ${filledCount > 0 && !state.verifiedClean ? "badge-warn" : "badge-clean"}">
                ${state.verifiedClean ? L("Cleaned", "Bersih") : `${filledCount} ${L("field(s) found", "field ditemukan")}`}
              </span>
            </div>
            <dl class="exif-grid">
              ${entries.map((entry) => `
                <div class="exif-item">
                  <dt>${escapeHtml(entry.key)}</dt>
                  <dd class="${entry.val ? "" : "text-emerald"}">${entry.val ? escapeHtml(entry.val) : L("(empty)", "(kosong)")}</dd>
                </div>
              `).join("")}
            </dl>
          </div>
        </div>

        <div class="controls-panel">
          <div class="field">
            <label for="metaEditTitle">${L("Custom Title (optional)", "Judul kustom (opsional)")}</label>
            <input type="text" id="metaEditTitle" class="input" value="${escapeHtml(state.editTitle)}" placeholder="${L("Leave blank to strip", "Kosongkan untuk menghapus")}">
          </div>
          <div class="field">
            <label for="metaEditAuthor">${L("Custom Author (optional)", "Author kustom (opsional)")}</label>
            <input type="text" id="metaEditAuthor" class="input" value="${escapeHtml(state.editAuthor)}" placeholder="${L("Leave blank to strip", "Kosongkan untuk menghapus")}">
          </div>
          <div class="field">
            <label for="metaEditSubject">${L("Custom Subject (optional)", "Subjek kustom (opsional)")}</label>
            <input type="text" id="metaEditSubject" class="input" value="${escapeHtml(state.editSubject)}" placeholder="${L("Leave blank to strip", "Kosongkan untuk menghapus")}">
          </div>
          <div class="field">
            <button type="button" class="btn btn-secondary" data-action="save-custom" ${state.working ? "disabled" : ""}>
              ${L("Save custom metadata", "Simpan metadata kustom")}
            </button>
          </div>
        </div>
      `}
    `;

    if (!state.file) {
      bindDropzone(
        container.querySelector("#pdfMetaDropzone"),
        container.querySelector("#pdfMetaInput"),
        loadPdf
      );
      return;
    }

    container.querySelector("[data-action='clear']")?.addEventListener("click", () => {
      state.file = null;
      state.bytes = null;
      state.meta = null;
      notifyCount();
      render();
    });

    container.querySelector("#metaEditTitle").addEventListener("input", (e) => { state.editTitle = e.target.value; });
    container.querySelector("#metaEditAuthor").addEventListener("input", (e) => { state.editAuthor = e.target.value; });
    container.querySelector("#metaEditSubject").addEventListener("input", (e) => { state.editSubject = e.target.value; });

    container.querySelector("[data-action='scrub-all']")?.addEventListener("click", () => saveMetadata({ scrubAll: true }));
    container.querySelector("[data-action='save-custom']")?.addEventListener("click", () => saveMetadata({ scrubAll: false }));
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
