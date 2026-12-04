import { isActive } from "./navActive";

export const NAV_SECTION_STORAGE_PREFIX = "@spark.nav.v2.open.";

export interface SidebarSectionLikeItem {
  to?: string;
  clientTo?: string;
  chip?: {
    text: string;
    tone: "lime" | "orange" | "sky" | "purple" | "gold" | "muted";
    label?: string;
    quiet?: boolean;
  };
}

export interface SidebarSectionLike {
  title: string;
  pinned?: boolean;
  items: readonly SidebarSectionLikeItem[];
}

export function navSectionStorageKey(title: string): string {
  return `${NAV_SECTION_STORAGE_PREFIX}${title}`;
}

export function hasActiveItemInSection(
  section: SidebarSectionLike,
  pathname: string,
  isClient = false,
): boolean {
  return section.items.some((it) => {
    const target = isClient && it.clientTo ? it.clientTo : it.to;
    return Boolean(target) && isActive(target as string, pathname);
  });
}

export function resolveNavSectionOpen(opts: {
  pinned?: boolean;
  collapsedRail?: boolean;
  activeInSection: boolean;
  persistedValue: string | null;
  defaultOpen?: boolean;
}): boolean {
  if (opts.pinned) return true;
  if (opts.activeInSection) return true;
  if (opts.collapsedRail) return false;
  if (opts.persistedValue === "1") return true;
  if (opts.persistedValue === "0") return false;
  return Boolean(opts.defaultOpen);
}

/**
 * Summarize attention/unread badges inside a collapsed disclosure section so
 * operators never miss an unread Chat or Alert while secondary groups are closed.
 */
export function summarizeCollapsedSectionChip(
  section: SidebarSectionLike,
): SidebarSectionLikeItem["chip"] | null {
  let total = 0;
  let hasAlert = false;
  for (const item of section.items) {
    if (!item.chip || item.chip.quiet) continue;
    const parsed = Number.parseInt(item.chip.text.replace(/[^0-9]/g, ""), 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      total += parsed;
    } else {
      total += 1;
    }
    if (item.chip.tone === "orange" || item.chip.tone === "gold") {
      hasAlert = true;
    }
  }
  if (total <= 0) return null;
  return {
    text: total > 99 ? "99+" : String(total),
    tone: hasAlert ? "orange" : "lime",
    label: `${total} unread in ${section.title}`,
  };
}
