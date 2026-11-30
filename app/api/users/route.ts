import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { hashPassword } from "@/lib/auth/session";
import type { AccessRole } from "@/lib/auth/permissions";

const VALID_ROLES: AccessRole[] = ["ADMIN", "MEMBER", "VIEWER"];

/**
 * @description Mengambil daftar anggota tim internal untuk dropdown assignee dan panel akses
 * @returns {Promise<NextResponse>} Daftar user tanpa passwordHash
 */
export async function GET(): Promise<NextResponse> {
  const auth = await requireApiAuth("VIEW");
  if (auth.error) return auth.error;

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ users });
}

/**
 * @description Menambahkan anggota tim baru (khusus role ADMIN)
 * @param {Request} request - HTTP request JSON { name, email, password, role }
 * @returns {Promise<NextResponse>} User yang baru dibuat
 */
export async function POST(request: Request): Promise<NextResponse> {
  const auth = await requireApiAuth("ADMIN");
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email =
      typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const role: AccessRole = VALID_ROLES.includes(body?.role)
      ? body.role
      : "MEMBER";

    if (!name || !email || password.length < 6) {
      return NextResponse.json(
        { error: "Nama, email valid, dan password minimal 6 karakter wajib diisi." },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "Email sudah terdaftar." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Gagal menambahkan anggota tim." },
      { status: 500 }
    );
  }
}

/**
 * @description Mengubah level akses anggota tim (khusus role ADMIN)
 * @param {Request} request - HTTP request JSON { userId, role }
 * @returns {Promise<NextResponse>} User yang diperbarui
 */
export async function PATCH(request: Request): Promise<NextResponse> {
  const auth = await requireApiAuth("ADMIN");
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const userId = typeof body?.userId === "string" ? body.userId : "";
    const role = body?.role as AccessRole;

    if (!userId || !VALID_ROLES.includes(role)) {
      return NextResponse.json(
        { error: "userId dan role valid wajib diisi." },
        { status: 400 }
      );
    }

    if (userId === auth.user.id && role !== "ADMIN") {
      const adminCount = await prisma.user.count({ where: { role: "ADMIN" } });
      if (adminCount <= 1) {
        return NextResponse.json(
          { error: "Tidak dapat menurunkan role Admin terakhir." },
          { status: 400 }
        );
      }
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: { role },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ user });
  } catch {
    return NextResponse.json(
      { error: "Gagal mengubah level akses anggota." },
      { status: 400 }
    );
  }
}
