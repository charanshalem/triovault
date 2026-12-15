import type { FileCategory, Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";

export async function searchVault(params: {
  userId: string;
  query?: string;
  extension?: string;
  category?: FileCategory;
  ownerId?: string;
  dateFrom?: Date;
  dateTo?: Date;
  limit?: number;
}) {
  const limit = Math.min(params.limit ?? 50, 100);
  const q = params.query?.trim();

  // Only return files & folders the user owns or has explicit/inherited share access to
  const accessibleFolderIds = await prisma.folderMember.findMany({
    where: { userId: params.userId },
    select: { folderId: true },
  });
  const sharedFolderIds = accessibleFolderIds.map((f) => f.folderId);

  const fileWhere: Prisma.FileWhereInput = {
    isTrashed: false,
    OR: [
      { ownerId: params.userId },
      { permissions: { some: { userId: params.userId } } },
      ...(sharedFolderIds.length > 0 ? [{ folderId: { in: sharedFolderIds } }] : []),
    ],
    ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
    ...(params.extension ? { extension: params.extension.toLowerCase().replace(/^\./, "") } : {}),
    ...(params.category ? { category: params.category } : {}),
    ...(params.ownerId ? { ownerId: params.ownerId } : {}),
    ...(params.dateFrom || params.dateTo
      ? {
          createdAt: {
            ...(params.dateFrom ? { gte: params.dateFrom } : {}),
            ...(params.dateTo ? { lte: params.dateTo } : {}),
          },
        }
      : {}),
  };

  const folderWhere: Prisma.FolderWhereInput = {
    isTrashed: false,
    OR: [
      { ownerId: params.userId },
      { members: { some: { userId: params.userId } } },
    ],
    ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
    ...(params.ownerId ? { ownerId: params.ownerId } : {}),
  };

  const [files, folders] = await Promise.all([
    prisma.file.findMany({
      where: fileWhere,
      take: limit,
      orderBy: { updatedAt: "desc" },
      include: {
        owner: { select: { id: true, name: true, avatarColor: true } },
        folder: { select: { id: true, name: true } },
      },
    }),
    params.category || params.extension
      ? Promise.resolve([])
      : prisma.folder.findMany({
          where: folderWhere,
          take: Math.min(20, limit),
          orderBy: { updatedAt: "desc" },
          include: {
            owner: { select: { id: true, name: true, avatarColor: true } },
          },
        }),
  ]);

  return { files, folders };
}
