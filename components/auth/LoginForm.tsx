"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { GanttChartSquare, Lock, User } from "lucide-react";

/**
 * @description Form login berbasis nama/email & password dengan session cookie untuk user albert
 * @returns {JSX.Element} Card form login
 */
export function LoginForm() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submitCredentials(targetIdentifier: string, targetPassword: string) {
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: targetIdentifier,
          password: targetPassword,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Login gagal.");
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("Gagal menghubungi server autentikasi.");
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    void submitCredentials(identifier, password);
  }

  return (
    <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 shadow-sm">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#1A67A3] text-white">
          <GanttChartSquare className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-slate-900">OpenTimeline</h1>
          <p className="text-xs text-slate-500">
            Workspace Timeline Proyek &amp; Gantt Tim Internal
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Nama atau Email
          </label>
          <div className="relative">
            <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="albert atau albert@internal.local"
              className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-[#1A67A3] focus:outline-none focus:ring-1 focus:ring-[#1A67A3]"
              required
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Password
          </label>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-[#1A67A3] focus:outline-none focus:ring-1 focus:ring-[#1A67A3]"
              required
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-md bg-[#1A67A3] py-2 text-sm font-semibold text-white transition hover:bg-[#145282] disabled:opacity-60"
        >
          {loading ? "Memverifikasi..." : "Masuk ke Workspace"}
        </button>
      </form>

      <div className="mt-6 border-t border-slate-100 pt-4">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Akun Admin Utama
        </p>
        <button
          type="button"
          onClick={() => {
            setIdentifier("albert");
            setPassword("win123");
          }}
          className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-left transition hover:border-sky-300 hover:bg-sky-50"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800">albert</span>
            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
              ADMIN
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            albert@internal.local · password: win123
          </div>
        </button>
      </div>
    </div>
  );
}
