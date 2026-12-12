/**
 * Bilingual i18n helper (English & Bahasa Indonesia) for SafeFolio.
 */

const DICT = {
  en: {
    "brand.tagline": "Image & PDF tools",
    "topbar.install": "Install app",
    "topbar.localOnly": "Offline",
    "topbar.zeroUploaded": "0 B sent",
    "nav.imageStudio": "Images",
    "nav.pdfStudio": "PDF",
    "nav.saved": "Saved",
    "nav.compress.title": "Compress & Convert",
    "nav.compress.sub": "WebP, JPG, compare preview",
    "nav.redact.title": "Blur & Crop",
    "nav.redact.sub": "Hide private info & crop",
    "nav.exif.title": "Remove EXIF & GPS",
    "nav.exif.sub": "Check & clean photo info",
    "nav.watermark.title": "Watermark Images",
    "nav.watermark.sub": "Text stamp or repeat pattern",
    "nav.pdfCompress.title": "Compress PDF",
    "nav.pdfCompress.sub": "Reduce PDF file size",
    "nav.pdfMerge.title": "Merge PDF",
    "nav.pdfMerge.sub": "Reorder & combine files",
    "nav.pdfSplit.title": "Split & Rotate",
    "nav.pdfSplit.sub": "Pick pages, rotate, save",
    "nav.pdfStamp.title": "PDF Watermark",
    "nav.pdfStamp.sub": "Add text & page numbers",
    "nav.pdfMeta.title": "PDF Info & Clean",
    "nav.pdfMeta.sub": "View & remove metadata",
    "nav.imgToPdf.title": "Images to PDF",
    "nav.imgToPdf.sub": "A4, Letter, drag order",
    "nav.pdfToImg.title": "PDF to Images",
    "nav.pdfToImg.sub": "Save pages as PNG or JPG",
    "nav.history.title": "Local History",
    "nav.history.sub": "Recent files on this device",
    "rail.pasteHint": "Paste image",
    "rail.offlineNote": "Files stay on your device. Works even without internet.",
    "privacy.title": "Privacy check",
    "privacy.lead": "All files are processed inside your browser and never uploaded. You can verify this in DevTools Network.",
    "privacy.csp": "Network policy",
    "privacy.external": "External requests",
    "privacy.offline": "Offline cache",
    "privacy.engines": "Local libraries",
    "privacy.uploaded": "Data uploaded",
    "privacy.swReady": "Ready offline",
    "privacy.swPending": "Preparing...",
    "privacy.swUnsupported": "Unavailable here",
    "common.close": "Close",
    "common.clearQueue": "Clear",
    "common.clearList": "Clear",
    "common.closeFile": "Close file",
    "common.download": "Download",
    "common.compare": "Compare",
    "common.chooseImages": "Choose images",
    "common.choosePdfs": "Choose PDFs",
    "common.choosePdf": "Choose PDF",
    "toast.pastedImage": "Image pasted from clipboard",
    "toast.switchedCompress": "Switched to Compress for pasted image",
  },
  id: {
    "brand.tagline": "Alat gambar & PDF",
    "topbar.install": "Instal",
    "topbar.localOnly": "Offline",
    "topbar.zeroUploaded": "0 B terkirim",
    "nav.imageStudio": "Gambar",
    "nav.pdfStudio": "PDF",
    "nav.saved": "Tersimpan",
    "nav.compress.title": "Kompres & Konversi",
    "nav.compress.sub": "WebP, JPG, bandingkan hasil",
    "nav.redact.title": "Sensor & Crop",
    "nav.redact.sub": "Blur data sensitif & potong",
    "nav.exif.title": "Hapus EXIF & GPS",
    "nav.exif.sub": "Cek & bersihkan info foto",
    "nav.watermark.title": "Watermark Foto",
    "nav.watermark.sub": "Teks sudut atau pola penuh",
    "nav.pdfCompress.title": "Kompres PDF",
    "nav.pdfCompress.sub": "Kecilkan ukuran file PDF",
    "nav.pdfMerge.title": "Gabung PDF",
    "nav.pdfMerge.sub": "Atur urutan & satukan PDF",
    "nav.pdfSplit.title": "Pisah & Putar",
    "nav.pdfSplit.sub": "Pilih halaman, putar, ambil",
    "nav.pdfStamp.title": "Watermark PDF",
    "nav.pdfStamp.sub": "Tambah teks & nomor halaman",
    "nav.pdfMeta.title": "Info & Hapus Metadata",
    "nav.pdfMeta.sub": "Lihat & bersihkan info PDF",
    "nav.imgToPdf.title": "Gambar ke PDF",
    "nav.imgToPdf.sub": "A4, Letter, seret urutan",
    "nav.pdfToImg.title": "PDF ke Gambar",
    "nav.pdfToImg.sub": "Simpan halaman jadi PNG/JPG",
    "nav.history.title": "Riwayat Lokal",
    "nav.history.sub": "File terakhir di perangkat ini",
    "rail.pasteHint": "Tempel gambar",
    "rail.offlineNote": "File tetap di perangkatmu. Tetap jalan tanpa internet.",
    "privacy.title": "Cek privasi",
    "privacy.lead": "Semua file diproses langsung di browser dan tidak pernah diunggah ke server. Bisa dicek di tab Network browser.",
    "privacy.csp": "Aturan jaringan",
    "privacy.external": "Request ke luar",
    "privacy.offline": "Cache offline",
    "privacy.engines": "Library lokal",
    "privacy.uploaded": "Data terunggah",
    "privacy.swReady": "Siap offline",
    "privacy.swPending": "Menyiapkan...",
    "privacy.swUnsupported": "Tidak aktif di sini",
    "common.close": "Tutup",
    "common.clearQueue": "Bersihkan",
    "common.clearList": "Bersihkan",
    "common.closeFile": "Tutup file",
    "common.download": "Unduh",
    "common.compare": "Bandingkan",
    "common.chooseImages": "Pilih gambar",
    "common.choosePdfs": "Pilih PDF",
    "common.choosePdf": "Pilih PDF",
    "toast.pastedImage": "Gambar ditempel dari clipboard",
    "toast.switchedCompress": "Dialihkan ke Kompres untuk gambar yang ditempel",
  },
};

let currentLang = localStorage.getItem("safefolio-lang") === "id" ? "id" : "en";
const listeners = new Set();

export function getLang() {
  return currentLang;
}

export function isId() {
  return currentLang === "id";
}

export function L(enText, idText) {
  return currentLang === "id" ? idText : enText;
}

export function t(key) {
  return DICT[currentLang]?.[key] ?? DICT.en[key] ?? key;
}

export function setLang(lang) {
  const next = lang === "id" ? "id" : "en";
  if (next === currentLang) return;
  currentLang = next;
  localStorage.setItem("safefolio-lang", next);
  document.documentElement.lang = next;
  applyStaticI18n();
  listeners.forEach((fn) => fn(next));
}

export function onLangChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function applyStaticI18n() {
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key);
  });
  document.querySelectorAll(".seg-btn[data-lang]").forEach((btn) => {
    const active = btn.dataset.lang === currentLang;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}
