import {
  mapPriorityValue,
  mapStatusValue,
  mapTypeValue,
} from "@/lib/import/work-package-import";
import { formatUtcDateString } from "@/lib/scheduler/date-utils";
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  type WorkPackageRowItem,
} from "@/lib/types/timeline";
import {
  validateWorkPackageDates,
  type PriorityValue,
  type WorkPackageStatusValue,
  type WorkPackageTypeValue,
} from "@/lib/validation/work-package";
import type {
  NotionPageObject,
  NotionPropertySchema,
} from "./notion-client";

export interface NotionColumnMapping {
  subjectProp?: string;
  typeProp?: string;
  statusProp?: string;
  priorityProp?: string;
  startDateProp?: string;
  dueDateProp?: string;
  progressProp?: string;
  parentProp?: string;
  descriptionProp?: string;
}

export interface NormalizedNotionRow {
  externalPageId: string;
  externalUrl: string | null;
  lastEditedTime: string | null;
  subject: string;
  type: WorkPackageTypeValue;
  status: WorkPackageStatusValue;
  priority: PriorityValue;
  startDate: string | null;
  dueDate: string | null;
  progress: number;
  parentExternalPageId: string | null;
  parentSubject: string | null;
  description: string | null;
}

function findPropertyByTypeAndKeywords(
  properties: NotionPropertySchema[],
  allowedTypes: string[],
  keywords: string[]
): string | undefined {
  const candidates = properties.filter((p) => allowedTypes.includes(p.type));
  if (candidates.length === 0) return undefined;

  for (const kw of keywords) {
    const exact = candidates.find(
      (p) => p.name.trim().toLowerCase() === kw
    );
    if (exact) return exact.name;
  }

  for (const kw of keywords) {
    const partial = candidates.find((p) =>
      p.name.trim().toLowerCase().includes(kw)
    );
    if (partial) return partial.name;
  }

  return undefined;
}

/**
 * @description Mendeteksi pemetaan kolom otomatis antara properti Notion Database dan atribut Work Package
 * @param {NotionPropertySchema[]} properties - Daftar skema properti dari Notion Database
 * @returns {NotionColumnMapping} Pemetaan awal yang dapat disesuaikan oleh user
 */
export function detectDefaultNotionMapping(
  properties: NotionPropertySchema[]
): NotionColumnMapping {
  const titleProp = properties.find((p) => p.type === "title")?.name;

  const startDateProp =
    findPropertyByTypeAndKeywords(properties, ["date"], [
      "timeline",
      "start date",
      "tanggal start",
      "tanggal mulai",
      "start",
      "mulai",
      "schedule",
      "jadwal",
      "date",
      "tanggal",
    ]) ?? properties.find((p) => p.type === "date")?.name;

  const dueDateProp = findPropertyByTypeAndKeywords(
    properties.filter((p) => p.name !== startDateProp),
    ["date"],
    ["due date", "tanggal selesai", "end date", "due", "selesai", "deadline", "end", "finish"]
  );

  return {
    subjectProp: titleProp,
    typeProp: findPropertyByTypeAndKeywords(
      properties,
      ["select", "status"],
      ["type", "tipe", "jenis", "kategori"]
    ),
    statusProp:
      findPropertyByTypeAndKeywords(
        properties,
        ["status", "select"],
        ["status", "state", "stage", "tahap"]
      ) ?? properties.find((p) => p.type === "status")?.name,
    priorityProp: findPropertyByTypeAndKeywords(
      properties,
      ["select", "status"],
      ["priority", "prioritas", "urgensi"]
    ),
    startDateProp,
    dueDateProp,
    progressProp:
      findPropertyByTypeAndKeywords(
        properties,
        ["number"],
        ["progress", "progres", "%", "done", "persen"]
      ) ?? properties.find((p) => p.type === "number")?.name,
    parentProp: findPropertyByTypeAndKeywords(
      properties,
      ["relation", "rich_text", "select"],
      ["parent", "induk", "summary", "phase", "sub-item"]
    ),
    descriptionProp: findPropertyByTypeAndKeywords(
      properties,
      ["rich_text"],
      ["description", "deskripsi", "notes", "catatan", "keterangan"]
    ),
  };
}

function readPlainTextSegments(raw: unknown): string {
  if (!Array.isArray(raw)) return "";
  return raw
    .map((segment) => {
      if (typeof segment !== "object" || segment === null) return "";
      const obj = segment as {
        plain_text?: string;
        text?: { content?: string };
      };
      return obj.plain_text ?? obj.text?.content ?? "";
    })
    .join("")
    .trim();
}

function readNotionPropertyString(propValue: unknown): string {
  if (typeof propValue !== "object" || propValue === null) return "";
  const val = propValue as Record<string, unknown>;
  switch (val.type) {
    case "title":
      return readPlainTextSegments(val.title);
    case "rich_text":
      return readPlainTextSegments(val.rich_text);
    case "select":
      return typeof (val.select as { name?: string } | null)?.name === "string"
        ? (val.select as { name: string }).name
        : "";
    case "status":
      return typeof (val.status as { name?: string } | null)?.name === "string"
        ? (val.status as { name: string }).name
        : "";
    case "number":
      return typeof val.number === "number" ? String(val.number) : "";
    default:
      return "";
  }
}

function readNotionDateRange(propValue: unknown): {
  start: string | null;
  end: string | null;
} {
  if (typeof propValue !== "object" || propValue === null) {
    return { start: null, end: null };
  }
  const val = propValue as { date?: { start?: string | null; end?: string | null } | null };
  const start = val.date?.start ? val.date.start.slice(0, 10) : null;
  const end = val.date?.end ? val.date.end.slice(0, 10) : null;
  return { start, end };
}

function clampProgressFromNotion(
  propValue: unknown,
  schemaProp?: NotionPropertySchema
): number {
  if (typeof propValue !== "object" || propValue === null) return 0;
  const num = (propValue as { number?: number | null }).number;
  if (typeof num !== "number" || !Number.isFinite(num)) return 0;
  const isPercentFormat =
    schemaProp?.number?.format === "percent" || (num > 0 && num <= 1 && !Number.isInteger(num));
  const scaled = isPercentFormat ? num * 100 : num;
  return Math.max(0, Math.min(100, Math.round(scaled)));
}

/**
 * @description Mengonversi daftar halaman dari Notion Database menjadi baris Work Package tervalidasi siap simpan ke PostgreSQL
 * @param {NotionPageObject[]} pages - Halaman hasil query Notion API
 * @param {NotionPropertySchema[]} schema - Daftar properti database Notion
 * @param {NotionColumnMapping} mapping - Peta properti aktif
 * @returns {NormalizedNotionRow[]} Daftar baris valid terurut sesuai respons Notion
 */
export function mapNotionPagesToWorkPackages(
  pages: NotionPageObject[],
  schema: NotionPropertySchema[],
  mapping: NotionColumnMapping
): NormalizedNotionRow[] {
  const schemaByName = new Map(schema.map((s) => [s.name, s]));
  const subjectProp =
    mapping.subjectProp ?? schema.find((s) => s.type === "title")?.name;

  const normalized: NormalizedNotionRow[] = [];

  for (const page of pages) {
    const props = page.properties ?? {};
    const subject = subjectProp
      ? readNotionPropertyString(props[subjectProp]).trim()
      : "";
    if (!subject) continue;

    const rawType = mapping.typeProp
      ? readNotionPropertyString(props[mapping.typeProp])
      : "";
    const wpType = mapTypeValue(rawType);

    const rawStatus = mapping.statusProp
      ? readNotionPropertyString(props[mapping.statusProp])
      : "";
    const status = mapStatusValue(rawStatus);

    const rawPriority = mapping.priorityProp
      ? readNotionPropertyString(props[mapping.priorityProp])
      : "";
    const priority = mapPriorityValue(rawPriority);

    const startRange = mapping.startDateProp
      ? readNotionDateRange(props[mapping.startDateProp])
      : { start: null, end: null };
    const dueRange =
      mapping.dueDateProp && mapping.dueDateProp !== mapping.startDateProp
        ? readNotionDateRange(props[mapping.dueDateProp])
        : { start: null, end: null };

    const rawStart = startRange.start;
    const rawDue =
      dueRange.end ?? dueRange.start ?? startRange.end ?? rawStart;

    const validatedDates = validateWorkPackageDates(wpType, rawStart, rawDue);
    const startDate = validatedDates.ok
      ? validatedDates.data.startDate
        ? formatUtcDateString(validatedDates.data.startDate)
        : null
      : rawStart;
    const dueDate = validatedDates.ok
      ? validatedDates.data.dueDate
        ? formatUtcDateString(validatedDates.data.dueDate)
        : null
      : rawStart;

    const progress = mapping.progressProp
      ? clampProgressFromNotion(
          props[mapping.progressProp],
          schemaByName.get(mapping.progressProp)
        )
      : status === "DONE"
        ? 100
        : 0;

    let parentExternalPageId: string | null = null;
    let parentSubject: string | null = null;
    if (mapping.parentProp && props[mapping.parentProp]) {
      const parentVal = props[mapping.parentProp] as {
        type?: string;
        relation?: Array<{ id?: string }>;
      };
      if (parentVal.type === "relation" && Array.isArray(parentVal.relation)) {
        parentExternalPageId = parentVal.relation[0]?.id ?? null;
      } else {
        const text = readNotionPropertyString(parentVal);
        parentSubject = text || null;
      }
    }

    const description = mapping.descriptionProp
      ? readNotionPropertyString(props[mapping.descriptionProp]) || null
      : null;

    normalized.push({
      externalPageId: page.id,
      externalUrl: page.url ?? null,
      lastEditedTime: page.last_edited_time ?? null,
      subject,
      type: wpType,
      status,
      priority,
      startDate,
      dueDate,
      progress,
      parentExternalPageId,
      parentSubject,
      description,
    });
  }

  return normalized;
}

function buildOptionPayload(
  schemaProp: NotionPropertySchema | undefined,
  label: string
): Record<string, unknown> | undefined {
  if (!schemaProp) return undefined;
  if (schemaProp.type === "status") {
    return { status: { name: label } };
  }
  if (schemaProp.type === "select") {
    return { select: { name: label } };
  }
  return undefined;
}

/**
 * @description Membentuk payload properti Notion API untuk Push dari Work Package lokal ke halaman Notion Database
 * @param {WorkPackageRowItem} item - Data Work Package dari PostgreSQL
 * @param {string | null} parentSubject - Subject milik Summary Task induk (opsional)
 * @param {string | null} parentExternalPageId - Page ID Notion milik parent (jika tipe kolom adalah relation)
 * @param {NotionPropertySchema[]} schema - Daftar properti database Notion
 * @param {NotionColumnMapping} mapping - Pemetaan kolom aktif
 * @returns {Record<string, unknown>} Objek properties siap kirim ke Notion /pages API
 */
export function buildNotionPropertiesPayload(
  item: WorkPackageRowItem,
  parentSubject: string | null,
  parentExternalPageId: string | null,
  schema: NotionPropertySchema[],
  mapping: NotionColumnMapping
): Record<string, unknown> {
  const schemaByName = new Map(schema.map((s) => [s.name, s]));
  const subjectProp =
    mapping.subjectProp ?? schema.find((s) => s.type === "title")?.name;

  const properties: Record<string, unknown> = {};

  if (subjectProp) {
    properties[subjectProp] = {
      title: [{ text: { content: item.subject.slice(0, 2000) } }],
    };
  }

  if (mapping.typeProp) {
    const typePayload = buildOptionPayload(
      schemaByName.get(mapping.typeProp),
      TYPE_LABELS[item.type]
    );
    if (typePayload) properties[mapping.typeProp] = typePayload;
  }

  if (mapping.statusProp) {
    const statusSchema = schemaByName.get(mapping.statusProp);
    let targetLabel: string | null = STATUS_LABELS[item.status];
    if (statusSchema?.type === "status" && statusSchema.status?.options) {
      const options = statusSchema.status.options.map((o) => o.name);
      const lowerOptions = options.map((o) => ({ raw: o, lower: o.toLowerCase() }));
      const exact = lowerOptions.find((o) => o.lower === targetLabel?.toLowerCase());
      if (exact) {
        targetLabel = exact.raw;
      } else {
        const fallback = lowerOptions.find(({ lower: ol }) => {
          if (item.status === "NEW") {
            return ol.includes("not started") || ol.includes("to do") || ol.includes("backlog");
          }
          if (item.status === "IN_PROGRESS" || item.status === "IN_REVIEW") {
            return ol.includes("progress") || ol.includes("review") || ol.includes("doing");
          }
          if (item.status === "BLOCKED") {
            return ol.includes("block") || ol.includes("hold") || ol.includes("progress");
          }
          if (item.status === "DONE") {
            return ol.includes("done") || ol.includes("complete");
          }
          return false;
        });
        targetLabel = fallback?.raw ?? null;
      }
    }
    if (targetLabel) {
      const statusPayload = buildOptionPayload(statusSchema, targetLabel);
      if (statusPayload) properties[mapping.statusProp] = statusPayload;
    }
  }

  if (mapping.priorityProp) {
    const prioPayload = buildOptionPayload(
      schemaByName.get(mapping.priorityProp),
      PRIORITY_LABELS[item.priority]
    );
    if (prioPayload) properties[mapping.priorityProp] = prioPayload;
  }

  const startIso = item.startDate ? formatUtcDateString(new Date(item.startDate)) : null;
  const dueIso = item.dueDate ? formatUtcDateString(new Date(item.dueDate)) : null;
  const singleDateMode =
    !mapping.dueDateProp || mapping.dueDateProp === mapping.startDateProp;

  if (mapping.startDateProp && schemaByName.get(mapping.startDateProp)?.type === "date") {
    if (singleDateMode) {
      const startVal = startIso ?? dueIso;
      const endVal =
        startIso && dueIso && dueIso !== startIso ? dueIso : null;
      properties[mapping.startDateProp] = {
        date: startVal ? { start: startVal, end: endVal } : null,
      };
    } else {
      properties[mapping.startDateProp] = {
        date: startIso ? { start: startIso, end: null } : null,
      };
    }
  }

  if (
    mapping.dueDateProp &&
    mapping.dueDateProp !== mapping.startDateProp &&
    schemaByName.get(mapping.dueDateProp)?.type === "date"
  ) {
    properties[mapping.dueDateProp] = {
      date: dueIso ? { start: dueIso, end: null } : null,
    };
  }

  if (mapping.progressProp) {
    const progSchema = schemaByName.get(mapping.progressProp);
    if (progSchema?.type === "number") {
      const numVal =
        progSchema.number?.format === "percent"
          ? Number((item.progress / 100).toFixed(4))
          : item.progress;
      properties[mapping.progressProp] = { number: numVal };
    }
  }

  if (mapping.parentProp) {
    const parentSchema = schemaByName.get(mapping.parentProp);
    if (parentSchema?.type === "relation") {
      properties[mapping.parentProp] = {
        relation: parentExternalPageId ? [{ id: parentExternalPageId }] : [],
      };
    } else if (parentSchema?.type === "rich_text") {
      properties[mapping.parentProp] = {
        rich_text: parentSubject
          ? [{ text: { content: parentSubject.slice(0, 2000) } }]
          : [],
      };
    }
  }

  if (mapping.descriptionProp) {
    const descSchema = schemaByName.get(mapping.descriptionProp);
    if (descSchema?.type === "rich_text") {
      properties[mapping.descriptionProp] = {
        rich_text: item.description
          ? [{ text: { content: item.description.slice(0, 2000) } }]
          : [],
      };
    }
  }

  return properties;
}
