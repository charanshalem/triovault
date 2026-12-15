import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { assertFileAccess, assertFolderAccess } from "../services/permissionService.js";
import { serializeBigInt } from "../utils/serialize.js";

export const favoritesRouter = Router();
favoritesRouter.use(requireAuth);

favoritesRouter.get("/", async (req, res, next) => {
  try {
    const favorites = await prisma.favorite.findMany({
      where: { userId: req.auth!.user.id },
      orderBy: { createdAt: "desc" },
      include: {
        file: {
          include: { owner: { select: { id: true, name: true, avatarColor: true } } },
        },
        folder: {
          include: {
            owner: { select: { id: true, name: true, avatarColor: true } },
            _count: { select: { files: true, children: true } },
          },
        },
      },
    });

    const files = favorites
      .filter((f) => f.file && !f.file.isTrashed)
      .map((f) => ({ ...f.file!, isFavorite: true }));
    const folders = favorites
      .filter((f) => f.folder && !f.folder.isTrashed)
      .map((f) => ({ ...f.folder!, isFavorite: true }));

    res.json(serializeBigInt({ files, folders }));
  } catch (err) {
    next(err);
  }
});

favoritesRouter.post("/toggle", async (req, res, next) => {
  try {
    const body = z
      .object({
        fileId: z.string().optional(),
        folderId: z.string().optional(),
      })
      .refine((v) => Boolean(v.fileId) !== Boolean(v.folderId), {
        message: "Provide exactly one of fileId or folderId",
      })
      .parse(req.body);

    const userId = req.auth!.user.id;
    if (body.fileId) {
      await assertFileAccess(userId, body.fileId, "VIEWER");
      const existing = await prisma.favorite.findUnique({
        where: { userId_fileId: { userId, fileId: body.fileId } },
      });
      if (existing) {
        await prisma.favorite.delete({ where: { id: existing.id } });
        return res.json({ isFavorite: false });
      }
      await prisma.favorite.create({ data: { userId, fileId: body.fileId } });
      return res.json({ isFavorite: true });
    }

    await assertFolderAccess(userId, body.folderId!, "VIEWER");
    const existing = await prisma.favorite.findUnique({
      where: { userId_folderId: { userId, folderId: body.folderId! } },
    });
    if (existing) {
      await prisma.favorite.delete({ where: { id: existing.id } });
      return res.json({ isFavorite: false });
    }
    await prisma.favorite.create({ data: { userId, folderId: body.folderId! } });
    return res.json({ isFavorite: true });
  } catch (err) {
    next(err);
  }
});
