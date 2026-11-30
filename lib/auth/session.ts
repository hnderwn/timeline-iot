import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import type { AccessRole } from "@/lib/auth/permissions";

export const SESSION_COOKIE_NAME = "op_session";
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: AccessRole;
}

/**
 * @description Melakukan hashing password plaintext menggunakan bcryptjs
 * @param {string} plainPassword - Password mentah
 * @returns {Promise<string>} Hash password bcrypt
 */
export async function hashPassword(plainPassword: string): Promise<string> {
  return bcrypt.hash(plainPassword, 10);
}

/**
 * @description Memverifikasi password plaintext terhadap hash bcrypt di database
 * @param {string} plainPassword - Password yang diinput user
 * @param {string} passwordHash - Hash tersimpan di database
 * @returns {Promise<boolean>} True jika cocok
 */
export async function verifyPassword(
  plainPassword: string,
  passwordHash: string
): Promise<boolean> {
  return bcrypt.compare(plainPassword, passwordHash);
}

/**
 * @description Membuat sesi baru di database dan menetapkan httpOnly cookie pada browser
 * @param {string} userId - ID user yang login
 * @returns {Promise<Date>} Waktu kedaluwarsa sesi
 */
export async function createUserSession(userId: string): Promise<Date> {
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await prisma.session.create({
    data: {
      token,
      userId,
      expiresAt,
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
  });

  return expiresAt;
}

/**
 * @description Menghapus sesi dari database dan menghapus cookie sesi
 * @returns {Promise<void>}
 */
export async function destroyCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    await prisma.session.deleteMany({ where: { token } });
  }

  cookieStore.delete(SESSION_COOKIE_NAME);
}

/**
 * @description Mengambil data user yang sedang login berdasarkan session cookie; mengembalikan null jika tidak valid/kedaluwarsa
 * @returns {Promise<AuthenticatedUser | null>} User aktif atau null
 */
export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { token },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
        },
      },
    },
  });

  if (!session || session.expiresAt.getTime() < Date.now()) {
    if (session) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    }
    return null;
  }

  return session.user;
}

/**
 * @description Memastikan request Server Component memiliki sesi aktif, jika tidak maka redirect ke halaman login
 * @returns {Promise<AuthenticatedUser>} Data user aktif
 */
export async function requireAuthenticatedUser(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}
