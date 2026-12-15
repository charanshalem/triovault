"use client";

import { useEffect, useState } from "react";
import { Folder, RotateCcw, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, formatRelativeDate } from "@/lib/format";
import type { FileItem, FolderItem } from "@/lib/types";
import { AppShell } from "@/components/AppShell";
import { FileTypeIcon } from "@/components/FileIcon";

export default function TrashPage() {
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    api.analytics
      .trash()
      .then((res) => {
        setFolders(res.folders);
        setFiles(res.files);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Trash2 className="w-5 h-5 text-red-500" />
            <div>
              <h1 className="text-xl font-bold">Trash</h1>
              <p className="text-xs text-slate-400">
                Items in Trash are retained for 30 days before permanent deletion.
              </p>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="h-32 rounded-2xl bg-slate-200/60 dark:bg-zinc-800/60 animate-pulse" />
        ) : folders.length === 0 && files.length === 0 ? (
          <div className="p-12 text-center rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-slate-400">
            Trash is empty.
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-slate-100 dark:divide-zinc-800">
            {folders.map((folder) => (
              <div key={folder.id} className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Folder className="w-5 h-5 text-blue-500 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{folder.name}</div>
                    <div className="text-xs text-slate-400">
                      Trashed {folder.trashedAt ? formatRelativeDate(folder.trashedAt) : ""}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={async () => {
                      await api.folders.restore(folder.id);
                      load();
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-zinc-800"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restore
                  </button>
                  <button
                    onClick={async () => {
                      await api.folders.deletePermanent(folder.id);
                      load();
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium"
                  >
                    Delete Forever
                  </button>
                </div>
              </div>
            ))}
            {files.map((file) => (
              <div key={file.id} className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <FileTypeIcon category={file.category} extension={file.extension} className="w-5 h-5 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{file.name}</div>
                    <div className="text-xs text-slate-400">
                      {formatBytes(file.sizeBytes)} · Trashed {file.trashedAt ? formatRelativeDate(file.trashedAt) : ""}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={async () => {
                      await api.files.restore(file.id);
                      load();
                    }}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-zinc-800"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restore
                  </button>
                  <button
                    onClick={async () => {
                      await api.files.deletePermanent(file.id);
                      load();
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-medium"
                  >
                    Delete Forever
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
