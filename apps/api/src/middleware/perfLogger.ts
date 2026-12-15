import type { Request, Response, NextFunction } from "express";

export interface LatencySample {
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  timestamp: string;
}

const latencyHistory: LatencySample[] = [];
const MAX_SAMPLES = 200;

export function perfLogger(req: Request, res: Response, next: NextFunction) {
  const start = process.hrtime.bigint();

  res.on("finish", () => {
    const durationNs = process.hrtime.bigint() - start;
    const durationMs = Math.round((Number(durationNs) / 1_000_000) * 100) / 100;

    latencyHistory.unshift({
      method: req.method,
      path: req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path,
      statusCode: res.statusCode,
      durationMs,
      timestamp: new Date().toISOString(),
    });
    if (latencyHistory.length > MAX_SAMPLES) {
      latencyHistory.pop();
    }

    if (durationMs > 300) {
      console.warn(`[SLOW API] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${durationMs}ms)`);
    }
  });

  // Set Server-Timing before headers are sent
  const originalSend = res.send.bind(res);
  res.send = ((body?: unknown) => {
    if (!res.headersSent) {
      const durationNs = process.hrtime.bigint() - start;
      const durationMs = Math.round((Number(durationNs) / 1_000_000) * 100) / 100;
      res.setHeader("Server-Timing", `api;dur=${durationMs}`);
      res.setHeader("X-Response-Time", `${durationMs}ms`);
    }
    return originalSend(body);
  }) as Response["send"];

  next();
}

export function getApiLatencyMetrics() {
  if (latencyHistory.length === 0) {
    return { sampleCount: 0, avgMs: 0, p95Ms: 0, maxMs: 0, recent: [] };
  }
  const sorted = [...latencyHistory].map((s) => s.durationMs).sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const p95Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return {
    sampleCount: sorted.length,
    avgMs: Math.round((sum / sorted.length) * 100) / 100,
    p95Ms: sorted[p95Index],
    maxMs: sorted[sorted.length - 1],
    recent: latencyHistory.slice(0, 20),
  };
}
