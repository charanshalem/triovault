"use client";

import { Keyboard, X } from "lucide-react";
import { useVault } from "@/context/VaultContext";

const SHORTCUTS = [
  { keys: "Ctrl / Cmd + K", desc: "Open Global Search" },
  { keys: "Ctrl / Cmd + U", desc: "Upload files to current folder" },
  { keys: "Ctrl / Cmd + Shift + N", desc: "Create new folder" },
  { keys: "Ctrl / Cmd + A", desc: "Select all items in view" },
  { keys: "Enter", desc: "Open selected folder or preview file" },
  { keys: "Delete", desc: "Move selected items to Trash" },
  { keys: "Arrow Keys", desc: "Navigate file & folder listings" },
  { keys: "Escape", desc: "Close active modal or clear selection" },
  { keys: "?", desc: "Toggle this Keyboard Shortcuts panel" },
];

export function ShortcutsModal() {
  const { shortcutsOpen, setShortcutsOpen } = useVault();
  if (!shortcutsOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={() => setShortcutsOpen(false)}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-zinc-800">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Keyboard className="w-4 h-4 text-blue-500" />
            Keyboard Shortcuts
          </div>
          <button
            onClick={() => setShortcutsOpen(false)}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-2.5">
          {SHORTCUTS.map((s) => (
            <div key={s.keys} className="flex items-center justify-between text-sm">
              <span className="text-slate-600 dark:text-zinc-300">{s.desc}</span>
              <kbd className="px-2 py-1 text-xs font-mono rounded-md bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-200">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
