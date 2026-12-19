/** Pure helpers for formatting `refreshFinanceQueue` mutation outcomes. */

export interface RefreshFinanceQueueOutcome {
  ok: boolean;
  error?: string | null;
  status?: string | null;
}

export function formatRefreshFinanceQueueSuccess(
  status: string | null | undefined,
): string {
  const raw = (status ?? "").trim();
  const match = /^evaluated:(\d+)$/i.exec(raw);
  if (match) {
    const count = Number(match[1]);
    return `Finance queue refreshed — ${count} active exception${count === 1 ? "" : "s"} evaluated.`;
  }
  return "Finance queue refreshed.";
}

export function formatRefreshFinanceQueueError(
  error: string | null | undefined,
): string {
  const clean = (error ?? "").trim();
  return clean || "Could not refresh the finance review queue right now.";
}

export function resolveRefreshFinanceQueueBanner(
  outcome: RefreshFinanceQueueOutcome | null | undefined,
): { text: string; tone: "ok" | "error" } {
  if (outcome?.ok) {
    return {
      text: formatRefreshFinanceQueueSuccess(outcome.status),
      tone: "ok",
    };
  }
  return {
    text: formatRefreshFinanceQueueError(outcome?.error),
    tone: "error",
  };
}
