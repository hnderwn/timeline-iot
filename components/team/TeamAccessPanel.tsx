"use client";

import React, { useState } from "react";
import { CheckCircle2, Shield, UserPlus, XCircle } from "lucide-react";
import { canManageAdminSettings, type AccessRole } from "@/lib/auth/permissions";
import { ROLE_LABELS, type TeamMemberSummary } from "@/lib/types/timeline";
import { cn } from "@/lib/utils";

interface TeamAccessPanelProps {
  initialUsers: TeamMemberSummary[];
  currentUserId: string;
  currentUserRole: AccessRole;
}

const CAPABILITY_MATRIX: Array<{
  capability: string;
  ADMIN: boolean;
  MEMBER: boolean;
  VIEWER: boolean;
}> = [
  { capability: "Melihat proyek, tabel, & Gantt Chart", ADMIN: true, MEMBER: true, VIEWER: true },
  { capability: "Membaca komentar & Activity Log", ADMIN: true, MEMBER: true, VIEWER: true },
  { capability: "Membuat, edit, & drag/resize jadwal Gantt", ADMIN: true, MEMBER: true, VIEWER: false },
  { capability: "Mengirim komentar pada Work Package", ADMIN: true, MEMBER: true, VIEWER: false },
  { capability: "Membuat proyek & mengelola role anggota", ADMIN: true, MEMBER: false, VIEWER: false },
];

/**
 * @description Panel manajemen anggota tim internal dan 3 level hak akses (ADMIN, MEMBER, VIEWER)
 * @param {TeamAccessPanelProps} props - Daftar user awal serta identitas & role user aktif
 * @returns {JSX.Element} Halaman manajemen tim & akses
 */
export function TeamAccessPanel({
  initialUsers,
  currentUserId,
  currentUserRole,
}: TeamAccessPanelProps) {
  const [users, setUsers] = useState<TeamMemberSummary[]>(initialUsers);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AccessRole>("MEMBER");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isAdmin = canManageAdminSettings(currentUserRole);

  async function handleAddUser(event: React.FormEvent) {
    event.preventDefault();
    if (!isAdmin) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          role,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "Gagal menambah anggota.");
        return;
      }

      setUsers((prev) => [...prev, payload.user]);
      setName("");
      setEmail("");
      setPassword("");
      setRole("MEMBER");
      setNotice(`Anggota "${payload.user.name}" berhasil ditambahkan.`);
    } catch {
      setError("Terjadi kesalahan jaringan.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(userId: string, nextRole: AccessRole) {
    if (!isAdmin) return;
    setError(null);
    setNotice(null);

    try {
      const response = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, role: nextRole }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error ?? "Gagal memperbarui role.");
        return;
      }

      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: payload.user.role } : u))
      );
      setNotice(`Role ${payload.user.name} diubah menjadi ${payload.user.role}.`);
    } catch {
      setError("Gagal menghubungi server.");
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Tim Internal &amp; Hak Akses (3 Level)
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Pengaturan akses berbasis peran untuk melihat, mengedit timeline, dan berkomentar.
          </p>
        </div>

        {error && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700">
            {notice}
          </div>
        )}

        {/* Daftar Anggota */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-800">
              Daftar Anggota Tim ({users.length})
            </h2>
          </div>

          <div className="divide-y divide-slate-100">
            {users.map((member) => (
              <div
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <span>{member.name}</span>
                    {member.id === currentUserId && (
                      <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                        Anda
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">{member.email}</div>
                </div>

                <div>
                  {isAdmin ? (
                    <select
                      value={member.role}
                      onChange={(e) =>
                        handleRoleChange(member.id, e.target.value as AccessRole)
                      }
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
                    >
                      {(["ADMIN", "MEMBER", "VIEWER"] as AccessRole[]).map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium",
                        member.role === "ADMIN"
                          ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                          : member.role === "MEMBER"
                            ? "border-sky-200 bg-sky-50 text-sky-700"
                            : "border-slate-200 bg-slate-100 text-slate-600"
                      )}
                    >
                      <Shield className="h-3 w-3" />
                      {ROLE_LABELS[member.role]}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Form Tambah Anggota (Admin Only) */}
        {isAdmin && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <UserPlus className="h-4 w-4 text-[#1A67A3]" />
              <span>Tambah Anggota Internal Baru</span>
            </h2>

            <form
              onSubmit={handleAddUser}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
            >
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama lengkap"
                required
                className="rounded-md border border-slate-300 px-3 py-2 text-xs focus:border-[#1A67A3] focus:outline-none"
              />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="email@internal.local"
                required
                className="rounded-md border border-slate-300 px-3 py-2 text-xs focus:border-[#1A67A3] focus:outline-none"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min. 6)"
                minLength={6}
                required
                className="rounded-md border border-slate-300 px-3 py-2 text-xs focus:border-[#1A67A3] focus:outline-none"
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as AccessRole)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs"
              >
                <option value="MEMBER">Member (Edit &amp; Comment)</option>
                <option value="VIEWER">Viewer (Read-Only)</option>
                <option value="ADMIN">Admin</option>
              </select>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-[#1A67A3] px-4 py-2 text-xs font-semibold text-white hover:bg-[#145282] disabled:opacity-60"
              >
                {submitting ? "Menambah..." : "Tambah Anggota"}
              </button>
            </form>
          </div>
        )}

        {/* Matriks Hak Akses */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
            <h2 className="text-sm font-semibold text-slate-800">
              Matriks Perizinan 3 Level Akses
            </h2>
          </div>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/50 text-slate-500">
                <th className="px-4 py-2.5 font-semibold">Kapabilitas</th>
                <th className="px-4 py-2.5 text-center font-semibold">ADMIN</th>
                <th className="px-4 py-2.5 text-center font-semibold">MEMBER</th>
                <th className="px-4 py-2.5 text-center font-semibold">VIEWER</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {CAPABILITY_MATRIX.map((row) => (
                <tr key={row.capability}>
                  <td className="px-4 py-2.5 font-medium text-slate-700">
                    {row.capability}
                  </td>
                  {(["ADMIN", "MEMBER", "VIEWER"] as AccessRole[]).map((lvl) => (
                    <td key={lvl} className="px-4 py-2.5 text-center">
                      {row[lvl] ? (
                        <CheckCircle2 className="mx-auto h-4 w-4 text-emerald-600" />
                      ) : (
                        <XCircle className="mx-auto h-4 w-4 text-slate-300" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
