import type {
  ActivityLogItem,
  FileCategory,
  FileItem,
  FolderItem,
  SharePermission,
  StorageUsageSummary,
  User,
  UserPreferences,
} from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api";

function getCsrfToken(): string | undefined {
  if (typeof document === "undefined") return undefined;
  const match = document.cookie.match(/(?:^|;\s*)triovault_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : undefined;
}

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const method = (init.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const csrf = getCsrfToken();
    if (csrf) headers.set("X-CSRF-Token", csrf);
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let errBody: { error?: { code?: string; message?: string } } = {};
    try {
      errBody = await res.json();
    } catch {
      // ignore
    }
    throw new ApiError(
      res.status,
      errBody.error?.code || "API_ERROR",
      errBody.error?.message || `Request failed (${res.status})`
    );
  }

  return res.json() as Promise<T>;
}

// Fast in-memory folder metadata cache (15s TTL) for instant navigation & prefetching
interface FolderListingResponse {
  currentFolder: FolderItem | null;
  accessLevel: "OWNER" | "EDITOR" | "VIEWER";
  breadcrumbs: Array<{ id: string; name: string }>;
  folders: FolderItem[];
  files: FileItem[];
}

const folderCache = new Map<string, { data: FolderListingResponse; ts: number }>();
const CACHE_TTL_MS = 15_000;

export function invalidateFolderCache(folderId?: string | null) {
  if (folderId === undefined) {
    folderCache.clear();
  } else {
    for (const key of folderCache.keys()) {
      if (key.startsWith(`${folderId ?? "root"}:`)) {
        folderCache.delete(key);
      }
    }
  }
}

export const api = {
  auth: {
    status: () => request<{ needsBootstrap: boolean }>("/auth/status"),
    bootstrap: (data: { email: string; name: string; password: string }) =>
      request<{ user: User; csrfToken: string }>("/auth/bootstrap", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    login: (data: { email: string; password: string }) =>
      request<{ user: User; csrfToken: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    acceptInvite: (data: { token: string; name: string; password: string }) =>
      request<{ user: User; csrfToken: string }>("/auth/accept-invite", {
        method: "POST",
        body: JSON.stringify(data),
      }),
    logout: () => request<{ ok: boolean }>("/auth/logout", { method: "POST" }),
    me: () => request<{ user: User; preferences: UserPreferences | null; sessionId: string }>("/auth/me"),
    sessions: () =>
      request<{
        sessions: Array<{
          id: string;
          userAgent: string | null;
          ipAddress: string | null;
          lastActiveAt: string;
          createdAt: string;
          expiresAt: string;
          isCurrent: boolean;
        }>;
      }>("/auth/sessions"),
    revokeSession: (id: string) => request<{ ok: boolean }>(`/auth/sessions/${id}`, { method: "DELETE" }),
    revokeOtherSessions: () => request<{ ok: boolean }>("/auth/sessions/revoke-others", { method: "POST" }),
  },

  folders: {
    list: async (
      folderId: string | null,
      sortBy = "modified",
      sortOrder = "desc",
      useCache = true
    ): Promise<FolderListingResponse> => {
      const key = `${folderId ?? "root"}:${sortBy}:${sortOrder}`;
      if (useCache) {
        const hit = folderCache.get(key);
        if (hit && Date.now() - hit.ts < CACHE_TTL_MS) {
          return hit.data;
        }
      }
      const q = new URLSearchParams({ sortBy, sortOrder });
      if (folderId) q.set("folderId", folderId);
      const data = await request<FolderListingResponse>(`/folders?${q.toString()}`);
      folderCache.set(key, { data, ts: Date.now() });
      return data;
    },
    prefetch: (folderId: string | null, sortBy = "modified", sortOrder = "desc") => {
      const key = `${folderId ?? "root"}:${sortBy}:${sortOrder}`;
      const hit = folderCache.get(key);
      if (!hit || Date.now() - hit.ts >= CACHE_TTL_MS) {
        api.folders.list(folderId, sortBy, sortOrder, false).catch(() => {});
      }
    },
    create: async (data: { name: string; parentId: string | null }) => {
      const res = await request<{ folder: FolderItem }>("/folders", {
        method: "POST",
        body: JSON.stringify(data),
      });
      invalidateFolderCache(data.parentId);
      return res;
    },
    rename: async (id: string, name: string) => {
      const res = await request<{ folder: FolderItem }>(`/folders/${id}/rename`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      invalidateFolderCache();
      return res;
    },
    move: async (id: string, targetParentId: string | null) => {
      const res = await request<{ folder: FolderItem }>(`/folders/${id}/move`, {
        method: "PATCH",
        body: JSON.stringify({ targetParentId }),
      });
      invalidateFolderCache();
      return res;
    },
    trash: async (id: string) => {
      const res = await request<{ ok: boolean }>(`/folders/${id}/trash`, { method: "POST" });
      invalidateFolderCache();
      return res;
    },
    restore: async (id: string) => {
      const res = await request<{ ok: boolean }>(`/folders/${id}/restore`, { method: "POST" });
      invalidateFolderCache();
      return res;
    },
    deletePermanent: async (id: string) => {
      const res = await request<{ ok: boolean }>(`/folders/${id}`, { method: "DELETE" });
      invalidateFolderCache();
      return res;
    },
    shares: (id: string) =>
      request<{ shares: Array<{ id: string; userId: string; permission: SharePermission; user: User }> }>(
        `/folders/${id}/shares`
      ),
    share: (id: string, userId: string, permission: SharePermission) =>
      request<{ share: unknown }>(`/folders/${id}/share`, {
        method: "POST",
        body: JSON.stringify({ userId, permission }),
      }),
    unshare: (id: string, targetUserId: string) =>
      request<{ ok: boolean }>(`/folders/${id}/share/${targetUserId}`, { method: "DELETE" }),
    downloadZipUrl: (id: string) => `${API_URL}/folders/${id}/download-zip`,
  },

  files: {
    initUpload: (data: { folderId: string | null; fileName: string; mimeType: string; sizeBytes: number }) =>
      request<{
        uploadSessionId: string;
        r2Key: string;
        isMultipart: boolean;
        partSizeBytes: number;
        totalParts: number;
        uploadUrl: string | null;
        r2Configured: boolean;
      }>("/files/upload/init", { method: "POST", body: JSON.stringify(data) }),
    partUrl: (uploadSessionId: string, partNumber: number) =>
      request<{ url: string; partNumber: number }>("/files/upload/part-url", {
        method: "POST",
        body: JSON.stringify({ uploadSessionId, partNumber }),
      }),
    completeUpload: async (data: {
      uploadSessionId: string;
      parts?: Array<{ ETag: string; PartNumber: number }>;
    }) => {
      const res = await request<{ file: FileItem }>("/files/upload/complete", {
        method: "POST",
        body: JSON.stringify(data),
      });
      invalidateFolderCache();
      return res;
    },
    abortUpload: (uploadSessionId: string, errorMessage?: string) =>
      request<{ ok: boolean }>("/files/upload/abort", {
        method: "POST",
        body: JSON.stringify({ uploadSessionId, errorMessage }),
      }),
    previewUrl: (id: string) =>
      request<{ url: string | null; r2Configured: boolean; file: FileItem }>(`/files/${id}/preview-url`),
    downloadUrl: (id: string) =>
      request<{ url: string | null; r2Configured: boolean; file: FileItem }>(`/files/${id}/download-url`),
    thumbnailUrl: (id: string) => request<{ url: string | null }>(`/files/${id}/thumbnail-url`),
    rename: async (id: string, name: string) => {
      const res = await request<{ file: FileItem }>(`/files/${id}/rename`, {
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
      invalidateFolderCache();
      return res;
    },
    move: async (id: string, targetFolderId: string | null) => {
      const res = await request<{ file: FileItem }>(`/files/${id}/move`, {
        method: "PATCH",
        body: JSON.stringify({ targetFolderId }),
      });
      invalidateFolderCache();
      return res;
    },
    copy: async (id: string, targetFolderId: string | null) => {
      const res = await request<{ file: FileItem }>(`/files/${id}/copy`, {
        method: "POST",
        body: JSON.stringify({ targetFolderId }),
      });
      invalidateFolderCache();
      return res;
    },
    trash: async (id: string) => {
      const res = await request<{ ok: boolean }>(`/files/${id}/trash`, { method: "POST" });
      invalidateFolderCache();
      return res;
    },
    restore: async (id: string) => {
      const res = await request<{ ok: boolean }>(`/files/${id}/restore`, { method: "POST" });
      invalidateFolderCache();
      return res;
    },
    deletePermanent: async (id: string) => {
      const res = await request<{ ok: boolean }>(`/files/${id}`, { method: "DELETE" });
      invalidateFolderCache();
      return res;
    },
    bulkTrash: async (fileIds: string[]) => {
      const res = await request<{ ok: boolean }>("/files/bulk/trash", {
        method: "POST",
        body: JSON.stringify({ fileIds }),
      });
      invalidateFolderCache();
      return res;
    },
    bulkMove: async (fileIds: string[], targetFolderId: string | null) => {
      const res = await request<{ ok: boolean }>("/files/bulk/move", {
        method: "POST",
        body: JSON.stringify({ fileIds, targetFolderId }),
      });
      invalidateFolderCache();
      return res;
    },
    shares: (id: string) =>
      request<{ shares: Array<{ id: string; userId: string; permission: SharePermission; user: User }> }>(
        `/files/${id}/shares`
      ),
    share: (id: string, userId: string, permission: SharePermission) =>
      request<{ share: unknown }>(`/files/${id}/share`, {
        method: "POST",
        body: JSON.stringify({ userId, permission }),
      }),
    unshare: (id: string, targetUserId: string) =>
      request<{ ok: boolean }>(`/files/${id}/share/${targetUserId}`, { method: "DELETE" }),
  },

  search: (params: {
    q?: string;
    extension?: string;
    category?: FileCategory;
    ownerId?: string;
    dateFrom?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.extension) qs.set("extension", params.extension);
    if (params.category) qs.set("category", params.category);
    if (params.ownerId) qs.set("ownerId", params.ownerId);
    if (params.dateFrom) qs.set("dateFrom", params.dateFrom);
    return request<{ files: FileItem[]; folders: FolderItem[] }>(`/search?${qs.toString()}`);
  },

  favorites: {
    list: () => request<{ files: FileItem[]; folders: FolderItem[] }>("/favorites"),
    toggle: (target: { fileId?: string; folderId?: string }) =>
      request<{ isFavorite: boolean }>("/favorites/toggle", {
        method: "POST",
        body: JSON.stringify(target),
      }),
  },

  shares: {
    withMe: () => request<{ folders: FolderItem[]; files: FileItem[] }>("/shares/with-me"),
    sharedFolders: () =>
      request<{ ownedShared: FolderItem[]; sharedWithMe: FolderItem[] }>("/shares/shared-folders"),
  },

  members: {
    list: () =>
      request<{
        members: Array<User & { storageUsage?: StorageUsageSummary | null; _count?: { sessions: number } }>;
        invitations: Array<{ id: string; email: string; status: string; expiresAt: string; createdAt: string }>;
        maxMembers: number;
        slotsRemaining: number;
      }>("/members"),
    invite: (email: string) =>
      request<{ invitation: { id: string; email: string }; inviteToken: string; inviteUrl: string }>(
        "/members/invite",
        { method: "POST", body: JSON.stringify({ email }) }
      ),
    revokeInvite: (id: string) => request<{ ok: boolean }>(`/members/invite/${id}`, { method: "DELETE" }),
    deactivate: (id: string) => request<{ ok: boolean }>(`/members/${id}/deactivate`, { method: "POST" }),
    reactivate: (id: string) => request<{ ok: boolean }>(`/members/${id}/reactivate`, { method: "POST" }),
    activity: () => request<{ logs: ActivityLogItem[] }>("/members/activity"),
  },

  analytics: {
    dashboard: () =>
      request<{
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
      }>("/analytics/dashboard"),
    performance: () =>
      request<{
        api: { sampleCount: number; avgMs: number; p95Ms: number; maxMs: number };
        database: { totalQueries: number; slowQueries: number; avgLatencyMs: number };
        targets: {
          apiP95TargetMs: number;
          dbSlowQueryThresholdMs: number;
          lcpTargetMs: number;
          inpTargetMs: number;
          clsTarget: number;
        };
      }>("/analytics/performance"),
    recent: () => request<{ files: FileItem[] }>("/analytics/recent"),
    trash: () => request<{ folders: FolderItem[]; files: FileItem[] }>("/analytics/trash"),
  },

  preferences: {
    update: (data: Partial<UserPreferences>) =>
      request<{ preferences: UserPreferences }>("/preferences", {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
  },
};
