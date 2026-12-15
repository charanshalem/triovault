import type { Prisma, SharePermission } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { BadRequestError, ForbiddenError, NotFoundError } from "../utils/errors.js";
import { sanitizeFilename } from "../utils/fileValidation.js";
import { logActivity } from "./activityService.js";
import { assertFolderAccess, getFolderAccess } from "./permissionService.js";
import { incrementFolderCount } from "./storageUsageService.js";

export type SortBy = "name" | "modified" | "uploaded" | "size" | "type";
export type SortOrder = "asc" | "desc";

export async function listFolderContents(params: {
  userId: string;
  folderId: string | null;
  sortBy?: SortBy;
  sortOrder?: SortOrder;
}) {
  const { userId, folderId, sortBy = "modified", sortOrder = "desc" } = params;

  let currentFolder = null;
  let accessLevel: "OWNER" | "EDITOR" | "VIEWER" = "OWNER";

  if (folderId) {
    const res = await assertFolderAccess(userId, folderId, "VIEWER");
    if (res.folder.isTrashed) {
      throw new NotFoundError("Folder is in trash");
    }
    currentFolder = res.folder;
    accessLevel = res.accessLevel;

    // Record recent folder in user preferences
    prisma.userPreference
      .findUnique({ where: { userId }, select: { recentFolderIds: true } })
      .then((pref) => {
        const prev = pref?.recentFolderIds ?? [];
        const updated = [folderId, ...prev.filter((id) => id !== folderId)].slice(0, 8);
        return prisma.userPreference.upsert({
          where: { userId },
          create: { userId, recentFolderIds: updated },
          update: { recentFolderIds: updated },
        });
      })
      .catch(() => {});
  }

  const folderOrderBy: Prisma.FolderOrderByWithRelationInput =
    sortBy === "name" ? { name: sortOrder } : { updatedAt: sortOrder };

  const fileOrderBy: Prisma.FileOrderByWithRelationInput =
    sortBy === "name"
      ? { name: sortOrder }
      : sortBy === "size"
        ? { sizeBytes: sortOrder }
        : sortBy === "type"
          ? { extension: sortOrder }
          : sortBy === "uploaded"
            ? { createdAt: sortOrder }
            : { updatedAt: sortOrder };

  const folderWhere: Prisma.FolderWhereInput = folderId
    ? { parentId: folderId, isTrashed: false }
    : { ownerId: userId, parentId: null, isTrashed: false };

  const fileWhere: Prisma.FileWhereInput = folderId
    ? { folderId, isTrashed: false }
    : { ownerId: userId, folderId: null, isTrashed: false };

  const [folders, files, breadcrumbs, favorites] = await Promise.all([
    prisma.folder.findMany({
      where: folderWhere,
      orderBy: folderOrderBy,
      include: {
        owner: { select: { id: true, name: true, avatarColor: true } },
        _count: { select: { files: { where: { isTrashed: false } }, children: { where: { isTrashed: false } }, members: true } },
      },
    }),
    prisma.file.findMany({
      where: fileWhere,
      orderBy: fileOrderBy,
      include: {
        owner: { select: { id: true, name: true, avatarColor: true } },
        _count: { select: { permissions: true } },
      },
    }),
    folderId ? getFolderBreadcrumbs(userId, folderId) : Promise.resolve([]),
    prisma.favorite.findMany({
      where: { userId },
      select: { fileId: true, folderId: true },
    }),
  ]);

  const favFileIds = new Set(favorites.map((f) => f.fileId).filter(Boolean));
  const favFolderIds = new Set(favorites.map((f) => f.folderId).filter(Boolean));

  return {
    currentFolder,
    accessLevel,
    breadcrumbs,
    folders: folders.map((f) => ({ ...f, isFavorite: favFolderIds.has(f.id) })),
    files: files.map((f) => ({ ...f, isFavorite: favFileIds.has(f.id) })),
  };
}

export async function getFolderBreadcrumbs(userId: string, folderId: string) {
  const crumbs: Array<{ id: string; name: string }> = [];
  let currentId: string | null = folderId;
  const visited = new Set<string>();

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const folder: { id: string; name: string; parentId: string | null } | null =
      await prisma.folder.findUnique({
        where: { id: currentId },
        select: { id: true, name: true, parentId: true },
      });
    if (!folder) break;
    const access = await getFolderAccess(userId, folder.id);
    if (!access) break;
    crumbs.unshift({ id: folder.id, name: folder.name });
    currentId = folder.parentId;
  }

  return crumbs;
}

export async function createFolder(params: {
  userId: string;
  name: string;
  parentId?: string | null;
  ipAddress?: string;
}) {
  const safeName = sanitizeFilename(params.name);
  let ownerId = params.userId;

  if (params.parentId) {
    const { folder } = await assertFolderAccess(params.userId, params.parentId, "EDITOR");
    if (folder.isTrashed) {
      throw new BadRequestError("Cannot create a folder inside a trashed folder");
    }
    ownerId = folder.ownerId;
  }

  const created = await prisma.$transaction(async (tx) => {
    const folder = await tx.folder.create({
      data: {
        name: safeName,
        parentId: params.parentId ?? null,
        ownerId,
      },
      include: {
        owner: { select: { id: true, name: true, avatarColor: true } },
        _count: { select: { files: true, children: true, members: true } },
      },
    });
    await incrementFolderCount(tx, ownerId, 1);
    return folder;
  });

  await logActivity({
    userId: params.userId,
    action: "FOLDER_CREATED",
    targetType: "FOLDER",
    targetId: created.id,
    targetName: created.name,
    ipAddress: params.ipAddress,
  });

  return created;
}

export async function renameFolder(params: {
  userId: string;
  folderId: string;
  name: string;
  ipAddress?: string;
}) {
  await assertFolderAccess(params.userId, params.folderId, "EDITOR");
  const safeName = sanitizeFilename(params.name);

  const updated = await prisma.folder.update({
    where: { id: params.folderId },
    data: { name: safeName },
  });

  await logActivity({
    userId: params.userId,
    action: "FOLDER_RENAMED",
    targetType: "FOLDER",
    targetId: updated.id,
    targetName: updated.name,
    ipAddress: params.ipAddress,
  });

  return updated;
}

export async function moveFolder(params: {
  userId: string;
  folderId: string;
  targetParentId: string | null;
  ipAddress?: string;
}) {
  const { folder } = await assertFolderAccess(params.userId, params.folderId, "EDITOR");

  if (params.targetParentId === params.folderId) {
    throw new BadRequestError("Cannot move a folder into itself");
  }

  if (params.targetParentId) {
    await assertFolderAccess(params.userId, params.targetParentId, "EDITOR");
    // Prevent moving into a descendant
    let checkId: string | null = params.targetParentId;
    const visited = new Set<string>();
    while (checkId && !visited.has(checkId)) {
      visited.add(checkId);
      if (checkId === params.folderId) {
        throw new BadRequestError("Cannot move a folder into one of its subfolders");
      }
      const parent: { parentId: string | null } | null = await prisma.folder.findUnique({
        where: { id: checkId },
        select: { parentId: true },
      });
      checkId = parent?.parentId ?? null;
    }
  } else if (folder.ownerId !== params.userId) {
    throw new ForbiddenError("Only the owner can move a folder to root");
  }

  const updated = await prisma.folder.update({
    where: { id: params.folderId },
    data: { parentId: params.targetParentId },
  });

  await logActivity({
    userId: params.userId,
    action: "FOLDER_MOVED",
    targetType: "FOLDER",
    targetId: updated.id,
    targetName: updated.name,
    ipAddress: params.ipAddress,
  });

  return updated;
}

export async function trashFolder(params: {
  userId: string;
  folderId: string;
  ipAddress?: string;
}) {
  const { folder } = await assertFolderAccess(params.userId, params.folderId, "OWNER");
  const now = new Date();

  await prisma.folder.update({
    where: { id: folder.id },
    data: { isTrashed: true, trashedAt: now },
  });

  await logActivity({
    userId: params.userId,
    action: "FOLDER_TRASHED",
    targetType: "FOLDER",
    targetId: folder.id,
    targetName: folder.name,
    ipAddress: params.ipAddress,
  });
}

export async function restoreFolder(params: {
  userId: string;
  folderId: string;
  ipAddress?: string;
}) {
  const { folder } = await assertFolderAccess(params.userId, params.folderId, "OWNER");
  await prisma.folder.update({
    where: { id: folder.id },
    data: { isTrashed: false, trashedAt: null },
  });
  await logActivity({
    userId: params.userId,
    action: "FOLDER_RESTORED",
    targetType: "FOLDER",
    targetId: folder.id,
    targetName: folder.name,
    ipAddress: params.ipAddress,
  });
}

export async function shareFolder(params: {
  ownerId: string;
  folderId: string;
  targetUserId: string;
  permission: SharePermission;
  ipAddress?: string;
}) {
  const { folder } = await assertFolderAccess(params.ownerId, params.folderId, "OWNER");
  if (folder.ownerId === params.targetUserId) {
    throw new BadRequestError("Cannot share a folder with its owner");
  }

  const targetUser = await prisma.user.findUnique({
    where: { id: params.targetUserId, status: "ACTIVE" },
  });
  if (!targetUser) {
    throw new NotFoundError("Target member not found or inactive");
  }

  const member = await prisma.folderMember.upsert({
    where: { folderId_userId: { folderId: params.folderId, userId: params.targetUserId } },
    create: {
      folderId: params.folderId,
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
    action: "FOLDER_SHARED",
    targetType: "FOLDER",
    targetId: folder.id,
    targetName: folder.name,
    metadata: { sharedWith: targetUser.email, permission: params.permission },
    ipAddress: params.ipAddress,
  });

  return member;
}

export async function unshareFolder(params: {
  ownerId: string;
  folderId: string;
  targetUserId: string;
  ipAddress?: string;
}) {
  const { folder } = await assertFolderAccess(params.ownerId, params.folderId, "OWNER");
  await prisma.folderMember.deleteMany({
    where: { folderId: params.folderId, userId: params.targetUserId },
  });

  await logActivity({
    userId: params.ownerId,
    action: "FOLDER_UNSHARED",
    targetType: "FOLDER",
    targetId: folder.id,
    targetName: folder.name,
    ipAddress: params.ipAddress,
  });
}
