export type MemberRole = "OWNER" | "MEMBER";
export type MemberStatus = "ACTIVE" | "DEACTIVATED";
export type SharePermission = "VIEWER" | "EDITOR";
export type FileCategory = "DOCUMENT" | "IMAGE" | "VIDEO" | "AUDIO" | "ARCHIVE" | "OTHER";
export type ThemeMode = "SYSTEM" | "LIGHT" | "DARK";
export type ViewMode = "GRID" | "LIST";
export type SortField = "NAME" | "MODIFIED" | "UPLOADED" | "SIZE" | "TYPE";
export type SortOrder = "ASC" | "DESC";

export interface User {
  id: string;
  email: string;
  name: string;
  role: MemberRole;
  status: MemberStatus;
  avatarColor: string;
  storageQuotaBytes: number;
  lastLoginAt?: string | null;
  createdAt?: string;
}

export interface UserPreferences {
  theme: ThemeMode;
  defaultView: ViewMode;
  sortBy: SortField;
  sortOrder: SortOrder;
  uploadConcurrency: number;
  recentFolderIds: string[];
}

export interface FolderItem {
  id: string;
  name: string;
  parentId: string | null;
  ownerId: string;
  isTrashed: boolean;
  trashedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  isFavorite?: boolean;
  permission?: SharePermission;
  owner?: { id: string; name: string; avatarColor: string };
  _count?: { files: number; children: number; members?: number };
}

export interface FileItem {
  id: string;
  name: string;
  sanitizedName: string;
  extension: string;
  mimeType: string;
  category: FileCategory;
  sizeBytes: number;
  r2Key: string;
  thumbnailR2Key?: string | null;
  folderId: string | null;
  ownerId: string;
  isTrashed: boolean;
  trashedAt?: string | null;
  accessCount: number;
  lastAccessedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  isFavorite?: boolean;
  permission?: SharePermission;
  owner?: { id: string; name: string; avatarColor: string };
  folder?: { id: string; name: string } | null;
}

export interface StorageUsageSummary {
  totalBytes: number;
  fileCount: number;
  folderCount: number;
  documentBytes: number;
  imageBytes: number;
  videoBytes: number;
  audioBytes: number;
  otherBytes: number;
}

export interface ActivityLogItem {
  id: string;
  userId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  targetName?: string | null;
  createdAt: string;
  user?: { id: string; name: string; email?: string; avatarColor: string };
}

export interface UploadQueueItem {
  id: string;
  file: File;
  folderId: string | null;
  status: "QUEUED" | "UPLOADING" | "PAUSED" | "COMPLETED" | "FAILED";
  progress: number; // 0..100
  bytesUploaded: number;
  speedBps: number;
  error?: string;
  uploadSessionId?: string;
  abortController?: AbortController;
}
