/**
 * Bilingual i18n helper (English & Bahasa Indonesia) for SafeFolio.
 */

const DICT = {
  en: {
    "brand.tagline": "Private Image & PDF Workbench",
    "topbar.install": "Install app",
    "topbar.localOnly": "Local only",
    "topbar.zeroUploaded": "0 B uploaded",
    "nav.imageStudio": "Image Studio",
    "nav.pdfStudio": "PDF Studio",
    "nav.compress.title": "Compress & Convert",
    "nav.compress.sub": "WebP, JPEG, compare slider",
    "nav.redact.title": "Redact & Crop",
    "nav.redact.sub": "Blur sensitive info, ratios",
    "nav.exif.title": "EXIF & GPS Scrubber",
    "nav.exif.sub": "Inspect & strip losslessly",
    "nav.watermark.title": "Batch Watermark",
    "nav.watermark.sub": "Corner stamp or full tile",
    "nav.pdfCompress.title": "Compress PDF",
    "nav.pdfCompress.sub": "Shrink file size for uploads",
    "nav.pdfMerge.title": "Merge & Reorder",
    "nav.pdfMerge.sub": "Drag order & combine PDFs",
    "nav.pdfSplit.title": "Split & Rotate",
    "nav.pdfSplit.sub": "Pick pages, rotate, extract",
    "nav.pdfStamp.title": "Watermark & Numbers",
    "nav.pdfStamp.sub": "Stamp text & page numbers",
    "nav.pdfMeta.title": "PDF Metadata",
    "nav.pdfMeta.sub": "Inspect & scrub document info",
    "nav.imgToPdf.title": "Images to PDF",
    "nav.imgToPdf.sub": "A4, Letter, drag reorder",
    "nav.pdfToImg.title": "PDF to Images",
    "nav.pdfToImg.sub": "Render pages to PNG/JPEG",
    "rail.pasteHint": "Paste image anywhere",
    "rail.offlineNote": "Every engine is vendored locally. Turn off Wi-Fi and SafeFolio still works.",
    "privacy.title": "Local-only verification",
    "privacy.lead": "Your files never leave this device. Verify live in your browser DevTools Network tab.",
    "privacy.csp": "Network policy",
    "privacy.external": "External requests",
    "privacy.offline": "Offline cache (PWA)",
    "privacy.engines": "Vendored engines",
    "privacy.uploaded": "Session data uploaded",
    "privacy.swReady": "Active (offline ready)",
    "privacy.swPending": "Registering…",
    "privacy.swUnsupported": "Not available on this origin",
    "common.close": "Close",
    "common.clearQueue": "Clear queue",
    "common.clearList": "Clear list",
    "common.closeFile": "Close file",
    "common.download": "Download",
    "common.compare": "Compare",
    "common.chooseImages": "Choose images",
    "common.choosePdfs": "Choose PDFs",
    "common.choosePdf": "Choose PDF",
    "common.pasteCue": "or press Ctrl+V to paste a screenshot",
    "toast.pastedImage": "Pasted image from clipboard",
    "toast.switchedCompress": "Switched to Compress & Convert for pasted image",
  },
  id: {
    "brand.tagline": "Alat Olah Gambar & PDF Privat",
    "topbar.install": "Instal aplikasi",
    "topbar.localOnly": "Lokal saja",
    "topbar.zeroUploaded": "0 B diunggah",
    "nav.imageStudio": "Studio Gambar",
    "nav.pdfStudio": "Studio PDF",
    "nav.compress.title": "Kompres & Konversi",
    "nav.compress.sub": "WebP, JPEG, slider banding",
    "nav.redact.title": "Sensor & Crop",
    "nav.redact.sub": "Blur data sensitif & rasio",
    "nav.exif.title": "Hapus EXIF & GPS",
    "nav.exif.sub": "Cek & bersihkan lossless",
    "nav.watermark.title": "Watermark Massal",
    "nav.watermark.sub": "Stempel sudut atau pola penuh",
    "nav.pdfCompress.title": "Kompres PDF",
    "nav.pdfCompress.sub": "Kecilkan ukuran untuk upload",
    "nav.pdfMerge.title": "Gabung & Urutkan",
    "nav.pdfMerge.sub": "Seret urutan & gabung PDF",
    "nav.pdfSplit.title": "Pisah & Putar",
    "nav.pdfSplit.sub": "Pilih halaman, putar, ekstrak",
    "nav.pdfStamp.title": "Watermark & Nomor",
    "nav.pdfStamp.sub": "Stempel teks & nomor halaman",
    "nav.pdfMeta.title": "Metadata PDF",
    "nav.pdfMeta.sub": "Cek & hapus info dokumen",
    "nav.imgToPdf.title": "Gambar ke PDF",
    "nav.imgToPdf.sub": "A4, Letter, seret urutan",
    "nav.pdfToImg.title": "PDF ke Gambar",
    "nav.pdfToImg.sub": "Render halaman ke PNG/JPEG",
    "rail.pasteHint": "Tempel gambar",
    "rail.offlineNote": "Semua engine tersimpan lokal. Matikan Wi-Fi pun SafeFolio tetap berjalan.",
    "privacy.title": "Verifikasi pemrosesan lokal",
    "privacy.lead": "File kamu tidak pernah keluar dari perangkat ini. Cek langsung di tab Network DevTools.",
    "privacy.csp": "Kebijakan jaringan",
    "privacy.external": "Request eksternal",
    "privacy.offline": "Cache offline (PWA)",
    "privacy.engines": "Engine lokal",
    "privacy.uploaded": "Data diunggah sesi ini",
    "privacy.swReady": "Aktif (siap offline)",
    "privacy.swPending": "Mendaftarkan…",
    "privacy.swUnsupported": "Tidak tersedia di origin ini",
    "common.close": "Tutup",
    "common.clearQueue": "Bersihkan antrean",
    "common.clearList": "Bersihkan daftar",
    "common.closeFile": "Tutup file",
    "common.download": "Unduh",
    "common.compare": "Bandingkan",
    "common.chooseImages": "Pilih gambar",
    "common.choosePdfs": "Pilih PDF",
    "common.choosePdf": "Pilih PDF",
    "common.pasteCue": "atau tekan Ctrl+V untuk tempel screenshot",
    "toast.pastedImage": "Gambar berhasil ditempel dari clipboard",
    "toast.switchedCompress": "Dialihkan ke Kompres & Konversi untuk gambar yang ditempel",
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

/**
 * Pick localized text inline inside tool templates: L("English", "Bahasa Indonesia")
 */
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
