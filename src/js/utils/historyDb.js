/**
 * Local-only browser history stored strictly inside IndexedDB on the user's device.
 * Files never leave the browser and are capped automatically to prevent storage bloat.
 */

const DB_NAME = "safefolio_local_history";
const DB_VERSION = 1;
const STORE_NAME = "files";
const MAX_ENTRIES = 15;
const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB safety cap per saved file

function openDb() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB not available"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed opening local history DB"));
  });
}

function notifyChange() {
  window.dispatchEvent(new CustomEvent("safefolio:history-changed"));
}

export async function saveHistoryEntry({ name, blob, toolId = "general" }) {
  if (!blob || blob.size > MAX_FILE_BYTES) return false;
  try {
    const db = await openDb();
    const id = `hist-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const record = {
      id,
      name: name || "output",
      toolId,
      mimeType: blob.type || "application/octet-stream",
      size: blob.size,
      createdAt: Date.now(),
      blob,
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    // Keep only the latest MAX_ENTRIES items
    const all = await listHistoryEntries();
    if (all.length > MAX_ENTRIES) {
      const toRemove = all.slice(MAX_ENTRIES);
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        toRemove.forEach((item) => store.delete(item.id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }

    db.close();
    notifyChange();
    return true;
  } catch {
    return false;
  }
}

export async function listHistoryEntries() {
  try {
    const db = await openDb();
    const items = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function getHistoryCount() {
  try {
    const db = await openDb();
    const count = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return count;
  } catch {
    return 0;
  }
}

export async function deleteHistoryEntry(id) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notifyChange();
    return true;
  } catch {
    return false;
  }
}

export async function clearHistory() {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notifyChange();
    return true;
  } catch {
    return false;
  }
}
