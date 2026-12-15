import type { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";

export async function logActivity(params: {
  userId: string;
  action: string;
  targetType: "FILE" | "FOLDER" | "USER" | "SESSION" | "INVITATION";
  targetId?: string;
  targetName?: string;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string;
}) {
  try {
    await prisma.activityLog.create({
      data: {
        userId: params.userId,
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId,
        targetName: params.targetName,
        metadata: params.metadata,
        ipAddress: params.ipAddress,
      },
    });
  } catch (err) {
    console.error("[ACTIVITY_LOG_ERROR]", err);
  }
}
