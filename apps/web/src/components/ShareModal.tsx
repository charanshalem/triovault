"use client";

import { useEffect, useState } from "react";
import { Share2, Trash2, X } from "lucide-react";
import { api } from "@/lib/api";
import type { SharePermission, User } from "@/lib/types";
import { useVault } from "@/context/VaultContext";

export function ShareModal({
  target,
  onClose,
}: {
  target: { type: "file" | "folder"; id: string; name: string } | null;
  onClose: () => void;
}) {
  const { user } = useVault();
  const [members, setMembers] = useState<User[]>([]);
  const [shares, setShares] = useState<Array<{ id: string; userId: string; permission: SharePermission; user: User }>>([]);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [permission, setPermission] = useState<SharePermission>("VIEWER");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!target) return;
    setLoading(true);
    Promise.all([
      api.members.list(),
      target.type === "folder" ? api.folders.shares(target.id) : api.files.shares(target.id),
    ])
      .then(([mRes, sRes]) => {
        const otherMembers = mRes.members.filter((m) => m.id !== user?.id && m.status === "ACTIVE");
        setMembers(otherMembers);
        setShares(sRes.shares);
        if (otherMembers.length > 0) setSelectedUserId(otherMembers[0].id);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [target, user?.id]);

  if (!target) return null;

  const handleShare = async () => {
    if (!selectedUserId) return;
    if (target.type === "folder") {
      await api.folders.share(target.id, selectedUserId, permission);
      const sRes = await api.folders.shares(target.id);
      setShares(sRes.shares);
    } else {
      await api.files.share(target.id, selectedUserId, permission);
      const sRes = await api.files.shares(target.id);
      setShares(sRes.shares);
    }
  };

  const handleUnshare = async (userId: string) => {
    if (target.type === "folder") {
      await api.folders.unshare(target.id, userId);
    } else {
      await api.files.unshare(target.id, userId);
    }
    setShares((prev) => prev.filter((s) => s.userId !== userId));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-zinc-800">
          <div className="flex items-center gap-2 font-semibold text-sm truncate">
            <Share2 className="w-4 h-4 text-blue-500 shrink-0" />
            <span className="truncate">Share &ldquo;{target.name}&rdquo;</span>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {members.length === 0 ? (
            <p className="text-xs text-slate-500">
              No other active members in your vault yet. Invite up to 2 friends in the Members tab.
            </p>
          ) : (
            <div className="flex gap-2">
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 outline-none"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.email})
                  </option>
                ))}
              </select>
              <select
                value={permission}
                onChange={(e) => setPermission(e.target.value as SharePermission)}
                className="px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 outline-none"
              >
                <option value="VIEWER">Viewer</option>
                <option value="EDITOR">Editor</option>
              </select>
              <button
                onClick={handleShare}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium"
              >
                Share
              </button>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              People with access
            </div>
            {loading ? (
              <div className="text-xs text-slate-400">Loading...</div>
            ) : shares.length === 0 ? (
              <div className="text-xs text-slate-400">Private — only you can access this item.</div>
            ) : (
              shares.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 dark:bg-zinc-800/60"
                >
                  <div>
                    <div className="text-sm font-medium">{s.user.name}</div>
                    <div className="text-xs text-slate-400">{s.user.email}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300">
                      {s.permission}
                    </span>
                    <button
                      onClick={() => handleUnshare(s.userId)}
                      className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-500/10 text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
