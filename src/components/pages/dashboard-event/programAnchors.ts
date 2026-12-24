import { isReportHash } from "@/components/pages/client-dashboard/clientDashboardNav";

const OWN_SECTIONS = [
  "ops-triage",
  "what-next",
  "performance",
  "recommended-actions",
  "staff-only",
];

/** The section a dashboard link opens on, or null when the link names none. Older report links share a section. */
export function sectionIdForHash(hash: string): string | null {
  const id = hash.replace(/^#/, "").trim().toLowerCase();
  if (id === "report-repeat") return "report-cohorts";
  if (/^(report|program[-_]report)$/.test(id)) return "report-velocity";
  return isReportHash(id) || OWN_SECTIONS.includes(id) ? id : null;
}

/** Where a link lands while its own list is loading, or when a brand has nothing to list yet. */
const LANDS_ON: Record<string, string> = {
  "report-products": "report-velocity",
  "report-velocity": "performance",
};

export function findSection(id: string): HTMLElement | null {
  const section = document.getElementById(id);
  return section || !LANDS_ON[id] ? section : findSection(LANDS_ON[id]);
}
