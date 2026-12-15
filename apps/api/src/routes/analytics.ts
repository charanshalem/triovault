import { Router } from "express";
import { prisma } from "../config/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { getDashboardData, getPerformanceReport } from "../services/analyticsService.js";
import { serializeBigInt } from "../utils/serialize.js";

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth);

analyticsRouter.get("/dashboard", async (req, res, next) => {
  try {
    const data = await getDashboardData(req.auth!.user.id);
    res.json(serializeBigInt(data));
  } catch (err) {
    next(err);
  }
});

analyticsRouter.get("/performance", (_req, res) => {
  res.json(getPerformanceReport());
});

analyticsRouter.get("/recent", async (req, res, next) => {
  try {
    const files = await prisma.file.findMany({
      where: { ownerId: req.auth!.user.id, isTrashed: false },
      orderBy: [{ lastAccessedAt: "desc" }, { createdAt: "desc" }],
      take: 40,
      include: { owner: { select: { id: true, name: true, avatarColor: true } } },
    });
    res.json(serializeBigInt({ files }));
  } catch (err) {
    next(err);
  }
});

analyticsRouter.get("/trash", async (req, res, next) => {
  try {
    const userId = req.auth!.user.id;
    const [folders, files] = await Promise.all([
      prisma.folder.findMany({
        where: { ownerId: userId, isTrashed: true },
        orderBy: { trashedAt: "desc" },
        include: { owner: { select: { id: true, name: true, avatarColor: true } } },
      }),
      prisma.file.findMany({
        where: { ownerId: userId, isTrashed: true },
        orderBy: { trashedAt: "desc" },
        include: { owner: { select: { id: true, name: true, avatarColor: true } } },
      }),
    ]);
    res.json(serializeBigInt({ folders, files }));
  } catch (err) {
    next(err);
  }
});
