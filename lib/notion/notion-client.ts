const NOTION_API_BASE = "https://api.notion.com/v1";
const NOTION_API_VERSION = "2022-06-28";

export type FetchLike = typeof fetch;

export interface NotionPropertySchema {
  id: string;
  name: string;
  type: string;
  status?: {
    options?: Array<{ name: string; color?: string }>;
  };
  select?: {
    options?: Array<{ name: string; color?: string }>;
  };
  number?: {
    format?: string;
  };
}

export interface NotionDatabaseMetadata {
  id: string;
  title: string;
  url: string | null;
  properties: NotionPropertySchema[];
}

export interface NotionPageObject {
  id: string;
  url?: string;
  last_edited_time?: string;
  archived?: boolean;
  properties: Record<string, unknown>;
}

/**
 * @description Mengekstrak UUID Database Notion (format 8-4-4-4-12) dari URL Notion atau raw Database ID
 * @param {string} rawInput - URL database Notion atau string UUID 32/36 karakter
 * @returns {string | null} UUID Database canonical dengan tanda hubung, atau null jika tidak valid
 */
export function extractNotionDatabaseId(rawInput: string): string | null {
  const cleaned = rawInput.trim().split("?")[0] ?? "";
  const compactMatches = cleaned.match(/[0-9a-fA-F]{32}/g);
  if (compactMatches && compactMatches.length > 0) {
    const rawHex = compactMatches[compactMatches.length - 1].toLowerCase();
    return `${rawHex.slice(0, 8)}-${rawHex.slice(8, 12)}-${rawHex.slice(12, 16)}-${rawHex.slice(16, 20)}-${rawHex.slice(20, 32)}`;
  }

  const dashedMatch = cleaned.match(
    /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/
  );
  return dashedMatch ? dashedMatch[0].toLowerCase() : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function notionRequest<T>(
  token: string,
  path: string,
  options: { method?: "GET" | "POST" | "PATCH"; body?: unknown } = {},
  fetchImpl: FetchLike = fetch,
  retries = 2
): Promise<T> {
  const response = await fetchImpl(`${NOTION_API_BASE}${path}`, {
    method: options.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": NOTION_API_VERSION,
      "Content-Type": "application/json",
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });

  if (response.status === 429 && retries > 0) {
    const retrySec = Number(response.headers.get("retry-after") ?? "1");
    const waitMs = Number.isFinite(retrySec) && retrySec > 0 ? retrySec * 1000 : 1000;
    await sleep(Math.min(waitMs, 4000));
    return notionRequest<T>(token, path, options, fetchImpl, retries - 1);
  }

  const payload = (await response.json().catch(() => ({}))) as {
    message?: string;
    code?: string;
  };

  if (!response.ok) {
    throw new Error(
      payload?.message ??
        `Permintaan ke Notion API gagal (HTTP ${response.status}).`
    );
  }

  return payload as T;
}

function normalizeDatabaseResponse(raw: {
  id: string;
  url?: string;
  title?: Array<{ plain_text?: string }>;
  properties?: Record<
    string,
    {
      id: string;
      name?: string;
      type: string;
      status?: { options?: Array<{ name: string; color?: string }> };
      select?: { options?: Array<{ name: string; color?: string }> };
      number?: { format?: string };
    }
  >;
}): NotionDatabaseMetadata {
  const titleText =
    (raw.title ?? [])
      .map((part) => part.plain_text ?? "")
      .join("")
      .trim() || "Notion Database";

  const properties: NotionPropertySchema[] = Object.entries(
    raw.properties ?? {}
  ).map(([propName, propDef]) => ({
    id: propDef.id,
    name: propDef.name ?? propName,
    type: propDef.type,
    status: propDef.status,
    select: propDef.select,
    number: propDef.number,
  }));

  return {
    id: raw.id,
    title: titleText,
    url: raw.url ?? null,
    properties,
  };
}

/**
 * @description Membaca metadata dan daftar skema properti dari sebuah Notion Database
 * @param {string} token - Internal Integration Token Notion
 * @param {string} databaseId - UUID Database Notion
 * @param {FetchLike} fetchImpl - Implementasi fetch (default global fetch)
 * @returns {Promise<NotionDatabaseMetadata>} Metadata dan daftar properti database Notion
 */
export async function fetchNotionDatabaseSchema(
  token: string,
  databaseId: string,
  fetchImpl: FetchLike = fetch
): Promise<NotionDatabaseMetadata> {
  const raw = await notionRequest<{
    id: string;
    url?: string;
    title?: Array<{ plain_text?: string }>;
    properties?: Record<
      string,
      {
        id: string;
        name?: string;
        type: string;
        status?: { options?: Array<{ name: string; color?: string }> };
        select?: { options?: Array<{ name: string; color?: string }> };
        number?: { format?: string };
      }
    >;
  }>(token, `/databases/${databaseId}`, { method: "GET" }, fetchImpl);

  return normalizeDatabaseResponse(raw);
}

/**
 * @description Menambahkan kolom standar OpenTimeline yang belum ada pada Notion Database secara otomatis
 * @param {string} token - Internal Integration Token Notion
 * @param {string} databaseId - UUID Database Notion
 * @param {NotionPropertySchema[]} existingProps - Daftar kolom yang sudah ada di database
 * @param {FetchLike} fetchImpl - Implementasi fetch
 * @returns {Promise<NotionDatabaseMetadata>} Metadata database terbaru setelah penambahan kolom
 */
export async function setupStandardNotionProperties(
  token: string,
  databaseId: string,
  existingProps: NotionPropertySchema[],
  fetchImpl: FetchLike = fetch
): Promise<NotionDatabaseMetadata> {
  const existingNames = new Set(
    existingProps.map((p) => p.name.trim().toLowerCase())
  );
  const toCreate: Record<string, unknown> = {};

  const ensureSelect = (name: string, options: Array<{ name: string; color: string }>) => {
    if (!existingNames.has(name.toLowerCase())) {
      toCreate[name] = { select: { options } };
    }
  };

  ensureSelect("Type", [
    { name: "Summary Task", color: "purple" },
    { name: "Task", color: "blue" },
    { name: "Milestone", color: "yellow" },
    { name: "Issue", color: "red" },
  ]);

  if (!existingNames.has("status")) {
    ensureSelect("Status", [
      { name: "New", color: "default" },
      { name: "In Progress", color: "blue" },
      { name: "In Review", color: "yellow" },
      { name: "Done", color: "green" },
      { name: "Blocked", color: "red" },
    ]);
  }

  ensureSelect("Priority", [
    { name: "Low", color: "gray" },
    { name: "Normal", color: "blue" },
    { name: "High", color: "orange" },
    { name: "Urgent", color: "red" },
  ]);

  const hasAnyDate = existingProps.some((p) => p.type === "date");
  if (!hasAnyDate && !existingNames.has("timeline")) {
    toCreate["Timeline"] = { date: {} };
  }

  if (!existingNames.has("progress")) {
    toCreate["Progress"] = { number: { format: "number" } };
  }

  if (!existingNames.has("parent")) {
    toCreate["Parent"] = { rich_text: {} };
  }

  if (!existingNames.has("description") && !existingNames.has("notes")) {
    toCreate["Description"] = { rich_text: {} };
  }

  if (Object.keys(toCreate).length === 0) {
    return fetchNotionDatabaseSchema(token, databaseId, fetchImpl);
  }

  const updated = await notionRequest<{
    id: string;
    url?: string;
    title?: Array<{ plain_text?: string }>;
    properties?: Record<
      string,
      {
        id: string;
        name?: string;
        type: string;
        status?: { options?: Array<{ name: string; color?: string }> };
        select?: { options?: Array<{ name: string; color?: string }> };
        number?: { format?: string };
      }
    >;
  }>(
    token,
    `/databases/${databaseId}`,
    { method: "PATCH", body: { properties: toCreate } },
    fetchImpl
  );

  return normalizeDatabaseResponse(updated);
}

/**
 * @description Mengambil seluruh halaman (baris aktif yang tidak diarsipkan) dari Notion Database dengan pagination
 * @param {string} token - Internal Integration Token Notion
 * @param {string} databaseId - UUID Database Notion
 * @param {FetchLike} fetchImpl - Implementasi fetch
 * @returns {Promise<NotionPageObject[]>} Seluruh daftar halaman dalam database Notion
 */
export async function queryAllNotionDatabasePages(
  token: string,
  databaseId: string,
  fetchImpl: FetchLike = fetch
): Promise<NotionPageObject[]> {
  const allPages: NotionPageObject[] = [];
  let cursor: string | undefined = undefined;
  let guard = 0;

  while (guard < 25) {
    guard += 1;
    const result: {
      results: NotionPageObject[];
      has_more: boolean;
      next_cursor: string | null;
    } = await notionRequest<{
      results: NotionPageObject[];
      has_more: boolean;
      next_cursor: string | null;
    }>(
      token,
      `/databases/${databaseId}/query`,
      {
        method: "POST",
        body: {
          page_size: 100,
          ...(cursor ? { start_cursor: cursor } : {}),
        },
      },
      fetchImpl
    );

    for (const page of result.results ?? []) {
      if (!page.archived) {
        allPages.push(page);
      }
    }

    if (!result.has_more || !result.next_cursor) {
      break;
    }
    cursor = result.next_cursor;
  }

  return allPages;
}

/**
 * @description Membuat satu baris/halaman baru di dalam Notion Database
 * @param {string} token - Internal Integration Token Notion
 * @param {string} databaseId - UUID Database Notion tujuan
 * @param {Record<string, unknown>} properties - Objek properties sesuai skema Notion
 * @param {FetchLike} fetchImpl - Implementasi fetch
 * @returns {Promise<NotionPageObject>} Objek halaman Notion yang baru dibuat
 */
export async function createNotionDatabasePage(
  token: string,
  databaseId: string,
  properties: Record<string, unknown>,
  fetchImpl: FetchLike = fetch
): Promise<NotionPageObject> {
  return notionRequest<NotionPageObject>(
    token,
    "/pages",
    {
      method: "POST",
      body: {
        parent: { database_id: databaseId },
        properties,
      },
    },
    fetchImpl
  );
}

/**
 * @description Memperbarui properti halaman Notion yang sudah tertaut dengan Work Package
 * @param {string} token - Internal Integration Token Notion
 * @param {string} pageId - UUID halaman Notion
 * @param {Record<string, unknown>} properties - Objek properties yang akan diperbarui
 * @param {FetchLike} fetchImpl - Implementasi fetch
 * @returns {Promise<NotionPageObject>} Objek halaman Notion terbaru
 */
export async function updateNotionPageProperties(
  token: string,
  pageId: string,
  properties: Record<string, unknown>,
  fetchImpl: FetchLike = fetch
): Promise<NotionPageObject> {
  return notionRequest<NotionPageObject>(
    token,
    `/pages/${pageId}`,
    {
      method: "PATCH",
      body: { properties },
    },
    fetchImpl
  );
}

/**
 * @description Memberi jeda aman antrian request agar menghormati batas rate limit Notion API (~3 req/detik)
 * @param {number} ms - Durasi jeda dalam milidetik
 * @returns {Promise<void>}
 */
export async function throttleNotionRateLimit(ms = 340): Promise<void> {
  if (ms > 0) {
    await sleep(ms);
  }
}
