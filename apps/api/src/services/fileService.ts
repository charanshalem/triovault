import crypto from "node:crypto";
import sharp from "sharp";
import type { SharePermission } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { isR2Configured } from "../config/r2.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../utils/errors.js";
import {
  isPreviewableImage,
  sanitizeFilename,
  validateFileUpload,
} from "../utils/fileValidation.js";
import { logActivity } from "./activityService.js";
import { assertFileAccess, assertFolderAccess } from "./permissionService.js";
import {
  abortMultipartUpload,
  buildR2ObjectKey,
  buildThumbnailR2Key,
  completeMultipartUpload,
  createPresignedDownloadUrl,
  createPresignedPartUrl,
  createPresignedUploadUrl,
  deleteR2Object,
  getR2ObjectStream,
  headR2Object,
  initiateMultipartUpload,
  putR2ObjectBuffer,
} from "./r2Service.js";
import { incrementStorageUsage } from "./storageUsageService.js";

const MULTIPART_THRESHOLD_BYTES = 5 * 1024 * 1024; // 5 MiB
const PART_SIZE_BYTES = 5 * 1024 * 1024; // 5 MiB

export async function initiateUpload(params: {
  userId: string;
  folderId: string | null;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  ipAddress?: string;
}) {
  const validated = validateFileUpload(
    params.fileName,
    params.mimeType,
    params.sizeBytes,
    env.MAX_FILE_SIZE_BYTES
  );

  let targetOwnerId = params.userId;
  if (params.folderId) {
    const { folder } = await assertFolderAccess(params.userId, params.folderId, "EDITOR");
    if (folder.isTrashed) {
      throw new BadRequestError("Cannot upload into a trashed folder");
    }
    targetOwnerId = folder.ownerId;
  }

  // Check member storage quota
  const [owner, usage] = await Promise.all([
    prisma.user.findUnique({
      where: { id: targetOwnerId },
      select: { storageQuotaBytes: true },
    }),
    prisma.storageUsage.findUnique({
      where: { userId: targetOwnerId },
      select: { totalBytes: true },
    }),
  ]);

  const currentUsed = usage?.totalBytes ?? 0n;
  const quota = owner?.storageQuotaBytes ?? BigInt(env.DEFAULT_MEMBER_QUOTA_BYTES);
  if (currentUsed + BigInt(params.sizeBytes) > quota) {
    throw new BadRequestError("Storage quota exceeded");
  }

  const fileId = crypto.randomUUID();
  const r2Key = buildR2ObjectKey(targetOwnerId, fileId, validated.sanitizedName);
  const isMultipart = params.sizeBytes > MULTIPART_THRESHOLD_BYTES;
  const totalParts = isMultipart ? Math.ceil(params.sizeBytes / PART_SIZE_BYTES) : 1;
  const expiresAt = new Date(Date.now() + env.R2_PRESIGNED_UPLOAD_TTL_SECONDS * 1000);

  let r2UploadId: string | null = null;
  let uploadUrl: string | null = null;

  if (isR2Configured()) {
    if (isMultipart) {
      r2UploadId = await initiateMultipartUpload({
        key: r2Key,
        contentType: validated.normalizedMime,
      });
    } else {
      uploadUrl = await createPresignedUploadUrl({
        key: r2Key,
        contentType: validated.normalizedMime,
        contentLength: params.sizeBytes,
      });
    }
  }

  const session = await prisma.uploadSession.create({
    data: {
      id: fileId,
      userId: params.userId,
      folderId: params.folderId,
      fileName: validated.sanitizedName,
      mimeType: validated.normalizedMime,
      sizeBytes: BigInt(params.sizeBytes),
      r2Key,
      r2UploadId,
      status: "INITIATED",
      totalParts,
      expiresAt,
    },
  });

  return {
    uploadSessionId: session.id,
    r2Key,
    isMultipart,
    partSizeBytes: PART_SIZE_BYTES,
    totalParts,
    uploadUrl,
    r2Configured: isR2Configured(),
    expiresAt,
  };
}

export async function getMultipartUploadPartUrl(params: {
  userId: string;
  uploadSessionId: string;
  partNumber: number;
}) {
  const session = await prisma.uploadSession.findUnique({
    where: { id: params.uploadSessionId },
  });
  if (!session || session.userId !== params.userId) {
    throw new NotFoundError("Upload session not found");
  }
  if (!session.r2UploadId) {
    throw new BadRequestError("Upload session is not multipart");
  }
  if (params.partNumber < 1 || params.partNumber > session.totalParts) {
    throw new BadRequestError("Invalid part number");
  }

  const url = await createPresignedPartUrl({
    key: session.r2Key,
    uploadId: session.r2UploadId,
    partNumber: params.partNumber,
  });

  if (session.status === "INITIATED") {
    await prisma.uploadSession.update({
      where: { id: session.id },
      data: { status: "UPLOADING" },
    });
  }

  return { url, partNumber: params.partNumber };
}

export async function completeUpload(params: {
  userId: string;
  uploadSessionId: string;
  parts?: Array<{ ETag: string; PartNumber: number }>;
  checksumSha256?: string;
  ipAddress?: string;
}) {
  const session = await prisma.uploadSession.findUnique({
    where: { id: params.uploadSessionId },
  });
  if (!session || session.userId !== params.userId) {
    throw new NotFoundError("Upload session not found");
  }
  if (session.status === "COMPLETED") {
    const existingFile = await prisma.file.findUnique({ where: { id: session.id } });
    if (existingFile) return existingFile;
  }

  let ownerId = params.userId;
  if (session.folderId) {
    const { folder } = await assertFolderAccess(params.userId, session.folderId, "EDITOR");
    ownerId = folder.ownerId;
  }

  if (isR2Configured()) {
    if (session.r2UploadId) {
      if (!params.parts || params.parts.length === 0) {
        throw new BadRequestError("Multipart parts are required to complete upload");
      }
      await completeMultipartUpload({
        key: session.r2Key,
        uploadId: session.r2UploadId,
        parts: params.parts,
      });
    }
    // Verify object actually exists in R2
    await headR2Object(session.r2Key);
  }

  const validated = validateFileUpload(
    session.fileName,
    session.mimeType,
    Number(session.sizeBytes),
    env.MAX_FILE_SIZE_BYTES
  );

  const file = await prisma.$transaction(async (tx) => {
    const created = await tx.file.create({
      data: {
        id: session.id,
        name: validated.sanitizedName,
        sanitizedName: validated.sanitizedName,
        extension: validated.extension,
        mimeType: validated.normalizedMime,
        category: validated.category,
        sizeBytes: session.sizeBytes,
        r2Key: session.r2Key,
        checksumSha256: params.checksumSha256 ?? null,
        folderId: session.folderId,
        ownerId,
      },
      include: {
        owner: { select: { id: true, name: true, avatarColor: true } },
      },
    });

    await tx.uploadSession.update({
      where: { id: session.id },
      data: { status: "COMPLETED", partsCompleted: session.totalParts },
    });

    await incrementStorageUsage(tx, ownerId, validated.category, session.sizeBytes, 1);
    return created;
  });

  await logActivity({
    userId: params.userId,
    action: "FILE_UPLOADED",
    targetType: "FILE",
    targetId: file.id,
    targetName: file.name,
    metadata: { sizeBytes: Number(file.sizeBytes), mimeType: file.mimeType },
    ipAddress: params.ipAddress,
  });

  // Asynchronous thumbnail generation for images (non-blocking)
  if (isR2Configured() && isPreviewableImage(file.mimeType) && Number(file.sizeBytes) <= 25 * 1024 * 1024) {
    generateImageThumbnail(file.id, ownerId, file.r2Key).catch((err) =>
      console.warn(`[THUMBNAIL_WARN] Failed for ${file.id}:`, err)
    );
  }

  return file;
}

async function generateImageThumbnail(fileId: string, ownerId: string, r2Key: string) {
  const stream = await getR2ObjectStream(r2Key);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const buffer = Buffer.concat(chunks);
  const thumbBuffer = await sharp(buffer)
    .rotate()
    .resize(400, 400, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 78 })
    .toBuffer();

  const thumbKey = buildThumbnailR2Key(ownerId, fileId);
  await putR2ObjectBuffer({
    key: thumbKey,
    body: thumbBuffer,
    contentType: "image/webp",
  });

  await prisma.file.update({
    where: { id: fileId },
    data: { thumbnailR2Key: thumbKey },
  });
}

export async function abortUpload(params: {
  userId: string;
  uploadSessionId: string;
  errorMessage?: string;
}) {
  const session = await prisma.uploadSession.findUnique({
    where: { id: params.uploadSessionId },
  });
  if (!session || session.userId !== params.userId) {
    throw new NotFoundError("Upload session not found");
  }

  if (isR2Configured() && session.r2UploadId) {
    await abortMultipartUpload({ key: session.r2Key, uploadId: session.r2UploadId }).catch(
      () => {}
    );
  }

  await prisma.uploadSession.update({
    where: { id: session.id },
    data: {
      status: params.errorMessage ? "FAILED" : "ABORTED",
      errorMessage: params.errorMessage?.slice(0, 500),
    },
  });
}

export async function getFileAccessUrl(params: {
  userId: string;
  fileId: string;
  mode: "preview" | "download";
  ipAddress?: string;
}) {
  const { file } = await assertFileAccess(params.userId, params.fileId, "VIEWER");
  if (file.isTrashed) {
    throw new BadRequestError("Cannot access a file in trash. Restore it first.");
  }

  // Update access telemetry asynchronously
  prisma.file
    .update({
      where: { id: file.id },
      data: {
        accessCount: { increment: 1 },
        lastAccessedAt: new Date(),
      },
    })
    .catch(() => {});

  if (params.mode === "download") {
    logActivity({
      userId: params.userId,
      action: "FILE_DOWNLOADED",
      targetType: "FILE",
      targetId: file.id,
      targetName: file.name,
      ipAddress: params.ipAddress,
    }).catch(() => {});
  }

  if (!isR2Configured()) {
    return {
      url: null,
      r2Configured: false,
      file,
    };
  }

  const url = await createPresignedDownloadUrl({
    key: file.r2Key,
    filename: file.name,
    inline: params.mode === "preview",
    contentType: file.mimeType,
  });

  return {
    url,
    r2Configured: true,
    expiresInSeconds: env.R2_PRESIGNED_DOWNLOAD_TTL_SECONDS,
    file,
  };
}

export async function getFileThumbnailUrl(userId: string, fileId: string) {
  const { file } = await assertFileAccess(userId, fileId, "VIEWER");
  if (!isR2Configured()) return { url: null };
  const key = file.thumbnailR2Key ?? (file.category === "IMAGE" ? file.r2Key : null);
  if (!key) return { url: null };

  const url = await createPresignedDownloadUrl({
    key,
    filename: `thumb_${file.name}`,
    inline: true,
    contentType: file.thumbnailR2Key ? "image/webp" : file.mimeType,
  });
  return { url };
}

export async function renameFile(params: {
  userId: string;
  fileId: string;
  name: string;
  ipAddress?: string;
}) {
  await assertFileAccess(params.userId, params.fileId, "EDITOR");
  const safeName = sanitizeFilename(params.name);

  const updated = await prisma.file.update({
    where: { id: params.fileId },
    data: { name: safeName, sanitizedName: safeName },
  });

  await logActivity({
    userId: params.userId,
    action: "FILE_RENAMED",
    targetType: "FILE",
    targetId: updated.id,
    targetName: updated.name,
    ipAddress: params.ipAddress,
  });

  return updated;
}

export async function moveFile(params: {
  userId: string;
  fileId: string;
  targetFolderId: string | null;
  ipAddress?: string;
}) {
  const { file } = await assertFileAccess(params.userId, params.fileId, "EDITOR");

  if (params.targetFolderId) {
    await assertFolderAccess(params.userId, params.targetFolderId, "EDITOR");
  } else if (file.ownerId !== params.userId) {
    throw new ForbiddenError("Only the file owner can move a file to their root folder");
  }

  const updated = await prisma.file.update({
    where: { id: params.fileId },
    data: { folderId: params.targetFolderId },
  });

  await logActivity({
    userId: params.userId,
    action: "FILE_MOVED",
    targetType: "FILE",
    targetId: updated.id,
    targetName: updated.name,
    ipAddress: params.ipAddress,
  });

  return updated;
}

export async function copyFile(params: {
  userId: string;
  fileId: string;
  targetFolderId: string | null;
  ipAddress?: string;
}) {
  const { file } = await assertFileAccess(params.userId, params.fileId, "VIEWER");
  let ownerId = params.userId;

  if (params.targetFolderId) {
    const { folder } = await assertFolderAccess(params.userId, params.targetFolderId, "EDITOR");
    ownerId = folder.ownerId;
  }

  const copyId = crypto.randomUUID();
  const copyName = `Copy of ${file.name}`.slice(0, 255);

  const copied = await prisma.$transaction(async (tx) => {
    const created = await tx.file.create({
      data: {
        id: copyId,
        name: copyName,
        sanitizedName: copyName,
        extension: file.extension,
        mimeType: file.mimeType,
        category: file.category,
        sizeBytes: file.sizeBytes,
        r2Key: buildR2ObjectKey(ownerId, copyId, copyName),
        thumbnailR2Key: file.thumbnailR2Key,
        checksumSha256: file.checksumSha256,
        folderId: params.targetFolderId,
        ownerId,
      },
    });
    await incrementStorageUsage(tx, ownerId, file.category, file.sizeBytes, 1);
    return created;
  });

  await logActivity({
    userId: params.userId,
    action: "FILE_COPIED",
    targetType: "FILE",
    targetId: copied.id,
    targetName: copied.name,
    ipAddress: params.ipAddress,
  });

  return copied;
}

export async function trashFile(params: { userId: string; fileId: string; ipAddress?: string }) {
  const { file } = await assertFileAccess(params.userId, params.fileId, "OWNER");
  await prisma.file.update({
    where: { id: file.id },
    data: { isTrashed: true, trashedAt: new Date() },
  });
  await logActivity({
    userId: params.userId,
    action: "FILE_TRASHED",
    targetType: "FILE",
    targetId: file.id,
    targetName: file.name,
    ipAddress: params.ipAddress,
  });
}

export async function restoreFile(params: { userId: string; fileId: string; ipAddress?: string }) {
  const { file } = await assertFileAccess(params.userId, params.fileId, "OWNER");
  await prisma.file.update({
    where: { id: file.id },
    data: { isTrashed: false, trashedAt: null },
  });
  await logActivity({
    userId: params.userId,
    action: "FILE_RESTORED",
    targetType: "FILE",
    targetId: file.id,
    targetName: file.name,
    ipAddress: params.ipAddress,
  });
}

export async function permanentlyDeleteFile(params: {
  userId: string;
  fileId: string;
  ipAddress?: string;
}) {
  const { file } = await assertFileAccess(params.userId, params.fileId, "OWNER");

  if (isR2Configured()) {
    await deleteR2Object(file.r2Key).catch(() => {});
    if (file.thumbnailR2Key) {
      await deleteR2Object(file.thumbnailR2Key).catch(() => {});
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.file.delete({ where: { id: file.id } });
    await incrementStorageUsage(tx, file.ownerId, file.category, -file.sizeBytes, -1);
  });

  await logActivity({
    userId: params.userId,
    action: "FILE_DELETED_PERMANENTLY",
    targetType: "FILE",
    targetId: file.id,
    targetName: file.name,
    ipAddress: params.ipAddress,
  });
}

export async function shareFile(params: {
  ownerId: string;
  fileId: string;
  targetUserId: string;
  permission: SharePermission;
  ipAddress?: string;
}) {
  const { file } = await assertFileAccess(params.ownerId, params.fileId, "OWNER");
  if (file.ownerId === params.targetUserId) {
    throw new BadRequestError("Cannot share a file with its owner");
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: params.targetUserId, status: "ACTIVE" },
  });
  if (!targetUser) {
    throw new NotFoundError("Target member not found");
  }

  const perm = await prisma.filePermission.upsert({
    where: { fileId_userId: { fileId: params.fileId, userId: params.targetUserId } },
    create: {
      fileId: params.fileId,
      userId: params.targetUserId,
      permission: params.permission,
      grantedById: params.ownerId,
    },
    update: {
      permission: params.permission,
      grantedById: params.ownerId,
    },
    include: {
      user: { select: { id: true, name: true, email: true, avatarColor: true } },
    },
  });

  await logActivity({
    userId: params.ownerId,
    action: "FILE_SHARED",
    targetType: "FILE",
    targetId: file.id,
    targetName: file.name,
    metadata: { sharedWith: targetUser.email, permission: params.permission },
    ipAddress: params.ipAddress,
  });

  return perm;
}

export async function unshareFile(params: {
  ownerId: string;
  fileId: string;
  targetUserId: string;
  ipAddress?: string;
}) {
  const { file } = await assertFileAccess(params.ownerId, params.fileId, "OWNER");
  await prisma.filePermission.deleteMany({
    where: { fileId: params.fileId, userId: params.targetUserId },
  });
  await logActivity({
    userId: params.ownerId,
    action: "FILE_UNSHARED",
    targetType: "FILE",
    targetId: file.id,
    targetName: file.name,
    ipAddress: params.ipAddress,
  });
}
