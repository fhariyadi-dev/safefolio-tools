/**
 * Shared DOM helpers: toasts, dropzones, drag-and-drop row reordering, and Before/After compare modal.
 */

let idCounter = 0;

export function uid(prefix = "item") {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export const UPLOAD_ICON_SVG = `
  <div class="dropzone-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 16V6m0 0l-4 4m4-4l4 4"/>
      <path d="M4 16.5v1.5A2 2 0 0 0 6 20h12a2 2 0 0 0 2-2v-1.5"/>
    </svg>
  </div>
`;

export const DRAG_HANDLE_SVG = `
  <span class="drag-handle" aria-hidden="true" title="Drag to reorder">
    <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
      <circle cx="5.5" cy="4" r="1.2"/><circle cx="10.5" cy="4" r="1.2"/>
      <circle cx="5.5" cy="8" r="1.2"/><circle cx="10.5" cy="8" r="1.2"/>
      <circle cx="5.5" cy="12" r="1.2"/><circle cx="10.5" cy="12" r="1.2"/>
    </svg>
  </span>
`;

export function showToast(message, variant = "info") {
  const stack = document.getElementById("toastStack");
  if (!stack) return;

  const toast = document.createElement("div");
  toast.className = `toast${variant === "error" ? " is-error" : ""}`;
  toast.textContent = message;
  stack.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transition = "opacity 160ms ease";
    setTimeout(() => toast.remove(), 180);
  }, 3200);
}

export function bindDropzone(zoneEl, inputEl, onFiles) {
  if (!zoneEl || !inputEl) return;

  const stop = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  ["dragenter", "dragover"].forEach((evt) => {
    zoneEl.addEventListener(evt, (e) => {
      stop(e);
      zoneEl.classList.add("is-dragover");
    });
  });

  ["dragleave", "dragend"].forEach((evt) => {
    zoneEl.addEventListener(evt, (e) => {
      stop(e);
      zoneEl.classList.remove("is-dragover");
    });
  });

  zoneEl.addEventListener("drop", (e) => {
    stop(e);
    zoneEl.classList.remove("is-dragover");
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length) onFiles(files);
  });

  inputEl.addEventListener("change", () => {
    const files = Array.from(inputEl.files || []);
    if (files.length) onFiles(files);
    inputEl.value = "";
  });
}

/**
 * Enable HTML5 drag-and-drop row reordering inside a .file-list container.
 * Rows must carry `draggable="true"` and `data-drag-index="<idx>"`.
 */
export function bindDragReorder(listEl, onReorder) {
  if (!listEl) return;
  let draggedIdx = null;

  const clearIndicators = () => {
    listEl.querySelectorAll(".file-row").forEach((row) => {
      row.classList.remove("is-dragging", "is-drop-before", "is-drop-after");
    });
  };

  listEl.querySelectorAll(".file-row[data-drag-index]").forEach((row) => {
    const idx = Number(row.dataset.dragIndex);

    row.addEventListener("dragstart", (e) => {
      // Do not hijack drag if starting from a button or input
      if (e.target.closest("button, input, select")) {
        e.preventDefault();
        return;
      }
      draggedIdx = idx;
      row.classList.add("is-dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(idx));
    });

    row.addEventListener("dragover", (e) => {
      if (draggedIdx === null || draggedIdx === idx) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const rect = row.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      clearIndicators();
      row.classList.add(after ? "is-drop-after" : "is-drop-before");
    });

    row.addEventListener("dragleave", () => {
      row.classList.remove("is-drop-before", "is-drop-after");
    });

    row.addEventListener("drop", (e) => {
      e.preventDefault();
      if (draggedIdx === null || draggedIdx === idx) {
        clearIndicators();
        return;
      }
      const rect = row.getBoundingClientRect();
      const after = e.clientY > rect.top + rect.height / 2;
      let targetIdx = after ? idx + 1 : idx;
      if (draggedIdx < targetIdx) targetIdx -= 1;
      const from = draggedIdx;
      draggedIdx = null;
      clearIndicators();
      if (from !== targetIdx) {
        onReorder(from, targetIdx);
      }
    });

    row.addEventListener("dragend", () => {
      draggedIdx = null;
      clearIndicators();
    });
  });
}

let activeCompareCleanup = null;

/**
 * Open the interactive Before/After image comparison slider modal.
 */
export function openCompareModal({ title, metaLine, beforeUrl, afterUrl, beforeLabel, afterLabel }) {
  const dialog = document.getElementById("compareDialog");
  if (!dialog) return;

  if (activeCompareCleanup) {
    activeCompareCleanup();
    activeCompareCleanup = null;
  }

  const titleEl = document.getElementById("compareDialogTitle");
  const metaEl = document.getElementById("compareMetaLine");
  const beforeImg = document.getElementById("compareBeforeImg");
  const afterImg = document.getElementById("compareAfterImg");
  const beforeClip = document.getElementById("compareBeforeClip");
  const divider = document.getElementById("compareDivider");
  const beforeTag = document.getElementById("compareBeforeLabel");
  const afterTag = document.getElementById("compareAfterLabel");
  const range = document.getElementById("compareRange");
  const closeBtn = document.getElementById("closeCompareDialog");

  titleEl.textContent = title;
  metaEl.textContent = metaLine;
  beforeImg.src = beforeUrl;
  afterImg.src = afterUrl;
  beforeTag.textContent = beforeLabel;
  afterTag.textContent = afterLabel;
  range.value = "50";

  const applySplit = (pct) => {
    const clamped = Math.max(0, Math.min(100, Number(pct)));
    beforeClip.style.clipPath = `inset(0 ${100 - clamped}% 0 0)`;
    divider.style.left = `${clamped}%`;
  };
  applySplit(50);

  const onInput = () => applySplit(range.value);
  const onClose = () => dialog.close();
  const onBackdrop = (e) => {
    if (e.target === dialog) dialog.close();
  };

  range.addEventListener("input", onInput);
  closeBtn.addEventListener("click", onClose);
  dialog.addEventListener("click", onBackdrop);

  activeCompareCleanup = () => {
    range.removeEventListener("input", onInput);
    closeBtn.removeEventListener("click", onClose);
    dialog.removeEventListener("click", onBackdrop);
  };

  dialog.showModal();
}
