/**
 * Human page names for the top-bar breadcrumb and the browser tab title.
 *
 * Without this the crumb was the last URL segment ("list", "missing",
 * "live board") and every tab was titled "Spark by Ignite".
 */
type RouteTitle = {
  parent: string;
  title: string;
  clientParent?: string;
  clientTitle?: string;
};

const ROUTE_TITLES: Record<string, RouteTitle> = {
  "/": { parent: "Spark", title: "Dashboard" },
  "/insights": { parent: "Spark", title: "Dashboard" },
  "/client-dashboard": { parent: "Spark", title: "Dashboard" },
  "/today": { parent: "Today", title: "Today" },
  "/upcoming": { parent: "Schedule", title: "Upcoming", clientTitle: "Schedule" },
  "/ai-connector": { parent: "Workspace", title: "AI connector" },
  "/help/ai-connector": { parent: "Workspace", title: "AI connector" },
  "/live-board": { parent: "Schedule", title: "Live Board" },
  "/schedule": { parent: "Schedule", title: "Staffing Board" },
  "/event-confirmation": { parent: "Schedule", title: "Event Confirmation" },
  "/recaps/list": { parent: "Recaps", title: "Recaps", clientTitle: "My Recaps" },
  "/recaps/missing": { parent: "Recaps", title: "Missing Recaps" },
  "/recaps/templates": { parent: "Build", title: "Recap Templates" },
  "/recap/create": { parent: "Recaps", title: "New Recap" },
  "/receipts": { parent: "Recaps", title: "Receipts" },
  "/receipt-checks": { parent: "Recaps", title: "Receipt checks" },
  "/photos": { parent: "Recaps", title: "Photos" },
  "/requests/list": { parent: "Requests", title: "Master Tracker", clientTitle: "My Requests" },
  "/requests/create": { parent: "Requests", title: "Create Request" },
  "/requests/bulk-upload": { parent: "Requests", title: "Bulk Upload" },
  "/plans": { parent: "Requests", title: "Plans" },
  "/approvals": { parent: "Review", title: "Approvals" },
  "/my-approvals": { parent: "Review", title: "Approvals" },
  "/walkups": { parent: "Review", title: "Walk-ups" },
  "/people": { parent: "People", title: "People" },
  "/people/pending": { parent: "People", title: "Pending Ambassadors" },
  "/people/compliance": { parent: "People", title: "Compliance Queue" },
  "/talent": { parent: "People", title: "Search Talent" },
  "/favorites": { parent: "People", title: "Favorites" },
  "/team": { parent: "People", title: "Team" },
  "/timesheet": { parent: "Pay", title: "Timesheet" },
  "/payroll": { parent: "Pay", title: "Payroll · Hours" },
  "/payments": { parent: "Pay", title: "Payments" },
  "/campaign-cost": { parent: "Pay", title: "Campaign Cost" },
  "/pnl": { parent: "Pay", title: "P&L" },
  "/jobs": { parent: "Workspace", title: "Jobs" },
  "/recent": { parent: "Workspace", title: "Recent Submissions" },
  "/chat": { parent: "Workspace", title: "Chat" },
  "/calendar": { parent: "Schedule", title: "Calendar" },
  "/connect-calendar": { parent: "Schedule", title: "Calendar" },
  "/account-map": { parent: "Workspace", title: "Account Map" },
  "/workspace": { parent: "Workspace", title: "Workspace & Agencies" },
  "/imports": { parent: "Workspace", title: "Provider CSV Imports" },
  "/demo-costs": { parent: "Workspace", title: "Demo Costs" },
  "/roi-pacing": { parent: "Workspace", title: "Budget Pacing & ROI" },
  "/finance-queue": { parent: "Workspace", title: "Finance Queue" },
  "/retailer-pos": { parent: "Workspace", title: "Retailer POS & ROI" },
  "/plans-billing": { parent: "System", title: "Plans & Usage" },
  "/weekly-summaries": { parent: "Analytics", title: "Weekly Summaries" },
  "/onboarding": { parent: "Workspace", title: "Team Onboarding" },
  "/sandbox": { parent: "Spark", title: "Sample Brand Sandbox" },
  "/buyer-report": { parent: "Outputs", title: "Buyer Store Report" },
  "/photo-wall": { parent: "Outputs", title: "Live Photo Wall" },
  "/catalogs/store-names": { parent: "Catalogs", title: "Store names" },
  "/catalogs/locations/list": { parent: "Catalogs", title: "Locations" },
  "/catalogs/locations/create": { parent: "Catalogs", title: "Create Location" },
  "/catalogs/retailers/list": { parent: "Catalogs", title: "Retailers" },
  "/catalogs/retailers/create": { parent: "Catalogs", title: "Create Retailer" },
  "/catalogs/distributors/list": { parent: "Catalogs", title: "Distributors" },
  "/catalogs/distributors/create": { parent: "Catalogs", title: "Create Distributor" },
  "/catalogs/event-types/list": { parent: "Catalogs", title: "Event Types" },
  "/catalogs/event-types/create": { parent: "Catalogs", title: "Create Event Type" },
  "/catalogs/product-types/list": { parent: "Catalogs", title: "Product Types" },
  "/catalogs/product-types/create": { parent: "Catalogs", title: "Create Product Type" },
  "/catalogs/request-types/list": { parent: "Catalogs", title: "Request Types" },
  "/catalogs/request-types/create": { parent: "Catalogs", title: "Create Request Type" },
  "/reports": { parent: "Spark", title: "Program report" },
  "/reports/sku-scorecard": { parent: "Reports", title: "SKU Scorecard" },
  "/reports/client-recap": { parent: "Program report", title: "Client recap deck" },
  "/brand-kit": { parent: "Workspace", title: "Brand Kit" },
  "/shelf-voice": { parent: "Reports", title: "Shelf & Voice" },
  "/field-sampling-report": { parent: "Reports", title: "Field Sampling Report" },
  "/announcements": { parent: "Communication", title: "Announcements" },
  "/inbox": { parent: "Today", title: "Inbox & Activity" },
  "/alerts": { parent: "Today", title: "Inbox & Activity" },
  "/email-preferences": { parent: "Account", title: "Email preferences" },
  "/academy": { parent: "People", title: "Spark Academy" },
  "/academy/manage": { parent: "People", title: "Manage Library" },
  "/products/products-list": { parent: "Build", title: "Products" },
  "/clients": { parent: "Build", title: "Clients" },
  "/clients/new": { parent: "Build", title: "New Client" },
  "/system-health": { parent: "System", title: "System Health" },
  "/settings": { parent: "System", title: "Settings" },
  "/settings/calendar": { parent: "System", title: "Calendar Sync" },
  "/customize-theme": { parent: "System", title: "Brand Theme" },
  "/legal-acceptances": { parent: "System", title: "Legal Acceptances" },
  "/inventory": { parent: "Operations", title: "Inventory & Kits" },
  "/billing": {
    parent: "System",
    title: "Billing",
    clientParent: "Brand & Account",
    clientTitle: "Billing & Invoices",
  },
  "/help": { parent: "System", title: "Help" },
  "/help-knowledge": { parent: "Chat", title: "Help Knowledge & Gaps" },
  "/setup-guide": { parent: "Workspace", title: "Setup Guide" },
};

const titleCase = (s: string) =>
  s
    .replace(/[-_]+/g, " ")
    .trim()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function routeTitleFor(
  pathname: string,
  opts: { isClient?: boolean } = {},
): { parent: string; title: string } | null {
  const clean = pathname.replace(/\/+$/, "") || "/";
  const hit = ROUTE_TITLES[clean];
  if (!hit) {
    if (/^\/recap\/view(?:-custom)?\/[^/]+$/i.test(clean)) {
      return { parent: "Recaps", title: "Recap Detail" };
    }
    return null;
  }
  return {
    parent: opts.isClient && hit.clientParent ? hit.clientParent : hit.parent,
    title: opts.isClient && hit.clientTitle ? hit.clientTitle : hit.title,
  };
}

/** Fallback for routes not in the table: "live-board" → "Live Board". */
export function humanizeSegment(segment: string): string {
  return titleCase(segment);
}

/**
 * Recaps list used to read Recaps / Recaps. Hide that repeated parent.
 * Today / Today stays; the top bar is otherwise unchanged.
 */
export function crumbHidesRepeatedParent(
  pathname: string,
  parent: string,
  current: string,
): boolean {
  const path = pathname.split("?")[0].replace(/\/+$/, "") || "/";
  if (path !== "/recaps/list") return false;
  return parent.trim().toLowerCase() === current.trim().toLowerCase();
}

/** Browser tab title for a page name. */
export function documentTitleFor(pageTitle: string | null | undefined): string {
  const t = (pageTitle ?? "").trim();
  return t ? `${t} · Spark` : "Spark by Ignite";
}
