import type { PublicFormLink } from "@/utils/publicHosts";

export type PublicFormKind = PublicFormLink["kind"];

/**
 * Scannable topbar label for the tenant’s external public link
 * (spark-form or standing check-in) — not the in-app Create Request.
 */
export function publicFormCtaLabel(kind?: PublicFormKind | null): string {
  switch (kind) {
    case "checkin":
      return "Public check-in link";
    case "spark-form":
    case null:
    case undefined:
      return "External request link";
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}
