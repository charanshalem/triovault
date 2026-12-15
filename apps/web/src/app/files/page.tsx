"use client";

import { AppShell } from "@/components/AppShell";
import { FileBrowser } from "@/components/FileBrowser";

export default function MyFilesPage() {
  return (
    <AppShell>
      <FileBrowser folderId={null} />
    </AppShell>
  );
}
