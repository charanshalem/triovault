"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Folder, Share2 } from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, formatRelativeDate } from "@/lib/format";
import type { FileItem, FolderItem } from "@/lib/types";
import { useVault } from "@/context/VaultContext";
import { AppShell } from "@/components/AppShell";
import { FileTypeIcon } from "@/components/FileIcon";

export default function SharedWithMePage() {
  const router = useRouter();
  const { openPreview } = useVault();
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.shares
      .withMe()
      .then((res) => {
        setFolders(res.folders);
        setFiles(res.files);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center gap-2.5">
          <Share2 className="w-5 h-5 text-blue-500" />
          <h1 className="text-xl font-bold">Shared With Me</h1>
        </div>

        {loading ? (
          <div className="h-32 rounded-2xl bg-slate-200/60 dark:bg-zinc-800/60 animate-pulse" />
        ) : folders.length === 0 && files.length === 0 ? (
          <div className="p-12 text-center rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-slate-400">
            Nothing has been shared with you yet.
          </div>
        ) : (
          <div className="space-y-6">
            {folders.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {folders.map((folder) => (
                  <button
                    key={folder.id}
                    onClick={() => router.push(`/files/${folder.id}`)}
                    className="flex items-center justify-between p-4 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-blue-400 text-left transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Folder className="w-7 h-7 text-blue-500 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{folder.name}</div>
                        <div className="text-xs text-slate-400">By {folder.owner?.name}</div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[11px] bg-blue-50 dark:bg-blue-500/10 text-blue-600">
                      {folder.permission}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {files.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {files.map((file) => (
                  <button
                    key={file.id}
                    onClick={() => openPreview(file, files)}
                    className="flex items-center justify-between p-4 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-blue-400 text-left transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FileTypeIcon category={file.category} extension={file.extension} className="w-6 h-6 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{file.name}</div>
                        <div className="text-xs text-slate-400">
                          {formatBytes(file.sizeBytes)} · {formatRelativeDate(file.updatedAt)}
                        </div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[11px] bg-blue-50 dark:bg-blue-500/10 text-blue-600">
                      {file.permission}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
