"use client";

import { useEffect, useState } from "react";
import { Copy, Shield, UserPlus, UserX, UserCheck, Users } from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, formatRelativeDate } from "@/lib/format";
import type { ActivityLogItem, StorageUsageSummary, User } from "@/lib/types";
import { useVault } from "@/context/VaultContext";
import { AppShell } from "@/components/AppShell";

export default function MembersPage() {
  const { user } = useVault();
  const [members, setMembers] = useState<Array<User & { storageUsage?: StorageUsageSummary | null; _count?: { sessions: number } }>>([]);
  const [invitations, setInvitations] = useState<Array<{ id: string; email: string; expiresAt: string }>>([]);
  const [slotsRemaining, setSlotsRemaining] = useState(0);
  const [activity, setActivity] = useState<ActivityLogItem[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [createdInviteUrl, setCreatedInviteUrl] = useState("");
  const [error, setError] = useState("");

  const load = () => {
    api.members.list().then((res) => {
      setMembers(res.members);
      setInvitations(res.invitations);
      setSlotsRemaining(res.slotsRemaining);
    });
    api.members.activity().then((res) => setActivity(res.logs));
  };

  useEffect(() => {
    load();
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setCreatedInviteUrl("");
    try {
      const res = await api.members.invite(inviteEmail);
      setCreatedInviteUrl(res.inviteUrl);
      setInviteEmail("");
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create invitation");
    }
  };

  return (
    <AppShell>
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-blue-500" />
            <div>
              <h1 className="text-xl font-bold">Authorized Members (3 Max)</h1>
              <p className="text-xs text-slate-400">
                TRIOVAULT is strictly locked to 1 Owner + 2 Friends. Slots remaining: {slotsRemaining}.
              </p>
            </div>
          </div>
        </div>

        {/* Owner Invite Panel */}
        {user?.role === "OWNER" && (
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <UserPlus className="w-4 h-4 text-blue-500" />
              Invite Friend ({slotsRemaining} slot{slotsRemaining === 1 ? "" : "s"} available)
            </div>
            {error && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 text-xs text-red-600">{error}</div>
            )}
            <form onSubmit={handleInvite} className="flex gap-2">
              <input
                type="email"
                required
                disabled={slotsRemaining <= 0}
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder={slotsRemaining > 0 ? "friend@example.com" : "3-member limit reached"}
                className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={slotsRemaining <= 0}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold"
              >
                Generate Invite Link
              </button>
            </form>

            {createdInviteUrl && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-mono text-emerald-700 dark:text-emerald-300">
                  {createdInviteUrl}
                </span>
                <button
                  onClick={() => navigator.clipboard.writeText(createdInviteUrl)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy
                </button>
              </div>
            )}

            {invitations.length > 0 && (
              <div className="space-y-2 pt-2">
                <div className="text-xs font-semibold text-slate-400 uppercase">Pending Invitations</div>
                {invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-800/50 text-xs"
                  >
                    <span>{inv.email}</span>
                    <button
                      onClick={async () => {
                        await api.members.revokeInvite(inv.id);
                        load();
                      }}
                      className="text-red-500 hover:underline"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Members List */}
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-slate-100 dark:divide-zinc-800">
          {members.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-bold"
                  style={{ backgroundColor: m.avatarColor }}
                >
                  {m.name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    {m.name}
                    {m.role === "OWNER" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-blue-50 dark:bg-blue-500/10 text-blue-600">
                        <Shield className="w-3 h-3" /> Owner
                      </span>
                    )}
                    {m.status === "DEACTIVATED" && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] bg-red-50 text-red-600">
                        Deactivated
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400">
                    {m.email} · {formatBytes(m.storageUsage?.totalBytes ?? 0)} used ·{" "}
                    {m._count?.sessions ?? 0} active session(s)
                  </div>
                </div>
              </div>

              {user?.role === "OWNER" && m.role !== "OWNER" && (
                <div>
                  {m.status === "ACTIVE" ? (
                    <button
                      onClick={async () => {
                        await api.members.deactivate(m.id);
                        load();
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-red-200 text-red-600 text-xs font-medium hover:bg-red-50"
                    >
                      <UserX className="w-3.5 h-3.5" /> Deactivate
                    </button>
                  ) : (
                    <button
                      onClick={async () => {
                        await api.members.reactivate(m.id);
                        load();
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 text-emerald-600 text-xs font-medium hover:bg-emerald-50"
                    >
                      <UserCheck className="w-3.5 h-3.5" /> Reactivate
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Member Activity History */}
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
          <h2 className="text-sm font-semibold">Member Activity History</h2>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {activity.map((log) => (
              <div key={log.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-50 dark:border-zinc-800/50 last:border-0">
                <div>
                  <span className="font-medium">{log.user?.name}</span>{" "}
                  <span className="text-slate-500">{log.action.toLowerCase().replace(/_/g, " ")}</span>{" "}
                  {log.targetName && <span className="font-medium">{log.targetName}</span>}
                </div>
                <span className="text-slate-400">{formatRelativeDate(log.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
