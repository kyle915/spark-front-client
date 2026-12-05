export type ApprovalListKeyAction =
  | "next"
  | "prev"
  | "toggle_select"
  | "approve"
  | "open_peek"
  | null;

export function resolveApprovalListKey(opts: {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  isTypingTarget: boolean;
  hasRows: boolean;
  overlayOpen?: boolean;
}): ApprovalListKeyAction {
  if (
    opts.isTypingTarget ||
    opts.overlayOpen ||
    !opts.hasRows ||
    opts.metaKey ||
    opts.ctrlKey ||
    opts.altKey
  ) {
    return null;
  }
  const k = opts.key;
  const lower = k.toLowerCase();
  if (lower === "j" || k === "ArrowDown") return "next";
  if (lower === "k" || k === "ArrowUp") return "prev";
  if (lower === "x") return "toggle_select";
  if (lower === "a") return "approve";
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
