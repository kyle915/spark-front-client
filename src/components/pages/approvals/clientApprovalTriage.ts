export type ApprovalListKeyAction =
  | "next"
  | "prev"
  | "toggle_select"
  | "approve"
  | "decline"
  | "feedback"
  | "undo"
  | "open_peek"
  | null;

export interface QuickReasonPreset {
  readonly key: "1" | "2" | "3" | "4" | "5";
  readonly label: string;
  readonly text: string;
}

export const REQUEST_DECLINE_QUICK_REASONS: readonly QuickReasonPreset[] = [
  {
    key: "1",
    label: "Store conflict",
    text: "Date conflicts with another activation at this store — please push by 1–2 weeks.",
  },
  {
    key: "2",
    label: "Out of stock",
    text: "No inventory in this market right now — please re-pitch once stock lands.",
  },
  {
    key: "3",
    label: "Budget cap",
    text: "This market has reached its monthly activation budget cap — let's revisit next cycle.",
  },
  {
    key: "4",
    label: "Wrong market",
    text: "This store or market isn't on our active priority list for this quarter.",
  },
  {
    key: "5",
    label: "Duplicate request",
    text: "Duplicate of an already scheduled or pending request for this store and date.",
  },
] as const;

export const RECAP_FEEDBACK_QUICK_REASONS: readonly QuickReasonPreset[] = [
  {
    key: "1",
    label: "Missing shelf photo",
    text: "Missing a clear shelf or endcap display photo — please upload before sign-off.",
  },
  {
    key: "2",
    label: "Verify units sold",
    text: "Please double-check the units sold and consumers sampled counts on this recap.",
  },
  {
    key: "3",
    label: "Receipt unclear",
    text: "Receipt / product spend photo is blurry or incomplete — please attach a clear copy.",
  },
  {
    key: "4",
    label: "Wrong store or date",
    text: "Store location or shift date looks mismatched — please verify and update.",
  },
  {
    key: "5",
    label: "Add shopper notes",
    text: "Please add more detail on shopper feedback or store manager notes from the shift.",
  },
] as const;

export function resolveQuickReasonShortcut(
  key: string,
  presets: readonly QuickReasonPreset[],
): QuickReasonPreset | null {
  if (key.length !== 1 || key < "1" || key > "5") return null;
  return presets.find((p) => p.key === key) ?? null;
}

export function resolveApprovalListKey(opts: {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  isTypingTarget: boolean;
  hasRows: boolean;
  overlayOpen?: boolean;
  hasPendingUndo?: boolean;
}): ApprovalListKeyAction {
  if (
    opts.isTypingTarget ||
    opts.overlayOpen ||
    opts.metaKey ||
    opts.ctrlKey ||
    opts.altKey
  ) {
    return null;
  }
  const k = opts.key;
  const lower = k.toLowerCase();
  if (lower === "z") {
    if (opts.hasPendingUndo === false) return null;
    if (opts.hasPendingUndo === true || opts.hasRows) return "undo";
    return null;
  }
  if (!opts.hasRows) return null;
  if (lower === "j" || k === "ArrowDown") return "next";
  if (lower === "k" || k === "ArrowUp") return "prev";
  if (lower === "x") return "toggle_select";
  if (lower === "a") return "approve";
  if (lower === "d") return "decline";
  if (lower === "f") return "feedback";
  if (k === "Enter") return "open_peek";
  return null;
}

export async function runBoundedConcurrentApprovals<T>(
  items: readonly T[],
  approveOne: (item: T) => Promise<boolean>,
  concurrency = 4,
): Promise<{ succeeded: T[]; failed: T[] }> {
  const cap = Math.max(1, Math.min(8, Math.floor(concurrency)));
  const succeeded: T[] = [];
  const failed: T[] = [];
  let cursor = 0;

  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      const item = items[idx]!;
      let ok = false;
      try {
        ok = await approveOne(item);
      } catch {
        ok = false;
      }
      if (ok) succeeded.push(item);
      else failed.push(item);
    }
  };

  const workers = Array.from({ length: Math.min(cap, items.length) }, () => worker());
  await Promise.all(workers);
  return { succeeded, failed };
}

export function selectWithPhotosKeys<
  T extends { kind: string; id: string; heroImage: string | null; fileCount: number },
>(rows: readonly T[]): Set<string> {
  const keys = new Set<string>();
  for (const r of rows) {
    if (Boolean(r.heroImage) || r.fileCount > 0) {
      keys.add(`${r.kind}:${r.id}`);
    }
  }
  return keys;
}
