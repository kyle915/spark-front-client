export type StatusTone = "attention" | "done" | "progress" | "neutral";

const STATUS_TONE: Record<string, StatusTone> = {
  // review / approval
  needs_review: "attention",
  review: "attention",
  overdue: "attention",
  declined: "attention",
  flagged: "attention",
  approved: "done",
  confirmed: "done",
  paid: "done",
  done: "done",
  shared: "done",
  // in flight
  pending: "progress",
  queue: "progress",
  scheduled: "progress",
  hours_approved: "progress",
  // informational
  archived: "neutral",
  draft: "neutral",
  not_filed: "neutral",
};

export function statusTone(status: string | null | undefined): StatusTone {
  const key = (status ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return STATUS_TONE[key] ?? "neutral";
}
