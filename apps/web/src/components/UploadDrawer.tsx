"use client";

import { CheckCircle2, ChevronDown, ChevronUp, Pause, Play, RotateCcw, UploadCloud, X, AlertCircle } from "lucide-react";
import { useState } from "react";
import { useVault } from "@/context/VaultContext";
import { formatBytes, formatSpeed } from "@/lib/format";

export function UploadDrawer() {
  const {
    uploads,
    uploadDrawerOpen,
    setUploadDrawerOpen,
    pauseUpload,
    resumeUpload,
    retryUpload,
    clearCompletedUploads,
  } = useVault();
  const [collapsed, setCollapsed] = useState(false);

  if (!uploadDrawerOpen || uploads.length === 0) return null;

  const activeCount = uploads.filter((u) => u.status === "UPLOADING" || u.status === "QUEUED").length;

  return (
    <div className="fixed bottom-4 right-4 z-40 w-96 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 bg-slate-50 dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <UploadCloud className="w-4 h-4 text-blue-500" />
          <span>{activeCount > 0 ? `Uploading ${activeCount} file(s)` : "Uploads"}</span>
        </div>
        <div className="flex items-center gap-1">
          {uploads.some((u) => u.status === "COMPLETED") && (
            <button
              onClick={clearCompletedUploads}
              className="text-xs px-2 py-1 rounded-md hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-500"
            >
              Clear
            </button>
          )}
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-1 rounded-md hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-500"
          >
            {collapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          <button
            onClick={() => setUploadDrawerOpen(false)}
            className="p-1 rounded-md hover:bg-slate-200 dark:hover:bg-zinc-800 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800">
          {uploads.map((item) => (
            <div key={item.id} className="px-4 py-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium truncate flex-1">{item.file.name}</span>
                <div className="flex items-center gap-1 shrink-0">
                  {item.status === "UPLOADING" && (
                    <button
                      onClick={() => pauseUpload(item.id)}
                      title="Pause"
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500"
                    >
                      <Pause className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {item.status === "PAUSED" && (
                    <button
                      onClick={() => resumeUpload(item.id)}
                      title="Resume"
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-blue-500"
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {item.status === "FAILED" && (
                    <button
                      onClick={() => retryUpload(item.id)}
                      title="Retry"
                      className="p-1 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-amber-500"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {item.status === "COMPLETED" && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
                  {item.status === "FAILED" && <AlertCircle className="w-4 h-4 text-red-500" />}
                </div>
              </div>

              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-200 ${
                    item.status === "FAILED"
                      ? "bg-red-500"
                      : item.status === "COMPLETED"
                        ? "bg-emerald-500"
                        : "bg-blue-600"
                  }`}
                  style={{ width: `${item.progress}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {formatBytes(item.bytesUploaded)} / {formatBytes(item.file.size)}
                </span>
                <span>
                  {item.status === "UPLOADING"
                    ? `${item.progress}% · ${formatSpeed(item.speedBps)}`
                    : item.error
                      ? item.error
                      : item.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
