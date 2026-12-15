"use client";

import { use } from "react";
import { AppShell } from "@/components/AppShell";
import { FileBrowser } from "@/components/FileBrowser";

export default function FolderPage({ params }: { params: Promise<{ folderId: string }> }) {
  const { folderId } = use(params);
  return (
    <AppShell>
      <FileBrowser folderId={folderId} />
    </AppShell>
  );
}
