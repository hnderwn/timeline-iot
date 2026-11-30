import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * @description Menggabungkan class Tailwind CSS secara aman tanpa konflik utilitas
 * @param {...ClassValue[]} inputs - Daftar class atau kondisional class
 * @returns {string} String class hasil penggabungan
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
