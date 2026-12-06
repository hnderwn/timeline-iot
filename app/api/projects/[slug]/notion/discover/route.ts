import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import {
  extractNotionDatabaseId,
  fetchNotionDatabaseSchema,
  setupStandardNotionProperties,
} from "@/lib/notion/notion-client";
import { decryptNotionToken } from "@/lib/notion/notion-crypto";
import { detectDefaultNotionMapping } from "@/lib/notion/notion-mapper";
import { prisma } from "@/lib/prisma";

/**
 * @description Menguji koneksi ke Notion API, membaca kolom Database Notion, dan opsional menambahkan kolom standar OpenTimeline
 * @param {Request} request - HTTP request JSON { token?, databaseInput?, setupStandardColumns? }
 * @param {{ params: Promise<{ slug: string }> }} context - Slug proyek
 * @returns {Promise<NextResponse>} Skema properti Notion Database dan saran pemetaan otomatis
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("EDIT");
  if (auth.error) return auth.error;

  try {
    const { slug } = await context.params;
    const project = await prisma.project.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (!project) {
      return NextResponse.json(
        { error: "Proyek tidak ditemukan." },
        { status: 404 }
      );
    }

    const body = (await request.json()) as {
      token?: string;
      databaseInput?: string;
      setupStandardColumns?: boolean;
    };

    const existing = await prisma.projectNotionConfig.findUnique({
      where: { projectId: project.id },
    });

    const databaseId = extractNotionDatabaseId(
      body.databaseInput ?? existing?.databaseId ?? ""
    );
    if (!databaseId) {
      return NextResponse.json(
        {
          error:
            "URL atau Database ID Notion tidak valid. Tempel link database Notion atau UUID 32 karakter.",
        },
        { status: 400 }
      );
    }

    let plainToken = body.token?.trim() ?? "";
    if (!plainToken && existing) {
      plainToken = decryptNotionToken(existing.encryptedToken);
    }
    if (!plainToken) {
      return NextResponse.json(
        { error: "Masukkan Notion Internal Integration Token terlebih dahulu." },
        { status: 400 }
      );
    }

    let schema = await fetchNotionDatabaseSchema(plainToken, databaseId);
    if (body.setupStandardColumns) {
      schema = await setupStandardNotionProperties(
        plainToken,
        databaseId,
        schema.properties
      );
    }

    const detectedMapping = detectDefaultNotionMapping(schema.properties);

    return NextResponse.json({
      schema,
      detectedMapping,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal membaca skema Database Notion.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
