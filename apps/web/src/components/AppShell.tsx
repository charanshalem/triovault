"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Clock,
  FolderHeart,
  FolderOpen,
  HardDrive,
  Keyboard,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  Share2,
  Shield,
  Star,
  Sun,
  Trash2,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import { useVault } from "@/context/VaultContext";
import { SearchModal } from "./SearchModal";
import { ShortcutsModal } from "./ShortcutsModal";
import { UploadDrawer } from "./UploadDrawer";
import { FilePreviewModal } from "./FilePreviewModal";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/files", label: "My Files", icon: HardDrive },
  { href: "/shared", label: "Shared With Me", icon: Share2 },
  { href: "/shared-folders", label: "Shared Folders", icon: FolderOpen },
  { href: "/recent", label: "Recent Files", icon: Clock },
  { href: "/favorites", label: "Favorites", icon: FolderHeart },
  { href: "/starred", label: "Starred", icon: Star },
  { href: "/trash", label: "Trash", icon: Trash2 },
  { href: "/members", label: "Members", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    loadingAuth,
    logout,
    theme,
    setTheme,
    setSearchOpen,
    setShortcutsOpen,
    uploads,
    setUploadDrawerOpen,
  } = useVault();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loadingAuth && !user) {
      router.replace("/login");
    }
  }, [loadingAuth, user, router]);

  if (loadingAuth || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white dark:bg-zinc-950">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600/10 flex items-center justify-center">
            <Shield className="w-5 h-5 text-blue-600 animate-pulse" />
          </div>
          <p className="text-sm text-slate-500 dark:text-zinc-400">Unlocking TRIOVAULT...</p>
        </div>
      </div>
    );
  }

  const activeUploads = uploads.filter((u) => u.status === "UPLOADING" || u.status === "QUEUED").length;

  return (
    <div className="min-h-screen flex bg-slate-50/60 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 shrink-0 border-r border-slate-200/80 dark:border-zinc-800/80 bg-white dark:bg-zinc-900/95 flex flex-col transition-transform duration-200 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-100 dark:border-zinc-800/80">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-sm shadow-sm">
              TV
            </div>
            <div>
              <span className="font-semibold tracking-tight text-sm block leading-none">TRIOVAULT</span>
              <span className="text-[10px] text-slate-400 font-medium">3-Member Private Cloud</span>
            </div>
          </Link>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden p-1 text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const active =
              pathname === item.href ||
              (item.href === "/files" && pathname.startsWith("/files/"));
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition ${
                  active
                    ? "bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400"
                    : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800/70 hover:text-slate-900 dark:hover:text-zinc-100"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-100 dark:border-zinc-800/80 space-y-2">
          <div className="flex items-center gap-3 px-2 py-2 rounded-xl bg-slate-50 dark:bg-zinc-800/50">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-semibold shrink-0"
              style={{ backgroundColor: user.avatarColor }}
            >
              {user.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold truncate">{user.name}</div>
              <div className="text-[11px] text-slate-400 truncate">{user.role}</div>
            </div>
            <button
              onClick={logout}
              title="Sign out"
              className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-zinc-700 text-slate-400 hover:text-red-500 transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 px-4 lg:px-6 border-b border-slate-200/80 dark:border-zinc-800/80 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-xl">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              onClick={() => setSearchOpen(true)}
              className="w-full flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950/60 hover:border-slate-300 dark:hover:border-zinc-700 text-sm text-slate-400 transition"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-4 h-4 shrink-0" />
                <span className="truncate">Search files, extensions, owners...</span>
              </span>
              <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[11px] font-mono rounded bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {uploads.length > 0 && (
              <button
                onClick={() => setUploadDrawerOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-medium"
              >
                <UploadCloud className="w-4 h-4" />
                <span>{activeUploads > 0 ? `${activeUploads} uploading` : "Uploads"}</span>
              </button>
            )}
            <button
              onClick={() => setShortcutsOpen(true)}
              title="Keyboard shortcuts (?)"
              className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 transition"
            >
              <Keyboard className="w-4 h-4" />
            </button>
            <button
              onClick={() => setTheme(theme === "DARK" ? "LIGHT" : "DARK")}
              title="Toggle theme"
              className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 dark:text-zinc-400 transition"
            >
              {theme === "DARK" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>

      <SearchModal />
      <ShortcutsModal />
      <UploadDrawer />
      <FilePreviewModal />
    </div>
  );
}
