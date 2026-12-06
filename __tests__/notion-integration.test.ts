import { describe, expect, it } from "vitest";
import {
  decryptNotionToken,
  encryptNotionToken,
  maskNotionToken,
} from "@/lib/notion/notion-crypto";
import { extractNotionDatabaseId } from "@/lib/notion/notion-client";
import {
  buildNotionPropertiesPayload,
  detectDefaultNotionMapping,
  mapNotionPagesToWorkPackages,
} from "@/lib/notion/notion-mapper";
import type { WorkPackageRowItem } from "@/lib/types/timeline";

describe("notion-crypto & database id extraction", () => {
  it("encrypts, decrypts, and masks Notion integration tokens cleanly", () => {
    const secret = "ntn_test_1234567890abcdef";
    const encrypted = encryptNotionToken(secret);
    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(encrypted).not.toContain(secret);
    expect(decryptNotionToken(encrypted)).toBe(secret);
    expect(maskNotionToken(secret)).toBe("ntn_••••cdef");
  });

  it("extracts dashed UUIDs from Notion database URLs and raw strings", () => {
    expect(
      extractNotionDatabaseId(
        "https://www.notion.so/myorg/1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d?v=99999999999999999999999999999999"
      )
    ).toBe("1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d");
    expect(
      extractNotionDatabaseId(
        "https://www.notion.so/1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d"
      )
    ).toBe("1a2b3c4d-5e6f-7a8b-9c0d-1e2f3a4b5c6d");
    expect(extractNotionDatabaseId("invalid-id")).toBeNull();
  });
});

describe("notion-mapper", () => {
  const schema = [
    { id: "t1", name: "Name", type: "title" },
    {
      id: "t2",
      name: "Status",
      type: "status",
      status: {
        options: [
          { name: "Not started" },
          { name: "In progress" },
          { name: "Done" },
        ],
      },
    },
    { id: "t3", name: "Type", type: "select" },
    { id: "t4", name: "Timeline", type: "date" },
    { id: "t5", name: "Progress", type: "number", number: { format: "percent" } },
    { id: "t6", name: "Parent", type: "rich_text" },
    { id: "t7", name: "Description", type: "rich_text" },
  ];

  it("detects default mapping and maps Notion pages including percent progress & single-date range", () => {
    const mapping = detectDefaultNotionMapping(schema);
    expect(mapping.subjectProp).toBe("Name");
    expect(mapping.statusProp).toBe("Status");
    expect(mapping.startDateProp).toBe("Timeline");
    expect(mapping.dueDateProp).toBeUndefined();
    expect(mapping.progressProp).toBe("Progress");

    const mapped = mapNotionPagesToWorkPackages(
      [
        {
          id: "page-1",
          url: "https://notion.so/page-1",
          last_edited_time: "2026-12-01T10:00:00.000Z",
          properties: {
            Name: { type: "title", title: [{ plain_text: "Desain API Notion" }] },
            Status: { type: "status", status: { name: "In progress" } },
            Type: { type: "select", select: { name: "Issue" } },
            Timeline: {
              type: "date",
              date: { start: "2026-12-02", end: "2026-12-06" },
            },
            Progress: { type: "number", number: 0.6 },
            Parent: {
              type: "rich_text",
              rich_text: [{ plain_text: "Summary Integrasi" }],
            },
            Description: {
              type: "rich_text",
              rich_text: [{ plain_text: "Sinkronisasi terjadwal" }],
            },
          },
        },
      ],
      schema,
      mapping
    );

    expect(mapped).toHaveLength(1);
    expect(mapped[0]).toMatchObject({
      externalPageId: "page-1",
      subject: "Desain API Notion",
      type: "BUG",
      status: "IN_PROGRESS",
      startDate: "2026-12-02",
      dueDate: "2026-12-06",
      progress: 60,
      parentSubject: "Summary Integrasi",
      description: "Sinkronisasi terjadwal",
    });
  });

  it("builds valid Notion push properties with status fallback and percent scaling", () => {
    const mapping = detectDefaultNotionMapping(schema);
    const wp: WorkPackageRowItem = {
      id: "wp-1",
      projectId: "proj-1",
      parentId: "wp-0",
      type: "PHASE",
      subject: "Summary Integrasi",
      description: "Master data di PostgreSQL",
      status: "NEW",
      priority: "HIGH",
      assigneeId: null,
      assignee: null,
      authorId: "u1",
      author: { id: "u1", name: "albert" },
      startDate: "2026-12-01T00:00:00.000Z",
      dueDate: "2026-12-10T00:00:00.000Z",
      progress: 50,
      position: 1,
    };

    const payload = buildNotionPropertiesPayload(
      wp,
      "Root Phase",
      null,
      schema,
      mapping
    );

    expect(payload.Name).toEqual({
      title: [{ text: { content: "Summary Integrasi" } }],
    });
    expect(payload.Status).toEqual({ status: { name: "Not started" } });
    expect(payload.Timeline).toEqual({
      date: { start: "2026-12-01", end: "2026-12-10" },
    });
    expect(payload.Progress).toEqual({ number: 0.5 });
  });
});
