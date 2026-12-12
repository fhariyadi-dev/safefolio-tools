import { formatBytes, stripExtension, escapeHtml } from "../utils/format.js";
import { downloadBlob, downloadZip, loadImageElement } from "../utils/download.js";
import { inspectImageMetadata, scrubImageMetadata } from "../utils/exif.js";
import { bindDropzone, showToast, uid, UPLOAD_ICON_SVG } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

export function createExifTool({ onCountChange } = {}) {
  const state = {
    items: [],
    scrubbing: false,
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
      showToast(L("Drop JPEG, PNG, or WebP photos to inspect metadata.", "Seret foto JPEG, PNG, atau WebP untuk memeriksa metadata."), "error");
      return;
    }

    for (const file of images) {
      try {
        const [meta, loaded] = await Promise.all([
          inspectImageMetadata(file),
          loadImageElement(file),
        ]);
        state.items.push({
          id: uid("exif"),
          file,
          name: file.name || `photo-${Date.now()}.png`,
          size: file.size,
          width: loaded.width,
          height: loaded.height,
          thumbUrl: loaded.url,
          meta,
          scrubbedBlob: null,
          scrubMode: null,
          scrubbedMeta: null,
        });
      } catch (err) {
        showToast(err.message, "error");
      }
    }

    notifyCount();
    render();
  }

  async function scrubAll() {
    if (!state.items.length || state.scrubbing) return;
    state.scrubbing = true;
    render();

    for (const item of state.items) {
      try {
        const { blob, mode } = await scrubImageMetadata(item.file);
        const verified = await inspectImageMetadata(blob);
        item.scrubbedBlob = blob;
        item.scrubMode = mode;
        item.scrubbedMeta = verified;
      } catch (err) {
        showToast(`${L("Failed scrubbing", "Gagal membersihkan")} ${item.name}: ${err.message}`, "error");
      }
    }

    state.scrubbing = false;
    render();
    showToast(L("Metadata scrubbed locally", "Metadata berhasil dibersihkan secara lokal"));
  }

  function cleanFilename(name) {
    const dot = name.lastIndexOf(".");
    const ext = dot > 0 ? name.slice(dot) : ".jpg";
    return `${stripExtension(name)}-clean${ext}`;
  }

  function render() {
    if (!container) return;

    const totalTags = state.items.reduce((acc, i) => acc + i.meta.tags.length, 0);
    const gpsCount = state.items.filter((i) => i.meta.hasGps).length;
    const scrubbedItems = state.items.filter((i) => i.scrubbedBlob);

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("EXIF &amp; GPS metadata scrubber", "Pemeriksa &amp; penghapus EXIF/GPS")}</h1>
          <p class="tool-desc">${L("Inspect camera model, timestamps, and hidden GPS coordinates embedded in your photos, then strip them losslessly before sharing.", "Periksa model kamera, tanggal, dan koordinat GPS tersembunyi pada foto kamu, lalu hapus tanpa menurunkan kualitas gambar.")}</p>
        </div>
        ${state.items.length ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear">${L("Clear list", "Bersihkan daftar")}</button>
          </div>
        ` : ""}
      </div>

      <div class="dropzone ${state.items.length ? "is-compact" : ""}" id="exifDropzone">
        <input type="file" id="exifInput" accept="image/jpeg,image/png,image/webp" multiple aria-label="${L("Choose photos to inspect metadata", "Pilih foto untuk periksa metadata")}">
        ${UPLOAD_ICON_SVG}
        <div>
          <p class="dropzone-title">${state.items.length ? L("Inspect more photos", "Periksa foto lainnya") : L("Drop photos here to scan for EXIF &amp; GPS data", "Seret foto ke sini untuk memindai data EXIF &amp; GPS")}</p>
          <p class="dropzone-hint">${L("Lossless binary scrubbing for JPEG and PNG — or press Ctrl+V", "Pembersihan biner lossless untuk JPEG & PNG — atau tekan Ctrl+V")}</p>
        </div>
        <span class="dropzone-cta">${L("Scan photos", "Pindai foto")}</span>
      </div>

      ${state.items.length ? `
        <div class="summary-strip">
          <div class="summary-metrics">
            <div class="metric-pair">
              <span class="metric-label">${L("Scanned", "Dipindai")}</span>
              <span class="metric-val">${state.items.length} ${L("file(s)", "file")}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Metadata tags", "Tag metadata")}</span>
              <span class="metric-val ${totalTags > 0 ? "text-amber" : "text-emerald"}">${totalTags}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("GPS leaks", "Kebocoran GPS")}</span>
              <span class="metric-val ${gpsCount > 0 ? "text-danger" : "text-emerald"}">${gpsCount}</span>
            </div>
          </div>

          <div class="action-group">
            <button type="button" class="btn btn-primary" data-action="scrub-all" ${state.scrubbing ? "disabled" : ""}>
              ${state.scrubbing ? L("Scrubbing...", "Membersihkan...") : L("Strip all metadata", "Hapus semua metadata")}
            </button>
            ${scrubbedItems.length ? `
              <button type="button" class="btn btn-secondary" data-action="download-all">
                ${scrubbedItems.length > 1 ? `${L("Download clean ZIP", "Unduh ZIP bersih")} (${scrubbedItems.length})` : L("Download clean photo", "Unduh foto bersih")}
              </button>
            ` : ""}
          </div>
        </div>

        <div class="file-list">
          ${state.items.map((item) => {
            const isCleanAfter = item.scrubbedBlob && !item.scrubbedMeta?.hasMetadata;
            const bytesRemoved = item.scrubbedBlob ? Math.max(0, item.size - item.scrubbedBlob.size) : 0;

            let badgeHtml = `<span class="badge badge-clean">${L("No metadata detected", "Tidak ada metadata")}</span>`;
            if (isCleanAfter) {
              badgeHtml = `<span class="badge badge-clean">${L("Verified clean", "Terverifikasi bersih")} · -${formatBytes(bytesRemoved)}</span>`;
            } else if (item.meta.hasGps) {
              badgeHtml = `<span class="badge badge-danger">${L("GPS location found", "Lokasi GPS ditemukan")} (${item.meta.tags.length})</span>`;
            } else if (item.meta.tags.length > 0) {
              badgeHtml = `<span class="badge badge-warn">${item.meta.tags.length} ${L("metadata tag(s)", "tag metadata")}</span>`;
            }

            return `
              <div class="exif-card">
                <div class="exif-card-head">
                  <div class="exif-card-left">
                    <div class="file-thumb"><img src="${item.thumbUrl}" alt=""></div>
                    <div class="file-meta">
                      <div class="file-name">${escapeHtml(item.name)}</div>
                      <div class="file-sub">
                        <span class="mono-metric">${item.width}×${item.height}</span>
                        <span class="mono-metric">${formatBytes(item.size)}</span>
                        ${badgeHtml}
                        ${item.scrubMode ? `<span class="mono-metric">${escapeHtml(item.scrubMode)}</span>` : ""}
                      </div>
                    </div>
                  </div>
                  <div class="file-actions">
                    ${item.scrubbedBlob ? `
                      <button type="button" class="btn btn-secondary btn-sm" data-download="${item.id}">${L("Download clean", "Unduh bersih")}</button>
                    ` : ""}
                    <button type="button" class="icon-btn" data-remove="${item.id}" aria-label="${L("Remove", "Hapus")} ${escapeHtml(item.name)}">
                      <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>
                    </button>
                  </div>
                </div>

                ${!isCleanAfter && item.meta.tags.length ? `
                  <dl class="exif-grid">
                    ${item.meta.tags.map((tag) => `
                      <div class="exif-item">
                        <dt>${escapeHtml(tag.key)}</dt>
                        <dd class="${tag.sensitive ? "text-danger" : ""}">${escapeHtml(tag.value)}</dd>
                      </div>
                    `).join("")}
                  </dl>
                ` : ""}
              </div>
            `;
          }).join("")}
        </div>
      ` : ""}
    `;

    bindDropzone(
      container.querySelector("#exifDropzone"),
      container.querySelector("#exifInput"),
      addFiles
    );

    container.querySelector("[data-action='clear']")?.addEventListener("click", () => {
      cleanupUrls();
      state.items = [];
      notifyCount();
      render();
    });

    container.querySelector("[data-action='scrub-all']")?.addEventListener("click", scrubAll);

    container.querySelector("[data-action='download-all']")?.addEventListener("click", async () => {
      const ready = state.items.filter((i) => i.scrubbedBlob);
      if (!ready.length) return;
      if (ready.length === 1) {
        const name = cleanFilename(ready[0].name);
        downloadBlob(ready[0].scrubbedBlob, name);
        showToast(`${L("Downloaded", "Diunduh")} ${name}`);
        return;
      }
      await downloadZip(
        ready.map((i) => ({ name: cleanFilename(i.name), blob: i.scrubbedBlob })),
        "safefolio-clean-photos.zip"
      );
      showToast(`${L("Downloaded ZIP with", "ZIP diunduh berisi")} ${ready.length} ${L("clean photos", "foto bersih")}`);
    });

    container.querySelectorAll("[data-download]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = state.items.find((i) => i.id === btn.dataset.download);
        if (item?.scrubbedBlob) {
          const name = cleanFilename(item.name);
          downloadBlob(item.scrubbedBlob, name);
          showToast(`${L("Downloaded", "Diunduh")} ${name}`);
        }
      });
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
