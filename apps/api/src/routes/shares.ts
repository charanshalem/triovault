import { Router } from "express";
import { prisma } from "../config/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { serializeBigInt } from "../utils/serialize.js";

export const sharesRouter = Router();
sharesRouter.use(requireAuth);

sharesRouter.get("/with-me", async (req, res, next) => {
  try {
    const userId = req.auth!.user.id;
    const [folderShares, fileShares] = await Promise.all([
      prisma.folderMember.findMany({
        where: { userId, folder: { isTrashed: false } },
        orderBy: { createdAt: "desc" },
        include: {
          folder: {
            include: {
              owner: { select: { id: true, name: true, avatarColor: true } },
              _count: { select: { files: { where: { isTrashed: false } }, children: { where: { isTrashed: false } } } },
            },
          },
        },
      }),
      prisma.filePermission.findMany({
        where: { userId, file: { isTrashed: false } },
        orderBy: { createdAt: "desc" },
        include: {
          file: {
            include: {
              owner: { select: { id: true, name: true, avatarColor: true } },
            },
          },
        },
      }),
    ]);

    res.json(
      serializeBigInt({
        folders: folderShares.map((s) => ({ ...s.folder, permission: s.permission })),
        files: fileShares.map((s) => ({ ...s.file, permission: s.permission })),
      })
    );
  } catch (err) {
    next(err);
  }
});

sharesRouter.get("/shared-folders", async (req, res, next) => {
  try {
    const userId = req.auth!.user.id;
    const [ownedShared, memberShared] = await Promise.all([
      prisma.folder.findMany({
        where: { ownerId: userId, isTrashed: false, members: { some: {} } },
        include: {
          owner: { select: { id: true, name: true, avatarColor: true } },
          members: {
            include: { user: { select: { id: true, name: true, email: true, avatarColor: true } } },
          },
          _count: { select: { files: { where: { isTrashed: false } }, children: { where: { isTrashed: false } } } },
        },
      }),
      prisma.folderMember.findMany({
        where: { userId, folder: { isTrashed: false } },
        include: {
          folder: {
            include: {
              owner: { select: { id: true, name: true, avatarColor: true } },
              members: {
                include: { user: { select: { id: true, name: true, email: true, avatarColor: true } } },
              },
              _count: { select: { files: { where: { isTrashed: false } }, children: { where: { isTrashed: false } } } },
            },
          },
        },
      }),
    ]);

    res.json(
      serializeBigInt({
        ownedShared,
        sharedWithMe: memberShared.map((m) => ({ ...m.folder, permission: m.permission })),
      })
    );
  } catch (err) {
    next(err);
  }
});
