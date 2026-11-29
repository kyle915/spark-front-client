import type { RecordSourceSelectorProxy } from "relay-runtime";
import { applyRequestDecisionToStore } from "./requestApprovalSync";

export type TrackerKeyAction = "next" | "prev" | "peek" | "toggle_select" | null;

export interface TrackerKeyEventLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: EventTarget | null;
}

export interface QuickEditStatusOption {
  value: string;
  label: string;
}

export interface AnchorRectLike {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);
const INTERACTIVE_TAGS = new Set([
  "BUTTON",
  "A",
  "INPUT",
  "SELECT",
  "TEXTAREA",
  "SUMMARY",
]);
const INTERACTIVE_ROLES = new Set([
  "button",
  "menuitem",
  "link",
  "checkbox",
  "switch",
  "option",
]);

const TRACKER_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  queue: "Queue for Ignite",
  approved: "Approved",
  scheduled: "Scheduled",
  done: "Done",
  completed: "Done",
  declined: "Declined",
};

const BLOCKING_OVERLAY_SELECTOR = [
  '[role="dialog"]',
  '[aria-modal="true"]',
  ".spark-overlay-scrim",
  '[data-vaul-drawer][data-state="open"]',
  '[data-spark-command-palette-open="true"]',
].join(", ");

type ElementLike = {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
};

function asElementLike(target: EventTarget | null | undefined): ElementLike | null {
  if (!target || typeof target !== "object") return null;
  return target as ElementLike;
}

/**
 * Returns true when keyboard focus/target is inside an editable form control
 * or contenteditable region so single-letter tracker shortcuts never steal keystrokes.
 */
export function isEditableElement(target: EventTarget | null | undefined): boolean {
  const el = asElementLike(target);
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = (el.tagName ?? "").toUpperCase();
  if (EDITABLE_TAGS.has(tag)) return true;
  const role = (el.getAttribute?.("role") ?? "").toLowerCase();
  if (role === "textbox" || role === "combobox" || role === "searchbox") {
    return true;
  }
  if (typeof el.closest === "function") {
    return Boolean(
      el.closest(
        'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"], [role="searchbox"]',
      ),
    );
  }
  return false;
}

/**
 * Returns true when the key target is an interactive button/link/control that
 * owns its own Space/Enter/x activation behavior.
 */
export function isInteractiveControl(
  target: EventTarget | null | undefined,
): boolean {
  const el = asElementLike(target);
  if (!el) return false;
  const tag = (el.tagName ?? "").toUpperCase();
  if (INTERACTIVE_TAGS.has(tag)) return true;
  const role = (el.getAttribute?.("role") ?? "").toLowerCase();
  if (INTERACTIVE_ROLES.has(role)) return true;
  if (typeof el.closest === "function") {
    return Boolean(
      el.closest(
        'button, a, input, select, textarea, summary, [role="button"], [role="menuitem"], [role="link"], [role="checkbox"], [role="switch"], [role="option"]',
      ),
    );
  }
  return false;
}

/**
 * Detects whether a modal, drawer, CommandPalette, or popover overlay is open
 * in the DOM so MasterTracker hotkeys stay inert behind overlays.
 */
export function hasBlockingOverlay(
  doc: Pick<Document, "querySelector"> | null | undefined = typeof document !==
  "undefined"
    ? document
    : null,
): boolean {
  if (!doc || typeof doc.querySelector !== "function") return false;
  return Boolean(doc.querySelector(BLOCKING_OVERLAY_SELECTOR));
}

export function resolveTrackerKeyAction(
  event: TrackerKeyEventLike,
  opts?: {
    selectionEnabled?: boolean;
    blockingOverlayOpen?: boolean;
    rowCount?: number;
    document?: Pick<Document, "querySelector"> | null;
  },
): TrackerKeyAction {
  if (opts?.rowCount === 0) return null;
  if (opts?.blockingOverlayOpen) return null;
  if (hasBlockingOverlay(opts?.document)) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  if (isEditableElement(event.target)) return null;

  switch (event.key) {
    case "j":
    case "J":
    case "ArrowDown":
      return event.shiftKey ? null : "next";
    case "k":
    case "K":
    case "ArrowUp":
      return event.shiftKey ? null : "prev";
    case " ":
    case "Spacebar":
    case "Enter":
      if (event.shiftKey) return null;
      return isInteractiveControl(event.target) ? null : "peek";
    case "x":
    case "X":
      if (event.shiftKey || !opts?.selectionEnabled) return null;
      return isInteractiveControl(event.target) ? null : "toggle_select";
    default:
      return null;
  }
}

export function stepTrackerFocusIndex(
  currentIndex: number,
  total: number,
  delta: 1 | -1,
): number {
  if (total <= 0) return -1;
  if (currentIndex < 0 || currentIndex >= total) {
    return delta > 0 ? 0 : total - 1;
  }
  return Math.max(0, Math.min(total - 1, currentIndex + delta));
}

export function buildQuickEditStatusOptions(
  currentSlug: string,
): QuickEditStatusOption[] {
  const normalized = (currentSlug || "pending").trim().toLowerCase();
  const seen = new Set<string>();
  const out: QuickEditStatusOption[] = [];

  const pushOption = (value: string, label?: string) => {
    const key = value.toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({
      value: key,
      label:
        label ??
        TRACKER_STATUS_LABELS[key] ??
        key.charAt(0).toUpperCase() + key.slice(1),
    });
  };

  pushOption(normalized);
  if (normalized !== "scheduled" && normalized !== "done" && normalized !== "completed") {
    pushOption("approved", "Approved");
  }
  if (normalized !== "done" && normalized !== "completed") {
    pushOption("declined", "Declined");
  }

  return out;
}

export function formatQuickEditTimeRange(
  startHm: string | null | undefined,
  endHm: string | null | undefined,
): string {
  const fmt = (raw: string): string => {
    const match = raw.match(/(?:^|T)(\d{2}):(\d{2})/);
    if (!match) return raw;
    const hh = Number.parseInt(match[1], 10);
    const mm = match[2];
    if (!Number.isFinite(hh)) return raw;
    const meridiem = hh >= 12 ? "p" : "a";
    const h12 = ((hh + 11) % 12) + 1;
    return mm && mm !== "00" ? `${h12}:${mm}${meridiem}` : `${h12}${meridiem}`;
  };
  const s = (startHm ?? "").trim();
  const e = (endHm ?? "").trim();
  if (!s && !e) return "";
  if (s && e) return `${fmt(s)}–${fmt(e)}`;
  return fmt(s || e);
}

export function computePopoverPosition(
  anchorRect: AnchorRectLike,
  popoverSize: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 12,
): { top: number; left: number } {
  const maxTop = Math.max(margin, viewport.height - popoverSize.height - margin);
  const maxLeft = Math.max(margin, viewport.width - popoverSize.width - margin);

  const belowTop = anchorRect.bottom + 6;
  const aboveTop = anchorRect.top - popoverSize.height - 6;
  const preferredTop =
    belowTop + popoverSize.height <= viewport.height - margin || aboveTop < margin
      ? belowTop
      : aboveTop;

  const top = Math.max(margin, Math.min(maxTop, preferredTop));
  const left = Math.max(margin, Math.min(maxLeft, anchorRect.left));
  return { top: Math.round(top), left: Math.round(left) };
}

function resolveFirstStoreRecord(
  store: Pick<RecordSourceSelectorProxy, "get">,
  candidateIds: readonly string[],
) {
  for (const id of candidateIds) {
    if (!id) continue;
    const rec = store.get(id);
    if (rec) return { id, rec };
  }
  return null;
}

export interface PatchRequestAndEventInput {
  requestId: string;
  eventId?: string | null;
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  statusSlug?: string | null;
  declineReason?: string | null;
  updatedAt?: string | null;
}

/**
 * Updates normalized Relay Request & Event records in-place using Spark's
 * `getDataID` convention (`${__typename}:${id}` or bare `id`).
 */
export function patchRequestAndEventInStore(
  store: Pick<RecordSourceSelectorProxy, "get" | "create">,
  input: PatchRequestAndEventInput,
): void {
  const reqHit = resolveFirstStoreRecord(store, [
    `Request:${input.requestId}`,
    `RequestType:${input.requestId}`,
    input.requestId,
  ]);

  const normalizedSlug = input.statusSlug?.trim().toLowerCase() ?? null;
  if (normalizedSlug === "approved" || normalizedSlug === "declined") {
    applyRequestDecisionToStore(
      store,
      reqHit ? [reqHit.id] : [],
      normalizedSlug,
      {
        declineReason: input.declineReason,
        updatedAt: input.updatedAt,
      },
    );
  }

  const cleanDate = input.date?.trim() || null;
  const startIso =
    cleanDate && input.startTime?.trim()
      ? `${cleanDate}T${input.startTime.trim()}:00`
      : null;
  const endIso =
    cleanDate && input.endTime?.trim()
      ? `${cleanDate}T${input.endTime.trim()}:00`
      : null;

  if (reqHit) {
    if (cleanDate) reqHit.rec.setValue(cleanDate, "date");
    if (startIso) reqHit.rec.setValue(startIso, "startTime");
    if (endIso) reqHit.rec.setValue(endIso, "endTime");
  }

  if (input.eventId) {
    const evHit = resolveFirstStoreRecord(store, [
      `Event:${input.eventId}`,
      `EventType:${input.eventId}`,
      input.eventId,
    ]);
    if (evHit) {
      if (cleanDate) evHit.rec.setValue(cleanDate, "date");
      if (startIso) evHit.rec.setValue(startIso, "startTime");
      if (endIso) evHit.rec.setValue(endIso, "endTime");
    }
  }
}
