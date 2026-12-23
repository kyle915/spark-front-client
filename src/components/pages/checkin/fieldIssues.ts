/**
 * Tell staff when something fails for an ambassador on the check-in page.
 *
 * The page already works around most failures (queues, retries), which is
 * exactly why nobody at the office heard about them. This sends a tiny,
 * anonymous note — a kind and a short detail, never a name or number — so a
 * lead can see "photo uploads are failing at this store today".
 *
 * It must never slow the ambassador down, throw, or queue. If it can't be
 * sent (no signal — often the very reason for the failure) it is simply
 * dropped. Resolves true only when it was accepted, for the two notes the
 * ambassador sends on purpose (hours, wrong store).
 */
import { timedFetch } from "./timedFetch";

export type FieldIssueKind =
  | "photo_upload_failed"
  | "gps_denied"
  | "gps_timeout"
  | "request_timeout"
  | "punch_not_saved"
  | "storage_unavailable"
  | "recap_submit_failed"
  // The page hit an error it could not render past (CheckinErrorBoundary).
  | "page_crashed"
  // Not a failure: the ambassador pressed Clock in / Clock out. Recorded so
  // an attempt that never lands still leaves a trace.
  | "punch_tapped"
  // BA self-reported missed shift hours or flagged a wrong store on the receipt.
  | "hours_reported"
  | "wrong_store_flagged";

/** Same kind + detail is reported at most once per page life. */
const sent = new Map<string, Promise<boolean>>();

export const fieldIssueBody = (
  kind: FieldIssueKind,
  detail: string,
  session?: string | null,
): string =>
  JSON.stringify({
    kind,
    // Collapse whitespace and cap: this is a hint, not a log.
    detail: detail.replace(/\s+/g, " ").trim().slice(0, 200),
    ...(session ? { session } : {}),
  });

export function reportFieldIssue(opts: {
  origin: string;
  code: string;
  kind: FieldIssueKind;
  detail?: string;
  session?: string | null;
}): Promise<boolean> {
  try {
    if (!opts.origin || !opts.code) return Promise.resolve(false);
    const detail = opts.detail ?? "";
    const key = `${opts.code}|${opts.kind}|${detail}`;
    const before = sent.get(key);
    if (before) return before;
    const url = `${opts.origin}/api/public/checkin/${encodeURIComponent(opts.code)}/client-event`;
    const report = timedFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: fieldIssueBody(opts.kind, detail, opts.session),
      keepalive: true,
    }).then(
      (res) => res.ok,
      () => false,
    );
    sent.set(key, report);
    if (opts.kind === "hours_reported" || opts.kind === "wrong_store_flagged") {
      // The ambassador is told when these fail, and may send them again.
      void report.then((ok) => {
        if (!ok) sent.delete(key);
      });
    }
    return report;
  } catch {
    /* never let reporting become a second problem */
    return Promise.resolve(false);
  }
}

/** For tests. */
export const __resetFieldIssues = (): void => sent.clear();
