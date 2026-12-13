const STORAGE_KEY = "spark-jump-recents";
const MAX_RECENTS = 8;

export type JumpRecent = {
  id: string;
  label: string;
  hint: string;
  to: string;
};

let memory: JumpRecent[] = [];

function normalizeRecentHref(to: string): string {
  return to.replace(/^\/ba\/([^/?#]+)$/, (_m, uuid: string) => {
    return `/talent?ba=${encodeURIComponent(uuid)}`;
  });
}

function readStore(): JumpRecent[] {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return memory;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return memory;
    memory = parsed
      .filter(
        (row): row is JumpRecent =>
          Boolean(
            row &&
              typeof row === "object" &&
              typeof (row as JumpRecent).id === "string" &&
              typeof (row as JumpRecent).to === "string" &&
              typeof (row as JumpRecent).label === "string",
          ),
      )
      .map((row) => ({ ...row, to: normalizeRecentHref(row.to) }))
      .slice(0, MAX_RECENTS);
    return memory;
  } catch {
    return memory;
  }
}

export function loadJumpRecents(): JumpRecent[] {
  return readStore();
}

export function rememberJumpRecent(entry: JumpRecent): JumpRecent[] {
  const normalized: JumpRecent = {
    ...entry,
    to: normalizeRecentHref(entry.to),
  };
  const next = [
    normalized,
    ...readStore().filter(
      (row) => row.id !== normalized.id && row.to !== normalized.to,
    ),
  ].slice(0, MAX_RECENTS);
  memory = next;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // quota / private mode — Jump still works from memory
  }
  return next;
}

export function clearJumpRecents(): void {
  memory = [];
  workspaceMemory.clear();
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

const WORKSPACE_STORAGE_PREFIX = "spark-jump-recents:ws:";
export const MAX_WORKSPACE_RECENTS = 6;
const workspaceMemory = new Map<string, JumpRecent[]>();

function workspaceStorageKey(tenantId: string): string {
  return `${WORKSPACE_STORAGE_PREFIX}${tenantId.trim()}`;
}

function readWorkspaceStore(tenantId: string): JumpRecent[] {
  const clean = tenantId.trim();
  if (!clean) return [];
  try {
    const raw = globalThis.localStorage?.getItem(workspaceStorageKey(clean));
    if (!raw) return workspaceMemory.get(clean) ?? [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return workspaceMemory.get(clean) ?? [];
    const rows = parsed
      .filter(
        (row): row is JumpRecent =>
          Boolean(
            row &&
              typeof row === "object" &&
              typeof (row as JumpRecent).id === "string" &&
              typeof (row as JumpRecent).to === "string" &&
              typeof (row as JumpRecent).label === "string",
          ),
      )
      .map((row) => ({ ...row, to: normalizeRecentHref(row.to) }))
      .slice(0, MAX_WORKSPACE_RECENTS);
    workspaceMemory.set(clean, rows);
    return rows;
  } catch {
    return workspaceMemory.get(clean) ?? [];
  }
}

export function loadWorkspaceJumpRecents(
  tenantId: string | null | undefined,
): JumpRecent[] {
  const clean = (tenantId ?? "").trim();
  if (!clean) return loadJumpRecents();
  return readWorkspaceStore(clean);
}

export function rememberWorkspaceJumpRecent(
  tenantId: string | null | undefined,
  entry: JumpRecent,
): JumpRecent[] {
  const clean = (tenantId ?? "").trim();
  if (!clean) return rememberJumpRecent(entry);
  if (!entry.to || !entry.label) return readWorkspaceStore(clean);
  const normalized: JumpRecent = {
    ...entry,
    to: normalizeRecentHref(entry.to),
  };
  const next = [
    normalized,
    ...readWorkspaceStore(clean).filter(
      (row) => row.id !== normalized.id && row.to !== normalized.to,
    ),
  ].slice(0, MAX_WORKSPACE_RECENTS);
  workspaceMemory.set(clean, next);
  try {
    globalThis.localStorage?.setItem(
      workspaceStorageKey(clean),
      JSON.stringify(next),
    );
  } catch {
    /* ignore storage quota / private mode */
  }
  return next;
}

export function clearWorkspaceJumpRecents(
  tenantId?: string | null,
): void {
  const clean = (tenantId ?? "").trim();
  if (!clean) {
    workspaceMemory.clear();
    return;
  }
  workspaceMemory.delete(clean);
  try {
    globalThis.localStorage?.removeItem(workspaceStorageKey(clean));
  } catch {
    /* ignore */
  }
}

export type JumpGroupId =
  | "recents"
  | "actions"
  | "views"
  | "recaps"
  | "events"
  | "stores"
  | "requests"
  | "clients"
  | "people"
  | "pages";

export const JUMP_GROUP_LABEL: Record<JumpGroupId, string> = {
  recents: "Recents",
  actions: "Actions",
  views: "Saved Views",
  recaps: "Recaps",
  events: "Events",
  stores: "Stores",
  requests: "Requests",
  clients: "Clients",
  people: "People",
  pages: "Pages",
};

export const JUMP_GROUP_ORDER: JumpGroupId[] = [
  "recents",
  "actions",
  "views",
  "recaps",
  "events",
  "stores",
  "requests",
  "clients",
  "people",
  "pages",
];

export function jumpGroupOf(id: string): JumpGroupId {
  if (id.startsWith("recent-")) return "recents";
  if (id.startsWith("action-")) return "actions";
  if (id.startsWith("view-")) return "views";
  if (id.startsWith("recap-") || id.startsWith("crecap-")) return "recaps";
  if (id.startsWith("event-")) return "events";
  if (id.startsWith("store-")) return "stores";
  if (id.startsWith("req-")) return "requests";
  if (id.startsWith("client-")) return "clients";
  if (id.startsWith("ba-")) return "people";
  return "pages";
}

const NL_QUESTION_LEAD_RE =
  /^(?:how|what|why|which|who|when|where|show|compare|summarize|list|tell|explain)\b/i;

/**
 * Returns true when a Command Palette query reads as a natural-language
 * question for Ask Spark rather than a short page/record jump.
 */
export function isNaturalLanguageQuestion(
  q: string,
  options?: { hasStrongCommandHit?: boolean },
): boolean {
  const trimmed = q.trim();
  if (trimmed.length < 3) return false;
  if (trimmed.endsWith("?")) return true;
  if (NL_QUESTION_LEAD_RE.test(trimmed)) return true;
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length >= 4 && !options?.hasStrongCommandHit) {
    return true;
  }
  return false;
}

const tokenizeJumpText = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * Word-boundary & contiguous-token scorer for Command Palette entries
 * (replaces loose character-scatter subsequence matching).
 */
export function scoreJumpEntry(
  entry: { label: string; hint: string; keywords?: string },
  rawQuery: string,
): number {
  const q = rawQuery.toLowerCase().trim();
  if (!q) return 1;
  const label = entry.label.toLowerCase();
  const hint = entry.hint.toLowerCase();
  const keywords = (entry.keywords ?? "").toLowerCase();
  const combined = `${label} ${hint} ${keywords}`;

  if (label === q) return 100;
  if (label.startsWith(q)) return 88;

  const labelWords = tokenizeJumpText(label);
  const keywordWords = tokenizeJumpText(keywords);
  const combinedWords = tokenizeJumpText(combined);

  if (labelWords.some((w) => w === q)) return 84;
  if (labelWords.some((w) => w.startsWith(q))) return 76;
  if (label.includes(q)) return 68;
  if (keywordWords.some((w) => w === q)) return 62;
  if (combinedWords.some((w) => w.startsWith(q))) return 52;
  if (combined.includes(q)) return 40;

  const qTokens = q.split(/\s+/).filter(Boolean);
  if (qTokens.length >= 2) {
    const allLabelBoundary = qTokens.every((t) =>
      labelWords.some((w) => w.startsWith(t)),
    );
    if (allLabelBoundary) return 72;

    const allCombinedBoundary = qTokens.every((t) =>
      combinedWords.some((w) => w.startsWith(t)),
    );
    if (allCombinedBoundary) return 50;

    const allContiguous = qTokens.every((t) => combined.includes(t));
    if (allContiguous) return 32;
  }

  return 0;
}
