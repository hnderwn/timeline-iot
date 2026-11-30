import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { parseXlsBufferToMatrix } from "@/lib/import/xls-parser";
import { parseXlsxBufferToMatrix } from "@/lib/import/xlsx-parser";

/**
 * @description Memeriksa apakah buffer diawali magic bytes ZIP (PK\x03\x04) milik format OOXML (.xlsx)
 * @param {Uint8Array} bytes - Byte array file
 * @returns {boolean} True jika berformat ZIP/.xlsx
 */
function isZipArchiveBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

/**
 * @description Mem-parsing file Excel (.xls atau .xlsx) yang diunggah menjadi matriks string bersih untuk preview & pemetaan kolom
 * @param {Request} request - Multipart FormData berisi field "file"
 * @returns {Promise<NextResponse>} Matriks string baris dan kolom
 */
export async function POST(request: Request): Promise<NextResponse> {
  const auth = await requireApiAuth("EDIT");
  if (auth.error) return auth.error;

  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "File Excel (.xls/.xlsx) tidak ditemukan pada request." },
        { status: 400 }
      );
    }

    const lower = file.name.toLowerCase();
    if (!lower.endsWith(".xlsx") && !lower.endsWith(".xls")) {
      return NextResponse.json(
        { error: "Endpoint ini hanya menerima file berformat .xls atau .xlsx." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    let matrix: string[][];
    if (isZipArchiveBytes(bytes)) {
      try {
        matrix = await parseXlsxBufferToMatrix(bytes);
      } catch {
        // Fallback ke SheetJS jika file OOXML memakai dialect yang tidak didukung ExcelJS
        matrix = parseXlsBufferToMatrix(bytes);
      }
    } else {
      // File binary .xls (BIFF8), XML Spreadsheet 2003, atau HTML-as-XLS
      matrix = parseXlsBufferToMatrix(bytes);
    }

    if (matrix.length === 0) {
      return NextResponse.json(
        { error: "Worksheet Excel kosong." },
        { status: 400 }
      );
    }

    return NextResponse.json({ matrix });
  } catch (error) {
    console.error("[api/import/parse] Failed to parse Excel file:", error);
    const detail = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      {
        error: `Gagal memproses file Excel (.xls/.xlsx): ${detail}`,
      },
      { status: 400 }
    );
  }
}
