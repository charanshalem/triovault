import { prisma } from "../config/prisma.js";
import { ForbiddenError, NotFoundError } from "../utils/errors.js";

export type AccessLevel = "OWNER" | "EDITOR" | "VIEWER";

const LEVEL_RANK: Record<AccessLevel, number> = {
  VIEWER: 1,
  EDITOR: 2,
  OWNER: 3,
};

export function hasRequiredLevel(actual: AccessLevel | null, required: AccessLevel): boolean {
  if (!actual) return false;
  return LEVEL_RANK[actual] >= LEVEL_RANK[required];
}

export async function getFolderAccess(userId: string, folderId: string): Promise<AccessLevel | null> {
  let currentId: string | null = folderId;
  const visited = new Set<string>();
  let highest: AccessLevel | null = null;

  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const folder: {
      id: string;
      ownerId: string;
      parentId: string | null;
      members: Array<{ permission: "VIEWER" | "EDITOR" }>;
    } | null = await prisma.folder.findUnique({
      where: { id: currentId },
      select: {
        id: true,
        ownerId: true,
        parentId: true,
        members: {
          where: { userId },
          select: { permission: true },
        },
      },
    });

    if (!folder) {
      return highest;
    }
    if (folder.ownerId === userId) {
      return "OWNER";
    }
    if (folder.members.length > 0) {
      const perm = folder.members[0].permission;
      if (!highest || LEVEL_RANK[perm] > LEVEL_RANK[highest]) {
        highest = perm;
      }
    }
    currentId = folder.parentId;
  }

  return highest;
}

export async function assertFolderAccess(
  userId: string,
  folderId: string,
  required: AccessLevel
) {
  const folder = await prisma.folder.findUnique({
    where: { id: folderId },
  });
  if (!folder) {
    throw new NotFoundError("Folder not found");
  }

  const level = await getFolderAccess(userId, folderId);
  if (!hasRequiredLevel(level, required)) {
    throw new ForbiddenError("Insufficient folder permissions");
  }
  return { folder, accessLevel: level! };
}

export async function getFileAccess(userId: string, fileId: string): Promise<AccessLevel | null> {
  const file = await prisma.file.findUnique({
    where: { id: fileId },
    select: {
      id: true,
      ownerId: true,
      folderId: true,
      permissions: {
        where: { userId },
        select: { permission: true },
      },
    },
  });

  if (!file) return null;
  if (file.ownerId === userId) return "OWNER";

  let highest: AccessLevel | null = null;
  if (file.permissions.length > 0) {
    highest = file.permissions[0].permission;
  }

  if (file.folderId) {
    const folderLevel = await getFolderAccess(userId, file.folderId);
    if (folderLevel && (!highest || LEVEL_RANK[folderLevel] > LEVEL_RANK[highest])) {
      highest = folderLevel;
    }
  }

  return highest;
}

export async function assertFileAccess(
  userId: string,
  fileId: string,
  required: AccessLevel
) {
  const file = await prisma.file.findUnique({
    where: { id: fileId },
  });
  if (!file) {
    throw new NotFoundError("File not found");
  }

  const level = await getFileAccess(userId, fileId);
  if (!hasRequiredLevel(level, required)) {
    throw new ForbiddenError("Insufficient file permissions");
  }
  return { file, accessLevel: level! };
}
