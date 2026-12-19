import type { SwitchableTenant } from "@/lib/tenantDeepLink";
import { tenantMatchesQuery, tenantSearchHaystack } from "./tenantPickerPrefs";

export interface CommandPaletteRouteTarget {
  id: string;
  label: string;
  to: string;
  clientTo?: string;
  adminOnly?: boolean;
  aliases: readonly string[];
}

export const COMMAND_PALETTE_ROUTES: readonly CommandPaletteRouteTarget[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    to: "/",
    clientTo: "/client-dashboard",
    aliases: ["dashboard", "home", "overview", "kpis", "kpi"],
  },
  {
    id: "tracker",
    label: "Master Tracker",
    to: "/requests/list",
    aliases: ["tracker", "master tracker", "requests"],
  },
  {
    id: "reports",
    label: "Reports",
    to: "/reports",
    aliases: ["reports", "report", "analytics", "charts", "roi"],
  },
  {
    id: "sku-scorecard",
    label: "SKU Scorecard",
    to: "/reports/sku-scorecard",
    aliases: ["sku scorecard", "sku", "scorecard", "flavor", "conversion"],
  },
  {
    id: "rebates",
    label: "Rebates & Trial",
    to: "/reports/rebates",
    aliases: ["rebates", "receipts", "trial", "redemptions", "cashback"],
  },
  {
    id: "sample-stock",
    label: "Sample Stock & Runway",
    to: "/sample-stock",
    aliases: ["sample stock", "runway", "replenishment", "cases", "inventory"],
  },
  {
    id: "data-sync",
    label: "Google Sheets Sync & BI Feeds",
    to: "/ai-connector#data-sync",
    aliases: ["sheets", "google sheets", "export", "xlsx", "data pack", "bi", "csv feed"],
  },
  {
    id: "brand-kit",
    label: "Brand Kit",
    to: "/brand-kit",
    aliases: ["brand kit", "talking points", "msrp", "faqs", "prep"],
  },
  {
    id: "today",
    label: "Today",
    to: "/today",
    aliases: ["today", "live"],
  },
  {
    id: "approvals",
    label: "Approvals",
    to: "/approvals",
    clientTo: "/my-approvals",
    aliases: ["approvals", "approval", "pending", "review"],
  },
  {
    id: "events",
    label: "Events",
    to: "/events/list",
    aliases: ["events", "event list"],
  },
  {
    id: "calendar",
    label: "Calendar",
    to: "/calendar",
    aliases: ["calendar", "schedule", "shifts"],
  },
  {
    id: "map",
    label: "Account Map",
    to: "/account-map",
    aliases: ["map", "account map", "accounts", "venues"],
  },
  {
    id: "recaps",
    label: "Recaps",
    to: "/recaps/list",
    aliases: ["recaps", "recap"],
  },
  {
    id: "upcoming",
    label: "Upcoming",
    to: "/upcoming",
    aliases: ["upcoming"],
  },
  {
    id: "plans",
    label: "Plans",
    to: "/plans",
    aliases: ["plans", "plan", "programs"],
  },
  {
    id: "create",
    label: "Create Request",
    to: "/requests/create",
    aliases: ["create", "create request", "new request"],
  },
  {
    id: "settings",
    label: "Settings",
    to: "/settings",
    adminOnly: true,
    aliases: ["settings", "preferences"],
  },
  {
    id: "email-preferences",
    label: "Email Preferences",
    to: "/email-preferences",
    aliases: ["email preferences", "email", "digest", "notifications"],
  },
  {
    id: "customize-theme",
    label: "Brand Theme",
    to: "/customize-theme",
    adminOnly: true,
    aliases: ["customize theme", "theme", "brand colors", "branding", "logo"],
  },
  {
    id: "legal-acceptances",
    label: "Legal Acceptances",
    to: "/legal-acceptances",
    adminOnly: true,
    aliases: ["legal acceptances", "legal", "terms", "privacy"],
  },
  {
    id: "inbox",
    label: "Inbox & Activity",
    to: "/inbox",
    aliases: ["inbox", "activity", "alerts", "notifications", "feedback", "messages"],
  },
  {
    id: "alerts",
    label: "Recent Activity",
    to: "/inbox?tab=activity",
    aliases: ["recent activity", "alert feed"],
  },
  {
    id: "jobs",
    label: "Jobs",
    to: "/jobs",
    adminOnly: true,
    aliases: ["jobs", "job"],
  },
  {
    id: "talent",
    label: "Search Talent",
    to: "/talent",
    adminOnly: true,
    aliases: ["talent", "ambassadors", "roster"],
  },
  {
    id: "compliance",
    label: "Compliance Queue",
    to: "/people/compliance",
    adminOnly: true,
    aliases: ["compliance", "credentials", "tabc", "tips", "certs", "expiring"],
  },
  {
    id: "staffing",
    label: "Staffing Board",
    to: "/schedule",
    adminOnly: true,
    aliases: ["staffing", "staffing board"],
  },
  {
    id: "walkups",
    label: "Walk-ups",
    to: "/walkups",
    adminOnly: true,
    aliases: ["walkups", "walk-ups"],
  },
  {
    id: "timesheet",
    label: "Timesheet",
    to: "/timesheet",
    adminOnly: true,
    aliases: ["timesheet", "payroll"],
  },
  {
    id: "inventory",
    label: "Inventory & Demo Kits",
    to: "/inventory",
    adminOnly: true,
    aliases: ["inventory", "kits", "demo kits", "stock", "storage", "samples", "custody"],
  },
  {
    id: "plans-billing",
    label: "Plans & Billing",
    to: "/plans-billing",
    adminOnly: true,
    aliases: ["plans & billing", "plans billing", "subscription", "tier", "upgrade"],
  },
  {
    id: "help-knowledge",
    label: "AI Knowledge Base",
    to: "/help-knowledge",
    adminOnly: true,
    aliases: ["ai knowledge base", "help knowledge", "knowledge base", "knowledge gaps", "kb"],
  },
  {
    id: "campaign-cost",
    label: "Campaign Cost",
    to: "/campaign-cost",
    adminOnly: true,
    aliases: ["campaign cost", "cost", "economics", "margin"],
  },
  {
    id: "pnl",
    label: "Event P&L",
    to: "/pnl",
    adminOnly: true,
    aliases: ["pnl", "p&l", "profit", "loss", "event margin"],
  },
  {
    id: "billing",
    label: "Billing & Invoices",
    to: "/billing",
    aliases: ["billing", "invoices", "statements", "ar"],
  },
  {
    id: "demo-costs",
    label: "Demo Costs",
    to: "/demo-costs",
    aliases: ["demo costs", "cost per demo", "rate card"],
  },
  {
    id: "payroll",
    label: "Payroll · Hours",
    to: "/payroll",
    adminOnly: true,
    aliases: ["payroll", "wingspan", "pay cycles", "hours"],
  },
  {
    id: "receipts",
    label: "Receipts",
    to: "/receipts",
    adminOnly: true,
    aliases: ["receipts", "spend", "expenses", "reimbursements"],
  },
  {
    id: "receipt-checks",
    label: "Receipt Checks",
    to: "/receipt-checks",
    adminOnly: true,
    aliases: ["receipt checks", "ocr", "receipt audit"],
  },
  {
    id: "weekly-summaries",
    label: "Weekly Summaries",
    to: "/weekly-summaries",
    adminOnly: true,
    aliases: ["weekly summaries", "weekly summary", "digest", "narration"],
  },
  {
    id: "clients",
    label: "Clients",
    to: "/clients",
    adminOnly: true,
    aliases: ["clients", "brands", "tenants", "workspaces"],
  },
  {
    id: "people",
    label: "People",
    to: "/people",
    adminOnly: true,
    aliases: ["people", "team", "users", "invite"],
  },
  {
    id: "recap-templates",
    label: "Recap Templates",
    to: "/recaps/templates",
    adminOnly: true,
    aliases: ["recap templates", "templates", "custom recap"],
  },
];

export interface BrandRouteSwitchCommand {
  id: string;
  tenant: SwitchableTenant;
  route: CommandPaletteRouteTarget;
  targetPath: string;
  label: string;
  hint: string;
}

function scoreRouteMatch(
  route: CommandPaletteRouteTarget,
  routeQuery: string,
): number {
  const q = routeQuery.trim().toLowerCase();
  if (q.length < 2) return 0;
  const labelLower = route.label.toLowerCase();
  if (labelLower === q || route.aliases.some((a) => a === q)) return 4;
  if (labelLower.startsWith(q) || route.aliases.some((a) => a.startsWith(q))) {
    return q.length >= 3 ? 3 : 0;
  }
  if (q.length >= 4 && route.aliases.some((a) => a.includes(q))) {
    return 2;
  }
  return 0;
}

function tenantMatchesAllTokens(
  tenant: SwitchableTenant,
  brandQuery: string,
): boolean {
  const cleaned = brandQuery.trim().toLowerCase();
  if (!cleaned) return false;
  if (tenantMatchesQuery(tenant, cleaned)) return true;
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return false;
  const haystack = tenantSearchHaystack(tenant);
  return tokens.every((tok) => haystack.includes(tok));
}

function isArchivedTenant(tenant: SwitchableTenant): boolean {
  return /^\[archived\]/i.test((tenant.name ?? "").trim());
}

/**
 * Parses one-shot "switch brand + jump to route" queries such as:
 * - "Summit reports"
 * - "Summit Cold Brew tracker"
 * - "switch Summit -> reports"
 * - "Summit > approvals"
 * - "switch Summit to today"
 */
export function parseBrandRouteSwitchCommands(
  rawQuery: string,
  tenants: readonly SwitchableTenant[],
  options: {
    currentTenantUuid?: string | null;
    isClient?: boolean;
    limit?: number;
  } = {},
): BrandRouteSwitchCommand[] {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 3 || tenants.length === 0) return [];

  const isClient = Boolean(options.isClient);
  const limit = options.limit ?? 6;
  const includeArchived = /archived/i.test(trimmed);

  const candidateTenants = tenants.filter((t) => {
    if (!t.uuid || !t.name) return false;
    if (options.currentTenantUuid && t.uuid === options.currentTenantUuid) {
      return false;
    }
    if (!includeArchived && isArchivedTenant(t)) return false;
    return true;
  });
  if (candidateTenants.length === 0) return [];

  const availableRoutes = COMMAND_PALETTE_ROUTES.filter(
    (r) => !(isClient && r.adminOnly),
  );

  const cleaned = trimmed
    .replace(
      /^(?:switch(?:\s+(?:client|brand|workspace))?(?:\s+to)?|go\s+to|jump\s+to|open)\s+/i,
      "",
    )
    .trim();
  if (!cleaned) return [];

  const candidateSplits: Array<{ brandPart: string; routePart: string }> = [];

  // 1. Symbolic arrow forms first: `Summit -> reports`, `Ready to Drink -> reports`, `Summit > reports`
  const arrowMatch = cleaned.match(/^(.+?)\s*(?:->|=>|>)\s*(.+)$/);
  if (arrowMatch) {
    candidateSplits.push({
      brandPart: arrowMatch[1].trim(),
      routePart: arrowMatch[2].trim(),
    });
  } else {
    // 2. `/` and `\bto\b` delimiter splits (kept alongside space splits so brand names
    // containing "to" or "/" like "Ready to Drink reports" still match via multi-token fallback).
    const slashMatch = cleaned.match(/^(.+?)\s*\/\s*(.+)$/);
    if (slashMatch) {
      candidateSplits.push({
        brandPart: slashMatch[1].trim(),
        routePart: slashMatch[2].trim(),
      });
    }
    for (const toMatch of cleaned.matchAll(/\bto\b/gi)) {
      if (toMatch.index === undefined) continue;
      const brandPart = cleaned.slice(0, toMatch.index).trim();
      const routePart = cleaned.slice(toMatch.index + toMatch[0].length).trim();
      if (brandPart && routePart) {
        candidateSplits.push({ brandPart, routePart });
      }
    }

    // 3. Multi-token space-separated forms: `Summit reports`, `Ready to Drink reports`
    const tokens = cleaned.split(/\s+/).filter(Boolean);
    if (tokens.length >= 2) {
      for (let split = tokens.length - 1; split >= 1; split -= 1) {
        candidateSplits.push({
          brandPart: tokens.slice(0, split).join(" "),
          routePart: tokens.slice(split).join(" "),
        });
      }
    }
  }

  if (candidateSplits.length === 0) return [];

  const results: BrandRouteSwitchCommand[] = [];
  const seen = new Set<string>();

  for (const { brandPart, routePart } of candidateSplits) {
    if (!brandPart || !routePart) continue;
    const matchedRoutes = availableRoutes
      .map((route) => ({ route, score: scoreRouteMatch(route, routePart) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score);

    if (matchedRoutes.length === 0) continue;

    const matchedTenants = candidateTenants.filter((t) =>
      tenantMatchesAllTokens(t, brandPart),
    );
    if (matchedTenants.length === 0) continue;

    for (const tenant of matchedTenants) {
      for (const { route } of matchedRoutes) {
        const targetPath =
          isClient && route.clientTo ? route.clientTo : route.to;
        const dedupeKey = `${tenant.uuid}:${targetPath}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        results.push({
          id: `action-switch-jump-${tenant.uuid}-${route.id}`,
          tenant,
          route,
          targetPath,
          label: `Switch to ${tenant.name} → ${route.label}`,
          hint: `Action · Switch brand & open ${targetPath}`,
        });
        if (results.length >= limit) return results;
      }
    }
  }

  return results;
}

/**
 * Resolves public check-in & request form slugs using truthy non-empty fallback
 * (`||`) so empty strings in tenantMeta never mask valid tenant node values.
 */
export function resolveTenantPublicLinks(
  tenantMeta: {
    checkinCode?: string | null;
    requestUrlName?: string | null;
  } | null | undefined,
  activeTenantNode: {
    checkinCode?: string | null;
    requestUrlName?: string | null;
  } | null | undefined,
): { checkinCode: string; requestSlug: string } {
  const checkinCode =
    tenantMeta?.checkinCode?.trim() ||
    activeTenantNode?.checkinCode?.trim() ||
    "";
  const requestSlug =
    tenantMeta?.requestUrlName?.trim() ||
    activeTenantNode?.requestUrlName?.trim() ||
    "";
  return { checkinCode, requestSlug };
}
