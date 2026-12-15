import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { env, MAX_AUTHORIZED_MEMBERS } from "../config/env.js";
import { generateSecureToken, hashToken } from "../utils/crypto.js";
import { ConflictError, ForbiddenError, NotFoundError } from "../utils/errors.js";
import { logActivity } from "./activityService.js";
import { revokeAllUserSessions } from "./authService.js";

export async function listMembersAndInvites() {
  const [members, invitations] = await Promise.all([
    prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        avatarColor: true,
        storageQuotaBytes: true,
        lastLoginAt: true,
        createdAt: true,
        storageUsage: true,
        _count: {
          select: {
            sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } },
          },
        },
      },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    }),
    prisma.invitation.findMany({
      where: { status: "PENDING", expiresAt: { gt: new Date() } },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return {
    members,
    invitations,
    maxMembers: MAX_AUTHORIZED_MEMBERS,
    slotsRemaining: Math.max(
      0,
      MAX_AUTHORIZED_MEMBERS -
        members.filter((m) => m.status === "ACTIVE").length -
        invitations.length
    ),
  };
}

export async function createMemberInvitation(params: {
  ownerId: string;
  email: string;
  ipAddress?: string;
}) {
  const normalizedEmail = params.email.trim().toLowerCase();
  const rawToken = generateSecureToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + env.INVITE_TTL_HOURS * 60 * 60 * 1000);

  const invitation = await prisma.$transaction(
    async (tx) => {
      const existingUser = await tx.user.findUnique({
        where: { email: normalizedEmail },
      });
      if (existingUser) {
        throw new ConflictError("A member with this email already exists");
      }

      const activeMembersCount = await tx.user.count({
        where: { status: "ACTIVE" },
      });
      const pendingInvitesCount = await tx.invitation.count({
        where: {
          status: "PENDING",
          expiresAt: { gt: new Date() },
        },
      });

      if (activeMembersCount + pendingInvitesCount >= MAX_AUTHORIZED_MEMBERS) {
        throw new ConflictError(
          `Cannot invite more members: TRIOVAULT allows at most ${MAX_AUTHORIZED_MEMBERS} active members/pending invitations`
        );
      }

      return tx.invitation.create({
        data: {
          email: normalizedEmail,
          tokenHash,
          invitedById: params.ownerId,
          role: "MEMBER",
          status: "PENDING",
          expiresAt,
        },
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  await logActivity({
    userId: params.ownerId,
    action: "INVITATION_CREATED",
    targetType: "INVITATION",
    targetId: invitation.id,
    targetName: normalizedEmail,
    ipAddress: params.ipAddress,
  });

  return {
    invitation: {
      id: invitation.id,
      email: invitation.email,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
    },
    inviteToken: rawToken,
    inviteUrl: `${env.FRONTEND_URL}/invite/${rawToken}`,
  };
}

export async function revokeInvitation(ownerId: string, invitationId: string, ipAddress?: string) {
  const invite = await prisma.invitation.findUnique({ where: { id: invitationId } });
  if (!invite) throw new NotFoundError("Invitation not found");
  await prisma.invitation.update({
    where: { id: invitationId },
    data: { status: "REVOKED" },
  });
  await logActivity({
    userId: ownerId,
    action: "INVITATION_REVOKED",
    targetType: "INVITATION",
    targetId: invitationId,
    targetName: invite.email,
    ipAddress,
  });
}

export async function deactivateMember(ownerId: string, targetUserId: string, ipAddress?: string) {
  if (ownerId === targetUserId) {
    throw new ForbiddenError("Owner cannot deactivate their own account");
  }
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) throw new NotFoundError("Member not found");
  if (target.role === "OWNER") {
    throw new ForbiddenError("Cannot deactivate an owner account");
  }

  await prisma.user.update({
    where: { id: targetUserId },
    data: { status: "DEACTIVATED", deactivatedAt: new Date() },
  });

  await revokeAllUserSessions(targetUserId);

  await logActivity({
    userId: ownerId,
    action: "MEMBER_DEACTIVATED",
    targetType: "USER",
    targetId: targetUserId,
    targetName: target.email,
    ipAddress,
  });
}

export async function reactivateMember(ownerId: string, targetUserId: string, ipAddress?: string) {
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) throw new NotFoundError("Member not found");

  await prisma.$transaction(
    async (tx) => {
      const activeCount = await tx.user.count({ where: { status: "ACTIVE" } });
      if (activeCount >= MAX_AUTHORIZED_MEMBERS) {
        throw new ConflictError(
          `Cannot reactivate: TRIOVAULT is limited to ${MAX_AUTHORIZED_MEMBERS} active members`
        );
      }
      await tx.user.update({
        where: { id: targetUserId },
        data: { status: "ACTIVE", deactivatedAt: null },
      });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  await logActivity({
    userId: ownerId,
    action: "MEMBER_REACTIVATED",
    targetType: "USER",
    targetId: targetUserId,
    targetName: target.email,
    ipAddress,
  });
}
