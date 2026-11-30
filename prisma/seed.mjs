import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const MS_PER_DAY = 86_400_000;

/**
 * @description Menghitung roll-up min start, max due, dan rata-rata progress parent
 * @param {string} projectId - ID proyek
 * @returns {Promise<void>}
 */
async function rollupParents(projectId) {
  const all = await prisma.workPackage.findMany({ where: { projectId } });
  const childrenMap = new Map();
  for (const wp of all) {
    if (wp.parentId) {
      const list = childrenMap.get(wp.parentId) ?? [];
      list.push(wp);
      childrenMap.set(wp.parentId, list);
    }
  }

  for (const [parentId, children] of childrenMap.entries()) {
    let minStart = null;
    let maxDue = null;
    let progressSum = 0;

    for (const child of children) {
      const s = child.startDate ?? child.dueDate;
      const d = child.dueDate ?? child.startDate;
      if (s && (!minStart || s.getTime() < minStart.getTime())) minStart = s;
      if (d && (!maxDue || d.getTime() > maxDue.getTime())) maxDue = d;
      progressSum += child.progress;
    }

    await prisma.workPackage.update({
      where: { id: parentId },
      data: {
        startDate: minStart,
        dueDate: maxDue,
        progress: Math.round(progressSum / children.length),
      },
    });
  }
}

/**
 * @description Menghapus seluruh user & data lama lalu membuat user tunggal albert (password: win123) beserta proyek contoh
 * @returns {Promise<void>}
 */
async function main() {
  const albertPasswordHash = await bcrypt.hash("win123", 10);

  await prisma.$transaction(async (tx) => {
    await tx.activityLog.deleteMany();
    await tx.comment.deleteMany();
    await tx.workPackageRelation.deleteMany();
    await tx.workPackage.deleteMany();
    await tx.project.deleteMany();
    await tx.session.deleteMany();
    await tx.user.deleteMany();
  });

  const albert = await prisma.user.create({
    data: {
      email: "albert@internal.local",
      name: "albert",
      passwordHash: albertPasswordHash,
      role: "ADMIN",
    },
  });

  const project = await prisma.project.create({
    data: {
      name: "Core Platform Release v1.0",
      slug: "core-platform-release",
      description:
        "Pengembangan platform internal & timeline peluncuran Q4 untuk tim inti.",
    },
  });

  const today = new Date();
  const baseUtc = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  );
  const offsetDay = (days) => new Date(baseUtc.getTime() + days * MS_PER_DAY);

  const phase1 = await prisma.workPackage.create({
    data: {
      projectId: project.id,
      type: "PHASE",
      subject: "Summary Task 1: Perencanaan & Fondasi Sistem",
      description: "Penyiapan arsitektur, database, dan autentikasi sesi.",
      status: "IN_PROGRESS",
      priority: "HIGH",
      authorId: albert.id,
      assigneeId: albert.id,
      position: 1,
    },
  });

  const task1 = await prisma.workPackage.create({
    data: {
      projectId: project.id,
      parentId: phase1.id,
      type: "TASK",
      subject: "Desain Skema Database & Migrasi",
      status: "DONE",
      priority: "HIGH",
      authorId: albert.id,
      assigneeId: albert.id,
      startDate: offsetDay(-5),
      dueDate: offsetDay(-2),
      progress: 100,
      position: 2,
    },
  });

  const task2 = await prisma.workPackage.create({
    data: {
      projectId: project.id,
      parentId: phase1.id,
      type: "TASK",
      subject: "Implementasi Auth Session & RBAC 3 Level",
      status: "IN_PROGRESS",
      priority: "HIGH",
      authorId: albert.id,
      assigneeId: albert.id,
      startDate: offsetDay(-1),
      dueDate: offsetDay(3),
      progress: 60,
      position: 3,
    },
  });

  const phase2 = await prisma.workPackage.create({
    data: {
      projectId: project.id,
      type: "PHASE",
      subject: "Summary Task 2: Modul Gantt Chart & Kolaborasi",
      description: "Split-view timeline interaktif, auto-cascade, dan komentar.",
      status: "IN_PROGRESS",
      priority: "URGENT",
      authorId: albert.id,
      assigneeId: albert.id,
      position: 4,
    },
  });

  const task3 = await prisma.workPackage.create({
    data: {
      projectId: project.id,
      parentId: phase2.id,
      type: "TASK",
      subject: "Engine Auto-Cascade & Parent Roll-up",
      status: "DONE",
      priority: "HIGH",
      authorId: albert.id,
      assigneeId: albert.id,
      startDate: offsetDay(4),
      dueDate: offsetDay(6),
      progress: 100,
      position: 5,
    },
  });

  const task4 = await prisma.workPackage.create({
    data: {
      projectId: project.id,
      parentId: phase2.id,
      type: "TASK",
      subject: "UI Split-View Gantt & Drag-and-Drop Bar",
      status: "IN_PROGRESS",
      priority: "URGENT",
      authorId: albert.id,
      assigneeId: albert.id,
      startDate: offsetDay(7),
      dueDate: offsetDay(12),
      progress: 40,
      position: 6,
    },
  });

  const bug1 = await prisma.workPackage.create({
    data: {
      projectId: project.id,
      parentId: phase2.id,
      type: "BUG",
      subject: "Perbaikan Offset SVG Panah Saat Scroll Horizontal",
      status: "NEW",
      priority: "NORMAL",
      authorId: albert.id,
      assigneeId: albert.id,
      startDate: offsetDay(13),
      dueDate: offsetDay(15),
      progress: 0,
      position: 7,
    },
  });

  const milestone1 = await prisma.workPackage.create({
    data: {
      projectId: project.id,
      type: "MILESTONE",
      subject: "UAT & Go-Live Internal",
      description: "Target rilis versi MVP untuk seluruh anggota tim.",
      status: "NEW",
      priority: "HIGH",
      authorId: albert.id,
      assigneeId: albert.id,
      startDate: offsetDay(17),
      dueDate: offsetDay(17),
      progress: 0,
      position: 8,
    },
  });

  await prisma.workPackageRelation.createMany({
    data: [
      { predecessorId: task1.id, successorId: task2.id, type: "FINISH_TO_START", lagDays: 0 },
      { predecessorId: task2.id, successorId: task3.id, type: "FINISH_TO_START", lagDays: 0 },
      { predecessorId: task3.id, successorId: task4.id, type: "FINISH_TO_START", lagDays: 0 },
      { predecessorId: task4.id, successorId: bug1.id, type: "FINISH_TO_START", lagDays: 0 },
      { predecessorId: bug1.id, successorId: milestone1.id, type: "FINISH_TO_START", lagDays: 1 },
    ],
  });

  await rollupParents(project.id);

  await prisma.comment.create({
    data: {
      workPackageId: task4.id,
      authorId: albert.id,
      content: "Pastikan panah Finish-to-Start dan warna aksen Gantt terlihat jelas.",
    },
  });

  await prisma.activityLog.create({
    data: {
      workPackageId: task4.id,
      userId: albert.id,
      action: "CREATED",
      changesJson: {
        subject: { from: null, to: task4.subject },
      },
    },
  });

  console.log("Seed selesai: seluruh user lama dihapus, user baru 'albert' (password: win123) dibuat.");
}

main()
  .catch((err) => {
    console.error("Gagal menjalankan seed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
