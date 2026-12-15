"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Folder, FolderHeart } from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import type { FileItem, FolderItem } from "@/lib/types";
import { useVault } from "@/context/VaultContext";
import { AppShell } from "@/components/AppShell";
import { FileTypeIcon } from "@/components/FileIcon";

export default function FavoritesPage() {
  const router = useRouter();
  const { openPreview } = useVault();
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.favorites
      .list()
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
          <FolderHeart className="w-5 h-5 text-rose-500" />
          <h1 className="text-xl font-bold">Favorites</h1>
        </div>

        {loading ? (
          <div className="h-32 rounded-2xl bg-slate-200/60 dark:bg-zinc-800/60 animate-pulse" />
        ) : folders.length === 0 && files.length === 0 ? (
          <div className="p-12 text-center rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-slate-400">
            No favorites yet. Right-click any file or folder to add it to Favorites.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {folders.map((folder) => (
              <button
                key={folder.id}
                onClick={() => router.push(`/files/${folder.id}`)}
                className="flex items-center gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-blue-400 text-left"
              >
                <Folder className="w-6 h-6 text-blue-500 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{folder.name}</div>
                  <div className="text-xs text-slate-400">Folder</div>
                </div>
              </button>
            ))}
            {files.map((file) => (
              <button
                key={file.id}
                onClick={() => openPreview(file, files)}
                className="flex items-center gap-3 p-3.5 rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-blue-400 text-left"
              >
                <FileTypeIcon category={file.category} extension={file.extension} className="w-6 h-6 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{file.name}</div>
                  <div className="text-xs text-slate-400">{formatBytes(file.sizeBytes)}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
