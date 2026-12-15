import { Router } from "express";
import { prisma } from "../config/prisma.js";
import { isR2Configured } from "../config/r2.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  let dbOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  res.status(dbOk ? 200 : 503).json({
    status: dbOk ? "ok" : "degraded",
    service: "triovault-api",
    database: dbOk ? "connected" : "unreachable",
    r2Storage: isR2Configured() ? "configured" : "not_configured",
    timestamp: new Date().toISOString(),
  });
});
