/**
 * Formatting, filename, and safe text helpers.
 */

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, exponent);
  const digits = exponent === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[exponent]}`;
}

export function formatSavings(originalBytes, outputBytes) {
  if (!originalBytes || !Number.isFinite(outputBytes)) {
    return { percent: 0, label: "0%", isSmaller: true, ratioWidth: 100 };
  }
  const delta = originalBytes - outputBytes;
  const pct = (delta / originalBytes) * 100;
  const isSmaller = delta >= 0;
  const absPct = Math.abs(pct).toFixed(pct >= 10 || pct <= -10 ? 0 : 1);
  const ratioWidth = Math.max(4, Math.min(100, Math.round((outputBytes / originalBytes) * 100)));
  return {
    delta,
    percent: pct,
    isSmaller,
    label: isSmaller ? `-${absPct}%` : `+${absPct}%`,
    ratioWidth,
  };
}

export function stripExtension(filename) {
  const idx = filename.lastIndexOf(".");
  return idx > 0 ? filename.slice(0, idx) : filename;
}

export function replaceExtension(filename, newExt) {
  const cleanExt = newExt.startsWith(".") ? newExt.slice(1) : newExt;
  return `${stripExtension(filename)}.${cleanExt}`;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Parse a human page-range expression like "1-3, 5, 8-10" into sorted unique 1-based page numbers.
 */
export function parsePageRanges(input, maxPages) {
  const trimmed = (input || "").trim();
  if (!trimmed) {
    return { pages: [], error: "Enter at least one page number or range." };
  }
  const tokens = trimmed.split(",").map((t) => t.trim()).filter(Boolean);
  const selected = new Set();

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const page = Number.parseInt(token, 10);
      if (page < 1 || page > maxPages) {
        return { pages: [], error: `Page ${page} is out of range (1–${maxPages}).` };
      }
      selected.add(page);
    } else if (/^\d+\s*-\s*\d+$/.test(token)) {
      const [startStr, endStr] = token.split("-").map((s) => s.trim());
      const start = Number.parseInt(startStr, 10);
      const end = Number.parseInt(endStr, 10);
      if (start < 1 || end < 1 || start > maxPages || end > maxPages) {
        return { pages: [], error: `Range ${token} is out of range (1–${maxPages}).` };
      }
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let p = lo; p <= hi; p += 1) {
        selected.add(p);
      }
    } else {
      return { pages: [], error: `Invalid page syntax: "${token}". Use formats like 1-3, 5.` };
    }
  }

  return {
    pages: Array.from(selected).sort((a, b) => a - b),
    error: null,
  };
}
