import { formatBytes, escapeHtml } from "../utils/format.js";
import { downloadBlob } from "../utils/download.js";
import { listHistoryEntries, deleteHistoryEntry, clearHistory } from "../utils/historyDb.js";
import { showToast } from "../utils/dom.js";
import { L } from "../utils/i18n.js";

const TOOL_NAMES = {
  compress: ["Compress & Convert", "Kompres & Konversi"],
  "redact-crop": ["Redact & Crop", "Sensor & Crop"],
  exif: ["EXIF & GPS", "Hapus EXIF & GPS"],
  watermark: ["Watermark", "Watermark"],
  "pdf-compress": ["Compress PDF", "Kompres PDF"],
  "pdf-merge": ["Merge PDF", "Gabung PDF"],
  "pdf-split": ["Split & Rotate", "Pisah & Putar"],
  "pdf-stamp": ["PDF Watermark", "Watermark PDF"],
  "pdf-meta": ["PDF Metadata", "Metadata PDF"],
  "img-to-pdf": ["Images to PDF", "Gambar ke PDF"],
  "pdf-to-img": ["PDF to Images", "PDF ke Gambar"],
};

function formatTimeAgo(ts) {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return L("Just now", "Baru saja");
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return L(`${mins}m ago`, `${mins} mnt lalu`);
  const hours = Math.floor(mins / 60);
  if (hours < 24) return L(`${hours}h ago`, `${hours} jam lalu`);
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function getToolLabel(toolId) {
  const pair = TOOL_NAMES[toolId];
  return pair ? L(pair[0], pair[1]) : L("Saved file", "File tersimpan");
}

function getFileBadgeText(item) {
  if (item.mimeType === "application/pdf" || item.name.toLowerCase().endsWith(".pdf")) return "PDF";
  if (item.mimeType === "application/zip" || item.name.toLowerCase().endsWith(".zip")) return "ZIP";
  return "FILE";
}

export function createHistoryTool({ onCountChange } = {}) {
  const state = {
    entries: [],
    loading: true,
  };

  let container = null;
  let thumbUrls = [];

  function revokeThumbs() {
    thumbUrls.forEach((u) => URL.revokeObjectURL(u));
    thumbUrls = [];
  }

  async function refresh() {
    state.loading = true;
    const list = await listHistoryEntries();
    state.entries = list;
    state.loading = false;
    onCountChange?.(list.length);
    if (container) render();
  }

  function render() {
    if (!container) return;
    revokeThumbs();

    const totalSize = state.entries.reduce((acc, e) => acc + (e.size || 0), 0);

    container.innerHTML = `
      <div class="tool-head">
        <div>
          <h1 class="tool-title">${L("Local history", "Riwayat lokal")}</h1>
          <p class="tool-desc">${L("Your last 15 exported files are kept right inside this browser so you can re-download them anytime. Nothing is sent to a server.", "15 file terakhir yang kamu unduh disimpan di browser perangkat ini supaya gampang diambil lagi. Tidak ada yang dikirim ke server.")}</p>
        </div>
        ${state.entries.length ? `
          <div class="tool-head-actions">
            <button type="button" class="btn btn-danger-ghost btn-sm" data-action="clear-all">${L("Clear history", "Hapus semua")}</button>
          </div>
        ` : ""}
      </div>

      ${state.loading ? `
        <div class="summary-strip">
          <span class="progress-note">${L("Loading saved files...", "Memuat riwayat lokal...")}</span>
        </div>
      ` : !state.entries.length ? `
        <div class="empty-panel">
          <div class="empty-panel-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          </div>
          <h2>${L("No recent files yet", "Belum ada riwayat file")}</h2>
          <p>${L("Whenever you download a compressed image, edited photo, or PDF in SafeFolio, a copy is saved locally here for quick recovery.", "Setiap kali kamu mengunduh gambar atau PDF hasil olahan di SafeFolio, salinannya otomatis muncul di sini supaya bisa diunduh ulang kapan saja.")}</p>
        </div>
      ` : `
        <div class="summary-strip">
          <div class="summary-metrics">
            <div class="metric-pair">
              <span class="metric-label">${L("Saved on this device", "Tersimpan di perangkat ini")}</span>
              <span class="metric-val">${state.entries.length} / 15 ${L("files", "file")}</span>
            </div>
            <div class="metric-pair">
              <span class="metric-label">${L("Local storage used", "Ruang terpakai")}</span>
              <span class="metric-val">${formatBytes(totalSize)}</span>
            </div>
          </div>
          <span class="badge badge-clean">${L("Stored only in this browser", "Hanya di browser ini")}</span>
        </div>

        <div class="file-list">
          ${state.entries.map((item) => {
            const isImg = item.mimeType?.startsWith("image/");
            let thumbHtml = `<div class="file-thumb">${getFileBadgeText(item)}</div>`;
            if (isImg && item.blob) {
              const url = URL.createObjectURL(item.blob);
              thumbUrls.push(url);
              thumbHtml = `<div class="file-thumb"><img src="${url}" alt=""></div>`;
            }

            return `
              <div class="file-row">
                ${thumbHtml}
                <div class="file-meta">
                  <div class="file-name">${escapeHtml(item.name)}</div>
                  <div class="file-sub">
                    <span class="badge badge-neutral">${escapeHtml(getToolLabel(item.toolId))}</span>
                    <span class="mono-metric">${formatBytes(item.size)}</span>
                    <span>${escapeHtml(formatTimeAgo(item.createdAt))}</span>
                  </div>
                </div>
                <div class="file-actions">
                  <button type="button" class="btn btn-secondary btn-sm" data-redownload="${item.id}">${L("Download again", "Unduh lagi")}</button>
                  <button type="button" class="icon-btn" data-delete="${item.id}" aria-label="${L("Delete", "Hapus")} ${escapeHtml(item.name)}">
                    <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 5l10 10M15 5L5 15"/></svg>
                  </button>
                </div>
              </div>
            `;
          }).join("")}
        </div>
      `}
    `;

    container.querySelector("[data-action='clear-all']")?.addEventListener("click", async () => {
      await clearHistory();
      await refresh();
      showToast(L("Local history cleared", "Riwayat lokal berhasil dihapus"));
    });

    container.querySelectorAll("[data-redownload]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const entry = state.entries.find((e) => e.id === btn.dataset.redownload);
        if (entry?.blob) {
          downloadBlob(entry.blob, entry.name, { saveToHistory: false });
          showToast(`${L("Downloaded", "Diunduh")} ${entry.name}`);
        }
      });
    });

    container.querySelectorAll("[data-delete]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await deleteHistoryEntry(btn.dataset.delete);
        await refresh();
        showToast(L("Removed from history", "Dihapus dari riwayat"));
      });
    });
  }

  return {
    rerender: render,
    refresh,
    mount(el) {
      container = el;
      refresh();
    },
    unmount() {
      revokeThumbs();
      container = null;
    },
  };
}
