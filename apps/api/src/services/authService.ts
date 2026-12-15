import argon2 from "argon2";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { env, MAX_AUTHORIZED_MEMBERS } from "../config/env.js";
import { generateSecureToken, hashToken } from "../utils/crypto.js";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "../utils/errors.js";
import { logActivity } from "./activityService.js";

const ARGON2_OPTIONS: argon2.Options & { raw?: false } = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
};

const AVATAR_COLORS = ["#2563eb", "#7c3aed", "#059669"];

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  return argon2.verify(hash, password);
}

export async function isBootstrapRequired(): Promise<boolean> {
  const count = await prisma.user.count();
  return count === 0;
}

export async function bootstrapOwner(params: {
  email: string;
  name: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const passwordHash = await hashPassword(params.password);

  const user = await prisma.$transaction(
    async (tx) => {
      const existingCount = await tx.user.count();
      if (existingCount > 0) {
        throw new ForbiddenError("Vault has already been initialized. Public registration is disabled.");
      }

      const created = await tx.user.create({
        data: {
          email: normalizedEmail,
          name: params.name.trim(),
          passwordHash,
          role: "OWNER",
          status: "ACTIVE",
          avatarColor: AVATAR_COLORS[0],
          storageQuotaBytes: BigInt(env.DEFAULT_MEMBER_QUOTA_BYTES),
          lastLoginAt: new Date(),
        },
      });

      await tx.storageUsage.create({ data: { userId: created.id } });
      await tx.userPreference.create({ data: { userId: created.id } });
      return created;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  const session = await createSession({
    userId: user.id,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  await logActivity({
    userId: user.id,
    action: "OWNER_BOOTSTRAPPED",
    targetType: "USER",
    targetId: user.id,
    targetName: user.email,
    ipAddress: params.ipAddress,
  });

  return { user, ...session };
}

export async function loginWithPassword(params: {
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (!user) {
    throw new UnauthorizedError("Invalid email or password");
  }
  if (user.status !== "ACTIVE") {
    throw new ForbiddenError("This account has been deactivated by the owner");
  }

  const valid = await verifyPassword(user.passwordHash, params.password);
  if (!valid) {
    throw new UnauthorizedError("Invalid email or password");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const session = await createSession({
    userId: user.id,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  await logActivity({
    userId: user.id,
    action: "LOGIN",
    targetType: "SESSION",
    targetId: session.sessionId,
    ipAddress: params.ipAddress,
  });

  return { user, ...session };
}

export async function acceptInvitation(params: {
  token: string;
  name: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const tokenHash = hashToken(params.token);
  const passwordHash = await hashPassword(params.password);

  const user = await prisma.$transaction(
    async (tx) => {
      const invite = await tx.invitation.findUnique({
        where: { tokenHash },
      });

      if (!invite) {
        throw new NotFoundError("Invitation not found");
      }
      if (invite.status !== "PENDING") {
        throw new BadRequestError(`Invitation is already ${invite.status.toLowerCase()}`);
      }
      if (invite.expiresAt <= new Date()) {
        await tx.invitation.update({
          where: { id: invite.id },
          data: { status: "EXPIRED" },
        });
        throw new BadRequestError("Invitation has expired");
      }

      const activeCount = await tx.user.count({
        where: { status: "ACTIVE" },
      });
      if (activeCount >= MAX_AUTHORIZED_MEMBERS) {
        throw new ConflictError(
          `TRIOVAULT is strictly limited to ${MAX_AUTHORIZED_MEMBERS} active members`
        );
      }

      const existingEmail = await tx.user.findUnique({
        where: { email: invite.email },
      });
      if (existingEmail) {
        throw new ConflictError("An account with this email already exists");
      }

      const totalUsers = await tx.user.count();
      const created = await tx.user.create({
        data: {
          email: invite.email,
          name: params.name.trim(),
          passwordHash,
          role: "MEMBER",
          status: "ACTIVE",
          avatarColor: AVATAR_COLORS[totalUsers % AVATAR_COLORS.length],
          storageQuotaBytes: BigInt(env.DEFAULT_MEMBER_QUOTA_BYTES),
          lastLoginAt: new Date(),
        },
      });

      await tx.storageUsage.create({ data: { userId: created.id } });
      await tx.userPreference.create({ data: { userId: created.id } });
      await tx.invitation.update({
        where: { id: invite.id },
        data: { status: "ACCEPTED", acceptedAt: new Date() },
      });

      return created;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  const session = await createSession({
    userId: user.id,
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  await logActivity({
    userId: user.id,
    action: "INVITATION_ACCEPTED",
    targetType: "USER",
    targetId: user.id,
    targetName: user.email,
    ipAddress: params.ipAddress,
  });

  return { user, ...session };
}

export async function createSession(params: {
  userId: string;
  ipAddress?: string;
  userAgent?: string;
}) {
  const rawToken = generateSecureToken(32);
  const csrfToken = generateSecureToken(24);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);

  const session = await prisma.session.create({
    data: {
      tokenHash,
      userId: params.userId,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent?.slice(0, 255),
      expiresAt,
    },
  });

  return {
    sessionId: session.id,
    rawToken,
    csrfToken,
    expiresAt,
  };
}

export async function revokeSession(sessionId: string, userId?: string) {
  const session = await prisma.session.findUnique({ where: { id: sessionId } });
  if (!session) throw new NotFoundError("Session not found");
  if (userId && session.userId !== userId) {
    throw new ForbiddenError("Cannot revoke another user's session");
  }
  await prisma.session.update({
    where: { id: sessionId },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllUserSessions(userId: string, exceptSessionId?: string) {
  await prisma.session.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  });
}
