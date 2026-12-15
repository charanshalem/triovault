"use client";

import {
  FileArchive,
  FileAudio,
  FileCode,
  FileSpreadsheet,
  FileText,
  FileVideo,
  File as GenericFileIcon,
  Image as ImageIcon,
} from "lucide-react";
import type { FileCategory } from "@/lib/types";

export function FileTypeIcon({
  category,
  extension,
  className = "w-5 h-5",
}: {
  category: FileCategory;
  extension?: string;
  className?: string;
}) {
  const ext = extension?.toLowerCase();
  if (ext === "xls" || ext === "xlsx" || ext === "csv") {
    return <FileSpreadsheet className={`${className} text-emerald-500`} />;
  }
  if (ext === "json" || ext === "md") {
    return <FileCode className={`${className} text-amber-500`} />;
  }

  switch (category) {
    case "IMAGE":
      return <ImageIcon className={`${className} text-sky-500`} />;
    case "VIDEO":
      return <FileVideo className={`${className} text-purple-500`} />;
    case "AUDIO":
      return <FileAudio className={`${className} text-pink-500`} />;
    case "ARCHIVE":
      return <FileArchive className={`${className} text-orange-500`} />;
    case "DOCUMENT":
      return <FileText className={`${className} text-blue-500`} />;
    default:
      return <GenericFileIcon className={`${className} text-slate-400`} />;
  }
}
