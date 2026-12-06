import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import {
  extractNotionDatabaseId,
  fetchNotionDatabaseSchema,
  setupStandardNotionProperties,
} from "@/lib/notion/notion-client";
import { decryptNotionToken, encryptNotionToken } from "@/lib/notion/notion-crypto";
import {
  detectDefaultNotionMapping,
  type NotionColumnMapping,
} from "@/lib/notion/notion-mapper";
import { getProjectNotionStatus } from "@/lib/notion/notion-sync-service";
import { prisma } from "@/lib/prisma";

/**
 * @description Membaca konfigurasi integrasi Notion proyek (token tersamar)
 * @param {Request} _request - HTTP request
 * @param {{ params: Promise<{ slug: string }> }} context - Slug proyek
 * @returns {Promise<NextResponse>} Status integrasi Notion
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("VIEW");
  if (auth.error) return auth.error;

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

  const status = await getProjectNotionStatus(project.id);
  return NextResponse.json({ config: status });
}

/**
 * @description Menyimpan dan memverifikasi koneksi Notion Database (Internal Integration Token terenkripsi + Column Mapping)
 * @param {Request} request - HTTP request JSON
 * @param {{ params: Promise<{ slug: string }> }} context - Slug proyek
 * @returns {Promise<NextResponse>} Konfigurasi tersimpan dan skema properti database Notion
 */
export async function PUT(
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
      propertyMapping?: NotionColumnMapping | null;
      autoSetupColumns?: boolean;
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
        { error: "Notion Internal Integration Token wajib diisi." },
        { status: 400 }
      );
    }

    let schema = await fetchNotionDatabaseSchema(plainToken, databaseId);
    if (body.autoSetupColumns) {
      schema = await setupStandardNotionProperties(
        plainToken,
        databaseId,
        schema.properties
      );
    }

    const resolvedMapping: NotionColumnMapping =
      body.propertyMapping ??
      (existing?.propertyMappingJson as NotionColumnMapping | null) ??
      detectDefaultNotionMapping(schema.properties);

    const encryptedToken = encryptNotionToken(plainToken);

    await prisma.projectNotionConfig.upsert({
      where: { projectId: project.id },
      update: {
        encryptedToken,
        databaseId: schema.id,
        databaseTitle: schema.title,
        databaseUrl: schema.url,
        propertyMappingJson: resolvedMapping as object,
      },
      create: {
        projectId: project.id,
        encryptedToken,
        databaseId: schema.id,
        databaseTitle: schema.title,
        databaseUrl: schema.url,
        propertyMappingJson: resolvedMapping as object,
      },
    });

    const config = await getProjectNotionStatus(project.id);
    return NextResponse.json({
      config,
      schema,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal menyimpan konfigurasi integrasi Notion.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/**
 * @description Memutuskan koneksi integrasi Notion proyek tanpa menghapus Work Package lokal di PostgreSQL
 * @param {Request} _request - HTTP request
 * @param {{ params: Promise<{ slug: string }> }} context - Slug proyek
 * @returns {Promise<NextResponse>} Status sukses
 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
): Promise<NextResponse> {
  const auth = await requireApiAuth("EDIT");
  if (auth.error) return auth.error;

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

  await prisma.projectNotionConfig.deleteMany({
    where: { projectId: project.id },
  });

  const config = await getProjectNotionStatus(project.id);
  return NextResponse.json({ config });
}
