import { NextResponse } from "next/server";
import { destroyCurrentSession } from "@/lib/auth/session";

/**
 * @description Menghapus sesi aktif user dan membersihkan cookie sesi
 * @returns {Promise<NextResponse>} Status logout berhasil
 */
export async function POST(): Promise<NextResponse> {
  await destroyCurrentSession();
  return NextResponse.json({ ok: true });
}
