import type { FileCategory, Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";

function categoryField(category: FileCategory) {
  switch (category) {
    case "DOCUMENT":
      return "documentBytes";
    case "IMAGE":
      return "imageBytes";
    case "VIDEO":
      return "videoBytes";
    case "AUDIO":
      return "audioBytes";
    default:
      return "otherBytes";
  }
}

export async function incrementStorageUsage(
  tx: Prisma.TransactionClient,
  userId: string,
  category: FileCategory,
  bytes: bigint,
  fileDelta = 1
) {
  const field = categoryField(category);
  await tx.storageUsage.upsert({
    where: { userId },
    create: {
      userId,
      totalBytes: bytes > 0n ? bytes : 0n,
      fileCount: Math.max(0, fileDelta),
      [field]: bytes > 0n ? bytes : 0n,
    },
    update: {
      totalBytes: { increment: bytes },
      fileCount: { increment: fileDelta },
      [field]: { increment: bytes },
    },
  });
}

export async function incrementFolderCount(
  tx: Prisma.TransactionClient,
  userId: string,
  delta: number
) {
  await tx.storageUsage.upsert({
    where: { userId },
    create: {
      userId,
      folderCount: Math.max(0, delta),
    },
    update: {
      folderCount: { increment: delta },
    },
  });
}

export async function recalculateUserStorageUsage(userId: string) {
  const [files, folderCount] = await Promise.all([
    prisma.file.findMany({
      where: { ownerId: userId },
      select: { category: true, sizeBytes: true },
    }),
    prisma.folder.count({ where: { ownerId: userId } }),
  ]);

  let totalBytes = 0n;
  let documentBytes = 0n;
  let imageBytes = 0n;
  let videoBytes = 0n;
  let audioBytes = 0n;
  let otherBytes = 0n;

  for (const f of files) {
    totalBytes += f.sizeBytes;
    if (f.category === "DOCUMENT") documentBytes += f.sizeBytes;
    else if (f.category === "IMAGE") imageBytes += f.sizeBytes;
    else if (f.category === "VIDEO") videoBytes += f.sizeBytes;
    else if (f.category === "AUDIO") audioBytes += f.sizeBytes;
    else otherBytes += f.sizeBytes;
  }

  return prisma.storageUsage.upsert({
    where: { userId },
    create: {
      userId,
      totalBytes,
      fileCount: files.length,
      folderCount,
      documentBytes,
      imageBytes,
      videoBytes,
      audioBytes,
      otherBytes,
    },
    update: {
      totalBytes,
      fileCount: files.length,
      folderCount,
      documentBytes,
      imageBytes,
      videoBytes,
      audioBytes,
      otherBytes,
    },
  });
}
