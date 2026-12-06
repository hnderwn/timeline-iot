import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { toUtcDay } from "@/lib/scheduler/date-utils";
import { hasDependencyCycle } from "@/lib/scheduler/engine";
import { syncProjectSchedule } from "@/lib/services/work-package-service";
import { recordProjectActivity } from "@/lib/services/activity-log-service";
import { createProjectSnapshot } from "@/lib/services/versioning-service";
import {
  parseCsvMatrix,
  parseWorkPackageMatrix,
  type ImportedWorkPackageRow,
} from "@/lib/import/work-package-import";

/**
 * @description Mengimpor daftar Work Package secara massal (CSV/tabular) beserta parent, assignee, dependensi, dan Auto Roll-up/Cascade
 * @param {Request} request - JSON { rows?: ImportedWorkPackageRow[], csvText?: string }
 * @param {{ params: Promise<{ slug: string }> }} context - Slug proyek target
 * @returns {Promise<NextResponse>} Ringkasan hasil import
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

    const body = await request.json();
    let rowsToImport: ImportedWorkPackageRow[] = [];

    if (typeof body?.csvText === "string" && body.csvText.trim() !== "") {
      const matrix = parseCsvMatrix(body.csvText);
      const parsed = parseWorkPackageMatrix(matrix);
      if (parsed.errors.length > 0) {
        return NextResponse.json(
          {
            error: `Terdapat ${parsed.errors.length} baris tidak valid (Baris ${parsed.errors[0].rowNumber}: ${parsed.errors[0].message}).`,
            rowErrors: parsed.errors,
          },
          { status: 400 }
        );
      }
      rowsToImport = parsed.rows;
    } else if (Array.isArray(body?.rows)) {
      rowsToImport = body.rows as ImportedWorkPackageRow[];
    }

    if (rowsToImport.length === 0) {
      return NextResponse.json(
        { error: "Tidak ada baris data valid untuk diimpor." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      await createProjectSnapshot(tx, {
        projectId: project.id,
        actorId: auth.user.id,
        triggerType: "AUTO_PRE_IMPORT",
      });

      const [existingWps, users, maxPosAgg] = await Promise.all([
        tx.workPackage.findMany({
          where: { projectId: project.id },
          select: {
            id: true,
            subject: true,
            parentId: true,
            type: true,
            startDate: true,
            dueDate: true,
            progress: true,
          },
        }),
        tx.user.findMany({
          select: { id: true, email: true, name: true },
        }),
        tx.workPackage.aggregate({
          where: { projectId: project.id },
          _max: { position: true },
        }),
      ]);

      const subjectToId = new Map<string, string>();
      for (const wp of existingWps) {
        subjectToId.set(wp.subject.trim().toLowerCase(), wp.id);
      }

      const userLookup = new Map<string, string>();
      for (const u of users) {
        userLookup.set(u.email.toLowerCase(), u.id);
        userLookup.set(u.name.trim().toLowerCase(), u.id);
      }

      let nextPosition = (maxPosAgg._max.position ?? 0) + 1;
      const createdByRow = new Map<number, { id: string; row: ImportedWorkPackageRow }>();

      // Pass 1: Buat seluruh Work Package terlebih dahulu agar parent/predecessor antar baris bisa di-link
      for (const row of rowsToImport) {
        const assigneeId = row.assigneeIdentifier
          ? userLookup.get(row.assigneeIdentifier.trim().toLowerCase()) ?? null
          : null;

        const created = await tx.workPackage.create({
          data: {
            projectId: project.id,
            type: row.type,
            subject: row.subject.trim(),
            description: row.description,
            status: row.status,
            priority: row.priority,
            assigneeId,
            authorId: auth.user.id,
            startDate: row.startDate ? toUtcDay(row.startDate) : null,
            dueDate: row.dueDate ? toUtcDay(row.dueDate) : null,
            progress: row.progress,
            position: nextPosition++,
          },
        });

        subjectToId.set(row.subject.trim().toLowerCase(), created.id);
        createdByRow.set(row.rowNumber, { id: created.id, row });

        await recordProjectActivity(tx, {
          projectId: project.id,
          workPackageId: created.id,
          targetSubject: created.subject,
          userId: auth.user.id,
          scope: "IMPORT",
          action: "CREATED",
          changesJson: {
            subject: { from: null, to: created.subject },
            source: { from: null, to: "IMPORT" },
          },
        });
      }

      // Pass 2: Hubungkan parentId berdasarkan nama subject
      for (const { id, row } of createdByRow.values()) {
        if (!row.parentSubject) continue;
        const parentId = subjectToId.get(row.parentSubject.trim().toLowerCase());
        if (parentId && parentId !== id) {
          await tx.workPackage.update({
            where: { id },
            data: { parentId },
          });
        }
      }

      // Pass 3: Hubungkan relasi dependensi Finish-to-Start (dengan deteksi siklus)
      const allProjectNodes = await tx.workPackage.findMany({
        where: { projectId: project.id },
        select: {
          id: true,
          parentId: true,
          type: true,
          startDate: true,
          dueDate: true,
          progress: true,
        },
      });

      const wpIds = allProjectNodes.map((n) => n.id);
      const existingEdges = await tx.workPackageRelation.findMany({
        where: { predecessorId: { in: wpIds }, successorId: { in: wpIds } },
        select: {
          id: true,
          predecessorId: true,
          successorId: true,
          type: true,
          lagDays: true,
        },
      });

      let relationsCreated = 0;
      for (const { id: successorId, row } of createdByRow.values()) {
        for (const predSubject of row.predecessorSubjects) {
          const predecessorId = subjectToId.get(predSubject.trim().toLowerCase());
          if (!predecessorId) continue;

          const duplicate = existingEdges.some(
            (e) => e.predecessorId === predecessorId && e.successorId === successorId
          );
          if (duplicate) continue;

          if (
            !hasDependencyCycle(
              predecessorId,
              successorId,
              existingEdges,
              allProjectNodes
            )
          ) {
            await tx.workPackageRelation.create({
              data: {
                predecessorId,
                successorId,
                type: "FINISH_TO_START",
                lagDays: 0,
              },
            });
            existingEdges.push({
              id: `imported-${relationsCreated}`,
              predecessorId,
              successorId,
              type: "FINISH_TO_START",
              lagDays: 0,
            });
            relationsCreated++;
          }
        }
      }

      const skipIds = new Set(Array.from(createdByRow.values()).map((c) => c.id));
      await syncProjectSchedule(tx, project.id, auth.user.id, skipIds);

      await recordProjectActivity(tx, {
        projectId: project.id,
        targetSubject: `Import ${createdByRow.size} Work Package`,
        userId: auth.user.id,
        scope: "IMPORT",
        action: "IMPORTED",
        changesJson: {
          imported: {
            from: null,
            to: `${createdByRow.size} item (${relationsCreated} relasi)`,
          },
        },
      });

      return {
        importedCount: createdByRow.size,
        relationsCreated,
      };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal mengimpor Work Package.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
