"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  X,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { useVault } from "@/context/VaultContext";
import { FileTypeIcon } from "./FileIcon";

export function FilePreviewModal() {
  const { previewFile, previewList, openPreview, closePreview } = useVault();
  const [url, setUrl] = useState<string | null>(null);
  const [r2Configured, setR2Configured] = useState(true);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [zoom, setZoom] = useState(1);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!previewFile) return;
    setZoom(1);
    setUrl(null);
    setTextContent(null);
    setLoading(true);

    api.files
      .previewUrl(previewFile.id)
      .then(async (res) => {
        setR2Configured(res.r2Configured);
        setUrl(res.url);
        if (
          res.url &&
          ["txt", "csv", "json", "md"].includes(previewFile.extension.toLowerCase()) &&
          previewFile.sizeBytes < 2 * 1024 * 1024
        ) {
          const textRes = await fetch(res.url);
          if (textRes.ok) {
            setTextContent(await textRes.text());
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [previewFile]);

  if (!previewFile) return null;

  const currentIdx = previewList.findIndex((f) => f.id === previewFile.id);
  const hasPrev = currentIdx > 0;
  const hasNext = currentIdx >= 0 && currentIdx < previewList.length - 1;

  const handleDownload = async () => {
    const res = await api.files.downloadUrl(previewFile.id);
    if (res.url) {
      window.open(res.url, "_blank", "noopener,noreferrer");
    }
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const ext = previewFile.extension.toLowerCase();
  const isImage = previewFile.category === "IMAGE";
  const isVideo = previewFile.category === "VIDEO";
  const isAudio = previewFile.category === "AUDIO";
  const isPdf = ext === "pdf";

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex flex-col bg-zinc-950/95 text-white backdrop-blur-md"
    >
      {/* Top Toolbar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-800 bg-zinc-950/80">
        <div className="flex items-center gap-3 min-w-0">
          <FileTypeIcon category={previewFile.category} extension={previewFile.extension} className="w-5 h-5 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-medium truncate">{previewFile.name}</div>
            <div className="text-xs text-zinc-400">
              {formatBytes(previewFile.sizeBytes)} · {previewFile.mimeType}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {isImage && (
            <>
              <button
                onClick={() => setZoom((z) => Math.max(0.25, z - 0.25))}
                className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-300"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs text-zinc-400 w-12 text-center">{Math.round(zoom * 100)}%</span>
              <button
                onClick={() => setZoom((z) => Math.min(4, z + 0.25))}
                className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-300"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                onClick={() => setZoom(1)}
                className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-300"
                title="Reset Zoom"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            onClick={toggleFullscreen}
            className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-300"
            title="Fullscreen"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleDownload}
            disabled={!r2Configured}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-xs font-medium transition"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>
          <button
            onClick={closePreview}
            className="p-2 rounded-lg hover:bg-zinc-800 text-zinc-300 ml-1"
            title="Close (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="relative flex-1 flex items-center justify-center overflow-auto p-6">
        {hasPrev && (
          <button
            onClick={() => openPreview(previewList[currentIdx - 1], previewList)}
            className="absolute left-4 z-10 p-3 rounded-full bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-700"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        {hasNext && (
          <button
            onClick={() => openPreview(previewList[currentIdx + 1], previewList)}
            className="absolute right-4 z-10 p-3 rounded-full bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-700"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        {loading ? (
          <div className="text-sm text-zinc-400 animate-pulse">Loading secure preview...</div>
        ) : !r2Configured || !url ? (
          <div className="max-w-md text-center space-y-3 p-8 rounded-2xl border border-zinc-800 bg-zinc-900/70">
            <FileTypeIcon category={previewFile.category} extension={previewFile.extension} className="w-12 h-12 mx-auto" />
            <div className="text-base font-semibold">{previewFile.name}</div>
            <p className="text-xs text-zinc-400">
              {!r2Configured
                ? "Cloudflare R2 credentials are not configured yet in the backend .env. Configure R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME to stream live object previews."
                : "Preview is unavailable for this file."}
            </p>
          </div>
        ) : isImage ? (
          <img
            src={url}
            alt={previewFile.name}
            style={{ transform: `scale(${zoom})` }}
            className="max-h-full max-w-full object-contain transition-transform duration-150 select-none rounded-lg"
          />
        ) : isPdf ? (
          <iframe
            src={url}
            title={previewFile.name}
            className="w-full h-full max-w-5xl rounded-xl bg-white"
          />
        ) : isVideo ? (
          <video
            src={url}
            controls
            autoPlay
            className="max-h-full max-w-5xl rounded-xl shadow-2xl"
          />
        ) : isAudio ? (
          <div className="w-full max-w-md p-8 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-5 text-center">
            <FileTypeIcon category="AUDIO" className="w-14 h-14 mx-auto" />
            <div className="font-medium truncate">{previewFile.name}</div>
            <audio src={url} controls className="w-full" />
          </div>
        ) : textContent !== null ? (
          <pre className="w-full max-w-4xl h-full overflow-auto p-6 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono text-zinc-200 whitespace-pre-wrap">
            {textContent}
          </pre>
        ) : (
          <div className="max-w-md text-center space-y-4 p-8 rounded-2xl border border-zinc-800 bg-zinc-900/70">
            <FileTypeIcon category={previewFile.category} extension={previewFile.extension} className="w-14 h-14 mx-auto" />
            <div className="text-base font-semibold">{previewFile.name}</div>
            <p className="text-xs text-zinc-400">
              Direct browser preview is not available for .{previewFile.extension} files. Download securely from Cloudflare R2 to open locally.
            </p>
            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-medium"
            >
              <Download className="w-4 h-4" />
              Download File
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
