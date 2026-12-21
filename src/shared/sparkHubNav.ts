export interface HubTabItem {
  label: string;
  to: string;
  exact?: boolean;
  adminOnly?: boolean;
  matchPaths?: readonly string[];
}

export const SCHEDULE_HUB_TABS: readonly HubTabItem[] = [
  { label: "Upcoming", to: "/upcoming" },
  { label: "Calendar", to: "/calendar" },
  { label: "Staffing", to: "/schedule", adminOnly: true },
  { label: "Live board", to: "/live-board", adminOnly: true },
  { label: "Today", to: "/today" },
  { label: "Confirmations", to: "/event-confirmation", adminOnly: true },
];

export const REQUESTS_HUB_TABS: readonly HubTabItem[] = [
  { label: "Tracker", to: "/requests/list" },
  { label: "Approvals", to: "/approvals" },
  { label: "Walk-ups", to: "/walkups", adminOnly: true },
  { label: "Plans", to: "/plans" },
  { label: "Account Map", to: "/account-map" },
];

export function requestsHubTabsFor(torch: boolean): readonly HubTabItem[] {
  if (!torch) return REQUESTS_HUB_TABS;
  return REQUESTS_HUB_TABS.map((tab) =>
    tab.to === "/plans" ? { ...tab, to: "/field-marketing" } : tab,
  );
}

export const RECAPS_HUB_TABS: readonly HubTabItem[] = [
  { label: "Recaps", to: "/recaps/list" },
  { label: "Photos", to: "/photos", matchPaths: ["/photos", "/photo-wall"] },
  { label: "Missing", to: "/recaps/missing", adminOnly: true },
];

export function recapsHubTabsFor(showMissing: boolean): readonly HubTabItem[] {
  if (showMissing) return RECAPS_HUB_TABS;
  return RECAPS_HUB_TABS.filter((tab) => tab.to !== "/recaps/missing");
}

export const PEOPLE_HUB_TABS: readonly HubTabItem[] = [
  {
    label: "Directory",
    to: "/people",
    exact: true,
    matchPaths: ["/people", "/people/pending"],
  },
  { label: "Compliance", to: "/people/compliance", adminOnly: true },
  { label: "Talent", to: "/talent" },
  { label: "Jobs", to: "/jobs", adminOnly: true },
  { label: "Favorites", to: "/favorites" },
];

export const PAYROLL_HUB_TABS: readonly HubTabItem[] = [
  { label: "Hours", to: "/payroll", adminOnly: true },
  { label: "Timesheet", to: "/timesheet", adminOnly: true },
  { label: "Receipts", to: "/receipts", adminOnly: true },
  { label: "Receipt checks", to: "/receipt-checks", adminOnly: true },
  { label: "Payments", to: "/payments", adminOnly: true },
];

export const REPORTS_HUB_TABS: readonly HubTabItem[] = [
  { label: "Program", to: "/reports", exact: true },
  { label: "SKU Scorecard", to: "/reports/sku-scorecard" },
  {
    label: "Store & Buyer",
    to: "/buyer-report",
    matchPaths: ["/buyer-report", "/retailer-pos"],
  },
  { label: "Shelf & Voice", to: "/shelf-voice" },
  { label: "Rebates & Trial", to: "/reports/rebates" },
  { label: "Field Sampling", to: "/field-sampling-report" },
  {
    label: "Budget & P&L",
    to: "/roi-pacing",
    matchPaths: ["/roi-pacing", "/demo-costs", "/pnl", "/campaign-cost"],
  },
  { label: "Weekly Summaries", to: "/weekly-summaries", adminOnly: true },
];

export const PHOTOS_HUB_TABS: readonly HubTabItem[] = [
  { label: "All Photos", to: "/photos" },
  { label: "Curated Wall", to: "/photo-wall" },
  { label: "Deck Pins", to: "/photo-wall?pinned=1" },
];

export const STORE_BUYER_SUBTABS: readonly HubTabItem[] = [
  { label: "Buyer Report", to: "/buyer-report" },
  { label: "Retailer POS & Lift", to: "/retailer-pos" },
];

export const BUDGET_PNL_SUBTABS: readonly HubTabItem[] = [
  { label: "Budget Pacing", to: "/roi-pacing" },
  { label: "Demo Costs", to: "/demo-costs" },
  { label: "Event P&L", to: "/pnl", adminOnly: true },
  { label: "Campaign Cost", to: "/campaign-cost", adminOnly: true },
];

export const BILLING_HUB_TABS: readonly HubTabItem[] = [
  { label: "Invoices & Billing", to: "/billing", exact: true },
  { label: "Plans & Usage", to: "/plans-billing", adminOnly: true },
];

export const COMMUNICATION_HUB_TABS: readonly HubTabItem[] = [
  {
    label: "Inbox",
    to: "/inbox",
    exact: true,
    adminOnly: true,
    matchPaths: ["/inbox", "/alerts"],
  },
  { label: "Chat", to: "/chat", adminOnly: true },
  { label: "Announcements", to: "/announcements", adminOnly: true },
];

/** Canonical hub entry path for sibling sub-tab routes so the sidebar highlights its hub. */
export const HUB_PARENT_BY_PREFIX: ReadonlyArray<{
  hubPath: string;
  prefixes: readonly string[];
}> = [
  {
    hubPath: "/inbox",
    prefixes: ["/inbox", "/alerts", "/chat", "/announcements"],
  },
  {
    hubPath: "/upcoming",
    prefixes: [
      "/upcoming",
      "/calendar",
      "/schedule",
      "/live-board",
      "/today",
      "/event-confirmation",
    ],
  },
  {
    hubPath: "/requests/list",
    prefixes: [
      "/requests/list",
      "/approvals",
      "/walkups",
      "/plans",
      "/field-marketing",
      "/account-map",
    ],
  },
  {
    hubPath: "/photos",
    prefixes: ["/photos", "/photo-wall"],
  },
  {
    hubPath: "/recaps/list",
    prefixes: ["/recaps/list", "/recaps/missing", "/photos", "/photo-wall"],
  },
  {
    hubPath: "/people",
    prefixes: ["/people", "/talent", "/jobs", "/favorites"],
  },
  {
    hubPath: "/reports",
    prefixes: [
      "/reports",
      "/buyer-report",
      "/retailer-pos",
      "/shelf-voice",
      "/field-sampling-report",
      "/roi-pacing",
      "/demo-costs",
      "/pnl",
      "/campaign-cost",
      "/weekly-summaries",
    ],
  },
  {
    hubPath: "/payroll",
    prefixes: [
      "/payroll",
      "/timesheet",
      "/receipts",
      "/receipt-checks",
      "/payments",
    ],
  },
  {
    hubPath: "/billing",
    prefixes: ["/billing", "/plans-billing"],
  },
  {
    hubPath: "/settings",
    prefixes: [
      "/settings",
      "/customize-theme",
      "/legal-acceptances",
      "/sandbox",
      "/brand-kit",
      "/ai-connector",
      "/workspace",
      "/imports",
      "/finance-queue",
      "/setup-guide",
      "/help",
      "/help-knowledge",
      "/inventory",
      "/recaps/templates",
      "/products",
      "/clients",
      "/team",
      "/catalogs",
      "/billing",
      "/plans-billing",
      "/system-health",
      "/requests/bulk-upload",
      "/email-preferences",
    ],
  },
];
