import { PrismaClient } from "@prisma/client";

const SLOW_QUERY_THRESHOLD_MS = 100;

export interface QueryPerfStats {
  totalQueries: number;
  slowQueries: number;
  avgLatencyMs: number;
  recentSlowQueries: Array<{ target: string; durationMs: number; timestamp: string }>;
}

const queryStats = {
  totalQueries: 0,
  slowQueries: 0,
  totalDurationMs: 0,
  recentSlowQueries: [] as Array<{ target: string; durationMs: number; timestamp: string }>,
};

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  const client = new PrismaClient({
    log: [
      { level: "query", emit: "event" },
      { level: "warn", emit: "stdout" },
      { level: "error", emit: "stdout" },
    ],
  });

  client.$on("query", (e) => {
    queryStats.totalQueries += 1;
    queryStats.totalDurationMs += e.duration;
    if (e.duration > SLOW_QUERY_THRESHOLD_MS) {
      queryStats.slowQueries += 1;
      queryStats.recentSlowQueries.unshift({
        target: e.target || "prisma",
        durationMs: e.duration,
        timestamp: new Date().toISOString(),
      });
      if (queryStats.recentSlowQueries.length > 20) {
        queryStats.recentSlowQueries.pop();
      }
      console.warn(`[SLOW QUERY] ${e.duration}ms on ${e.target}`);
    }
  });

  return client;
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export function getQueryPerfStats(): QueryPerfStats {
  return {
    totalQueries: queryStats.totalQueries,
    slowQueries: queryStats.slowQueries,
    avgLatencyMs:
      queryStats.totalQueries > 0
        ? Math.round((queryStats.totalDurationMs / queryStats.totalQueries) * 100) / 100
        : 0,
    recentSlowQueries: [...queryStats.recentSlowQueries],
  };
}
