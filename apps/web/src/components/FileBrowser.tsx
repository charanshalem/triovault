"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  Folder,
  FolderInput,
  FolderPlus,
  Grid,
  Heart,
  Info,
  List,
  MoreVertical,
  Share2,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes, formatRelativeDate } from "@/lib/format";
import type { FileItem, FolderItem } from "@/lib/types";
import { useVault } from "@/context/VaultContext";
import { FileTypeIcon } from "./FileIcon";
import { ShareModal } from "./ShareModal";

type SortBy = "name" | "modified" | "uploaded" | "size" | "type";

export function FileBrowser({ folderId }: { folderId: string | null }) {
  const router = useRouter();
  const { enqueueFiles, openPreview, onUploadCompleteSubscribe } = useVault();

  const [loading, setLoading] = useState(true);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id: string; name: string }>>([]);
  const [viewMode, setViewMode] = useState<"GRID" | "LIST">("GRID");
  const [sortBy, setSortBy] = useState<SortBy>("modified");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dragOver, setDragOver] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    type: "file" | "folder";
    item: FileItem | FolderItem;
  } | null>(null);

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renameTarget, setRenameTarget] = useState<{
    type: "file" | "folder";
    id: string;
    name: string;
  } | null>(null);
  const [shareTarget, setShareTarget] = useState<{
    type: "file" | "folder";
    id: string;
    name: string;
  } | null>(null);
  const [detailsFile, setDetailsFile] = useState<FileItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{
    label: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadFolder = useCallback(
    async (useCache = true) => {
      setLoading(true);
      try {
        const res = await api.folders.list(folderId, sortBy, sortOrder, useCache);
        setFolders(res.folders);
        setFiles(res.files);
        setBreadcrumbs(res.breadcrumbs);
        setSelectedIds(new Set());
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    },
    [folderId, sortBy, sortOrder]
  );

  useEffect(() => {
    loadFolder(true);
  }, [loadFolder]);

  useEffect(() => {
    return onUploadCompleteSubscribe(() => {
      loadFolder(false);
    });
  }, [onUploadCompleteSubscribe, loadFolder]);

  // Close context menu on click
  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  // Keyboard shortcuts for FileBrowser
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName || "")) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "u") {
        e.preventDefault();
        fileInputRef.current?.click();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setNewFolderOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelectedIds(new Set([...folders.map((f) => f.id), ...files.map((f) => f.id)]));
      } else if (e.key === "Delete" && selectedIds.size > 0) {
        e.preventDefault();
        const fileIds = files.filter((f) => selectedIds.has(f.id)).map((f) => f.id);
        const folderIdsToTrash = folders.filter((f) => selectedIds.has(f.id)).map((f) => f.id);
        setConfirmDelete({
          label: `${selectedIds.size} selected item(s)`,
          onConfirm: async () => {
            if (fileIds.length > 0) await api.files.bulkTrash(fileIds);
            await Promise.all(folderIdsToTrash.map((id) => api.folders.trash(id)));
            await loadFolder(false);
          },
        });
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [folders, files, selectedIds, loadFolder]);

  const toggleSelect = (id: string, multi: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(multi ? prev : []);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await api.folders.create({ name: newFolderName.trim(), parentId: folderId });
    setNewFolderName("");
    setNewFolderOpen(false);
    loadFolder(false);
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameTarget.name.trim()) return;
    if (renameTarget.type === "folder") {
      await api.folders.rename(renameTarget.id, renameTarget.name.trim());
    } else {
      await api.files.rename(renameTarget.id, renameTarget.name.trim());
    }
    setRenameTarget(null);
    loadFolder(false);
  };

  const handleDownloadFile = async (file: FileItem) => {
    const res = await api.files.downloadUrl(file.id);
    if (res.url) {
      window.open(res.url, "_blank", "noopener,noreferrer");
    }
  };

  const handleDropOnArea = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      enqueueFiles(e.dataTransfer.files, folderId);
    }
  };

  const handleDropOnFolder = async (e: React.DragEvent, targetFolderId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const draggedFileId = e.dataTransfer.getData("application/x-triovault-file");
    const draggedFolderId = e.dataTransfer.getData("application/x-triovault-folder");
    if (draggedFileId) {
      await api.files.move(draggedFileId, targetFolderId);
      loadFolder(false);
    } else if (draggedFolderId && draggedFolderId !== targetFolderId) {
      await api.folders.move(draggedFolderId, targetFolderId);
      loadFolder(false);
    } else if (e.dataTransfer.files?.length > 0) {
      enqueueFiles(e.dataTransfer.files, targetFolderId);
    }
  };

  const selectedFileIds = files.filter((f) => selectedIds.has(f.id)).map((f) => f.id);

  return (
    <div
      className={`space-y-4 min-h-[calc(100vh-8rem)] rounded-2xl transition ${
        dragOver ? "ring-2 ring-blue-500 bg-blue-50/40 dark:bg-blue-500/5" : ""
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDropOnArea}
    >
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) enqueueFiles(e.target.files, folderId);
          e.target.value = "";
        }}
      />

      {/* Top Action Bar & Breadcrumbs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 text-sm font-medium flex-wrap">
          <button
            onClick={() => router.push("/files")}
            className="px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-300"
          >
            My Files
          </button>
          {breadcrumbs.map((b) => (
            <div key={b.id} className="flex items-center gap-1.5">
              <ChevronRight className="w-4 h-4 text-slate-400" />
              <button
                onClick={() => router.push(`/files/${b.id}`)}
                className="px-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                {b.name}
              </button>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [sb, so] = e.target.value.split(":") as [SortBy, "asc" | "desc"];
              setSortBy(sb);
              setSortOrder(so);
            }}
            className="px-3 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 outline-none"
          >
            <option value="modified:desc">Modified (Newest)</option>
            <option value="uploaded:desc">Uploaded (Newest)</option>
            <option value="name:asc">Name (A-Z)</option>
            <option value="size:desc">Size (Largest)</option>
            <option value="type:asc">Type</option>
          </select>

          <div className="flex rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-0.5">
            <button
              onClick={() => setViewMode("GRID")}
              className={`p-1.5 rounded-lg ${viewMode === "GRID" ? "bg-slate-100 dark:bg-zinc-800 text-blue-600" : "text-slate-400"}`}
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode("LIST")}
              className={`p-1.5 rounded-lg ${viewMode === "LIST" ? "bg-slate-100 dark:bg-zinc-800 text-blue-600" : "text-slate-400"}`}
            >
              <List className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={() => setNewFolderOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-xs font-medium transition"
          >
            <FolderPlus className="w-4 h-4 text-blue-500" />
            New Folder
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium shadow-sm transition"
          >
            <Upload className="w-4 h-4" />
            Upload
          </button>
        </div>
      </div>

      {/* Bulk Selection Bar */}
      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20">
          <span className="text-xs font-semibold text-blue-700 dark:text-blue-300">
            {selectedIds.size} item(s) selected
          </span>
          <div className="flex items-center gap-2">
            {selectedFileIds.length > 0 && (
              <button
                onClick={async () => {
                  for (const id of selectedFileIds) {
                    const res = await api.files.downloadUrl(id);
                    if (res.url) window.open(res.url, "_blank", "noopener,noreferrer");
                  }
                }}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 text-xs font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            )}
            <button
              onClick={() => {
                const folderIdsToTrash = folders.filter((f) => selectedIds.has(f.id)).map((f) => f.id);
                setConfirmDelete({
                  label: `${selectedIds.size} item(s)`,
                  onConfirm: async () => {
                    if (selectedFileIds.length > 0) await api.files.bulkTrash(selectedFileIds);
                    await Promise.all(folderIdsToTrash.map((id) => api.folders.trash(id)));
                    loadFolder(false);
                  },
                });
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-medium"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Trash
            </button>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="p-1 text-slate-500 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="h-32 rounded-2xl bg-slate-200/60 dark:bg-zinc-800/60 animate-pulse"
            />
          ))}
        </div>
      ) : folders.length === 0 && files.length === 0 ? (
        <div className="border-2 border-dashed border-slate-200 dark:border-zinc-800 rounded-2xl p-14 text-center space-y-3">
          <Upload className="w-10 h-10 mx-auto text-slate-300 dark:text-zinc-700" />
          <div className="text-sm font-medium text-slate-600 dark:text-zinc-300">
            This folder is empty
          </div>
          <p className="text-xs text-slate-400">
            Drag and drop files here, or click Upload to store them securely in Cloudflare R2.
          </p>
        </div>
      ) : viewMode === "GRID" ? (
        <div className="space-y-6">
          {folders.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
                Folders ({folders.length})
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {folders.map((folder) => {
                  const selected = selectedIds.has(folder.id);
                  return (
                    <div
                      key={folder.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData("application/x-triovault-folder", folder.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => handleDropOnFolder(e, folder.id)}
                      onMouseEnter={() => api.folders.prefetch(folder.id, sortBy, sortOrder)}
                      onClick={(e) => toggleSelect(folder.id, e.ctrlKey || e.metaKey)}
                      onDoubleClick={() => router.push(`/files/${folder.id}`)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setContextMenu({ x: e.clientX, y: e.clientY, type: "folder", item: folder });
                      }}
                      className={`group relative p-3.5 rounded-2xl border cursor-pointer transition select-none ${
                        selected
                          ? "border-blue-500 bg-blue-50/70 dark:bg-blue-500/10"
                          : "border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-slate-300 dark:hover:border-zinc-700"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Folder className="w-8 h-8 text-blue-500 fill-blue-500/15" />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setContextMenu({ x: e.clientX, y: e.clientY, type: "folder", item: folder });
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
                        >
                          <MoreVertical className="w-4 h-4 text-slate-400" />
                        </button>
                      </div>
                      <div className="mt-3 text-sm font-medium truncate">{folder.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {(folder._count?.files ?? 0) + (folder._count?.children ?? 0)} items
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {files.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
                Files ({files.length})
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {files.map((file) => {
                  const selected = selectedIds.has(file.id);
                  return (
                    <div
                      key={file.id}
                      draggable
                      onDragStart={(e) => e.dataTransfer.setData("application/x-triovault-file", file.id)}
                      onClick={(e) => toggleSelect(file.id, e.ctrlKey || e.metaKey)}
                      onDoubleClick={() => openPreview(file, files)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setContextMenu({ x: e.clientX, y: e.clientY, type: "file", item: file });
                      }}
                      className={`group relative p-3.5 rounded-2xl border cursor-pointer transition select-none ${
                        selected
                          ? "border-blue-500 bg-blue-50/70 dark:bg-blue-500/10"
                          : "border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-slate-300 dark:hover:border-zinc-700"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="w-10 h-10 rounded-xl bg-slate-50 dark:bg-zinc-800 flex items-center justify-center">
                          <FileTypeIcon category={file.category} extension={file.extension} className="w-6 h-6" />
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setContextMenu({ x: e.clientX, y: e.clientY, type: "file", item: file });
                          }}
                          className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
                        >
                          <MoreVertical className="w-4 h-4 text-slate-400" />
                        </button>
                      </div>
                      <div className="mt-3 text-sm font-medium truncate">{file.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5 flex items-center justify-between">
                        <span>{formatBytes(file.sizeBytes)}</span>
                        <span>{formatRelativeDate(file.updatedAt)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* LIST VIEW */
        <div className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-zinc-950/60 text-xs text-slate-400 border-b border-slate-200 dark:border-zinc-800">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium hidden sm:table-cell">Owner</th>
                <th className="px-4 py-3 font-medium hidden md:table-cell">Modified</th>
                <th className="px-4 py-3 font-medium">Size</th>
                <th className="px-4 py-3 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
              {folders.map((folder) => (
                <tr
                  key={folder.id}
                  onMouseEnter={() => api.folders.prefetch(folder.id, sortBy, sortOrder)}
                  onClick={(e) => toggleSelect(folder.id, e.ctrlKey || e.metaKey)}
                  onDoubleClick={() => router.push(`/files/${folder.id}`)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({ x: e.clientX, y: e.clientY, type: "folder", item: folder });
                  }}
                  className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-800/50 ${
                    selectedIds.has(folder.id) ? "bg-blue-50/70 dark:bg-blue-500/10" : ""
                  }`}
                >
                  <td className="px-4 py-2.5 flex items-center gap-3 font-medium">
                    <Folder className="w-5 h-5 text-blue-500 fill-blue-500/15 shrink-0" />
                    <span className="truncate">{folder.name}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500 hidden sm:table-cell">
                    {folder.owner?.name}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500 hidden md:table-cell">
                    {formatRelativeDate(folder.updatedAt)}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-400">—</td>
                  <td className="px-4 py-2.5">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setContextMenu({ x: e.clientX, y: e.clientY, type: "folder", item: folder });
                      }}
                      className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      <MoreVertical className="w-4 h-4 text-slate-400" />
                    </button>
                  </td>
                </tr>
              ))}
              {files.map((file) => (
                <tr
                  key={file.id}
                  onClick={(e) => toggleSelect(file.id, e.ctrlKey || e.metaKey)}
                  onDoubleClick={() => openPreview(file, files)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({ x: e.clientX, y: e.clientY, type: "file", item: file });
                  }}
                  className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-800/50 ${
                    selectedIds.has(file.id) ? "bg-blue-50/70 dark:bg-blue-500/10" : ""
                  }`}
                >
                  <td className="px-4 py-2.5 flex items-center gap-3 font-medium">
                    <FileTypeIcon category={file.category} extension={file.extension} className="w-5 h-5 shrink-0" />
                    <span className="truncate">{file.name}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500 hidden sm:table-cell">
                    {file.owner?.name}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500 hidden md:table-cell">
                    {formatRelativeDate(file.updatedAt)}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-500">{formatBytes(file.sizeBytes)}</td>
                  <td className="px-4 py-2.5">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setContextMenu({ x: e.clientX, y: e.clientY, type: "file", item: file });
                      }}
                      className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800"
                    >
                      <MoreVertical className="w-4 h-4 text-slate-400" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Context Menu */}
      {contextMenu && (
        <div
          style={{ top: Math.min(contextMenu.y, window.innerHeight - 320), left: Math.min(contextMenu.x, window.innerWidth - 220) }}
          className="fixed z-50 w-52 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl py-1.5 text-xs font-medium"
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.type === "file" ? (
            <>
              <button
                onClick={() => {
                  openPreview(contextMenu.item as FileItem, files);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Eye className="w-3.5 h-3.5" /> Preview / Open
              </button>
              <button
                onClick={() => {
                  handleDownloadFile(contextMenu.item as FileItem);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Download className="w-3.5 h-3.5" /> Download
              </button>
              <button
                onClick={() => {
                  setRenameTarget({ type: "file", id: contextMenu.item.id, name: contextMenu.item.name });
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Edit3 className="w-3.5 h-3.5" /> Rename
              </button>
              <button
                onClick={async () => {
                  await api.files.copy(contextMenu.item.id, folderId);
                  setContextMenu(null);
                  loadFolder(false);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Copy className="w-3.5 h-3.5" /> Make a Copy
              </button>
              <button
                onClick={() => {
                  setShareTarget({ type: "file", id: contextMenu.item.id, name: contextMenu.item.name });
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Share2 className="w-3.5 h-3.5" /> Share
              </button>
              <button
                onClick={async () => {
                  await api.favorites.toggle({ fileId: contextMenu.item.id });
                  setContextMenu(null);
                  loadFolder(false);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Heart className="w-3.5 h-3.5" /> Toggle Favorite
              </button>
              <button
                onClick={() => {
                  setDetailsFile(contextMenu.item as FileItem);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Info className="w-3.5 h-3.5" /> Get Information
              </button>
              <div className="my-1 border-t border-slate-100 dark:border-zinc-800" />
              <button
                onClick={() => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  setConfirmDelete({
                    label: target.name,
                    onConfirm: async () => {
                      await api.files.trash(target.id);
                      loadFolder(false);
                    },
                  });
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" /> Move to Trash
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => {
                  router.push(`/files/${contextMenu.item.id}`);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <FolderInput className="w-3.5 h-3.5" /> Open Folder
              </button>
              <button
                onClick={() => {
                  setRenameTarget({ type: "folder", id: contextMenu.item.id, name: contextMenu.item.name });
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Edit3 className="w-3.5 h-3.5" /> Rename
              </button>
              <button
                onClick={() => {
                  setShareTarget({ type: "folder", id: contextMenu.item.id, name: contextMenu.item.name });
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Share2 className="w-3.5 h-3.5" /> Share
              </button>
              <button
                onClick={async () => {
                  await api.favorites.toggle({ folderId: contextMenu.item.id });
                  setContextMenu(null);
                  loadFolder(false);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Heart className="w-3.5 h-3.5" /> Toggle Favorite
              </button>
              <button
                onClick={() => {
                  window.open(api.folders.downloadZipUrl(contextMenu.item.id), "_blank", "noopener,noreferrer");
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                <Download className="w-3.5 h-3.5" /> Download as ZIP
              </button>
              <div className="my-1 border-t border-slate-100 dark:border-zinc-800" />
              <button
                onClick={() => {
                  const target = contextMenu.item;
                  setContextMenu(null);
                  setConfirmDelete({
                    label: target.name,
                    onConfirm: async () => {
                      await api.folders.trash(target.id);
                      loadFolder(false);
                    },
                  });
                }}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"
              >
                <Trash2 className="w-3.5 h-3.5" /> Move to Trash
              </button>
            </>
          )}
        </div>
      )}

      {/* New Folder Modal */}
      {newFolderOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setNewFolderOpen(false)}
        >
          <form
            onSubmit={handleCreateFolder}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4 shadow-2xl"
          >
            <h3 className="font-semibold text-sm">Create New Folder</h3>
            <input
              autoFocus
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewFolderOpen(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-medium hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-medium"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setRenameTarget(null)}
        >
          <form
            onSubmit={handleRenameSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4 shadow-2xl"
          >
            <h3 className="font-semibold text-sm">Rename {renameTarget.type}</h3>
            <input
              autoFocus
              type="text"
              value={renameTarget.name}
              onChange={(e) => setRenameTarget({ ...renameTarget, name: e.target.value })}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-sm outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-medium hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-medium"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      {/* File Details Modal */}
      {detailsFile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setDetailsFile(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-3 shadow-2xl text-sm"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">File Information</h3>
              <button onClick={() => setDetailsFile(null)} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between"><span className="text-slate-400">Name</span><span className="font-medium truncate max-w-[200px]">{detailsFile.name}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Type</span><span>{detailsFile.mimeType}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Category</span><span>{detailsFile.category}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Size</span><span>{formatBytes(detailsFile.sizeBytes)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Owner</span><span>{detailsFile.owner?.name}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Uploaded</span><span>{formatRelativeDate(detailsFile.createdAt)}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Access Count</span><span>{detailsFile.accessCount}</span></div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Destructive Action Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4 shadow-2xl"
          >
            <h3 className="font-semibold text-sm">Move to Trash?</h3>
            <p className="text-xs text-slate-500">
              Are you sure you want to move <span className="font-medium text-slate-900 dark:text-zinc-100">{confirmDelete.label}</span> to Trash? You can restore it within 30 days.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDelete(null)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-medium hover:bg-slate-100 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await confirmDelete.onConfirm();
                  setConfirmDelete(null);
                }}
                className="px-4 py-1.5 rounded-xl bg-red-600 text-white text-xs font-medium"
              >
                Move to Trash
              </button>
            </div>
          </div>
        </div>
      )}

      <ShareModal target={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  );
}
