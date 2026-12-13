/**
 * Local per-workspace triage state & action-link builders for Client Home's
 * Recommended Next Actions workbench.
 *
 * Pure TypeScript + guarded `localStorage` so unit tests run cleanly in both
 * Node and browser environments without Relay or DOM dependencies.
 */

export type ActionTriageStatus = "done" | "snoozed";

export type ActionTriageEntry = {
  status: ActionTriageStatus;
  updatedAtMs: number;
  snoozedUntilMs?: number;
};

export type ActionTriageMap = Record<string, ActionTriageEntry>;

const STORAGE_PREFIX = "@spark.clientActions.triage.";
const MS_PER_DAY = 86_400_000;
const STORE_KEY_RE = /^[se]\d{1,18}$/;
const NON_STORE_PREFIX_RE = /^(?:market|sku|rebate|cadence|chain):/i;
const GENERIC_STORE_KEY_RE = /^[a-zA-Z0-9_-]{2,64}$/;

export function actionTriageStorageKey(tenantId: string): string {
  return `${STORAGE_PREFIX}${tenantId}`;
}

function hasLocalStorage(): boolean {
  return (
    typeof localStorage !== "undefined" &&
    typeof localStorage.getItem === "function" &&
    typeof localStorage.setItem === "function" &&
    typeof localStorage.removeItem === "function"
  );
}

function isValidStoreKey(raw: string): boolean {
  if (!raw) return false;
  if (STORE_KEY_RE.test(raw)) return true;
  if (NON_STORE_PREFIX_RE.test(raw)) return false;
  return GENERIC_STORE_KEY_RE.test(raw);
}

export function readActionTriageState(tenantId: string): ActionTriageMap {
  const cleanTenant = tenantId.trim();
  if (!cleanTenant || !hasLocalStorage()) return {};
  try {
    const raw = localStorage.getItem(actionTriageStorageKey(cleanTenant));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: ActionTriageMap = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!key || !val || typeof val !== "object" || Array.isArray(val)) {
        continue;
      }
      const rec = val as Record<string, unknown>;
      const status = rec.status;
      const updatedAtMs = rec.updatedAtMs;
      if (
        (status !== "done" && status !== "snoozed") ||
        typeof updatedAtMs !== "number" ||
        !Number.isFinite(updatedAtMs)
      ) {
        continue;
      }
      if (status === "snoozed") {
        const snoozedUntilMs = rec.snoozedUntilMs;
        clean[key] = {
          status: "snoozed",
          updatedAtMs,
          ...(typeof snoozedUntilMs === "number" && Number.isFinite(snoozedUntilMs)
            ? { snoozedUntilMs }
            : {}),
        };
      } else {
        clean[key] = { status: "done", updatedAtMs };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function writeActionTriageState(
  tenantId: string,
  state: ActionTriageMap,
): void {
  const cleanTenant = tenantId.trim();
  if (!cleanTenant || !hasLocalStorage()) return;
  const key = actionTriageStorageKey(cleanTenant);
  try {
    if (Object.keys(state).length === 0) {
      localStorage.removeItem(key);
      return;
    }
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    /* ignore storage quota / private mode errors */
  }
}

export function markActionDone(
  tenantId: string,
  actionId: string,
  nowMs: number = Date.now(),
): ActionTriageMap {
  const current = readActionTriageState(tenantId);
  const cleanId = actionId.trim();
  if (!cleanId) return current;
  const next: ActionTriageMap = {
    ...current,
    [cleanId]: {
      status: "done",
      updatedAtMs: nowMs,
    },
  };
  writeActionTriageState(tenantId, next);
  return next;
}

export function snoozeAction(
  tenantId: string,
  actionId: string,
  days: number = 7,
  nowMs: number = Date.now(),
): ActionTriageMap {
  const current = readActionTriageState(tenantId);
  const cleanId = actionId.trim();
  if (!cleanId) return current;
  const safeDays = Number.isFinite(days) && days > 0 ? days : 7;
  const next: ActionTriageMap = {
    ...current,
    [cleanId]: {
      status: "snoozed",
      updatedAtMs: nowMs,
      snoozedUntilMs: nowMs + safeDays * MS_PER_DAY,
    },
  };
  writeActionTriageState(tenantId, next);
  return next;
}

export function restoreAction(
  tenantId: string,
  actionId: string,
): ActionTriageMap {
  const current = readActionTriageState(tenantId);
  const cleanId = actionId.trim();
  if (!cleanId || !(cleanId in current)) return current;
  const next: ActionTriageMap = { ...current };
  delete next[cleanId];
  writeActionTriageState(tenantId, next);
  return next;
}

export function isActionTriaged(
  state: ActionTriageMap,
  actionId: string,
  nowMs: number = Date.now(),
): boolean {
  const entry = state[actionId];
  if (!entry) return false;
  if (entry.status === "done") return true;
  if (entry.status === "snoozed") {
    return (entry.snoozedUntilMs ?? 0) > nowMs;
  }
  return false;
}

export function countActiveTriaged(
  state: ActionTriageMap,
  nowMs: number = Date.now(),
): number {
  let count = 0;
  for (const actionId of Object.keys(state)) {
    if (isActionTriaged(state, actionId, nowMs)) {
      count += 1;
    }
  }
  return count;
}

export function buildSingleDoorWaveHref(
  storeKey?: string | null,
  storeLabel?: string | null,
): string {
  const cleanKey = (storeKey ?? "").trim();
  const cleanLabel = (storeLabel ?? "").trim();
  if (isValidStoreKey(cleanKey)) {
    return `/account-map?wave=1&waveStores=${encodeURIComponent(cleanKey)}&waveNames=${encodeURIComponent(cleanLabel)}`;
  }
  return cleanLabel
    ? `/requests/create?venue=${encodeURIComponent(cleanLabel)}`
    : "/requests/create";
}

export function buildRmmActionMailto(opts: {
  brandName?: string | null;
  storeLabel?: string | null;
  categoryLabel?: string | null;
  summary: string;
}): string {
  const brand = (opts.brandName ?? "").trim();
  const store = (opts.storeLabel ?? "").trim();
  const category = (opts.categoryLabel ?? "").trim();
  const summary = opts.summary.trim();

  const subjectParts = [
    brand || "Spark follow-up",
    category || "Store action",
    store || null,
  ].filter(Boolean);
  const subject = subjectParts.join(" · ");

  const bodyLines = [
    "Hi team,",
    "",
    store
      ? `Flagging a recommended next action for ${store}${brand ? ` (${brand})` : ""}:`
      : `Flagging a recommended next action${brand ? ` for ${brand}` : ""}:`,
    "",
    summary || "Please review this recommended store action in Spark.",
    "",
    "Can we align on next steps and target timing?",
  ];

  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join("\n"))}`;
}
