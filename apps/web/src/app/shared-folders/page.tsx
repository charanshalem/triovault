"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Folder, FolderOpen } from "lucide-react";
import { api } from "@/lib/api";
import type { FolderItem } from "@/lib/types";
import { AppShell } from "@/components/AppShell";

export default function SharedFoldersPage() {
  const router = useRouter();
  const [ownedShared, setOwnedShared] = useState<FolderItem[]>([]);
  const [sharedWithMe, setSharedWithMe] = useState<FolderItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.shares
      .sharedFolders()
      .then((res) => {
        setOwnedShared(res.ownedShared);
        setSharedWithMe(res.sharedWithMe);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center gap-2.5">
          <FolderOpen className="w-5 h-5 text-blue-500" />
          <h1 className="text-xl font-bold">Shared Folders</h1>
        </div>

        {loading ? (
          <div className="h-32 rounded-2xl bg-slate-200/60 dark:bg-zinc-800/60 animate-pulse" />
        ) : (
          <div className="space-y-6">
            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Shared by you ({ownedShared.length})
              </h2>
              {ownedShared.length === 0 ? (
                <p className="text-xs text-slate-400">You haven&apos;t shared any folders yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {ownedShared.map((f) => (
                    <button
                      key={f.id}
                      onClick={() => router.push(`/files/${f.id}`)}
                      className="flex items-center gap-3 p-4 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-blue-400 text-left"
                    >
                      <Folder className="w-7 h-7 text-blue-500 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{f.name}</div>
                        <div className="text-xs text-slate-400">
                          {(f._count?.files ?? 0) + (f._count?.children ?? 0)} items
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Shared with you ({sharedWithMe.length})
              </h2>
              {sharedWithMe.length === 0 ? (
                <p className="text-xs text-slate-400">No folders shared with you yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {sharedWithMe.map((f) => (
                    <button
                      key={f.id}
                      onClick={() => router.push(`/files/${f.id}`)}
                      className="flex items-center justify-between p-4 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-blue-400 text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Folder className="w-7 h-7 text-blue-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium truncate">{f.name}</div>
                          <div className="text-xs text-slate-400">Owner: {f.owner?.name}</div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[11px] bg-blue-50 dark:bg-blue-500/10 text-blue-600">
                        {f.permission}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
