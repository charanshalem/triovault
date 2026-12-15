import archiver from "archiver";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { isR2Configured } from "../config/r2.js";
import { requireAuth } from "../middleware/auth.js";
import {
  createFolder,
  listFolderContents,
  moveFolder,
  renameFolder,
  restoreFolder,
  shareFolder,
  trashFolder,
  unshareFolder,
  type SortBy,
  type SortOrder,
} from "../services/folderService.js";
import { assertFolderAccess } from "../services/permissionService.js";
import { getR2ObjectStream } from "../services/r2Service.js";
import { incrementFolderCount } from "../services/storageUsageService.js";
import { serializeBigInt } from "../utils/serialize.js";

export const foldersRouter = Router();
foldersRouter.use(requireAuth);

foldersRouter.get("/", async (req, res, next) => {
  try {
    const folderId = typeof req.query.folderId === "string" && req.query.folderId ? req.query.folderId : null;
    const sortBy = (req.query.sortBy as SortBy) || "modified";
    const sortOrder = (req.query.sortOrder as SortOrder) || "desc";

    const data = await listFolderContents({
      userId: req.auth!.user.id,
      folderId,
      sortBy,
      sortOrder,
    });
    res.json(serializeBigInt(data));
  } catch (err) {
    next(err);
  }
});

foldersRouter.post("/", async (req, res, next) => {
  try {
    const body = z
      .object({
        name: z.string().min(1).max(255),
        parentId: z.string().nullable().optional(),
      })
      .parse(req.body);

    const folder = await createFolder({
      userId: req.auth!.user.id,
      name: body.name,
      parentId: body.parentId ?? null,
      ipAddress: req.ip,
    });
    res.status(201).json(serializeBigInt({ folder }));
  } catch (err) {
    next(err);
  }
});

foldersRouter.patch("/:id/rename", async (req, res, next) => {
  try {
    const { name } = z.object({ name: z.string().min(1).max(255) }).parse(req.body);
    const folder = await renameFolder({
      userId: req.auth!.user.id,
      folderId: String(req.params.id),
      name,
      ipAddress: req.ip,
    });
    res.json(serializeBigInt({ folder }));
  } catch (err) {
    next(err);
  }
});

foldersRouter.patch("/:id/move", async (req, res, next) => {
  try {
    const { targetParentId } = z.object({ targetParentId: z.string().nullable() }).parse(req.body);
    const folder = await moveFolder({
      userId: req.auth!.user.id,
      folderId: String(req.params.id),
      targetParentId,
      ipAddress: req.ip,
    });
    res.json(serializeBigInt({ folder }));
  } catch (err) {
    next(err);
  }
});

foldersRouter.post("/:id/trash", async (req, res, next) => {
  try {
    await trashFolder({
      userId: req.auth!.user.id,
      folderId: String(req.params.id),
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

foldersRouter.post("/:id/restore", async (req, res, next) => {
  try {
    await restoreFolder({
      userId: req.auth!.user.id,
      folderId: String(req.params.id),
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

foldersRouter.delete("/:id", async (req, res, next) => {
  try {
    const { folder } = await assertFolderAccess(req.auth!.user.id, String(req.params.id), "OWNER");
    await prisma.$transaction(async (tx) => {
      await tx.folder.delete({ where: { id: folder.id } });
      await incrementFolderCount(tx, folder.ownerId, -1);
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

foldersRouter.get("/:id/shares", async (req, res, next) => {
  try {
    await assertFolderAccess(req.auth!.user.id, String(req.params.id), "OWNER");
    const shares = await prisma.folderMember.findMany({
      where: { folderId: String(req.params.id) },
      include: {
        user: { select: { id: true, name: true, email: true, avatarColor: true } },
      },
    });
    res.json({ shares });
  } catch (err) {
    next(err);
  }
});

foldersRouter.post("/:id/share", async (req, res, next) => {
  try {
    const body = z
      .object({
        userId: z.string().min(1),
        permission: z.enum(["VIEWER", "EDITOR"]),
      })
      .parse(req.body);

    const share = await shareFolder({
      ownerId: req.auth!.user.id,
      folderId: String(req.params.id),
      targetUserId: body.userId,
      permission: body.permission,
      ipAddress: req.ip,
    });
    res.json({ share });
  } catch (err) {
    next(err);
  }
});

foldersRouter.delete("/:id/share/:targetUserId", async (req, res, next) => {
  try {
    await unshareFolder({
      ownerId: req.auth!.user.id,
      folderId: String(req.params.id),
      targetUserId: String(req.params.targetUserId),
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

foldersRouter.get("/:id/download-zip", async (req, res, next) => {
  try {
    const { folder } = await assertFolderAccess(req.auth!.user.id, String(req.params.id), "VIEWER");
    if (!isR2Configured()) {
      return res.status(503).json({
        error: { code: "R2_NOT_CONFIGURED", message: "Cloudflare R2 is not configured" },
      });
    }

    const safeZipName = folder.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${safeZipName}.zip"`);

    const archive = archiver("zip", { zlib: { level: 6 } });
    archive.on("error", (err) => next(err));
    archive.pipe(res);

    async function appendFolder(currentId: string, prefix: string) {
      const [files, subfolders] = await Promise.all([
        prisma.file.findMany({ where: { folderId: currentId, isTrashed: false } }),
        prisma.folder.findMany({ where: { parentId: currentId, isTrashed: false } }),
      ]);
      for (const file of files) {
        const stream = await getR2ObjectStream(file.r2Key);
        archive.append(stream, { name: `${prefix}${file.name}` });
      }
      for (const sub of subfolders) {
        await appendFolder(sub.id, `${prefix}${sub.name}/`);
      }
    }

    await appendFolder(folder.id, `${folder.name}/`);
    await archive.finalize();
  } catch (err) {
    next(err);
  }
});
