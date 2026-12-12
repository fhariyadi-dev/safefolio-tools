/**
 * Client-side Blob download, ZIP packaging, image loading, and automatic local history recording.
 */

import { saveHistoryEntry } from "./historyDb.js";

function inferToolId() {
  return window.location.hash.replace(/^#/, "") || "compress";
}

export function downloadBlob(blob, filename, { saveToHistory = true, toolId } = {}) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  if (saveToHistory) {
    saveHistoryEntry({
      name: filename,
      blob,
      toolId: toolId || inferToolId(),
    });
  }
}

export async function downloadZip(entries, zipFilename, options = {}) {
  if (!window.JSZip) {
    throw new Error("JSZip library is not loaded.");
  }
  const zip = new window.JSZip();
  const usedNames = new Set();

  for (const entry of entries) {
    let name = entry.name;
    if (usedNames.has(name)) {
      const dot = name.lastIndexOf(".");
      const stem = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : "";
      let counter = 2;
      while (usedNames.has(`${stem}-${counter}${ext}`)) {
        counter += 1;
      }
      name = `${stem}-${counter}${ext}`;
    }
    usedNames.add(name);
    zip.file(name, entry.blob);
  }

  const zipBlob = await zip.generateAsync({ type: "blob" });
  downloadBlob(zipBlob, zipFilename, options);
}

export function loadImageElement(fileOrBlob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fileOrBlob);
    const img = new Image();
    img.onload = () => {
      resolve({
        img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        url,
        revoke: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Unable to decode image: ${fileOrBlob.name || "file"}`));
    };
    img.src = url;
  });
}

export function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`Browser failed to encode ${mimeType}`));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}
