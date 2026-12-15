import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { requireAuth, requireOwner } from "../middleware/auth.js";
import {
  createMemberInvitation,
  deactivateMember,
  listMembersAndInvites,
  reactivateMember,
  revokeInvitation,
} from "../services/memberService.js";
import { serializeBigInt } from "../utils/serialize.js";

export const membersRouter = Router();
membersRouter.use(requireAuth);

membersRouter.get("/", async (_req, res, next) => {
  try {
    const data = await listMembersAndInvites();
    res.json(serializeBigInt(data));
  } catch (err) {
    next(err);
  }
});

membersRouter.post("/invite", requireOwner, async (req, res, next) => {
  try {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    const result = await createMemberInvitation({
      ownerId: req.auth!.user.id,
      email,
      ipAddress: req.ip,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

membersRouter.delete("/invite/:id", requireOwner, async (req, res, next) => {
  try {
    await revokeInvitation(req.auth!.user.id, String(req.params.id), req.ip);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

membersRouter.post("/:id/deactivate", requireOwner, async (req, res, next) => {
  try {
    await deactivateMember(req.auth!.user.id, String(req.params.id), req.ip);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

membersRouter.post("/:id/reactivate", requireOwner, async (req, res, next) => {
  try {
    await reactivateMember(req.auth!.user.id, String(req.params.id), req.ip);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

membersRouter.get("/activity", async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 100);
    const logs = await prisma.activityLog.findMany({
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { id: true, name: true, email: true, avatarColor: true } },
      },
    });
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});
