import { NextResponse } from "next/server";
import {
  canDeleteWorkPackages,
  canEditWorkPackages,
  canManageAdminSettings,
  canPostComments,
  canViewWorkspace,
} from "@/lib/auth/permissions";
import { getCurrentUser, type AuthenticatedUser } from "@/lib/auth/session";

export type ApiCapability = "VIEW" | "EDIT" | "DELETE" | "COMMENT" | "ADMIN";

/**
 * @description Memeriksa autentikasi dan otorisasi berbasis capability untuk Route Handler API
 * @param {ApiCapability} capability - Capability minimum yang diperlukan endpoint
 * @returns {Promise<{ user: AuthenticatedUser; error?: never } | { user?: never; error: NextResponse }>} User aktif atau response error HTTP 401/403
 */
export async function requireApiAuth(
  capability: ApiCapability = "VIEW"
): Promise<
  | { user: AuthenticatedUser; error?: never }
  | { user?: never; error: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      error: NextResponse.json(
        { error: "Sesi login tidak ditemukan atau telah berakhir." },
        { status: 401 }
      ),
    };
  }

  let allowed = false;
  switch (capability) {
    case "VIEW":
      allowed = canViewWorkspace(user.role);
      break;
    case "EDIT":
      allowed = canEditWorkPackages(user.role);
      break;
    case "DELETE":
      allowed = canDeleteWorkPackages(user.role);
      break;
    case "COMMENT":
      allowed = canPostComments(user.role);
      break;
    case "ADMIN":
      allowed = canManageAdminSettings(user.role);
      break;
  }

  if (!allowed) {
    return {
      error: NextResponse.json(
        { error: "Anda tidak memiliki izin untuk melakukan aksi ini." },
        { status: 403 }
      ),
    };
  }

  return { user };
}
