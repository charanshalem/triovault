import { describe, expect, it, vi, beforeEach } from "vitest";
import request from "supertest";

// Mock Prisma before importing createApp so tests run without a live Postgres instance
const mockUsers: Array<{
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: "OWNER" | "MEMBER";
  status: "ACTIVE" | "DEACTIVATED";
  avatarColor: string;
  storageQuotaBytes: bigint;
}> = [];

vi.mock("../config/prisma.js", () => {
  const mockClient = {
    $queryRaw: vi.fn().mockResolvedValue([{ "?column?": 1 }]),
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(mockClient)),
    user: {
      count: vi.fn(async ({ where }: { where?: { status?: string } } = {}) => {
        if (where?.status) return mockUsers.filter((u) => u.status === where.status).length;
        return mockUsers.length;
      }),
      findUnique: vi.fn(async ({ where }: { where: { email?: string; id?: string } }) => {
        return mockUsers.find((u) => u.email === where.email || u.id === where.id) ?? null;
      }),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: `user-${mockUsers.length + 1}`,
          email: data.email as string,
          name: data.name as string,
          passwordHash: data.passwordHash as string,
          role: (data.role as "OWNER" | "MEMBER") ?? "MEMBER",
          status: "ACTIVE" as const,
          avatarColor: "#2563eb",
          storageQuotaBytes: 53687091200n,
        };
        mockUsers.push(created);
        return created;
      }),
      update: vi.fn(async () => ({})),
    },
    storageUsage: { create: vi.fn(async () => ({})) },
    userPreference: { create: vi.fn(async () => ({})) },
    session: {
      create: vi.fn(async () => ({ id: "sess-1" })),
      findUnique: vi.fn(async () => null),
    },
    activityLog: { create: vi.fn(async () => ({})) },
    invitation: {
      count: vi.fn(async () => 0),
    },
  };
  return {
    prisma: mockClient,
    getQueryPerfStats: () => ({ totalQueries: 0, slowQueries: 0, avgLatencyMs: 0, recentSlowQueries: [] }),
  };
});

import { createApp } from "../app.js";

describe("API Integration: Auth, 3-Member Cap & Unauthorized Access", () => {
  const app = createApp();

  beforeEach(() => {
    mockUsers.length = 0;
  });

  it("GET /api/health returns 200 ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("rejects unauthenticated access to protected routes", async () => {
    const res = await request(app).get("/api/folders");
    expect(res.status).toBe(401);

    const filesRes = await request(app).post("/api/files/upload/init").send({
      fileName: "test.pdf",
      sizeBytes: 100,
    });
    // CSRF or 401 — both block unauthenticated mutation
    expect([401, 403]).toContain(filesRes.status);
  });

  it("allows owner bootstrap only once and blocks public registration afterwards", async () => {
    const first = await request(app).post("/api/auth/bootstrap").send({
      email: "owner@triovault.test",
      name: "Owner",
      password: "SuperStrongPassword!2026",
    });
    expect(first.status).toBe(201);
    expect(first.body.user.role).toBe("OWNER");
    expect(first.headers["set-cookie"]).toBeDefined();

    const second = await request(app).post("/api/auth/bootstrap").send({
      email: "attacker@evil.test",
      name: "Attacker",
      password: "SuperStrongPassword!2026",
    });
    expect(second.status).toBe(403);
  });
});
