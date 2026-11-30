import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { fetchProjectWorkspaceData } from "@/lib/services/project-queries";
import {
  buildExportCsvString,
  buildExportRows,
  buildExportXlsBuffer,
  buildExportXlsxBuffer,
} from "@/lib/export/project-export";

/**
 * @description Mengekspor seluruh timeline & Work Package proyek menjadi CSV, XLSX, XLS, atau JSON
 * @param {Request} request - HTTP request dengan query ?format=csv|xlsx|xls|json
 * @param {{ params: Promise<{ slug: string }> }} context - Parameter slug proyek
 * @returns {Promise<NextResponse>} File attachment siap unduh
 */
export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("VIEW");
  if (auth.error) return auth.error;

  const { slug } = await context.params;
  const workspace = await fetchProjectWorkspaceData(slug);
  if (!workspace) {
    return NextResponse.json(
      { error: "Proyek tidak ditemukan." },
      { status: 404 }
    );
  }

  const url = new URL(request.url);
  const format = (url.searchParams.get("format") ?? "csv").toLowerCase();
  const exportRows = buildExportRows(
    workspace.workPackages,
    workspace.relations
  );

  if (format === "json") {
    return new NextResponse(
      JSON.stringify(
        {
          project: workspace.project,
          workPackages: workspace.workPackages,
          relations: workspace.relations,
        },
        null,
        2
      ),
      {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${slug}-timeline.json"`,
        },
      }
    );
  }

  if (format === "xlsx") {
    const buffer = await buildExportXlsxBuffer(
      workspace.project.name,
      exportRows
    );
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${slug}-timeline.xlsx"`,
      },
    });
  }

  if (format === "xls") {
    const buffer = buildExportXlsBuffer(workspace.project.name, exportRows);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.ms-excel",
        "Content-Disposition": `attachment; filename="${slug}-timeline.xls"`,
      },
    });
  }

  const csv = buildExportCsvString(exportRows);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-timeline.csv"`,
    },
  });
}
