import { describe, expect, it } from "vitest";
import { FileCategory } from "@prisma/client";
import {
  extractExtension,
  isPreviewableImage,
  sanitizeFilename,
  validateFileUpload,
} from "../utils/fileValidation.js";
import { generateSecureToken, hashToken, safeCompare } from "../utils/crypto.js";
import { hasRequiredLevel } from "../services/permissionService.js";

describe("Security: Filename Sanitization & File Upload Validation", () => {
  it("strips path traversal and control characters", () => {
    expect(sanitizeFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFilename("C:\\Windows\\System32\\notes.txt")).toBe("notes.txt");
    expect(sanitizeFilename("report\x00.pdf")).toBe("report.pdf");
    expect(sanitizeFilename("my<bad>:file?.png")).toBe("my_bad__file_.png");
  });

  it("rejects empty or dot-only filenames", () => {
    expect(() => sanitizeFilename("..")).toThrow();
    expect(() => sanitizeFilename("   ")).toThrow();
  });

  it("blocks dangerous executable extensions", () => {
    expect(() => validateFileUpload("malware.exe", "application/octet-stream", 1024, 10_000_000)).toThrow(
      /blocked/i
    );
    expect(() => validateFileUpload("script.ps1", "text/plain", 512, 10_000_000)).toThrow(
      /blocked/i
    );
    expect(() => validateFileUpload("payload.sh", "text/plain", 512, 10_000_000)).toThrow(
      /blocked/i
    );
  });

  it("rejects MIME type spoofing", () => {
    expect(() => validateFileUpload("photo.png", "application/pdf", 1024, 10_000_000)).toThrow(
      /does not match extension/i
    );
  });

  it("accepts valid documents, images, video, audio, and archives", () => {
    const pdf = validateFileUpload("Q4 Report.pdf", "application/pdf", 50000, 10_000_000);
    expect(pdf.category).toBe(FileCategory.DOCUMENT);
    expect(pdf.extension).toBe("pdf");

    const img = validateFileUpload("vacation.webp", "image/webp", 250000, 10_000_000);
    expect(img.category).toBe(FileCategory.IMAGE);
    expect(isPreviewableImage(img.normalizedMime)).toBe(true);

    const vid = validateFileUpload("clip.mp4", "video/mp4", 5_000_000, 10_000_000);
    expect(vid.category).toBe(FileCategory.VIDEO);
  });

  it("enforces file size limits", () => {
    expect(() => validateFileUpload("huge.zip", "application/zip", 20_000_000, 10_000_000)).toThrow(
      /exceeds maximum/i
    );
    expect(() => validateFileUpload("empty.txt", "text/plain", 0, 10_000_000)).toThrow();
  });

  it("extracts extensions accurately", () => {
    expect(extractExtension("archive.tar.gz")).toBe("gz");
    expect(extractExtension("noext")).toBe("");
  });
});

describe("Security: Crypto & Token Hashing", () => {
  it("generates unique 64-char hex tokens and hashes deterministically", () => {
    const t1 = generateSecureToken(32);
    const t2 = generateSecureToken(32);
    expect(t1).toHaveLength(64);
    expect(t1).not.toBe(t2);
    expect(hashToken(t1)).toBe(hashToken(t1));
    expect(safeCompare(t1, t1)).toBe(true);
    expect(safeCompare(t1, t2)).toBe(false);
  });
});

describe("Security: RBAC Access Level Hierarchy", () => {
  it("enforces OWNER >= EDITOR >= VIEWER", () => {
    expect(hasRequiredLevel("OWNER", "OWNER")).toBe(true);
    expect(hasRequiredLevel("OWNER", "EDITOR")).toBe(true);
    expect(hasRequiredLevel("OWNER", "VIEWER")).toBe(true);

    expect(hasRequiredLevel("EDITOR", "OWNER")).toBe(false);
    expect(hasRequiredLevel("EDITOR", "EDITOR")).toBe(true);
    expect(hasRequiredLevel("EDITOR", "VIEWER")).toBe(true);

    expect(hasRequiredLevel("VIEWER", "OWNER")).toBe(false);
    expect(hasRequiredLevel("VIEWER", "EDITOR")).toBe(false);
    expect(hasRequiredLevel("VIEWER", "VIEWER")).toBe(true);

    expect(hasRequiredLevel(null, "VIEWER")).toBe(false);
  });
});
