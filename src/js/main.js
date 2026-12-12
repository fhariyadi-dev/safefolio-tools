import { createCompressTool } from "./tools/compress.js";
import { createRedactCropTool } from "./tools/redactCrop.js";
import { createExifTool } from "./tools/exifTool.js";
import { createWatermarkTool } from "./tools/watermark.js";
import { createPdfCompressTool } from "./tools/pdfCompress.js";
import { createPdfMergeTool } from "./tools/pdfMerge.js";
import { createPdfSplitTool } from "./tools/pdfSplit.js";
import { createPdfStampTool } from "./tools/pdfStamp.js";
import { createPdfMetaTool } from "./tools/pdfMeta.js";
import { createImgToPdfTool } from "./tools/imgToPdf.js";
import { createPdfToImgTool } from "./tools/pdfToImg.js";
import { createHistoryTool } from "./tools/historyTool.js";
import { applyStaticI18n, setLang, onLangChange, t } from "./utils/i18n.js";
import { showToast } from "./utils/dom.js";
import { getHistoryCount } from "./utils/historyDb.js";

// Point pdf.js worker strictly to our local vendored file (zero CDN requests)
if (window.pdfjsLib) {
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.js";
}

const TOOL_REGISTRY = {
  compress: createCompressTool,
  "redact-crop": createRedactCropTool,
  exif: createExifTool,
  watermark: createWatermarkTool,
  "pdf-compress": createPdfCompressTool,
  "pdf-merge": createPdfMergeTool,
  "pdf-split": createPdfSplitTool,
  "pdf-stamp": createPdfStampTool,
  "pdf-meta": createPdfMetaTool,
  "img-to-pdf": createImgToPdfTool,
  "pdf-to-img": createPdfToImgTool,
  history: createHistoryTool,
};

const toolInstances = new Map();
let activeToolId = null;

const stageEl = document.getElementById("toolStage");
const navButtons = Array.from(document.querySelectorAll(".rail-item[data-tool]"));

function updateRailCount(id, count) {
  const badge = document.querySelector(`.rail-count[data-count-for="${id}"]`);
  if (!badge) return;
  if (count > 0) {
    badge.textContent = String(count);
    badge.hidden = false;
  } else {
    badge.hidden = true;
  }
}

function getToolInstance(id) {
  if (!toolInstances.has(id)) {
    const factory = TOOL_REGISTRY[id];
    if (!factory) return null;
    toolInstances.set(id, factory({
      onCountChange: (count) => updateRailCount(id, count),
    }));
  }
  return toolInstances.get(id);
}

function activateTool(id, { updateHash = true } = {}) {
  const targetId = TOOL_REGISTRY[id] ? id : "compress";
  if (activeToolId === targetId) return;

  if (activeToolId) {
    const prev = toolInstances.get(activeToolId);
    prev?.unmount();
  }

  activeToolId = targetId;

  navButtons.forEach((btn) => {
    const isCurrent = btn.dataset.tool === targetId;
    btn.classList.toggle("is-active", isCurrent);
    if (isCurrent) {
      btn.setAttribute("aria-current", "page");
      if (window.innerWidth <= 960) {
        btn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }
    } else {
      btn.removeAttribute("aria-current");
    }
  });

  const nextTool = getToolInstance(targetId);
  if (nextTool && stageEl) {
    nextTool.mount(stageEl);
  }

  if (updateHash && window.location.hash !== `#${targetId}`) {
    window.history.replaceState(null, "", `#${targetId}`);
  }
}

navButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    activateTool(btn.dataset.tool);
    stageEl?.focus({ preventScroll: true });
  });
});

window.addEventListener("hashchange", () => {
  const hashId = window.location.hash.replace(/^#/, "");
  if (TOOL_REGISTRY[hashId]) {
    activateTool(hashId, { updateHash: false });
  }
});

/* ---------------- Theme Manager (Light / Dark) ---------------- */
const themeToggleBtn = document.getElementById("themeToggleBtn");
const themeMeta = document.querySelector('meta[name="theme-color"]');

function applyTheme(theme) {
  const resolved = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", resolved);
  localStorage.setItem("safefolio-theme", resolved);
  if (themeMeta) {
    themeMeta.setAttribute("content", resolved === "dark" ? "#0C1015" : "#F4F6F3");
  }
  themeToggleBtn?.setAttribute("aria-pressed", String(resolved === "dark"));
}

const savedTheme = localStorage.getItem("safefolio-theme");
const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
applyTheme(savedTheme || (prefersDark ? "dark" : "light"));

themeToggleBtn?.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
});

/* ---------------- Language Switcher (EN / ID) ---------------- */
document.querySelectorAll(".seg-btn[data-lang]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setLang(btn.dataset.lang);
  });
});

onLangChange(() => {
  const active = toolInstances.get(activeToolId);
  active?.rerender?.();
});

applyStaticI18n();

/* ---------------- Global Clipboard Paste (Ctrl+V) ---------------- */
window.addEventListener("paste", (e) => {
  const items = Array.from(e.clipboardData?.items || []);
  const imageFiles = items
    .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
    .map((item, idx) => {
      const file = item.getAsFile();
      if (!file) return null;
      const ext = file.type === "image/jpeg" ? "jpg" : file.type === "image/webp" ? "webp" : "png";
      return new File([file], file.name && file.name !== "image.png" ? file.name : `clipboard-${Date.now()}-${idx + 1}.${ext}`, {
        type: file.type,
      });
    })
    .filter(Boolean);

  if (!imageFiles.length) return;

  e.preventDefault();
  const active = getToolInstance(activeToolId);

  if (active?.acceptsImages && typeof active.handleFiles === "function") {
    active.handleFiles(imageFiles);
    showToast(t("toast.pastedImage"));
  } else {
    activateTool("compress");
    const compressTool = getToolInstance("compress");
    compressTool?.handleFiles?.(imageFiles);
    showToast(t("toast.switchedCompress"));
  }
});

/* ---------------- Service Worker & PWA Install ---------------- */
const installBtn = document.getElementById("installPwaBtn");
let deferredInstallPrompt = null;
let swState = "unsupported";

if ("serviceWorker" in navigator && (window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
  swState = "pending";
  navigator.serviceWorker
    .register("./sw.js")
    .then(() => {
      swState = "ready";
    })
    .catch(() => {
      swState = "unsupported";
    });
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (installBtn) installBtn.hidden = false;
});

installBtn?.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installBtn.hidden = true;
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  if (installBtn) installBtn.hidden = true;
});

/* ---------------- Privacy Audit Modal ---------------- */
const privacyBtn = document.getElementById("privacyAuditBtn");
const privacyDialog = document.getElementById("privacyDialog");
const closePrivacyBtn = document.getElementById("closePrivacyDialog");
const okPrivacyBtn = document.getElementById("okPrivacyDialog");
const auditExternalEl = document.getElementById("auditExternalCount");
const auditSwEl = document.getElementById("auditSwStatus");

function runResourceAudit() {
  if (auditExternalEl && window.performance?.getEntriesByType) {
    const currentOrigin = window.location.origin;
    const resources = window.performance.getEntriesByType("resource");
    const external = resources.filter((entry) => {
      try {
        const url = new URL(entry.name);
        return url.origin !== currentOrigin && url.protocol !== "blob:" && url.protocol !== "data:";
      } catch {
        return false;
      }
    });

    if (external.length === 0) {
      auditExternalEl.textContent = "0 external requests";
      auditExternalEl.className = "mono-metric text-emerald";
    } else {
      auditExternalEl.textContent = `${external.length} external detected`;
      auditExternalEl.className = "mono-metric text-amber";
    }
  }

  if (auditSwEl) {
    if (swState === "ready") {
      auditSwEl.textContent = t("privacy.swReady");
      auditSwEl.className = "mono-metric text-emerald";
    } else if (swState === "pending") {
      auditSwEl.textContent = t("privacy.swPending");
      auditSwEl.className = "mono-metric";
    } else {
      auditSwEl.textContent = t("privacy.swUnsupported");
      auditSwEl.className = "mono-metric";
    }
  }
}

privacyBtn?.addEventListener("click", () => {
  runResourceAudit();
  privacyDialog?.showModal();
});

closePrivacyBtn?.addEventListener("click", () => privacyDialog?.close());
okPrivacyBtn?.addEventListener("click", () => privacyDialog?.close());
privacyDialog?.addEventListener("click", (e) => {
  if (e.target === privacyDialog) privacyDialog.close();
});

// Keep Local History sidebar badge in sync whenever any file is downloaded
async function syncHistoryBadge() {
  const count = await getHistoryCount();
  updateRailCount("history", count);
  if (activeToolId === "history") {
    toolInstances.get("history")?.refresh?.();
  }
}

window.addEventListener("safefolio:history-changed", syncHistoryBadge);
syncHistoryBadge();

// Boot initial tool from URL hash or default to Compress & Convert
const initialHash = window.location.hash.replace(/^#/, "");
activateTool(TOOL_REGISTRY[initialHash] ? initialHash : "compress", { updateHash: false });
