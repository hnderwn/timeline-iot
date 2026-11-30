import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";

/**
 * @description Mengambil profil user yang sedang terautentikasi melalui session cookie
 * @returns {Promise<NextResponse>} Data user atau 401
 */
export async function GET(): Promise<NextResponse> {
  const auth = await requireApiAuth("VIEW");
  if (auth.error) return auth.error;
  return NextResponse.json({ user: auth.user });
}
