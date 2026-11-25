/** File types research uploads may have, decided from the content's first bytes. */
export const UPLOAD_TYPES = {
  pdf: { contentType: "application/pdf", maxBytes: 25 * 1024 * 1024, kind: "pdf" },
  jpeg: { contentType: "image/jpeg", maxBytes: 10 * 1024 * 1024, kind: "image" },
  png: { contentType: "image/png", maxBytes: 10 * 1024 * 1024, kind: "image" },
  webp: { contentType: "image/webp", maxBytes: 10 * 1024 * 1024, kind: "image" },
  gif: { contentType: "image/gif", maxBytes: 10 * 1024 * 1024, kind: "image" },
} as const;

export type UploadType = keyof typeof UPLOAD_TYPES;
export const MAX_UPLOAD_BYTES = UPLOAD_TYPES.pdf.maxBytes;
export const UPLOAD_TYPES_HINT = "PDF (up to 25 MB), JPEG, PNG, WebP or GIF (up to 10 MB)";

const starts = (b: Uint8Array, sig: number[], at = 0) =>
  b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/**
 * The type of a file from its first bytes, or null when it is none of the allowed types.
 * The browser's claim and the file name are never consulted. SVG, HTML and anything
 * text-based are refused because they don't start with these signatures.
 */
export function sniff(bytes: Uint8Array): UploadType | null {
  if (starts(bytes, ascii("%PDF-"))) return "pdf";
  if (starts(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (starts(bytes, ascii("RIFF")) && starts(bytes, ascii("WEBP"), 8)) return "webp";
  if (starts(bytes, ascii("GIF87a")) || starts(bytes, ascii("GIF89a"))) return "gif";
  return null;
}

/** A file name safe to store and show: no paths, no control characters, at most 200 characters. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 200);
  return cleaned || "file";
}

/** A title from a file name: the name without its extension. */
export function titleFromFileName(name: string): string {
  return cleanFileName(name).replace(/\.[A-Za-z0-9]{1,5}$/, "") || "Untitled";
}

/** Content-Disposition with an ASCII fallback and the UTF-8 name (RFC 6266). */
export function contentDisposition(name: string, mode: "inline" | "attachment"): string {
  const clean = cleanFileName(name);
  const fallback =
    clean
      .normalize("NFD")
      .replace(/[^\x20-\x7e]/g, "")
      .replace(/["\;]/g, "_") || "file";
  return `${mode}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(clean)}`;
}
