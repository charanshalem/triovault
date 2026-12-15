"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Folder,
  FolderPlus,
  HardDrive,
  Search,
  Sparkles,
  Upload,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, formatRelativeDate } from "@/lib/format";
import type { ActivityLogItem, FileItem, FolderItem, StorageUsageSummary, User } from "@/lib/types";
import { useVault } from "@/context/VaultContext";
import { AppShell } from "@/components/AppShell";
import { FileTypeIcon } from "@/components/FileIcon";

export default function DashboardPage() {
  const router = useRouter();
  const { user, setSearchOpen, enqueueFiles, openPreview, onUploadCompleteSubscribe } = useVault();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<{
    storage: {
      personal: StorageUsageSummary;
      personalQuotaBytes: number;
      vaultTotalBytes: number;
      vaultQuotaBytes: number;
      members: Array<User & { storageUsage?: StorageUsageSummary | null }>;
    };
    recentFiles: FileItem[];
    frequentFiles: FileItem[];
    sharedFolders: FolderItem[];
    recentActivity: ActivityLogItem[];
  } | null>(null);

  const load = () => {
    api.analytics
      .dashboard()
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    return onUploadCompleteSubscribe(load);
  }, [onUploadCompleteSubscribe]);

  const personalUsed = data?.storage.personal.totalBytes ?? 0;
  const personalQuota = data?.storage.personalQuotaBytes ?? 1;
  const pct = Math.min(100, Math.round((personalUsed / personalQuota) * 100));

  return (
    <AppShell>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) enqueueFiles(e.target.files, null);
          e.target.value = "";
        }}
      />

      <div className="max-w-7xl mx-auto space-y-6">
        {/* Welcome & Quick Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Welcome back, {user?.name}
            </h1>
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              Your encrypted private cloud drive — fast, minimal, and exclusive to 3 members.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-zinc-800 transition"
            >
              <Search className="w-4 h-4 text-slate-400" />
              Search
            </button>
            <button
              onClick={() => router.push("/files")}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-zinc-800 transition"
            >
              <FolderPlus className="w-4 h-4 text-blue-500" />
              New Folder
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-sm transition"
            >
              <Upload className="w-4 h-4" />
              Upload Files
            </button>
          </div>
        </div>

        {/* Storage Analytics Card */}
        {loading ? (
          <div className="h-40 rounded-2xl bg-slate-200/60 dark:bg-zinc-800/60 animate-pulse" />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600">
                    <HardDrive className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold">Storage Usage</div>
                    <div className="text-xs text-slate-400">
                      {formatBytes(personalUsed)} of {formatBytes(personalQuota)} used ({pct}%)
                    </div>
                  </div>
                </div>
                <div className="text-right text-xs text-slate-400">
                  <div>{data?.storage.personal.fileCount ?? 0} files</div>
                  <div>{data?.storage.personal.folderCount ?? 0} folders</div>
                </div>
              </div>

              <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-500 transition-all"
                  style={{ width: `${Math.max(pct, 2)}%` }}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {[
                  { label: "Documents", bytes: data?.storage.personal.documentBytes ?? 0, color: "bg-blue-500" },
                  { label: "Images", bytes: data?.storage.personal.imageBytes ?? 0, color: "bg-sky-500" },
                  { label: "Videos", bytes: data?.storage.personal.videoBytes ?? 0, color: "bg-purple-500" },
                  { label: "Other", bytes: (data?.storage.personal.audioBytes ?? 0) + (data?.storage.personal.otherBytes ?? 0), color: "bg-amber-500" },
                ].map((cat) => (
                  <div key={cat.label} className="p-2.5 rounded-xl bg-slate-50 dark:bg-zinc-800/50">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                      <span className={`w-2 h-2 rounded-full ${cat.color}`} />
                      {cat.label}
                    </div>
                    <div className="text-sm font-semibold mt-0.5">{formatBytes(cat.bytes)}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Member-wise storage */}
            <div className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
              <div className="text-sm font-semibold">Vault Members (Max 3)</div>
              <div className="space-y-2.5">
                {data?.storage.members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                        style={{ backgroundColor: m.avatarColor }}
                      >
                        {m.name.slice(0, 2).toUpperCase()}
                      </div>
                      <span className="font-medium truncate">{m.name}</span>
                    </div>
                    <span className="text-slate-400 shrink-0">
                      {formatBytes(m.storageUsage?.totalBytes ?? 0)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Recent Files & Frequently Accessed */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {/* Recent Files */}
            <section className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Recent Files</h2>
                <button
                  onClick={() => router.push("/recent")}
                  className="text-xs text-blue-600 hover:underline"
                >
                  View all
                </button>
              </div>
              {!data?.recentFiles.length ? (
                <p className="text-xs text-slate-400 py-4">No files uploaded yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {data.recentFiles.map((file) => (
                    <button
                      key={file.id}
                      onClick={() => openPreview(file, data.recentFiles)}
                      className="flex items-center gap-3 p-2.5 rounded-xl border border-slate-100 dark:border-zinc-800 hover:bg-slate-50 dark:hover:bg-zinc-800/60 text-left transition"
                    >
                      <FileTypeIcon category={file.category} extension={file.extension} className="w-5 h-5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium truncate">{file.name}</div>
                        <div className="text-[11px] text-slate-400">
                          {formatBytes(file.sizeBytes)} · {formatRelativeDate(file.createdAt)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Frequently Accessed & Shared Folders */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <section className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  Frequently Accessed
                </div>
                {!data?.frequentFiles.length ? (
                  <p className="text-xs text-slate-400">Open files to see top accessed items.</p>
                ) : (
                  <div className="space-y-2">
                    {data.frequentFiles.map((f) => (
                      <button
                        key={f.id}
                        onClick={() => openPreview(f, data.frequentFiles)}
                        className="w-full flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-zinc-800 text-left text-xs"
                      >
                        <span className="truncate font-medium">{f.name}</span>
                        <span className="text-slate-400 shrink-0">{f.accessCount} views</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
                <div className="text-sm font-semibold">Shared Folders</div>
                {!data?.sharedFolders.length ? (
                  <p className="text-xs text-slate-400">No shared folders yet.</p>
                ) : (
                  <div className="space-y-2">
                    {data.sharedFolders.map((folder) => (
                      <button
                        key={folder.id}
                        onClick={() => router.push(`/files/${folder.id}`)}
                        className="w-full flex items-center justify-between gap-2 p-2 rounded-xl hover:bg-slate-50 dark:hover:bg-zinc-800 text-left text-xs"
                      >
                        <span className="flex items-center gap-2 truncate font-medium">
                          <Folder className="w-4 h-4 text-blue-500 shrink-0" />
                          {folder.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-blue-50 dark:bg-blue-500/10 text-blue-600">
                          {folder.permission}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* Recent Activity */}
          <section className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Activity className="w-4 h-4 text-blue-500" />
              Recent Activity
            </div>
            {!data?.recentActivity.length ? (
              <p className="text-xs text-slate-400">No recent activity.</p>
            ) : (
              <div className="space-y-3">
                {data.recentActivity.map((log) => (
                  <div key={log.id} className="flex items-start gap-2.5 text-xs">
                    <div
                      className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0 mt-0.5"
                      style={{ backgroundColor: log.user?.avatarColor || "#3b82f6" }}
                    >
                      {(log.user?.name || "U").slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-slate-700 dark:text-zinc-200">
                        <span className="font-medium">{log.user?.name}</span>{" "}
                        <span className="text-slate-500">{log.action.toLowerCase().replace(/_/g, " ")}</span>{" "}
                        {log.targetName && <span className="font-medium">{log.targetName}</span>}
                      </div>
                      <div className="text-[11px] text-slate-400">{formatRelativeDate(log.createdAt)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
