import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import {
  abortUpload,
  completeUpload,
  copyFile,
  getFileAccessUrl,
  getFileThumbnailUrl,
  getMultipartUploadPartUrl,
  initiateUpload,
  moveFile,
  permanentlyDeleteFile,
  renameFile,
  restoreFile,
  shareFile,
  trashFile,
  unshareFile,
} from "../services/fileService.js";
import { assertFileAccess } from "../services/permissionService.js";
import { serializeBigInt } from "../utils/serialize.js";

export const filesRouter = Router();
filesRouter.use(requireAuth);

filesRouter.post("/upload/init", async (req, res, next) => {
  try {
    const body = z
      .object({
        folderId: z.string().nullable().optional(),
        fileName: z.string().min(1).max(255),
        mimeType: z.string().default("application/octet-stream"),
        sizeBytes: z.number().int().positive(),
      })
      .parse(req.body);

    const result = await initiateUpload({
      userId: req.auth!.user.id,
      folderId: body.folderId ?? null,
      fileName: body.fileName,
      mimeType: body.mimeType,
      sizeBytes: body.sizeBytes,
      ipAddress: req.ip,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

filesRouter.post("/upload/part-url", async (req, res, next) => {
  try {
    const body = z
      .object({
        uploadSessionId: z.string().min(1),
        partNumber: z.number().int().min(1).max(10000),
      })
      .parse(req.body);

    const result = await getMultipartUploadPartUrl({
      userId: req.auth!.user.id,
      uploadSessionId: body.uploadSessionId,
      partNumber: body.partNumber,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

filesRouter.post("/upload/complete", async (req, res, next) => {
  try {
    const body = z
      .object({
        uploadSessionId: z.string().min(1),
        parts: z
          .array(z.object({ ETag: z.string(), PartNumber: z.number().int().positive() }))
          .optional(),
        checksumSha256: z.string().optional(),
      })
      .parse(req.body);

    const file = await completeUpload({
      userId: req.auth!.user.id,
      uploadSessionId: body.uploadSessionId,
      parts: body.parts,
      checksumSha256: body.checksumSha256,
      ipAddress: req.ip,
    });
    res.status(201).json(serializeBigInt({ file }));
  } catch (err) {
    next(err);
  }
});

filesRouter.post("/upload/abort", async (req, res, next) => {
  try {
    const body = z
      .object({
        uploadSessionId: z.string().min(1),
        errorMessage: z.string().optional(),
      })
      .parse(req.body);

    await abortUpload({
      userId: req.auth!.user.id,
      uploadSessionId: body.uploadSessionId,
      errorMessage: body.errorMessage,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

filesRouter.get("/:id/preview-url", async (req, res, next) => {
  try {
    const result = await getFileAccessUrl({
      userId: req.auth!.user.id,
      fileId: String(req.params.id),
      mode: "preview",
      ipAddress: req.ip,
    });
    res.json(serializeBigInt(result));
  } catch (err) {
    next(err);
  }
});

filesRouter.get("/:id/download-url", async (req, res, next) => {
  try {
    const result = await getFileAccessUrl({
      userId: req.auth!.user.id,
      fileId: String(req.params.id),
      mode: "download",
      ipAddress: req.ip,
    });
    res.json(serializeBigInt(result));
  } catch (err) {
    next(err);
  }
});

filesRouter.get("/:id/thumbnail-url", async (req, res, next) => {
  try {
    const result = await getFileThumbnailUrl(req.auth!.user.id, String(req.params.id));
    res.json(result);
  } catch (err) {
    next(err);
  }
});

filesRouter.patch("/:id/rename", async (req, res, next) => {
  try {
    const { name } = z.object({ name: z.string().min(1).max(255) }).parse(req.body);
    const file = await renameFile({
      userId: req.auth!.user.id,
      fileId: String(req.params.id),
      name,
      ipAddress: req.ip,
    });
    res.json(serializeBigInt({ file }));
  } catch (err) {
    next(err);
  }
});

filesRouter.patch("/:id/move", async (req, res, next) => {
  try {
    const { targetFolderId } = z.object({ targetFolderId: z.string().nullable() }).parse(req.body);
    const file = await moveFile({
      userId: req.auth!.user.id,
      fileId: String(req.params.id),
      targetFolderId,
      ipAddress: req.ip,
    });
    res.json(serializeBigInt({ file }));
  } catch (err) {
    next(err);
  }
});

filesRouter.post("/:id/copy", async (req, res, next) => {
  try {
    const { targetFolderId } = z.object({ targetFolderId: z.string().nullable() }).parse(req.body);
    const file = await copyFile({
      userId: req.auth!.user.id,
      fileId: String(req.params.id),
      targetFolderId,
      ipAddress: req.ip,
    });
    res.status(201).json(serializeBigInt({ file }));
  } catch (err) {
    next(err);
  }
});

filesRouter.post("/:id/trash", async (req, res, next) => {
  try {
    await trashFile({
      userId: req.auth!.user.id,
      fileId: String(req.params.id),
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

filesRouter.post("/:id/restore", async (req, res, next) => {
  try {
    await restoreFile({
      userId: req.auth!.user.id,
      fileId: String(req.params.id),
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

filesRouter.delete("/:id", async (req, res, next) => {
  try {
    await permanentlyDeleteFile({
      userId: req.auth!.user.id,
      fileId: String(req.params.id),
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

filesRouter.get("/:id/shares", async (req, res, next) => {
  try {
    await assertFileAccess(req.auth!.user.id, String(req.params.id), "OWNER");
    const shares = await prisma.filePermission.findMany({
      where: { fileId: String(req.params.id) },
      include: {
        user: { select: { id: true, name: true, email: true, avatarColor: true } },
      },
    });
    res.json({ shares });
  } catch (err) {
    next(err);
  }
});

filesRouter.post("/:id/share", async (req, res, next) => {
  try {
    const body = z
      .object({
        userId: z.string().min(1),
        permission: z.enum(["VIEWER", "EDITOR"]),
      })
      .parse(req.body);

    const share = await shareFile({
      ownerId: req.auth!.user.id,
      fileId: String(req.params.id),
      targetUserId: body.userId,
      permission: body.permission,
      ipAddress: req.ip,
    });
    res.json({ share });
  } catch (err) {
    next(err);
  }
});

filesRouter.delete("/:id/share/:targetUserId", async (req, res, next) => {
  try {
    await unshareFile({
      ownerId: req.auth!.user.id,
      fileId: String(req.params.id),
      targetUserId: String(req.params.targetUserId),
      ipAddress: req.ip,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Bulk actions
filesRouter.post("/bulk/trash", async (req, res, next) => {
  try {
    const { fileIds } = z.object({ fileIds: z.array(z.string()).min(1) }).parse(req.body);
    await Promise.all(
      fileIds.map((fileId) =>
        trashFile({ userId: req.auth!.user.id, fileId, ipAddress: req.ip })
      )
    );
    res.json({ ok: true, count: fileIds.length });
  } catch (err) {
    next(err);
  }
});

filesRouter.post("/bulk/move", async (req, res, next) => {
  try {
    const body = z
      .object({
        fileIds: z.array(z.string()).min(1),
        targetFolderId: z.string().nullable(),
      })
      .parse(req.body);

    await Promise.all(
      body.fileIds.map((fileId) =>
        moveFile({
          userId: req.auth!.user.id,
          fileId,
          targetFolderId: body.targetFolderId,
          ipAddress: req.ip,
        })
      )
    );
    res.json({ ok: true, count: body.fileIds.length });
  } catch (err) {
    next(err);
  }
});
