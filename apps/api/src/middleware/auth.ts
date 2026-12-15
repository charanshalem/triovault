import type { Request, Response, NextFunction } from "express";
import type { MemberRole, MemberStatus } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { SESSION_COOKIE_NAME } from "../config/env.js";
import { hashToken } from "../utils/crypto.js";
import { ForbiddenError, UnauthorizedError } from "../utils/errors.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: MemberRole;
  status: MemberStatus;
  avatarColor: string;
  storageQuotaBytes: bigint;
}

declare global {
  namespace Express {
    interface Request {
      auth?: {
        user: AuthenticatedUser;
        sessionId: string;
      };
    }
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (!rawToken) {
      throw new UnauthorizedError("Missing session cookie");
    }

    const tokenHash = hashToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            status: true,
            avatarColor: true,
            storageQuotaBytes: true,
          },
        },
      },
    });

    if (!session) {
      throw new UnauthorizedError("Invalid session");
    }
    if (session.revokedAt !== null) {
      throw new UnauthorizedError("Session has been revoked");
    }
    if (session.expiresAt <= new Date()) {
      throw new UnauthorizedError("Session has expired");
    }
    if (session.user.status !== "ACTIVE") {
      throw new ForbiddenError("Account has been deactivated");
    }

    req.auth = {
      user: session.user,
      sessionId: session.id,
    };

    // Update lastActiveAt at most once every 5 minutes to avoid DB write amplification
    const fiveMinAgo = Date.now() - 5 * 60 * 1000;
    if (session.lastActiveAt.getTime() < fiveMinAgo) {
      prisma.session
        .update({
          where: { id: session.id },
          data: { lastActiveAt: new Date() },
        })
        .catch(() => {});
    }

    next();
  } catch (err) {
    next(err);
  }
}

export function requireOwner(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth) {
    return next(new UnauthorizedError());
  }
  if (req.auth.user.role !== "OWNER") {
    return next(new ForbiddenError("Only the vault owner can perform this action"));
  }
  next();
}
