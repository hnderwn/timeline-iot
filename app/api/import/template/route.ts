import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { IMPORT_CSV_TEMPLATE } from "@/lib/import/work-package-import";
import { buildXlsxTemplateBuffer } from "@/lib/import/xlsx-parser";

/**
 * @description Mengunduh template import Work Package dalam format XLSX atau CSV
 * @param {Request} request - HTTP request dengan query ?format=xlsx|csv
 * @returns {Promise<NextResponse>} File attachment
 */
export async function GET(request: Request): Promise<NextResponse> {
  const auth = await requireApiAuth("VIEW");
  if (auth.error) return auth.error;

  const url = new URL(request.url);
  const format = url.searchParams.get("format") ?? "csv";

  if (format === "xlsx") {
    const buffer = await buildXlsxTemplateBuffer();
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="template-work-packages.xlsx"',
      },
    });
  }

  return new NextResponse(IMPORT_CSV_TEMPLATE, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="template-work-packages.csv"',
    },
  });
}
