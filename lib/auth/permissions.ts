export type AccessRole = "ADMIN" | "MEMBER" | "VIEWER";

/**
 * @description Memeriksa apakah role dapat melihat proyek, work package, dan komentar
 * @param {AccessRole} role - Level akses user
 * @returns {boolean} True jika diizinkan melihat
 */
export function canViewWorkspace(role: AccessRole): boolean {
  return role === "ADMIN" || role === "MEMBER" || role === "VIEWER";
}

/**
 * @description Memeriksa apakah role dapat membuat, mengubah, atau menjadwalkan Work Package dan relasi
 * @param {AccessRole} role - Level akses user
 * @returns {boolean} True untuk ADMIN dan MEMBER
 */
export function canEditWorkPackages(role: AccessRole): boolean {
  return role === "ADMIN" || role === "MEMBER";
}

/**
 * @description Memeriksa apakah role dapat menghapus Work Package
 * @param {AccessRole} role - Level akses user
 * @returns {boolean} True untuk ADMIN dan MEMBER
 */
export function canDeleteWorkPackages(role: AccessRole): boolean {
  return role === "ADMIN" || role === "MEMBER";
}

/**
 * @description Memeriksa apakah role dapat menambahkan komentar pada Work Package
 * @param {AccessRole} role - Level akses user
 * @returns {boolean} True untuk ADMIN dan MEMBER
 */
export function canPostComments(role: AccessRole): boolean {
  return role === "ADMIN" || role === "MEMBER";
}

/**
 * @description Memeriksa apakah role dapat mengelola proyek dan manajemen akses anggota
 * @param {AccessRole} role - Level akses user
 * @returns {boolean} True khusus untuk ADMIN
 */
export function canManageAdminSettings(role: AccessRole): boolean {
  return role === "ADMIN";
}
