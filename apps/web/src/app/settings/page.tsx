"use client";

import { useEffect, useState } from "react";
import { Gauge, Laptop, Settings, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import { formatRelativeDate } from "@/lib/format";
import { useVault } from "@/context/VaultContext";
import { AppShell } from "@/components/AppShell";

export default function SettingsPage() {
  const { theme, setTheme, preferences, updatePreferences } = useVault();
  const [sessions, setSessions] = useState<
    Array<{ id: string; userAgent: string | null; ipAddress: string | null; lastActiveAt: string; isCurrent: boolean }>
  >([]);
  const [perf, setPerf] = useState<{
    api: { sampleCount: number; avgMs: number; p95Ms: number; maxMs: number };
    database: { totalQueries: number; slowQueries: number; avgLatencyMs: number };
    targets: { apiP95TargetMs: number; dbSlowQueryThresholdMs: number; lcpTargetMs: number };
  } | null>(null);

  const load = () => {
    api.auth.sessions().then((res) => setSessions(res.sessions));
    api.analytics.performance().then(setPerf);
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <AppShell>
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-2.5">
          <Settings className="w-5 h-5 text-blue-500" />
          <h1 className="text-xl font-bold">Settings & Performance</h1>
        </div>

        {/* Appearance & Upload Concurrency */}
        <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
          <h2 className="text-sm font-semibold">Preferences</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Theme</label>
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as "SYSTEM" | "LIGHT" | "DARK")}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 outline-none"
              >
                <option value="SYSTEM">System Default</option>
                <option value="LIGHT">Light</option>
                <option value="DARK">Dark</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Simultaneous Upload Concurrency ({preferences?.uploadConcurrency ?? 3})
              </label>
              <input
                type="range"
                min={1}
                max={6}
                value={preferences?.uploadConcurrency ?? 3}
                onChange={(e) => updatePreferences({ uploadConcurrency: Number(e.target.value) })}
                className="w-full accent-blue-600"
              />
            </div>
          </div>
        </section>

        {/* Live Performance Telemetry */}
        {perf && (
          <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Gauge className="w-4 h-4 text-emerald-500" />
              Live Performance Monitoring
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-800/60">
                <div className="text-slate-400">API Avg Latency</div>
                <div className="text-lg font-bold mt-0.5">{perf.api.avgMs} ms</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-800/60">
                <div className="text-slate-400">API P95 (Target &lt;{perf.targets.apiP95TargetMs}ms)</div>
                <div className="text-lg font-bold mt-0.5">{perf.api.p95Ms} ms</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-800/60">
                <div className="text-slate-400">DB Avg Query</div>
                <div className="text-lg font-bold mt-0.5">{perf.database.avgLatencyMs} ms</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-800/60">
                <div className="text-slate-400">Slow Queries (&gt;{perf.targets.dbSlowQueryThresholdMs}ms)</div>
                <div className="text-lg font-bold mt-0.5">{perf.database.slowQueries}</div>
              </div>
            </div>
          </section>
        )}

        {/* Active Sessions & Revocation */}
        <section className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Laptop className="w-4 h-4 text-blue-500" />
              Active Sessions
            </div>
            <button
              onClick={async () => {
                await api.auth.revokeOtherSessions();
                load();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-red-200 text-red-600 text-xs font-medium hover:bg-red-50"
            >
              <ShieldAlert className="w-3.5 h-3.5" /> Revoke Other Sessions
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-zinc-800">
            {sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between py-3 text-xs">
                <div className="min-w-0 pr-4">
                  <div className="font-medium truncate">
                    {s.userAgent || "Unknown device"}{" "}
                    {s.isCurrent && (
                      <span className="ml-1.5 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 text-[10px]">
                        Current
                      </span>
                    )}
                  </div>
                  <div className="text-slate-400">
                    IP: {s.ipAddress || "—"} · Last active {formatRelativeDate(s.lastActiveAt)}
                  </div>
                </div>
                {!s.isCurrent && (
                  <button
                    onClick={async () => {
                      await api.auth.revokeSession(s.id);
                      load();
                    }}
                    className="text-red-500 hover:underline shrink-0"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
