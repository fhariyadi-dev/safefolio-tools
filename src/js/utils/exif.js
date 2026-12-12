/**
 * Pure-JS binary metadata inspector & lossless scrubber for JPEG and PNG files.
 * Zero external dependencies — parses EXIF/TIFF/GPS IFDs and PNG ancillary chunks directly.
 */

import { loadImageElement, canvasToBlob } from "./download.js";

const IFD0_TAGS = {
  0x010f: "Camera make",
  0x0110: "Camera model",
  0x0112: "Orientation",
  0x0131: "Software",
  0x0132: "Modified date",
  0x013b: "Artist",
  0x8298: "Copyright",
};

const EXIF_SUB_TAGS = {
  0x829a: "Exposure time",
  0x829d: "Aperture (f-number)",
  0x8827: "ISO",
  0x9003: "Date taken",
  0x9004: "Digitized date",
  0x920a: "Focal length",
  0xa433: "Lens make",
  0xa434: "Lens model",
};

function readAscii(view, offset, length) {
  let out = "";
  const end = Math.min(view.byteLength, offset + length);
  for (let i = offset; i < end; i += 1) {
    const code = view.getUint8(i);
    if (code === 0) break;
    if (code >= 32 && code <= 126) out += String.fromCharCode(code);
  }
  return out.trim();
}

function readRational(view, offset, littleEndian) {
  if (offset + 8 > view.byteLength) return null;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  if (!den) return null;
  return num / den;
}

function readTagValue(view, tiffStart, entryOffset, littleEndian) {
  const type = view.getUint16(entryOffset + 2, littleEndian);
  const count = view.getUint32(entryOffset + 4, littleEndian);
  const typeSize = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }[type] || 1;
  const totalBytes = count * typeSize;
  const valueOffset =
    totalBytes <= 4
      ? entryOffset + 8
      : tiffStart + view.getUint32(entryOffset + 8, littleEndian);

  if (valueOffset < 0 || valueOffset >= view.byteLength) return null;

  if (type === 2) {
    return readAscii(view, valueOffset, count);
  }
  if (type === 3 && count === 1) {
    return view.getUint16(valueOffset, littleEndian);
  }
  if (type === 4 && count === 1) {
    return view.getUint32(valueOffset, littleEndian);
  }
  if (type === 5) {
    if (count === 1) return readRational(view, valueOffset, littleEndian);
    const list = [];
    for (let i = 0; i < Math.min(count, 6); i += 1) {
      const val = readRational(view, valueOffset + i * 8, littleEndian);
      if (val !== null) list.push(val);
    }
    return list;
  }
  return null;
}

function parseIfd(view, tiffStart, ifdRelOffset, littleEndian) {
  const ifdStart = tiffStart + ifdRelOffset;
  if (ifdStart + 2 > view.byteLength) return {};
  const entries = view.getUint16(ifdStart, littleEndian);
  const result = {};

  for (let i = 0; i < entries; i += 1) {
    const entryOffset = ifdStart + 2 + i * 12;
    if (entryOffset + 12 > view.byteLength) break;
    const tag = view.getUint16(entryOffset, littleEndian);
    const val = readTagValue(view, tiffStart, entryOffset, littleEndian);
    if (val !== null && val !== "") {
      result[tag] = val;
    }
  }
  return result;
}

function dmsToDecimal(dms, ref) {
  if (!Array.isArray(dms) || dms.length < 3) return null;
  let dec = dms[0] + dms[1] / 60 + dms[2] / 3600;
  if (ref === "S" || ref === "W") dec = -dec;
  return Number.isFinite(dec) ? dec : null;
}

function parseJpegExif(buffer) {
  const view = new DataView(buffer);
  const tags = [];
  let hasGps = false;
  let hasXmp = false;
  let hasComment = false;

  if (view.byteLength < 4 || view.getUint16(0, false) !== 0xffd8) {
    return { format: "unknown", tags, hasGps, hasMetadata: false };
  }

  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset, false);
    if (marker === 0xffda || marker === 0xffd9) break; // SOS or EOI
    if ((marker & 0xff00) !== 0xff00) break;

    const segLength = view.getUint16(offset + 2, false);
    if (segLength < 2 || offset + 2 + segLength > view.byteLength) break;

    // APP1: EXIF or XMP
    if (marker === 0xffe1 && segLength > 10) {
      const header = readAscii(view, offset + 4, 6);
      if (header === "Exif") {
        const tiffStart = offset + 10;
        const endianMark = view.getUint16(tiffStart, false);
        const littleEndian = endianMark === 0x4949;
        if (littleEndian || endianMark === 0x4d4d) {
          const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
          const ifd0 = parseIfd(view, tiffStart, firstIfdOffset, littleEndian);

          for (const [hexKey, label] of Object.entries(IFD0_TAGS)) {
            const val = ifd0[Number(hexKey)];
            if (val !== undefined) {
              tags.push({ key: label, value: String(val), sensitive: false });
            }
          }

          if (typeof ifd0[0x8769] === "number") {
            const exifSub = parseIfd(view, tiffStart, ifd0[0x8769], littleEndian);
            for (const [hexKey, label] of Object.entries(EXIF_SUB_TAGS)) {
              const val = exifSub[Number(hexKey)];
              if (val !== undefined) {
                let display = String(val);
                if (Number(hexKey) === 0x829a && typeof val === "number" && val > 0 && val < 1) {
                  display = `1/${Math.round(1 / val)} s`;
                } else if (Number(hexKey) === 0x829d && typeof val === "number") {
                  display = `f/${val.toFixed(1)}`;
                } else if (Number(hexKey) === 0x920a && typeof val === "number") {
                  display = `${val.toFixed(1)} mm`;
                }
                tags.push({ key: label, value: display, sensitive: false });
              }
            }
          }

          if (typeof ifd0[0x8825] === "number") {
            const gps = parseIfd(view, tiffStart, ifd0[0x8825], littleEndian);
            const lat = dmsToDecimal(gps[0x0002], gps[0x0001]);
            const lon = dmsToDecimal(gps[0x0004], gps[0x0003]);
            if (lat !== null && lon !== null) {
              hasGps = true;
              tags.unshift({
                key: "GPS coordinates",
                value: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
                sensitive: true,
              });
            }
            if (typeof gps[0x0006] === "number") {
              hasGps = true;
              tags.push({
                key: "GPS altitude",
                value: `${gps[0x0006].toFixed(1)} m`,
                sensitive: true,
              });
            }
          }
        }
      } else {
        const xmpProbe = readAscii(view, offset + 4, 29);
        if (xmpProbe.includes("http://ns.adobe.com/xap")) {
          hasXmp = true;
          tags.push({ key: "XMP packet", value: `Embedded (${segLength} B)`, sensitive: false });
        }
      }
    } else if (marker === 0xfffe) {
      hasComment = true;
      const text = readAscii(view, offset + 4, Math.min(segLength - 2, 120));
      tags.push({ key: "JPEG comment", value: text || `${segLength} B`, sensitive: false });
    } else if (marker === 0xffed) {
      tags.push({ key: "IPTC / Photoshop data", value: `Embedded (${segLength} B)`, sensitive: false });
    }

    offset += 2 + segLength;
  }

  return {
    format: "jpeg",
    tags,
    hasGps,
    hasMetadata: tags.length > 0 || hasXmp || hasComment,
  };
}

function parsePngMetadata(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const tags = [];

  // Check PNG signature
  if (
    view.byteLength < 8 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return { format: "unknown", tags, hasGps: false, hasMetadata: false };
  }

  const decoder = new TextDecoder("latin1");
  let offset = 8;

  while (offset + 12 <= view.byteLength) {
    const length = view.getUint32(offset, false);
    const type = decoder.decode(bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > view.byteLength) break;

    if (type === "tEXt" || type === "iTXt") {
      const chunkBytes = bytes.subarray(dataStart, Math.min(dataEnd, dataStart + 300));
      const nullIdx = chunkBytes.indexOf(0);
      if (nullIdx > 0) {
        const key = decoder.decode(chunkBytes.subarray(0, nullIdx));
        const rawVal = decoder.decode(chunkBytes.subarray(nullIdx + 1)).replace(/\0/g, " ").trim();
        tags.push({
          key: `PNG ${key}`,
          value: rawVal.length > 90 ? `${rawVal.slice(0, 90)}…` : rawVal || "(present)",
          sensitive: /gps|location|author|user/i.test(key),
        });
      }
    } else if (type === "zTXt") {
      tags.push({ key: "PNG zTXt chunk", value: `Compressed text (${length} B)`, sensitive: false });
    } else if (type === "eXIf") {
      tags.push({ key: "PNG eXIf chunk", value: `Embedded EXIF (${length} B)`, sensitive: true });
    } else if (type === "tIME" && length === 7) {
      const year = view.getUint16(dataStart, false);
      const month = String(bytes[dataStart + 2]).padStart(2, "0");
      const day = String(bytes[dataStart + 3]).padStart(2, "0");
      tags.push({ key: "PNG timestamp", value: `${year}-${month}-${day}`, sensitive: false });
    }

    offset = dataEnd + 4;
    if (type === "IEND") break;
  }

  return {
    format: "png",
    tags,
    hasGps: tags.some((t) => t.sensitive),
    hasMetadata: tags.length > 0,
  };
}

/**
 * Inspect metadata in JPEG, PNG, or other images.
 */
export async function inspectImageMetadata(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return parseJpegExif(buffer);
  }
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return parsePngMetadata(buffer);
  }
  return {
    format: "other",
    tags: [],
    hasGps: false,
    hasMetadata: false,
  };
}

/**
 * Losslessly strip EXIF, XMP, IPTC, and COM segments from a JPEG without re-encoding pixels.
 */
export function stripJpegMetadataLossless(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 4 || view.getUint16(0, false) !== 0xffd8) {
    return null;
  }

  const keptParts = [bytes.subarray(0, 2)]; // SOI
  let offset = 2;

  while (offset + 2 <= bytes.length) {
    const marker = view.getUint16(offset, false);
    if (marker === 0xffda) {
      // Start of Scan: copy everything remaining through EOI untouched
      keptParts.push(bytes.subarray(offset));
      break;
    }
    if (marker === 0xffd9) {
      keptParts.push(bytes.subarray(offset, offset + 2));
      break;
    }
    if ((marker & 0xff00) !== 0xff00) {
      return null;
    }

    const segLength = view.getUint16(offset + 2, false);
    const segEnd = offset + 2 + segLength;
    if (segLength < 2 || segEnd > bytes.length) return null;

    // Strip APP1 (EXIF/XMP), APP12-APP15 (IPTC/Adobe), and COM (0xFFFE)
    const shouldStrip =
      marker === 0xffe1 ||
      marker === 0xffed ||
      marker === 0xffee ||
      marker === 0xffef ||
      marker === 0xfffe;

    if (!shouldStrip) {
      keptParts.push(bytes.subarray(offset, segEnd));
    }

    offset = segEnd;
  }

  return new Blob(keptParts, { type: "image/jpeg" });
}

/**
 * Losslessly strip ancillary metadata chunks (tEXt, zTXt, iTXt, eXIf, tIME) from PNG.
 */
export function stripPngMetadataLossless(buffer) {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50) {
    return null;
  }

  const decoder = new TextDecoder("latin1");
  const strippedTypes = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);
  const keptParts = [bytes.subarray(0, 8)]; // PNG signature
  let offset = 8;

  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset, false);
    const type = decoder.decode(bytes.subarray(offset + 4, offset + 8));
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > bytes.length) return null;

    if (!strippedTypes.has(type)) {
      keptParts.push(bytes.subarray(offset, chunkEnd));
    }
    offset = chunkEnd;
    if (type === "IEND") break;
  }

  return new Blob(keptParts, { type: "image/png" });
}

/**
 * Scrub metadata from any supported image (lossless for JPEG & PNG, clean canvas re-encode fallback).
 */
export async function scrubImageMetadata(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    const lossless = stripJpegMetadataLossless(buffer);
    if (lossless) return { blob: lossless, mode: "Lossless binary scrub" };
  }

  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    const lossless = stripPngMetadataLossless(buffer);
    if (lossless) return { blob: lossless, mode: "Lossless chunk scrub" };
  }

  // Fallback: redraw on Canvas (strips all EXIF/XMP/IPTC metadata cleanly)
  const loaded = await loadImageElement(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = loaded.width;
    canvas.height = loaded.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(loaded.img, 0, 0);
    const mime = file.type === "image/webp" ? "image/webp" : "image/png";
    const blob = await canvasToBlob(canvas, mime, 0.94);
    return { blob, mode: "Clean canvas re-encode" };
  } finally {
    loaded.revoke();
  }
}
