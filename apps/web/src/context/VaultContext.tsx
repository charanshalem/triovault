"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import type { FileItem, ThemeMode, UploadQueueItem, User, UserPreferences } from "@/lib/types";

interface VaultContextValue {
  user: User | null;
  preferences: UserPreferences | null;
  loadingAuth: boolean;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => Promise<void>;
  updatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;

  // Upload queue
  uploads: UploadQueueItem[];
  uploadDrawerOpen: boolean;
  setUploadDrawerOpen: (open: boolean) => void;
  enqueueFiles: (files: FileList | File[], folderId: string | null) => void;
  pauseUpload: (id: string) => void;
  resumeUpload: (id: string) => void;
  retryUpload: (id: string) => void;
  clearCompletedUploads: () => void;
  onUploadCompleteSubscribe: (cb: () => void) => () => void;

  // Global modals
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  previewFile: FileItem | null;
  previewList: FileItem[];
  openPreview: (file: FileItem, list?: FileItem[]) => void;
  closePreview: () => void;
}

const VaultContext = createContext<VaultContextValue | null>(null);

export function VaultProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [preferences, setPreferences] = useState<UserPreferences | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [theme, setThemeState] = useState<ThemeMode>("SYSTEM");

  const [uploads, setUploads] = useState<UploadQueueItem[]>([]);
  const [uploadDrawerOpen, setUploadDrawerOpen] = useState(false);
  const activeCountRef = useRef(0);
  const uploadListenersRef = useRef<Set<() => void>>(new Set());

  const [searchOpen, setSearchOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);
  const [previewList, setPreviewList] = useState<FileItem[]>([]);

  const applyTheme = useCallback((mode: ThemeMode) => {
    if (typeof document === "undefined") return;
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = mode === "DARK" || (mode === "SYSTEM" && prefersDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await api.auth.me();
      setUser(res.user);
      setPreferences(res.preferences);
      const t = res.preferences?.theme ?? "SYSTEM";
      setThemeState(t);
      applyTheme(t);
    } catch {
      setUser(null);
    } finally {
      setLoadingAuth(false);
    }
  }, [applyTheme]);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const setTheme = useCallback(
    async (mode: ThemeMode) => {
      setThemeState(mode);
      applyTheme(mode);
      if (user) {
        const res = await api.preferences.update({ theme: mode });
        setPreferences(res.preferences);
      }
    },
    [applyTheme, user]
  );

  const updatePreferences = useCallback(async (patch: Partial<UserPreferences>) => {
    const res = await api.preferences.update(patch);
    setPreferences(res.preferences);
  }, []);

  const logout = useCallback(async () => {
    await api.auth.logout();
    setUser(null);
    router.push("/login");
  }, [router]);

  const onUploadCompleteSubscribe = useCallback((cb: () => void) => {
    uploadListenersRef.current.add(cb);
    return () => {
      uploadListenersRef.current.delete(cb);
    };
  }, []);

  const notifyUploadComplete = useCallback(() => {
    uploadListenersRef.current.forEach((cb) => cb());
  }, []);

  const updateUploadItem = useCallback((id: string, patch: Partial<UploadQueueItem>) => {
    setUploads((prev) => prev.map((u) => (u.id === id ? { ...u, ...patch } : u)));
  }, []);

  const runUpload = useCallback(
    async (item: UploadQueueItem) => {
      activeCountRef.current += 1;
      const controller = new AbortController();
      updateUploadItem(item.id, { status: "UPLOADING", abortController: controller, error: undefined });
      const startTime = Date.now();

      try {
        const init = await api.files.initUpload({
          folderId: item.folderId,
          fileName: item.file.name,
          mimeType: item.file.type || "application/octet-stream",
          sizeBytes: item.file.size,
        });

        updateUploadItem(item.id, { uploadSessionId: init.uploadSessionId });

        if (!init.r2Configured) {
          // Local metadata mode when R2 keys are not yet configured
          updateUploadItem(item.id, { progress: 65, bytesUploaded: Math.floor(item.file.size * 0.65) });
          await api.files.completeUpload({ uploadSessionId: init.uploadSessionId });
        } else if (!init.isMultipart && init.uploadUrl) {
          await new Promise<void>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open("PUT", init.uploadUrl!);
            xhr.setRequestHeader("Content-Type", item.file.type || "application/octet-stream");
            xhr.upload.onprogress = (e) => {
              if (e.lengthComputable) {
                const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
                updateUploadItem(item.id, {
                  progress: Math.round((e.loaded / e.total) * 100),
                  bytesUploaded: e.loaded,
                  speedBps: e.loaded / elapsedSec,
                });
              }
            };
            xhr.onload = () => {
              if (xhr.status >= 200 && xhr.status < 300) resolve();
              else reject(new Error(`R2 upload failed with HTTP ${xhr.status}`));
            };
            xhr.onerror = () => reject(new Error("Network error during upload"));
            xhr.onabort = () => reject(new Error("UPLOAD_PAUSED"));
            controller.signal.addEventListener("abort", () => xhr.abort());
            xhr.send(item.file);
          });
          await api.files.completeUpload({ uploadSessionId: init.uploadSessionId });
        } else {
          // Multipart upload for large files (> 5MB)
          const parts: Array<{ ETag: string; PartNumber: number }> = [];
          let uploadedBytes = 0;

          for (let partNum = 1; partNum <= init.totalParts; partNum++) {
            if (controller.signal.aborted) throw new Error("UPLOAD_PAUSED");
            const start = (partNum - 1) * init.partSizeBytes;
            const end = Math.min(start + init.partSizeBytes, item.file.size);
            const chunk = item.file.slice(start, end);

            const { url } = await api.files.partUrl(init.uploadSessionId, partNum);
            const partRes = await fetch(url, {
              method: "PUT",
              body: chunk,
              signal: controller.signal,
            });
            if (!partRes.ok) {
              throw new Error(`Part ${partNum} failed with HTTP ${partRes.status}`);
            }
            const etag = partRes.headers.get("ETag") || `"part-${partNum}"`;
            parts.push({ ETag: etag, PartNumber: partNum });

            uploadedBytes += chunk.size;
            const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
            updateUploadItem(item.id, {
              progress: Math.round((uploadedBytes / item.file.size) * 100),
              bytesUploaded: uploadedBytes,
              speedBps: uploadedBytes / elapsedSec,
            });
          }

          await api.files.completeUpload({ uploadSessionId: init.uploadSessionId, parts });
        }

        updateUploadItem(item.id, {
          status: "COMPLETED",
          progress: 100,
          bytesUploaded: item.file.size,
        });
        notifyUploadComplete();
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Upload failed";
        if (msg === "UPLOAD_PAUSED" || (err instanceof DOMException && err.name === "AbortError")) {
          updateUploadItem(item.id, { status: "PAUSED" });
        } else {
          updateUploadItem(item.id, { status: "FAILED", error: msg });
        }
      } finally {
        activeCountRef.current = Math.max(0, activeCountRef.current - 1);
      }
    },
    [notifyUploadComplete, updateUploadItem]
  );

  // Queue scheduler
  useEffect(() => {
    const maxConcurrency = preferences?.uploadConcurrency ?? 3;
    const queued = uploads.filter((u) => u.status === "QUEUED");
    if (queued.length === 0) return;

    const slots = maxConcurrency - activeCountRef.current;
    if (slots <= 0) return;

    queued.slice(0, slots).forEach((item) => {
      runUpload(item);
    });
  }, [uploads, preferences?.uploadConcurrency, runUpload]);

  const enqueueFiles = useCallback((files: FileList | File[], folderId: string | null) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    const newItems: UploadQueueItem[] = arr.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      file,
      folderId,
      status: "QUEUED",
      progress: 0,
      bytesUploaded: 0,
      speedBps: 0,
    }));
    setUploads((prev) => [...newItems, ...prev]);
    setUploadDrawerOpen(true);
  }, []);

  const pauseUpload = useCallback((id: string) => {
    setUploads((prev) =>
      prev.map((u) => {
        if (u.id === id && u.status === "UPLOADING") {
          u.abortController?.abort();
          return { ...u, status: "PAUSED" };
        }
        return u;
      })
    );
  }, []);

  const resumeUpload = useCallback((id: string) => {
    updateUploadItem(id, { status: "QUEUED", error: undefined });
  }, [updateUploadItem]);

  const retryUpload = useCallback((id: string) => {
    updateUploadItem(id, { status: "QUEUED", progress: 0, bytesUploaded: 0, error: undefined });
  }, [updateUploadItem]);

  const clearCompletedUploads = useCallback(() => {
    setUploads((prev) => prev.filter((u) => u.status !== "COMPLETED"));
  }, []);

  const openPreview = useCallback((file: FileItem, list: FileItem[] = []) => {
    setPreviewFile(file);
    setPreviewList(list.length > 0 ? list : [file]);
  }, []);

  const closePreview = useCallback(() => {
    setPreviewFile(null);
  }, []);

  // Global keyboard shortcuts (Ctrl/Cmd+K, ?)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (
        e.key === "?" &&
        !["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName || "")
      ) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
        setShortcutsOpen(false);
        setPreviewFile(null);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <VaultContext.Provider
      value={{
        user,
        preferences,
        loadingAuth,
        refreshAuth,
        logout,
        theme,
        setTheme,
        updatePreferences,
        uploads,
        uploadDrawerOpen,
        setUploadDrawerOpen,
        enqueueFiles,
        pauseUpload,
        resumeUpload,
        retryUpload,
        clearCompletedUploads,
        onUploadCompleteSubscribe,
        searchOpen,
        setSearchOpen,
        shortcutsOpen,
        setShortcutsOpen,
        previewFile,
        previewList,
        openPreview,
        closePreview,
      }}
    >
      {children}
    </VaultContext.Provider>
  );
}

export function useVault() {
  const ctx = useContext(VaultContext);
  if (!ctx) throw new Error("useVault must be used within VaultProvider");
  return ctx;
}
