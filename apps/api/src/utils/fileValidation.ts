import { FileCategory } from "@prisma/client";
import { BadRequestError } from "./errors.js";

const BLOCKED_EXTENSIONS = new Set([
  "exe", "bat", "cmd", "com", "msi", "scr", "pif", "vbs", "vbe",
  "js", "jse", "wsf", "wsh", "ps1", "psm1", "sh", "bash", "dll", "sys",
]);

export const ALLOWED_EXTENSION_MIME_MAP: Record<string, { category: FileCategory; mimes: string[] }> = {
  // Documents
  pdf: { category: FileCategory.DOCUMENT, mimes: ["application/pdf"] },
  doc: { category: FileCategory.DOCUMENT, mimes: ["application/msword"] },
  docx: {
    category: FileCategory.DOCUMENT,
    mimes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  },
  xls: { category: FileCategory.DOCUMENT, mimes: ["application/vnd.ms-excel"] },
  xlsx: {
    category: FileCategory.DOCUMENT,
    mimes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  },
  ppt: { category: FileCategory.DOCUMENT, mimes: ["application/vnd.ms-powerpoint"] },
  pptx: {
    category: FileCategory.DOCUMENT,
    mimes: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  },
  txt: { category: FileCategory.DOCUMENT, mimes: ["text/plain"] },
  csv: { category: FileCategory.DOCUMENT, mimes: ["text/csv", "text/plain", "application/csv"] },
  md: { category: FileCategory.DOCUMENT, mimes: ["text/markdown", "text/plain"] },
  json: { category: FileCategory.DOCUMENT, mimes: ["application/json", "text/plain"] },
  rtf: { category: FileCategory.DOCUMENT, mimes: ["application/rtf", "text/rtf"] },

  // Images
  jpg: { category: FileCategory.IMAGE, mimes: ["image/jpeg"] },
  jpeg: { category: FileCategory.IMAGE, mimes: ["image/jpeg"] },
  png: { category: FileCategory.IMAGE, mimes: ["image/png"] },
  webp: { category: FileCategory.IMAGE, mimes: ["image/webp"] },
  gif: { category: FileCategory.IMAGE, mimes: ["image/gif"] },
  avif: { category: FileCategory.IMAGE, mimes: ["image/avif"] },
  bmp: { category: FileCategory.IMAGE, mimes: ["image/bmp"] },
  ico: { category: FileCategory.IMAGE, mimes: ["image/x-icon", "image/vnd.microsoft.icon"] },

  // Video
  mp4: { category: FileCategory.VIDEO, mimes: ["video/mp4"] },
  webm: { category: FileCategory.VIDEO, mimes: ["video/webm"] },
  mov: { category: FileCategory.VIDEO, mimes: ["video/quicktime"] },
  mkv: { category: FileCategory.VIDEO, mimes: ["video/x-matroska"] },
  avi: { category: FileCategory.VIDEO, mimes: ["video/x-msvideo"] },
  m4v: { category: FileCategory.VIDEO, mimes: ["video/x-m4v", "video/mp4"] },

  // Audio
  mp3: { category: FileCategory.AUDIO, mimes: ["audio/mpeg", "audio/mp3"] },
  wav: { category: FileCategory.AUDIO, mimes: ["audio/wav", "audio/x-wav"] },
  ogg: { category: FileCategory.AUDIO, mimes: ["audio/ogg"] },
  flac: { category: FileCategory.AUDIO, mimes: ["audio/flac", "audio/x-flac"] },
  m4a: { category: FileCategory.AUDIO, mimes: ["audio/mp4", "audio/x-m4a"] },
  aac: { category: FileCategory.AUDIO, mimes: ["audio/aac"] },

  // Archives
  zip: {
    category: FileCategory.ARCHIVE,
    mimes: ["application/zip", "application/x-zip-compressed"],
  },
  rar: {
    category: FileCategory.ARCHIVE,
    mimes: ["application/vnd.rar", "application/x-rar-compressed", "application/octet-stream"],
  },
  "7z": { category: FileCategory.ARCHIVE, mimes: ["application/x-7z-compressed"] },
  tar: { category: FileCategory.ARCHIVE, mimes: ["application/x-tar"] },
  gz: { category: FileCategory.ARCHIVE, mimes: ["application/gzip", "application/x-gzip"] },
};

export function sanitizeFilename(rawName: string): string {
  // Remove null bytes, control chars, and path traversal sequences
  const stripped = rawName
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/^.*[\\/]/, "")
    .replace(/\.\.+/g, ".")
    .trim();

  if (!stripped || stripped === "." || stripped === "..") {
    throw new BadRequestError("Invalid file name");
  }

  // Replace unsafe filesystem/header characters while preserving readable names
  const safe = stripped.replace(/[<>:"/\\|?*]/g, "_").slice(0, 255);
  if (!safe) {
    throw new BadRequestError("Invalid file name");
  }
  return safe;
}

export function extractExtension(filename: string): string {
  const lastDot = filename.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === filename.length - 1) {
    return "";
  }
  return filename.slice(lastDot + 1).toLowerCase();
}

export function validateFileUpload(
  rawName: string,
  mimeType: string,
  sizeBytes: number,
  maxFileSizeBytes: number
): {
  sanitizedName: string;
  extension: string;
  normalizedMime: string;
  category: FileCategory;
} {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw new BadRequestError("File size must be greater than 0 bytes");
  }
  if (sizeBytes > maxFileSizeBytes) {
    throw new BadRequestError(`File exceeds maximum allowed size of ${maxFileSizeBytes} bytes`);
  }

  const sanitizedName = sanitizeFilename(rawName);
  const extension = extractExtension(sanitizedName);

  if (!extension) {
    throw new BadRequestError("File must have a valid extension");
  }
  if (BLOCKED_EXTENSIONS.has(extension)) {
    throw new BadRequestError(`File type .${extension} is blocked for security reasons`);
  }

  const rule = ALLOWED_EXTENSION_MIME_MAP[extension];
  if (!rule) {
    throw new BadRequestError(`File extension .${extension} is not in the approved allowlist`);
  }

  const normalizedMime = mimeType.split(";")[0].trim().toLowerCase();
  const isGenericBinary = normalizedMime === "application/octet-stream" || normalizedMime === "";
  if (!isGenericBinary && !rule.mimes.includes(normalizedMime)) {
    throw new BadRequestError(
      `MIME type ${normalizedMime} does not match extension .${extension}`
    );
  }

  return {
    sanitizedName,
    extension,
    normalizedMime: isGenericBinary ? rule.mimes[0] : normalizedMime,
    category: rule.category,
  };
}

export function isPreviewableImage(mimeType: string): boolean {
  return ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"].includes(
    mimeType.toLowerCase()
  );
}
