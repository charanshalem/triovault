import { prisma, getQueryPerfStats } from "../config/prisma.js";
import { getApiLatencyMetrics } from "../middleware/perfLogger.js";
import { env } from "../config/env.js";

export async function getDashboardData(userId: string) {
  const [
    userUsage,
    allMembersUsage,
    recentFiles,
    frequentFiles,
    sharedFolders,
    recentActivity,
    userInfo,
  ] = await Promise.all([
    prisma.storageUsage.findUnique({ where: { userId } }),
    prisma.user.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        avatarColor: true,
        storageQuotaBytes: true,
        storageUsage: true,
      },
      orderBy: { role: "asc" },
    }),
    prisma.file.findMany({
      where: { ownerId: userId, isTrashed: false },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { owner: { select: { id: true, name: true, avatarColor: true } } },
    }),
    prisma.file.findMany({
      where: {
        ownerId: userId,
        isTrashed: false,
        accessCount: { gt: 0 },
      },
      orderBy: [{ accessCount: "desc" }, { lastAccessedAt: "desc" }],
      take: 6,
      include: { owner: { select: { id: true, name: true, avatarColor: true } } },
    }),
    prisma.folderMember.findMany({
      where: { userId, folder: { isTrashed: false } },
      take: 6,
      orderBy: { createdAt: "desc" },
      include: {
        folder: {
          include: {
            owner: { select: { id: true, name: true, avatarColor: true } },
            _count: { select: { files: true, children: true } },
          },
        },
      },
    }),
    prisma.activityLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 12,
      include: {
        user: { select: { id: true, name: true, avatarColor: true } },
      },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { storageQuotaBytes: true },
    }),
  ]);

  const totalUsedBytes = allMembersUsage.reduce(
    (sum, m) => sum + (m.storageUsage?.totalBytes ?? 0n),
    0n
  );
  const totalQuotaBytes = allMembersUsage.reduce(
    (sum, m) => sum + m.storageQuotaBytes,
    0n
  );

  return {
    storage: {
      personal: userUsage ?? {
        totalBytes: 0n,
        fileCount: 0,
        folderCount: 0,
        documentBytes: 0n,
        imageBytes: 0n,
        videoBytes: 0n,
        audioBytes: 0n,
        otherBytes: 0n,
      },
      personalQuotaBytes: userInfo?.storageQuotaBytes ?? BigInt(env.DEFAULT_MEMBER_QUOTA_BYTES),
      vaultTotalBytes: totalUsedBytes,
      vaultQuotaBytes: totalQuotaBytes,
      members: allMembersUsage,
    },
    recentFiles,
    frequentFiles,
    sharedFolders: sharedFolders.map((sf) => ({
      ...sf.folder,
      permission: sf.permission,
    })),
    recentActivity,
  };
}

export function getPerformanceReport() {
  return {
    api: getApiLatencyMetrics(),
    database: getQueryPerfStats(),
    targets: {
      apiP95TargetMs: 150,
      dbSlowQueryThresholdMs: 100,
      lcpTargetMs: 1800,
      inpTargetMs: 100,
      clsTarget: 0.05,
    },
  };
}
