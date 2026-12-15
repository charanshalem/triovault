import { Router, type Response } from "express";
import { z } from "zod";
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  env,
} from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { authRateLimiter } from "../middleware/rateLimit.js";
import {
  acceptInvitation,
  bootstrapOwner,
  isBootstrapRequired,
  loginWithPassword,
  revokeAllUserSessions,
  revokeSession,
} from "../services/authService.js";
import { serializeBigInt } from "../utils/serialize.js";

export const authRouter = Router();

function setAuthCookies(res: Response, rawToken: string, csrfToken: string, expiresAt: Date) {
  const isProd = env.NODE_ENV === "production";
  res.cookie(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    expires: expiresAt,
    path: "/",
    ...(env.COOKIE_DOMAIN && env.COOKIE_DOMAIN !== "localhost" ? { domain: env.COOKIE_DOMAIN } : {}),
  });

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure: isProd,
    sameSite: "lax",
    expires: expiresAt,
    path: "/",
    ...(env.COOKIE_DOMAIN && env.COOKIE_DOMAIN !== "localhost" ? { domain: env.COOKIE_DOMAIN } : {}),
  });
}

function clearAuthCookies(res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
  res.clearCookie(CSRF_COOKIE_NAME, { path: "/" });
}

authRouter.get("/status", async (_req, res, next) => {
  try {
    const needsBootstrap = await isBootstrapRequired();
    res.json({ needsBootstrap });
  } catch (err) {
    next(err);
  }
});

const bootstrapSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80),
  password: z.string().min(12, "Password must be at least 12 characters").max(128),
});

authRouter.post("/bootstrap", authRateLimiter, async (req, res, next) => {
  try {
    const body = bootstrapSchema.parse(req.body);
    const result = await bootstrapOwner({
      ...body,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
    });
    setAuthCookies(res, result.rawToken, result.csrfToken, result.expiresAt);
    res.status(201).json(
      serializeBigInt({
        user: {
          id: result.user.id,
          email: result.user.email,
          name: result.user.name,
          role: result.user.role,
          avatarColor: result.user.avatarColor,
          storageQuotaBytes: result.user.storageQuotaBytes,
        },
        csrfToken: result.csrfToken,
      })
    );
  } catch (err) {
    next(err);
  }
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post("/login", authRateLimiter, async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const result = await loginWithPassword({
      ...body,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
    });
    setAuthCookies(res, result.rawToken, result.csrfToken, result.expiresAt);
    res.json(
      serializeBigInt({
        user: {
          id: result.user.id,
          email: result.user.email,
          name: result.user.name,
          role: result.user.role,
          avatarColor: result.user.avatarColor,
          storageQuotaBytes: result.user.storageQuotaBytes,
        },
        csrfToken: result.csrfToken,
      })
    );
  } catch (err) {
    next(err);
  }
});

const acceptInviteSchema = z.object({
  token: z.string().min(16),
  name: z.string().min(2).max(80),
  password: z.string().min(12, "Password must be at least 12 characters").max(128),
});

authRouter.post("/accept-invite", authRateLimiter, async (req, res, next) => {
  try {
    const body = acceptInviteSchema.parse(req.body);
    const result = await acceptInvitation({
      ...body,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
    });
    setAuthCookies(res, result.rawToken, result.csrfToken, result.expiresAt);
    res.status(201).json(
      serializeBigInt({
        user: {
          id: result.user.id,
          email: result.user.email,
          name: result.user.name,
          role: result.user.role,
          avatarColor: result.user.avatarColor,
          storageQuotaBytes: result.user.storageQuotaBytes,
        },
        csrfToken: result.csrfToken,
      })
    );
  } catch (err) {
    next(err);
  }
});

authRouter.post("/logout", requireAuth, async (req, res, next) => {
  try {
    await revokeSession(req.auth!.sessionId);
    clearAuthCookies(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get("/me", requireAuth, async (req, res, next) => {
  try {
    const preferences = await prisma.userPreference.findUnique({
      where: { userId: req.auth!.user.id },
    });
    res.json(
      serializeBigInt({
        user: req.auth!.user,
        preferences,
        sessionId: req.auth!.sessionId,
      })
    );
  } catch (err) {
    next(err);
  }
});

authRouter.get("/sessions", requireAuth, async (req, res, next) => {
  try {
    const sessions = await prisma.session.findMany({
      where: {
        userId: req.auth!.user.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        userAgent: true,
        ipAddress: true,
        lastActiveAt: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { lastActiveAt: "desc" },
    });
    res.json({
      sessions: sessions.map((s) => ({
        ...s,
        isCurrent: s.id === req.auth!.sessionId,
      })),
    });
  } catch (err) {
    next(err);
  }
});

authRouter.delete("/sessions/:id", requireAuth, async (req, res, next) => {
  try {
    await revokeSession(String(req.params.id), req.auth!.user.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.post("/sessions/revoke-others", requireAuth, async (req, res, next) => {
  try {
    await revokeAllUserSessions(req.auth!.user.id, req.auth!.sessionId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
