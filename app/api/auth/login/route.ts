import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createUserSession, verifyPassword } from "@/lib/auth/session";

/**
 * @description Memverifikasi kredensial email atau nama beserta password dan membuat session cookie
 * @param {Request} request - HTTP request JSON { identifier | email, password }
 * @returns {Promise<NextResponse>} Data user atau error 400/401
 */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const body = await request.json();
    const rawIdentifier =
      typeof body?.identifier === "string"
        ? body.identifier
        : typeof body?.email === "string"
          ? body.email
          : "";
    const identifier = rawIdentifier.trim();
    const password = typeof body?.password === "string" ? body.password : "";

    if (!identifier || !password) {
      return NextResponse.json(
        { error: "Email/nama dan password wajib diisi." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [
          { email: identifier.toLowerCase() },
          { name: { equals: identifier, mode: "insensitive" } },
        ],
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        passwordHash: true,
      },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Username/email atau password salah." },
        { status: 401 }
      );
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Username/email atau password salah." },
        { status: 401 }
      );
    }

    await createUserSession(user.id);

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memproses login." },
      { status: 500 }
    );
  }
}
