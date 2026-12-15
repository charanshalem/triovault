"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Folder, Search, X } from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, formatRelativeDate } from "@/lib/format";
import type { FileCategory, FileItem, FolderItem } from "@/lib/types";
import { useVault } from "@/context/VaultContext";
import { FileTypeIcon } from "./FileIcon";

const CATEGORIES: Array<{ label: string; value: FileCategory | "" }> = [
  { label: "All", value: "" },
  { label: "Documents", value: "DOCUMENT" },
  { label: "Images", value: "IMAGE" },
  { label: "Videos", value: "VIDEO" },
  { label: "Audio", value: "AUDIO" },
  { label: "Archives", value: "ARCHIVE" },
];

export function SearchModal() {
  const { searchOpen, setSearchOpen, openPreview } = useVault();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FileCategory | "">("");
  const [extension, setExtension] = useState("");
  const [loading, setLoading] = useState(false);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);

  useEffect(() => {
    if (!searchOpen) return;
    const timer = setTimeout(async () => {
      if (!query.trim() && !category && !extension.trim()) {
        setFiles([]);
        setFolders([]);
        return;
      }
      setLoading(true);
      try {
        const res = await api.search({
          q: query.trim() || undefined,
          category: category || undefined,
          extension: extension.trim() || undefined,
        });
        setFiles(res.files);
        setFolders(res.folders);
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [query, category, extension, searchOpen]);

  if (!searchOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-sm pt-20 px-4"
      onClick={() => setSearchOpen(false)}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200 dark:border-zinc-800">
          <Search className="w-5 h-5 text-slate-400 shrink-0" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search files and folders across TRIOVAULT..."
            className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
          />
          <button
            onClick={() => setSearchOpen(false)}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-slate-100 dark:border-zinc-800/80 bg-slate-50/70 dark:bg-zinc-950/40">
          {CATEGORIES.map((c) => (
            <button
              key={c.label}
              onClick={() => setCategory(c.value)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition ${
                category === c.value
                  ? "bg-blue-600 text-white"
                  : "bg-white dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-700"
              }`}
            >
              {c.label}
            </button>
          ))}
          <input
            type="text"
            value={extension}
            onChange={(e) => setExtension(e.target.value)}
            placeholder="ext (e.g. pdf)"
            className="ml-auto w-28 px-2.5 py-1 rounded-lg text-xs bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 outline-none"
          />
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {loading && (
            <div className="p-6 text-center text-xs text-slate-400">Searching vault...</div>
          )}

          {!loading && folders.length === 0 && files.length === 0 && (
            <div className="p-8 text-center text-sm text-slate-400">
              {query || category || extension
                ? "No matching files or folders found."
                : "Type a file name, extension, or pick a category filter."}
            </div>
          )}

          {folders.length > 0 && (
            <div className="mb-2">
              <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Folders
              </div>
              {folders.map((folder) => (
                <button
                  key={folder.id}
                  onClick={() => {
                    setSearchOpen(false);
                    router.push(`/files/${folder.id}`);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-800 text-left transition"
                >
                  <Folder className="w-5 h-5 text-blue-500 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{folder.name}</div>
                    <div className="text-xs text-slate-400">
                      {folder.owner?.name} · {formatRelativeDate(folder.updatedAt)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}

          {files.length > 0 && (
            <div>
              <div className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Files
              </div>
              {files.map((file) => (
                <button
                  key={file.id}
                  onClick={() => {
                    setSearchOpen(false);
                    openPreview(file, files);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-800 text-left transition"
                >
                  <FileTypeIcon category={file.category} extension={file.extension} className="w-5 h-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{file.name}</div>
                    <div className="text-xs text-slate-400">
                      {formatBytes(file.sizeBytes)} · {file.owner?.name} · {formatRelativeDate(file.updatedAt)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-100 dark:border-zinc-800 text-[11px] text-slate-400 flex justify-between">
          <span>Indexed PostgreSQL search</span>
          <span>ESC to close</span>
        </div>
      </div>
    </div>
  );
}
