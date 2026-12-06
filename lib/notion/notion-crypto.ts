import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;

function resolveEncryptionKey(): Buffer {
  const seed =
    process.env.NOTION_ENCRYPTION_KEY?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    "opentimeline-local-notion-encryption-key-v1";
  return crypto.createHash("sha256").update(seed).digest();
}

/**
 * @description Mengenkripsi Notion Internal Integration Token menggunakan AES-256-GCM sebelum disimpan ke PostgreSQL
 * @param {string} plainToken - Token plaintext dari Notion Integration
 * @returns {string} Ciphertext terformat v1:<iv>:<tag>:<cipher>
 */
export function encryptNotionToken(plainToken: string): string {
  const trimmed = plainToken.trim();
  if (!trimmed) {
    throw new Error("Token integrasi Notion tidak boleh kosong.");
  }

  const key = resolveEncryptionKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(trimmed, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `v1:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * @description Mendekripsi token Notion tersimpan dari format AES-256-GCM ke plaintext
 * @param {string} encryptedPayload - String terenkripsi dari database
 * @returns {string} Token plaintext siap dipakai untuk header Bearer Notion API
 */
export function decryptNotionToken(encryptedPayload: string): string {
  const parts = encryptedPayload.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Format token Notion tersimpan tidak valid.");
  }

  const [, ivHex, tagHex, cipherHex] = parts;
  const key = resolveEncryptionKey();
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(ivHex, "hex")
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * @description Menyamarkan token Notion agar aman ditampilkan pada UI dan API status tanpa membocorkan secret
 * @param {string} token - Token Notion plaintext
 * @returns {string} Token tersamar (contoh: ntn_••••89ab)
 */
export function maskNotionToken(token: string): string {
  const trimmed = token.trim();
  if (trimmed.length <= 8) {
    return "••••••••";
  }
  const prefix = trimmed.slice(0, 4);
  const suffix = trimmed.slice(-4);
  return `${prefix}••••${suffix}`;
}
