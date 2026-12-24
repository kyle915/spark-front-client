import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import {
  jumpOriginCss,
  jumpOriginFromEvent,
  type JumpOrigin,
} from "@/motion/opsMotion";
import { fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";
import { JumpSearchQuery } from "@/api/queries/JumpSearchQuery";
import type { JumpSearchQuery as JumpSearchQueryType } from "@api/queries/__generated__/JumpSearchQuery.graphql";
import { MyPreferencesQuery } from "@/api/queries/MyPreferencesQuery";
import type { MyPreferencesQuery as MyPreferencesQueryType } from "@api/queries/__generated__/MyPreferencesQuery.graphql";
import { SavedReportViewsQuery } from "@/api/queries/SavedViewsWebhooksQueries";
import type { SavedViewsWebhooksQueriesSavedReportViewsQuery as SavedReportViewsQueryType } from "@api/queries/__generated__/SavedViewsWebhooksQueriesSavedReportViewsQuery.graphql";
import { SidebarWorkspaceCapabilitiesQuery } from "@/api/queries/SidebarWorkspaceCapabilitiesQuery";
import type { SidebarWorkspaceCapabilitiesQuery as SidebarWorkspaceCapabilitiesQueryType } from "@api/queries/__generated__/SidebarWorkspaceCapabilitiesQuery.graphql";
import { LeafTabs } from "@/motion/LeafTabs";
import {
  shouldShowMultiAgencySidebarLinks,
  type WorkspaceCapabilitySnapshot,
} from "./clientSidebarNav";
import {
  Activity,
  Aperture,
  ArrowLeftRight,
  Bookmark,
  Building2,
  ClipboardList,
  LayoutDashboard,
  Link2,
  ListChecks,
  Calendar,
  CalendarRange,
  MapPin,
  CheckCircle2,
  Globe,
  Hammer,
  HelpCircle,
  Users,
  UsersRound,
  FileText,
  BarChart3,
  Mail,
  Bell,
  Settings,
  Plus,
  QrCode,
  Star,
  CalendarClock,
  Clock,
  AlertCircle,
  Moon,
  Search,
  Sun,
  Store,
  MessageSquare,
  CalendarPlus,
  Download,
  BookOpen,
  Briefcase,
  CreditCard,
  DollarSign,
  Eye,
  Images,
  Layers,
  Loader2,
  Megaphone,
  MonitorPlay,
  Package,
  Palette,
  Plug,
  ShieldCheck,
  Tags,
  Ticket,
  TrendingUp,
  Truck,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import { showsMissingRecaps } from "@/field/missingRecaps";
import { fetchSwitchableTenants } from "@/hooks/useAdoptRecordTenant";
import useSparkRole from "@/hooks/useSparkRole";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import { dispatchTrackerExportCsv } from "@/requests/trackerExportSignal";
import type { SwitchableTenant } from "@/lib/tenantDeepLink";
import { storeHref } from "@/lib/storeProfile";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { useBuyerPackStore } from "@/store/buyerPackStore";
import {
  useReportingPeriodStore,
  type SharedReportingPeriod,
} from "@/store/reportingPeriodStore";
import { useTerritoryStore } from "@/store/territoryStore";
import { setAppearance, useAppearance } from "@/theme/appearance";
import { togglePresentMode } from "@/shared/presentMode";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { formatShortEntityCode } from "@/utils/shortEntityCode";
import { checkinUrl, sparkFormUrl } from "@/utils/publicHosts";
import {
  JUMP_GROUP_LABEL,
  JUMP_GROUP_ORDER,
  isNaturalLanguageQuestion,
  jumpGroupOf,
  loadJumpRecents,
  loadWorkspaceJumpRecents,
  rememberJumpRecent,
  rememberWorkspaceJumpRecent,
  scoreJumpEntry,
  type JumpGroupId,
  type JumpRecent,
} from "./jumpRecents";

// eslint-disable-next-line react-refresh/only-export-components
export { isNaturalLanguageQuestion };
import { tenantMatchesQuery } from "./tenantPickerPrefs";
import { useViewOnly, useViewOnlyPending } from "@/hooks/useViewOnly";
import { viewOnlyPageKind } from "./viewOnlyPages";
import { switchWorkspace } from "./workspaceSwitch";
import { AMBASSADOR_APP_TOOLS_ENABLED } from "@/shared/ambassadorAppTools";
import {
  parseBrandRouteSwitchCommands,
  resolveTenantPublicLinks,
} from "./commandPaletteActions";
import {
  resolveCommandCopyUrl,
  splitHighlightSegments,
} from "./commandHighlight";

/**
 * Spark v2 — Command Palette (⌘K).
 *
 * Batched single-query Jump search (`JumpSearchQuery`) + executable workspace
 * actions (zero-reload client switch, copy standing check-in link, copy public
 * request link, new request at store) + direct `/store/:storeKey` and
 * `/talent?ba=:uuid` routing.
 */

type CommandEntry = {
  id: string;
  label: string;
  clientLabel?: string;
  hint: string;
  clientHint?: string;
  to: string;
  clientTo?: string;
  adminOnly?: boolean;
  staffOnly?: boolean;
  multiAgencyOnly?: boolean;
  hideForAgency?: boolean;
  Icon: React.ComponentType<{
    size?: number;
    strokeWidth?: number;
    className?: string;
    style?: React.CSSProperties;
  }>;
  keywords?: string;
  state?: { clientName?: string; clientEmail?: string };
  actionBadge?: string;
  run?: () => void | Promise<void>;
};

type PaletteScope =
  | "all"
  | "pages"
  | "stores"
  | "recaps"
  | "requests"
  | "actions";

const PALETTE_SCOPES: readonly { id: PaletteScope; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pages", label: "Pages" },
  { id: "stores", label: "Stores" },
  { id: "recaps", label: "Recaps" },
  { id: "requests", label: "Requests" },
  { id: "actions", label: "Actions" },
];

function groupMatchesScope(
  groupId: JumpGroupId,
  scope: PaletteScope,
): boolean {
  if (scope === "all") return true;
  if (scope === "pages") return groupId === "pages" || groupId === "views";
  if (scope === "stores") return groupId === "stores";
  if (scope === "recaps") return groupId === "recaps";
  if (scope === "requests") return groupId === "requests" || groupId === "events";
  if (scope === "actions") return groupId === "actions";
  return false;
}

const AGENCY_ROLES = new Set([
  "provider_manager",
  "provider_rep",
  "field_contributor",
]);

/** Actions that book, approve, share or build something for the brand. */
const WRITE_ACTION_IDS =
  /^action-(approve-pending|build-buyer-pack|brand-kit-studio|book-repeat-demo|schedule-wave-query|copy-checkin-|copy-public-req|new-req-)/;

/** False for entries a view-only login could open but not use. */
function openToViewOnly(entry: CommandEntry): boolean {
  return !WRITE_ACTION_IDS.test(entry.id) && !viewOnlyPageKind(entry.to);
}

const ENTRIES: CommandEntry[] = [
  { id: "dashboard", label: "Dashboard", clientLabel: "Home", hint: "Ops pulse · pace · program KPIs", clientHint: "Program overview · KPIs · next actions", to: "/", clientTo: "/client-dashboard", Icon: LayoutDashboard, keywords: "home overview work insights kpis analytics" },
  { id: "recaps-missing", label: "Missing recaps", hint: "Events with no recap filed", to: "/recaps/missing", Icon: AlertCircle, keywords: "missing due file recaps due", adminOnly: true },
  { id: "today", label: "Today", hint: "On the ground", to: "/today", Icon: Sun, keywords: "today map live field" },
  { id: "clock", label: "Live Board", hint: "Who's working now", to: "/live-board", Icon: Clock, keywords: "clock timesheet live board", adminOnly: true },
  { id: "tracker", label: "Master Tracker", clientLabel: "My Requests", hint: "Active requests. All is one click", clientHint: "Your active & upcoming demo requests", to: "/requests/list", Icon: ListChecks, keywords: "events list table due active pending my requests" },
  { id: "calendar", label: "Calendar", hint: "Shifts board", to: "/calendar", Icon: Calendar, keywords: "schedule shifts" },
  { id: "map", label: "Account Map", hint: "Venues by status", to: "/account-map", Icon: MapPin, keywords: "map accounts retailers" },
  { id: "store-names", label: "Store names", hint: "Combine spellings of one store", to: "/catalogs/store-names", Icon: Store, keywords: "store names retailers duplicates spelling alias combine", adminOnly: true },
  { id: "approvals", label: "Approvals", hint: "Review pending requests", to: "/approvals", clientTo: "/my-approvals", Icon: CheckCircle2, keywords: "pending review approve" },
  { id: "jobs", label: "Jobs", hint: "Open + filling roles", to: "/jobs", Icon: Hammer, keywords: "ba shifts hire", adminOnly: true },
  { id: "talent", label: "Search Talent", hint: "BA roster", to: "/talent", Icon: Users, keywords: "ba ambassador roster", adminOnly: true },
  { id: "recaps", label: "Recaps", clientLabel: "My Recaps", hint: "Jump to a recap", to: "/recaps/list", Icon: FileText, keywords: "reports recap photos jump" },
  { id: "recaps-needs-review", label: "Needs review", hint: "Recaps awaiting approval", to: "/recaps/list?status=needs_review", Icon: FileText, keywords: "needs review recaps filter", adminOnly: true },
  { id: "recaps-this-week", label: "This week", hint: "Recaps from the last 7 days", to: "/recaps/list?range=week", Icon: Calendar, keywords: "this week recaps filter" },
  { id: "templates", label: "Recap Templates", hint: "Custom recap shapes", to: "/recaps/templates", Icon: Star, keywords: "templates", adminOnly: true },
  { id: "reports", label: "Reports", hint: "Analytics dashboards", to: "/reports", Icon: BarChart3, keywords: "analytics charts" },
  { id: "retailer-pos", label: "Retailer POS & ROI", hint: "Retailer POS sales lift, velocity & ROI", to: "/retailer-pos", Icon: TrendingUp, keywords: "retailer pos sales lift velocity roi spinned scans", hideForAgency: true },
  { id: "roi-pacing", label: "Budget Pacing & ROI", hint: "Spend pacing, budget utilization & ROI forecast", to: "/roi-pacing", Icon: BarChart3, keywords: "roi pacing budget spend forecast utilization burn", hideForAgency: true },
  { id: "campaign-cost", label: "Campaign Cost", hint: "Per-brand labor, spend & campaign margin", to: "/campaign-cost", Icon: DollarSign, keywords: "campaign cost margin spend labor economics", adminOnly: true },
  { id: "weekly-summaries", label: "Weekly Summaries", hint: "Client weekly digest & written narration", to: "/weekly-summaries", Icon: FileText, keywords: "weekly summaries digest narration client email report", adminOnly: true },
  { id: "portfolio", label: "Portfolio", hint: "Multi-brand portfolio rollup & comparison", to: "/portfolio", Icon: Layers, keywords: "portfolio multi-brand group compare rollup", adminOnly: true, multiAgencyOnly: true, hideForAgency: true },
  { id: "sku-scorecard", label: "SKU Scorecard", hint: "Flavor launch conversion & shopper feedback", to: "/reports/sku-scorecard", Icon: BarChart3, keywords: "sku scorecard flavor launch conversion taste" },
  { id: "brand-kit", label: "Brand Kit", hint: "Live SKUs, target MSRP, talking points & BA prep", to: "/brand-kit", Icon: BookOpen, keywords: "brand kit talking points msrp faqs prep pdf" },
  { id: "inbox", label: "Inbox & Activity", hint: "Needs you, recent activity & client feedback", to: "/inbox", Icon: Bell, keywords: "inbox activity alerts notifications feedback messages" },
  { id: "announcements", label: "Announcements", hint: "Broadcast workspace updates & notices", to: "/announcements", Icon: Megaphone, keywords: "announcements broadcast notices updates release", adminOnly: true },
  { id: "ai-connector", label: "AI Connector", hint: "Connect Claude, ChatGPT & Google Sheets data sync", to: "/ai-connector", Icon: Plug, keywords: "ai connector mcp claude chatgpt google sheets sync bi feeds" },
  { id: "setup-guide", label: "Setup Guide", hint: "Onboarding checklist & workspace setup", to: "/setup-guide", Icon: BookOpen, keywords: "setup guide onboarding checklist getting started help" },
  { id: "email-preferences", label: "Email Preferences", hint: "Digest cadence, recap alerts & notification emails", to: "/email-preferences", Icon: Mail, keywords: "email preferences notifications digest unsubscribe alerts" },
  { id: "settings", label: "Settings", hint: "Workspace + integrations", to: "/settings", Icon: Settings, keywords: "preferences workspace", adminOnly: true },
  { id: "customize-theme", label: "Brand Theme", hint: "Customize brand colors, logo & portal look", to: "/customize-theme", Icon: Palette, keywords: "customize theme brand colors styling logo portal", adminOnly: true },
  { id: "legal-acceptances", label: "Legal Acceptances", hint: "Audit trail of terms & privacy acceptances", to: "/legal-acceptances", Icon: ShieldCheck, keywords: "legal acceptances terms privacy compliance audit", adminOnly: true },
  { id: "cal-sync", label: "Calendar Sync", hint: "Google Calendar integration", to: "/settings/calendar", Icon: CalendarClock, keywords: "google sync", adminOnly: true },
  { id: "upcoming", label: "Upcoming", hint: "Next 7 days of events", to: "/upcoming", Icon: Calendar, keywords: "upcoming next week schedule events" },
  { id: "staffing", label: "Staffing Board", hint: "Who's on which shift this week", to: "/schedule", Icon: Users, keywords: "staffing board schedule assign shifts unstaffed", adminOnly: true },
  { id: "timesheet", label: "Timesheet", hint: "Approve hours · mark paid", to: "/timesheet", Icon: Clock, keywords: "timesheet payroll hours approve pay period", adminOnly: true },
  { id: "payroll", label: "Payroll · Hours", hint: "Wingspan pay cycles", to: "/payroll", Icon: Clock, keywords: "payroll wingspan pay cycles", adminOnly: true },
  { id: "receipts", label: "Receipts", hint: "Product spend + receipts", to: "/receipts", Icon: FileText, keywords: "receipts spend expenses reimbursements", adminOnly: true },
  { id: "receipt-checks", label: "Receipt Checks", hint: "Verify receipt OCR readings & anomalies", to: "/receipt-checks", Icon: ShieldCheck, keywords: "receipt checks ocr audit verify anomalies", adminOnly: true },
  { id: "walkups", label: "Walk-ups", hint: "Walk-up check-ins to confirm", to: "/walkups", Icon: CheckCircle2, keywords: "walk-ups walkups check-in links confirm", adminOnly: true },
  { id: "people", label: "People", hint: "Admins, clients, ambassadors", to: "/people", Icon: Users, keywords: "people team users invite", adminOnly: true },
  ...(AMBASSADOR_APP_TOOLS_ENABLED
    ? [
        { id: "chat", label: "Chat", hint: "Team chat", to: "/chat", Icon: Mail, keywords: "chat messages", adminOnly: true },
      ]
    : []),
  { id: "clients", label: "Clients", hint: "Brand workspaces", to: "/clients", Icon: Building2, keywords: "clients brands tenants workspaces", adminOnly: true },
  { id: "plans", label: "Plans", hint: "Program plans", to: "/plans", Icon: ListChecks, keywords: "plans programs" },
  { id: "plans-billing", label: "Plans & Billing", hint: "Workspace plan tiers & subscription billing", to: "/plans-billing", Icon: Briefcase, keywords: "plans billing subscription tier upgrade seats", adminOnly: true },
  { id: "help-knowledge", label: "AI Knowledge Base", hint: "Help articles, knowledge gaps & embeddings", to: "/help-knowledge", Icon: BookOpen, keywords: "ai knowledge base help articles gaps embeddings kb", adminOnly: true },
  { id: "inventory", label: "Inventory & Kits", hint: "Sample stock, demo kits & storage tracking", to: "/inventory", Icon: Package, keywords: "inventory kits sample stock storage fulfillment", staffOnly: true },
  { id: "sample-stock", label: "Sample Stock", hint: "Market sample cases on hand & weeks of supply", to: "/sample-stock", Icon: Package, keywords: "sample stock runway cases supply inventory markets", hideForAgency: true },
  { id: "people-compliance", label: "Compliance Queue", hint: "Ambassador credentials, IDs & expiring permits", to: "/people/compliance", Icon: ShieldCheck, keywords: "compliance credentials permits certifications expiring", staffOnly: true },
  { id: "people-pending", label: "Pending Ambassadors", hint: "Review and approve new BA applicants", to: "/people/pending", Icon: UserPlus, keywords: "pending ambassadors applicants onboarding approve ba", staffOnly: true },
  { id: "billing", label: "Billing & Invoices", hint: "Invoices, billing history & payment status", to: "/billing", Icon: DollarSign, keywords: "billing invoices statements payments ar", adminOnly: true, hideForAgency: true },
  { id: "payments", label: "Payments · Wingspan", hint: "Ambassador payouts & Wingspan disbursements", to: "/payments", Icon: CreditCard, keywords: "payments wingspan payouts disbursements ba pay", staffOnly: true },
  { id: "finance-queue", label: "Finance Queue", hint: "Exception queue for unmatched costs & proofs", to: "/finance-queue", Icon: ShieldCheck, keywords: "finance queue exceptions reconciliation costs audit", hideForAgency: true, multiAgencyOnly: true },
  { id: "demo-costs", label: "Demo Costs", hint: "Actual cost per activation & rate rollups", to: "/demo-costs", Icon: DollarSign, keywords: "demo costs economics spend rate card cost per sample", hideForAgency: true },
  { id: "pnl", label: "Event P&L", hint: "Labor & receipt margin breakdown per event", to: "/pnl", Icon: TrendingUp, keywords: "pnl profit loss margin labor economics cost", staffOnly: true },
  { id: "field-marketing", label: "Field Marketing", hint: "Field plan board, tactics & Ignite booking", to: "/field-marketing", Icon: Megaphone, keywords: "field marketing plans rmm guerilla seeding" },
  { id: "photos", label: "Photos", hint: "Field proof photo gallery across recaps", to: "/photos", Icon: Images, keywords: "photos gallery proof pictures images wall" },
  { id: "reports-rebates", label: "Rebates & Trial", hint: "Consumer receipt redemptions & QR signage", to: "/reports/rebates", Icon: Ticket, keywords: "rebates trial receipt redemptions qr coupon cash back", hideForAgency: true },
  { id: "shelf-voice", label: "Shelf & Voice", hint: "On-shelf OSA, MSRP drift & shopper feedback", to: "/shelf-voice", Icon: Store, keywords: "shelf voice osa oos msrp price tag drift shopper feedback" },
  { id: "buyer-report", label: "Buyer Report", hint: "Store performance, POS lift & buyer packs", to: "/buyer-report", Icon: BarChart3, keywords: "buyer report store performance qbr deck recommendations pos", hideForAgency: true },
  { id: "catalog-distributors", label: "Distributors", hint: "Distributor catalog & accounts", to: "/catalogs/distributors/list", Icon: Truck, keywords: "distributors catalog wholesale suppliers", adminOnly: true },
  { id: "catalog-event-types", label: "Event Types", hint: "Manage event type definitions", to: "/catalogs/event-types/list", Icon: CalendarRange, keywords: "event types catalog categories activations", adminOnly: true },
  { id: "catalog-locations", label: "Locations (Towns)", hint: "Manage markets, cities & towns", to: "/catalogs/locations/list", Icon: MapPin, keywords: "locations towns cities markets catalog", adminOnly: true },
  { id: "catalog-product-types", label: "Product Types", hint: "Manage product type classifications", to: "/catalogs/product-types/list", Icon: Tags, keywords: "product types catalog sku categories", adminOnly: true },
  { id: "catalog-request-types", label: "Request Types", hint: "Manage intake request type options", to: "/catalogs/request-types/list", Icon: ClipboardList, keywords: "request types catalog intake forms", adminOnly: true },
  { id: "catalog-retailers", label: "Retailers", hint: "Manage retailer chains & banners", to: "/catalogs/retailers/list", Icon: Store, keywords: "retailers chains banners accounts catalog", adminOnly: true },
  { id: "favorites", label: "Favorites", hint: "Shortlisted brand ambassadors", to: "/favorites", Icon: Star, keywords: "favorites starred shortlisted ambassadors ba", adminOnly: true },
  { id: "help", label: "Help", hint: "Guides, FAQs & support", to: "/help", Icon: HelpCircle, keywords: "help support faq docs guide troubleshooting" },
  { id: "imports", label: "Provider CSV Imports", hint: "Upload external agency CSV data", to: "/imports", Icon: Upload, keywords: "imports csv provider agency upload ingest", multiAgencyOnly: true },
  { id: "products", label: "Products", hint: "Brand SKU catalog & product list", to: "/products/products-list", Icon: Package, keywords: "products skus catalog items flavors", adminOnly: true },
  { id: "bulk-upload", label: "Bulk Upload", hint: "Import multiple demo requests via spreadsheet", to: "/requests/bulk-upload", Icon: Upload, keywords: "bulk upload import requests csv xlsx spreadsheet", adminOnly: true },
  { id: "system-health", label: "System Health", hint: "API, email delivery & AI telemetry status", to: "/system-health", Icon: Activity, keywords: "system health status monitoring email ai telemetry ops", adminOnly: true },
  { id: "team", label: "Team", hint: "Internal admins & staff accounts", to: "/team", Icon: UsersRound, keywords: "team staff admins members internal users", adminOnly: true },
  { id: "workspace", label: "Workspace & Agencies", hint: "Multi-agency partners & sharing settings", to: "/workspace", Icon: Building2, keywords: "workspace agencies partners multi-agency settings", multiAgencyOnly: true },
  { id: "create", label: "Create Request", hint: "Submit a new request for the current tenant", to: "/requests/create", Icon: Plus, keywords: "new request submit" },
];

const score = (
  entry: Pick<CommandEntry, "label" | "hint" | "keywords">,
  rawQuery: string,
): number => scoreJumpEntry(entry, rawQuery);

const SAVED_REPORT_SURFACE_META: Record<string, { path: string; label: string }> = {
  buyer_report: { path: "/buyer-report", label: "Buyer Report" },
  shelf_voice: { path: "/shelf-voice", label: "Shelf & Voice" },
  program_report: { path: "/reports", label: "Program Report" },
  retailer_pos: { path: "/retailer-pos", label: "Retailer POS" },
  sku_scorecard: { path: "/reports/sku-scorecard", label: "SKU Scorecard" },
  roi_pacing: { path: "/roi-pacing", label: "Budget Pacing & ROI" },
};

const REPORTING_WINDOW_OPTIONS: readonly {
  period: SharedReportingPeriod;
  label: string;
  shortLabel: string;
  keywords: string;
}[] = [
  {
    period: "30d",
    label: "Reporting window: Last 30 days (30d)",
    shortLabel: "Last 30 days (30d)",
    keywords: "reporting window period range last 30 days 30d month",
  },
  {
    period: "90d",
    label: "Reporting window: Last 90 days (90d)",
    shortLabel: "Last 90 days (90d)",
    keywords: "reporting window period range last 90 days 90d quarter qtd",
  },
  {
    period: "180d",
    label: "Reporting window: Last 180 days (180d)",
    shortLabel: "Last 180 days (180d)",
    keywords: "reporting window period range last 180 days 180d 6 months",
  },
  {
    period: "ytd",
    label: "Reporting window: Year to date (YTD)",
    shortLabel: "Year to date (YTD)",
    keywords: "reporting window period range year to date ytd annual",
  },
];

function buildSavedReportViewHref(surface: string, filtersJson: string): string {
  const basePath = SAVED_REPORT_SURFACE_META[surface]?.path ?? "/reports";
  try {
    const parsed = JSON.parse(filtersJson || "{}") as Record<string, unknown>;
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v !== "string") continue;
      const clean = v.trim();
      if (!clean || clean === "all") continue;
      params.set(k, clean);
    }
    const qs = params.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  } catch {
    return basePath;
  }
}

function buildTrackerSavedViewHref(snapshot: Record<string, unknown>): string {
  const params = new URLSearchParams();
  const status = typeof snapshot.activeStatus === "string" ? snapshot.activeStatus.trim() : "";
  const when = typeof snapshot.dateRange === "string" ? snapshot.dateRange.trim() : "";
  const market = typeof snapshot.marketFilter === "string" ? snapshot.marketFilter.trim() : "";
  const q = typeof snapshot.search === "string" ? snapshot.search.trim() : "";
  if (status && status !== "active") params.set("status", status);
  if (when && when !== "all") params.set("when", when);
  if (market && market !== "all") params.set("market", market);
  if (q) params.set("q", q);
  const qs = params.toString();
  return qs ? `/requests/list?${qs}` : "/requests/list";
}

function buildRecapSavedViewHref(view: Record<string, unknown>): string {
  const params = new URLSearchParams();
  const setIf = (key: string, val: unknown, skipDefault?: string) => {
    if (typeof val !== "string") return;
    const clean = val.trim();
    if (!clean || (skipDefault && clean === skipDefault)) return;
    params.set(key, clean);
  };
  setIf("status", view.statusFilter);
  setIf("q", view.search);
  setIf("retailer", view.retailerFilter, "all");
  setIf("state", view.stateFilter, "all");
  setIf("ba", view.baName);
  setIf("activation", view.activationFilter, "all");
  setIf("from", view.dateFrom);
  setIf("to", view.dateTo);
  const qs = params.toString();
  return qs ? `/recaps/list?${qs}` : "/recaps/list";
}

function readLocalSavedViewEntries(
  tenantId: string | null | undefined,
  isClient: boolean,
): CommandEntry[] {
  if (
    typeof localStorage === "undefined" ||
    typeof localStorage.getItem !== "function"
  ) {
    return [];
  }
  const out: CommandEntry[] = [];
  const seen = new Set<string>();
  const tenantKey = tenantId ? String(tenantId) : "none";

  // 1. Recaps saved views persisted in localStorage (`spark.recapFilterViews.<tenantId>`)
  try {
    const rawRecaps = localStorage.getItem(`spark.recapFilterViews.${tenantKey}`);
    if (rawRecaps) {
      const parsed = JSON.parse(rawRecaps) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (!item || typeof item !== "object") continue;
          const row = item as Record<string, unknown>;
          const name = typeof row.name === "string" ? row.name.trim() : "";
          if (!name) continue;
          const id = `view-recaps-${name.toLowerCase()}`;
          if (seen.has(id)) continue;
          seen.add(id);
          const to = buildRecapSavedViewHref(row);
          out.push({
            id,
            label: name,
            hint: "Saved view · Recaps",
            to,
            Icon: Bookmark,
            keywords: `saved view recaps filter ${name}`,
            actionBadge: "↵ Open",
          });
        }
      }
    }
  } catch {
    /* ignore malformed storage */
  }

  // 2. LocalStorage tracker views fallback (if cached locally)
  for (const key of [
    `spark.trackerViews.${tenantKey}`,
    "spark.trackerViews",
    "trackerViews",
  ]) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) continue;
      for (const item of parsed) {
        if (!item || typeof item !== "object") continue;
        const row = item as Record<string, unknown>;
        const name = typeof row.name === "string" ? row.name.trim() : "";
        if (!name) continue;
        const id = `view-tracker-${name.toLowerCase()}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const snap =
          row.v && typeof row.v === "object"
            ? (row.v as Record<string, unknown>)
            : row;
        out.push({
          id,
          label: name,
          hint: isClient
            ? "Saved view · My Requests"
            : "Saved view · Master Tracker",
          to: buildTrackerSavedViewHref(snap),
          Icon: Bookmark,
          keywords: `saved view tracker filter requests ${name}`,
          actionBadge: "↵ Open",
        });
      }
    } catch {
      /* ignore malformed storage */
    }
  }

  return out;
}

const SAVED_VIEWS_CACHE_TTL_MS = 60_000;
const remoteSavedViewsCache = new Map<
  string,
  { fetchedAt: number; entries: CommandEntry[] }
>();

const formatShortDate = (raw: string | null | undefined): string => {
  if (!raw) return "";
  const parsed = new Date(raw.length === 10 ? `${raw}T00:00:00` : raw);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
};

async function copyLinkToClipboard(url: string, successMessage: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url);
    useAlertStore.getState().showAlert(successMessage, "success");
  } catch {
    useAlertStore.getState().showAlert(url, "info");
  }
}

type MatchedClientTenant = {
  id: string;
  uuid: string;
  name: string;
  slug: string | null;
  checkinCode: string | null;
};

type SearchBuckets = {
  recaps: CommandEntry[];
  events: CommandEntry[];
  stores: CommandEntry[];
  storeRequestActions: CommandEntry[];
  requests: CommandEntry[];
  clients: CommandEntry[];
  clientTenants: MatchedClientTenant[];
  people: CommandEntry[];
};

const EMPTY_BUCKETS: SearchBuckets = {
  recaps: [],
  events: [],
  stores: [],
  storeRequestActions: [],
  requests: [],
  clients: [],
  clientTenants: [],
  people: [],
};

export interface CommandPaletteProps {
  initialOpen?: boolean;
  initialOrigin?: JumpOrigin | null;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  initialOpen = false,
  initialOrigin = null,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const sparkRole = useSparkRole();
  const { isClient } = sparkRole;
  const canToggleRole = Boolean(sparkRole.canToggleRole);
  const setRole =
    typeof sparkRole.setRole === "function" ? sparkRole.setRole : null;
  const { user, token, tenantId, tenantUuid, tenantSlug, tenantMeta, workspaceRole } =
    useAuthStore();
  const isAgencyUser =
    isClient &&
    Boolean(workspaceRole && AGENCY_ROLES.has(workspaceRole.toLowerCase()));
  const [capabilities, setCapabilities] = useState<Pick<
    WorkspaceCapabilitySnapshot,
    "contexts" | "workspaceOverview"
  > | null>(null);
  const missingRecapsOn = showsMissingRecaps(
    tenantSlug,
    tenantMeta?.requestUrlName,
  );
  const viewOnly = useViewOnly();
  const viewOnlyPending = useViewOnlyPending();
  const [open, setOpen] = useState(initialOpen);

  useEffect(() => {
    // A view-only login has no agency links, and the server turns its question down.
    if (!open || !isClient || !token || viewOnly || viewOnlyPending) {
      if (!isClient || viewOnly) setCapabilities(null);
      return;
    }
    let cancelled = false;
    fetchQuery<SidebarWorkspaceCapabilitiesQueryType>(
      environment,
      SidebarWorkspaceCapabilitiesQuery,
      {},
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .then((res) => {
        if (cancelled || !res) return;
        setCapabilities({
          contexts: res.myWorkspaceContexts ?? undefined,
          workspaceOverview: res.workspaceOverview ?? null,
        });
      })
      .catch(() => {
        /* keep conservative single-agency defaults when offline/unmocked */
      });
    return () => {
      cancelled = true;
    };
  }, [open, isClient, token, tenantId, tenantUuid, viewOnly, viewOnlyPending]);

  const showMultiAgencyLinks = shouldShowMultiAgencySidebarLinks({
    isClient,
    workspaceRole,
    contexts: capabilities?.contexts,
    workspaceOverview: capabilities?.workspaceOverview,
  });
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<PaletteScope>("all");
  const [active, setActive] = useState(0);
  const [origin, setOrigin] = useState<JumpOrigin | null>(initialOrigin);
  const [ghostQuery, setGhostQuery] = useState("");
  const prevQuery = useRef("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const keyboardNavRef = useRef(false);
  const appearance = useAppearance();
  const activePeriod = useReportingPeriodStore((s) => s.period);
  const setReportingPeriod = useReportingPeriodStore((s) => s.setPeriod);
  const territory = useTerritoryStore((s) => s.territory);
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const hasPinnedTerritory =
    territory.states.length > 0 || territory.chains.length > 0;

  useEscapeClose(open, () => setOpen(false), { priority: LAYER_PRIORITY.TOP });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOrigin(jumpOriginFromEvent(e));
        setOpen((v) => !v);
      }
    };
    const onOpen = (e: Event) => {
      setOrigin(jumpOriginFromEvent(e));
      setOpen(true);
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("spark:open-jump", onOpen);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("spark:open-jump", onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setScope("all");
      setActive(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      setScope("all");
    }
  }, [open]);

  const [recents, setRecents] = useState<JumpRecent[]>([]);
  useEffect(() => {
    if (open) {
      setRecents(
        tenantId ? loadWorkspaceJumpRecents(String(tenantId)) : loadJumpRecents(),
      );
    }
  }, [open, tenantId]);

  // Switchable tenants (served from Relay store when TenantPicker already loaded).
  const [tenants, setTenants] = useState<SwitchableTenant[]>([]);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    fetchSwitchableTenants(environment, user?.uuid)
      .then((list) => {
        if (!cancelled) setTenants(list);
      })
      .catch(() => {
        if (!cancelled) setTenants([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, user?.uuid]);

  // Saved Views (localStorage recaps/tracker views + cached Relay preferences & savedReportViews).
  // Never blocks palette open and degrades silently when offline/unmocked.
  const [savedViewEntries, setSavedViewEntries] = useState<CommandEntry[]>(() =>
    open ? readLocalSavedViewEntries(tenantId, isClient) : [],
  );
  useEffect(() => {
    if (!tenantId || !user?.uuid) {
      remoteSavedViewsCache.clear();
    }
  }, [tenantId, user?.uuid]);
  useEffect(() => {
    if (!open) return;
    const localEntries = readLocalSavedViewEntries(tenantId, isClient);
    const cacheKey = `${tenantId ? String(tenantId) : "none"}:${user?.uuid ?? "anon"}:${isClient ? "client" : "admin"}`;
    const cached = remoteSavedViewsCache.get(cacheKey);
    const mergeUnique = (
      primary: CommandEntry[],
      secondary: CommandEntry[],
    ): CommandEntry[] => {
      const seen = new Set(primary.map((e) => e.id));
      const merged = [...primary];
      for (const item of secondary) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
        }
      }
      return merged;
    };

    if (cached && Date.now() - cached.fetchedAt < SAVED_VIEWS_CACHE_TTL_MS) {
      setSavedViewEntries(mergeUnique(localEntries, cached.entries));
      return;
    }

    setSavedViewEntries(localEntries);
    if (viewOnlyPending) return;
    let cancelled = false;

    const loadRemote = async () => {
      const remote: CommandEntry[] = [];
      const [prefsRes, reportViewsRes] = await Promise.all([
        fetchQuery<MyPreferencesQueryType>(
          environment,
          MyPreferencesQuery,
          {},
          { fetchPolicy: "store-or-network" },
        )
          .toPromise()
          .catch(() => null),
        // The server turns this question down for a view-only login too.
        tenantId && !viewOnly
          ? fetchQuery<SavedReportViewsQueryType>(
              environment,
              SavedReportViewsQuery,
              { surface: null, tenantId },
              { fetchPolicy: "store-or-network" },
            )
              .toPromise()
              .catch(() => null)
          : Promise.resolve(null),
      ]);

      if (cancelled) return;

      const rawPrefs = (prefsRes?.myPreferences?.prefs ?? {}) as {
        trackerViews?: Array<{ name?: string; v?: Record<string, unknown> }>;
      };
      if (Array.isArray(rawPrefs.trackerViews)) {
        for (const item of rawPrefs.trackerViews) {
          const name = typeof item?.name === "string" ? item.name.trim() : "";
          if (!name) continue;
          const snap =
            item.v && typeof item.v === "object"
              ? item.v
              : ({} as Record<string, unknown>);
          remote.push({
            id: `view-tracker-${name.toLowerCase()}`,
            label: name,
            hint: isClient
              ? "Saved view · My Requests"
              : "Saved view · Master Tracker",
            to: buildTrackerSavedViewHref(snap),
            Icon: Bookmark,
            keywords: `saved view tracker requests filter ${name}`,
            actionBadge: "↵ Open",
          });
        }
      }

      const reportViews = reportViewsRes?.savedReportViews ?? [];
      for (const v of reportViews) {
        const name = (v.name ?? "").trim();
        if (!name) continue;
        const surfaceLabel =
          SAVED_REPORT_SURFACE_META[v.surface]?.label ?? "Reports";
        const detail =
          (v.filterSummary ?? "").trim() ||
          (v.scheduleEnabled && v.scheduleDayLabel
            ? `Scheduled ${v.scheduleDayLabel}`
            : "Saved report view");
        remote.push({
          id: `view-report-${v.uuid}`,
          label: name,
          hint: `${surfaceLabel} · ${detail}`,
          to: buildSavedReportViewHref(v.surface, v.filtersJson),
          Icon: Bookmark,
          keywords: `saved view report ${surfaceLabel} ${v.filterSummary ?? ""} ${name}`,
          actionBadge: "↵ Open",
        });
      }

      remoteSavedViewsCache.set(cacheKey, {
        fetchedAt: Date.now(),
        entries: remote,
      });
      setSavedViewEntries(mergeUnique(localEntries, remote));
    };

    void loadRemote();
    return () => {
      cancelled = true;
    };
  }, [open, tenantId, user?.uuid, isClient, viewOnly, viewOnlyPending]);

  // Single composite GraphQL search replacing 6 parallel queries per keystroke.
  const [searchBuckets, setSearchBuckets] = useState<SearchBuckets>(EMPTY_BUCKETS);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setSearching(false);
      setSearchBuckets(EMPTY_BUCKETS);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      fetchQuery<JumpSearchQueryType>(environment, JumpSearchQuery, {
        q,
        tenantId: tenantId || null,
        first: 6,
      })
        .toPromise()
        .then((data) => {
          if (cancelled) return;
          setSearching(false);
          const payload = data?.jumpSearch;
          if (!payload) {
            setSearchBuckets(EMPTY_BUCKETS);
            return;
          }

          const recaps: CommandEntry[] = payload.recaps.map((r) => ({
            id: r.kind === "custom" ? `crecap-${r.uuid}` : `recap-${r.uuid}`,
            label: r.name || "Recap",
            hint: [
              "Recap",
              formatShortEntityCode("R", r.uuid),
              r.approved ? "Approved" : "Draft",
              formatShortDate(r.eventDate),
            ]
              .filter(Boolean)
              .join(" · "),
            to:
              r.kind === "custom"
                ? `/recap/view-custom/${r.uuid}`
                : `/recap/view/${r.uuid}`,
            Icon: CheckCircle2,
          }));

          const events: CommandEntry[] = payload.events.map((ev) => ({
            id: `event-${ev.uuid}`,
            label: ev.name || "Event",
            hint: [
              "Event",
              (ev.address || ev.retailerName || "").trim(),
              formatShortDate(ev.date),
            ]
              .filter(Boolean)
              .join(" · "),
            to: `/event/view/${ev.uuid}`,
            Icon: Calendar,
          }));

          const stores: CommandEntry[] = payload.stores.map((s) => {
            const directHref = storeHref(s.storeKey);
            const fallbackParams = new URLSearchParams({ q: s.name || "" });
            const where =
              s.address || [s.city, s.state].filter(Boolean).join(", ");
            return {
              id: `store-${s.key}`,
              label: s.name || "Store",
              hint: [directHref ? "Store profile" : "Store", where]
                .filter(Boolean)
                .join(" · "),
              to: directHref ?? `/account-map?${fallbackParams.toString()}`,
              Icon: Store,
            };
          });

          const storeRequestActions: CommandEntry[] = payload.stores
            .slice(0, 3)
            .map((s) => {
              const reqParams = new URLSearchParams({ venue: s.name });
              if (s.address) reqParams.set("address", s.address);
              const where =
                s.address || [s.city, s.state].filter(Boolean).join(", ");
              return {
                id: `action-new-req-${s.key}`,
                label: `New request at ${s.name}`,
                hint: ["Action · Prefill request", where]
                  .filter(Boolean)
                  .join(" · "),
                to: `/requests/create?${reqParams.toString()}`,
                Icon: Plus,
                actionBadge: "↵ Create",
              };
            });

          const requests: CommandEntry[] = payload.requests.map((req) => ({
            id: `req-${req.uuid}`,
            label: req.name || "Request",
            hint: ["Request", req.retailerName, formatShortDate(req.date)]
              .filter(Boolean)
              .join(" · "),
            to: `/request/view/${req.uuid}`,
            Icon: FileText,
          }));

          const clients: CommandEntry[] = isClient
            ? []
            : payload.clients.map((c) => ({
                id: `client-${c.uuid}`,
                label: c.name || "Client",
                hint: ["Client", c.tenantName, c.email]
                  .filter(Boolean)
                  .join(" · "),
                to: c.tenantId ? `/clients/${c.tenantId}` : "/clients",
                state: {
                  clientName: c.name ?? "",
                  clientEmail: c.email ?? "",
                },
                Icon: Building2,
              }));

          const seenClientTenants = new Set<string>();
          const clientTenants: MatchedClientTenant[] = [];
          if (!isClient) {
            for (const c of payload.clients) {
              const tId = (c.tenantId ?? "").trim();
              const tUuid = (c.tenantUuid ?? "").trim();
              const tName = (c.tenantName ?? "").trim();
              if (!tId || !tUuid || !tName || seenClientTenants.has(tUuid)) {
                continue;
              }
              seenClientTenants.add(tUuid);
              clientTenants.push({
                id: tId,
                uuid: tUuid,
                name: tName,
                slug: (c.slug ?? "").trim() || null,
                checkinCode: (c.checkinCode ?? "").trim() || null,
              });
            }
          }

          const people: CommandEntry[] = isClient
            ? []
            : payload.ambassadors.map((ba) => ({
                id: `ba-${ba.uuid}`,
                label: ba.name || ba.email || "Ambassador",
                hint: ["Ambassador", ba.email].filter(Boolean).join(" · "),
                to: `/talent?ba=${encodeURIComponent(ba.uuid)}`,
                Icon: Users,
              }));

          setSearchBuckets({
            recaps,
            events,
            stores,
            storeRequestActions,
            requests,
            clients,
            clientTenants,
            people,
          });
        })
        .catch(() => {
          if (!cancelled) {
            setSearching(false);
            setSearchBuckets(EMPTY_BUCKETS);
          }
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, tenantId, isClient]);

  const activeTenantNode = useMemo(
    () => tenants.find((t) => t.uuid === tenantUuid) ?? null,
    [tenants, tenantUuid],
  );
  const { checkinCode: activeCheckinCode, requestSlug: activeRequestSlug } =
    useMemo(
      () => resolveTenantPublicLinks(tenantMeta, activeTenantNode),
      [tenantMeta, activeTenantNode],
    );

  const {
    actionEntries,
    askSparkEntry,
    canAskSpark,
    bestActionScore,
  } = useMemo(() => {
    const q = query.toLowerCase().trim();
    const out: CommandEntry[] = [];
    let bestScore = 0;
    const recordScore = (s: number) => {
      if (s > bestScore) bestScore = s;
    };

    const pushScored = (entry: CommandEntry, showWhenEmpty: boolean) => {
      if (!q) {
        if (showWhenEmpty) out.push(entry);
        return;
      }
      const s = score(entry, q);
      if (s > 0) {
        recordScore(s);
        out.push(entry);
      }
    };

    const approvePendingEntry: CommandEntry = {
      id: "action-approve-pending",
      label: "Approve pending requests",
      hint: isClient
        ? "Action · Open My Approvals queue"
        : "Action · Open Approvals queue",
      to: "",
      Icon: CheckCircle2,
      keywords: "approve pending requests review approvals queue",
      actionBadge: "↵ Open",
      run: () => navigate(isClient ? "/my-approvals" : "/approvals"),
    };
    pushScored(approvePendingEntry, true);

    // Quick triage deep-links
    if (isClient) {
      pushScored(
        {
          id: "action-triage-my-approvals",
          label: "My Approvals",
          hint: "Triage · Review requests & recaps awaiting your call",
          to: "/my-approvals",
          Icon: CheckCircle2,
          keywords: "my approvals pending review triage queue",
          actionBadge: "↵ Open",
        },
        true,
      );
      pushScored(
        {
          id: "action-triage-upcoming-schedule",
          label: "Upcoming schedule",
          hint: "Triage · Next scheduled demos & field activations",
          to: "/upcoming",
          Icon: Calendar,
          keywords: "upcoming schedule demos calendar triage next week",
          actionBadge: "↵ Open",
        },
        true,
      );
    } else {
      pushScored(
        {
          id: "action-triage-pending-approvals",
          label: "Pending approvals",
          hint: "Triage · Review pending requests awaiting approval",
          to: "/approvals",
          Icon: CheckCircle2,
          keywords: "pending approvals queue triage review",
          actionBadge: "↵ Open",
        },
        true,
      );
      if (missingRecapsOn) {
        pushScored(
          {
            id: "action-triage-missing-recaps",
            label: "Missing recaps",
            hint: "Triage · Completed events with no recap filed",
            to: "/recaps/missing",
            Icon: AlertCircle,
            keywords: "missing recaps due overdue triage",
            actionBadge: "↵ Open",
          },
          true,
        );
      }
      pushScored(
        {
          id: "action-triage-live-shift-board",
          label: "Live shift board",
          hint: "Triage · Ambassadors checked in right now",
          to: "/live-board",
          Icon: Clock,
          keywords: "live shift board clock working active shifts triage",
          actionBadge: "↵ Open",
        },
        true,
      );
    }

    const trackerPendingEntry: CommandEntry = {
      id: "action-tracker-pending",
      label: isClient
        ? "View pending in My Requests"
        : "View pending in Master Tracker",
      hint: isClient
        ? "Action · Filter My Requests to pending requests"
        : "Action · Filter Master Tracker to pending requests",
      to: "",
      Icon: ListChecks,
      keywords: "pending requests tracker filter status my requests",
      actionBadge: "↵ Run",
      run: () => navigate("/requests/list?status=pending"),
    };
    if (q.length >= 2) {
      pushScored(trackerPendingEntry, false);
    }

    const isOnTrackerList =
      location.pathname.replace(/\/+$/, "") === "/requests/list";
    const exportCsvEntry: CommandEntry = {
      id: "action-export-tracker-csv",
      label: isClient ? "Export requests CSV" : "Export tracker CSV",
      hint: isOnTrackerList
        ? isClient
          ? "Action · Download visible My Requests rows as CSV"
          : "Action · Download visible Master Tracker rows as CSV"
        : isClient
          ? "Action · Open My Requests and download CSV"
          : "Action · Open Master Tracker and download CSV",
      to: "",
      Icon: Download,
      keywords: "export tracker csv download spreadsheet requests",
      actionBadge: "↵ Run",
      run: () => {
        if (isOnTrackerList) {
          dispatchTrackerExportCsv();
        } else {
          navigate("/requests/list?export=csv");
        }
      },
    };
    pushScored(exportCsvEntry, true);

    const buyerPackEntry: CommandEntry = {
      id: "action-build-buyer-pack",
      label: "Build buyer pack",
      hint: "Action · Make a results page to send a retail buyer",
      to: "",
      Icon: Briefcase,
      keywords: "buyer proof pack deck pdf pptx powerpoint qbr presentation slides retailer pitch readout",
      actionBadge: "↵ Create",
      run: () => {
        if (!tenantId) {
          useAlertStore
            .getState()
            .showAlert("Select a brand workspace first to build a buyer pack.", "info");
          return;
        }
        useBuyerPackStore.getState().openBuyerPack({
          tenantId,
          brandName:
            tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) || undefined,
        });
      },
    };
    pushScored(buyerPackEntry, true);

    const isOnReports = location.pathname.replace(/\/+$/, "") === "/reports";
    const exportReportCsvEntry: CommandEntry = {
      id: "action-export-program-report-csv",
      label: "Export 30-day Program Report CSV",
      hint: isOnReports
        ? "Action · Download current Program Report CSV"
        : "Action · Open 30-day Program Report and export CSV",
      to: "",
      Icon: Download,
      keywords: "export program report csv 30 day download analytics spreadsheet",
      actionBadge: "↵ Run",
      run: () => {
        if (isOnReports) {
          window.dispatchEvent(new CustomEvent("spark:reports-export-csv"));
        } else {
          navigate("/reports?range=30&export=csv");
        }
      },
    };
    if (q.length >= 2) {
      pushScored(exportReportCsvEntry, false);
    }

    // Instant utility actions: theme toggle, Present Mode, What's new, reporting window, territory reset
    const toggleThemeEntry: CommandEntry = {
      id: "action-toggle-theme",
      label: "Toggle Light / Dark theme",
      hint:
        appearance === "light"
          ? "Utility · Switch Spark interface to Dark mode"
          : "Utility · Switch Spark interface to Light mode",
      to: "",
      Icon: appearance === "light" ? Moon : Sun,
      keywords:
        "toggle switch light dark mode theme appearance day night bright obsidian",
      actionBadge: "↵ Toggle",
      run: () => {
        const nextAppearance = appearance === "light" ? "dark" : "light";
        setAppearance(nextAppearance);
        useAlertStore
          .getState()
          .showAlert(
            nextAppearance === "light"
              ? "Switched to Light mode."
              : "Switched to Dark mode.",
            "info",
          );
      },
    };
    const togglePresentEntry: CommandEntry = {
      id: "action-toggle-present-mode",
      label: "Toggle Present Mode",
      hint: isClient
        ? "Utility · Full-bleed executive & QBR presentation view (⌘⇧P)"
        : "Utility · Full-bleed boardroom & QBR presentation view (⌘⇧P)",
      to: "",
      Icon: MonitorPlay,
      keywords:
        "toggle present mode presentation qbr boardroom fullscreen executive deck",
      actionBadge: "⌘⇧P",
      run: () => {
        const nextPresent = togglePresentMode();
        useAlertStore
          .getState()
          .showAlert(
            nextPresent
              ? "Entered Present Mode (Esc to exit)."
              : "Exited Present Mode.",
            "info",
          );
      },
    };
    const whatsNewEntry: CommandEntry = {
      id: "action-whats-new",
      label: "What's new in Spark",
      hint: isClient
        ? "Utility · Recent product updates for your brand portal"
        : "Utility · Recent Spark platform & ops release notes",
      to: "",
      Icon: Megaphone,
      keywords: "whats new what's new release notes changelog updates features",
      actionBadge: "↵ Open",
      run: () => {
        window.dispatchEvent(
          new CustomEvent("spark:open-info-panel", { detail: "whatsNew" }),
        );
      },
    };
    pushScored(toggleThemeEntry, true);
    pushScored(togglePresentEntry, true);
    pushScored(whatsNewEntry, true);

    for (const opt of REPORTING_WINDOW_OPTIONS) {
      const isCurrent = activePeriod === opt.period;
      pushScored(
        {
          id: `action-reporting-window-${opt.period}`,
          label: opt.label,
          hint: isCurrent
            ? "Workspace · Currently active reporting window"
            : "Workspace · Apply reporting window across dashboards & reports",
          to: "",
          Icon: CalendarRange,
          keywords: opt.keywords,
          actionBadge: "↵ Run",
          run: () => {
            setReportingPeriod(opt.period);
            useAlertStore
              .getState()
              .showAlert(`Reporting window set to ${opt.shortLabel}.`, "info");
          },
        },
        q.length >= 2,
      );
    }

    if (hasPinnedTerritory && territory.mode === "territory") {
      pushScored(
        {
          id: "action-reset-territory-national",
          label: "Reset Territory to All National",
          hint: "Workspace · Switch pinned territory scope back to All National",
          to: "",
          Icon: Globe,
          keywords: "reset territory all national clear scope states chains",
          actionBadge: "↵ Run",
          run: () => {
            setTerritoryMode("national");
            useAlertStore
              .getState()
              .showAlert("Territory reset to All National.", "info");
          },
        },
        true,
      );
    }

    const powerActions: CommandEntry[] = [
      {
        id: "action-brand-kit-studio",
        label: "Brand Kit Visual Studio & Asset Pack",
        hint: "Action · Generate SKU cutouts, table setups, pitch covers & ZIP pack",
        to: "",
        Icon: Aperture,
        keywords: "studio packshots cutouts zip pitch cover table setup brand kit visual assets",
        actionBadge: "↵ Open",
        run: () => navigate("/brand-kit"),
      },
      {
        id: "action-book-repeat-demo",
        label: "Book Store Tasting / Repeat Demo",
        hint: "Action · Start a new store activation or repeat demo request",
        to: "",
        Icon: CalendarPlus,
        keywords: "book demo repeat tasting request store activation schedule visit",
        actionBadge: "↵ Create",
        run: () => navigate("/requests/create"),
      },
      {
        id: "action-approved-recaps-csv",
        label: "Approved Recaps & Export CSV",
        hint: "Action · Browse approved field recaps, photos & CSV export",
        to: "",
        Icon: FileText,
        keywords: "approved recaps export csv photos proof field reports",
        actionBadge: "↵ Open",
        run: () => navigate("/recaps/list?status=approved"),
      },
      {
        id: "action-consumer-rebates-qr",
        label: "Consumer Rebates & Table-Tent QR Sign",
        hint: isClient
          ? "Action · View verified trial redemptions & download 4×6 table-tent QR"
          : "Action · Review consumer receipt claims & download 4×6 table-tent QR",
        to: "",
        Icon: QrCode,
        keywords: "rebates receipts qr table tent sign coupon trial cash back",
        actionBadge: "↵ Open",
        run: () => navigate(isClient ? "/reports/rebates" : "/receipts"),
      },
    ];
    for (const entry of powerActions) {
      if (q.length >= 2) {
        pushScored(entry, false);
      }
    }

    if (canToggleRole && setRole) {
      const nextRole = isClient ? "admin" : "client";
      const toggleRoleEntry: CommandEntry = {
        id: "action-toggle-role-view",
        label: isClient ? "Switch to Admin View" : "Switch to Client View",
        hint: isClient
          ? "Action · Return to Ignite operations view"
          : "Action · Preview this workspace as a brand client",
        to: "",
        Icon: Eye,
        keywords: "switch client admin view preview role toggle perspective",
        actionBadge: "↵ Run",
        run: () => {
          setRole(nextRole);
          useAlertStore
            .getState()
            .showAlert(
              nextRole === "client"
                ? "Switched to Client View."
                : "Switched to Admin View.",
              "info",
            );
        },
      };
      if (q.length >= 2) {
        pushScored(toggleRoleEntry, false);
      }
    }

    const recapCodeMatch = query.trim().match(/^r-?(?=\w*\d)([a-z0-9]{2,})$/i);
    if (recapCodeMatch) {
      const rawCode = recapCodeMatch[1];
      const normalizedCode = formatShortEntityCode("R", rawCode, rawCode.length);
      recordScore(95);
      out.push({
        id: `action-jump-recap-code-${rawCode.toLowerCase()}`,
        label: `Open recap ${normalizedCode}`,
        hint: "Action · Filter Recaps list directly to this recap code",
        to: "",
        Icon: FileText,
        keywords: `recap ${normalizedCode}`,
        actionBadge: "↵ Open",
        run: () =>
          navigate(`/recaps/list?search=${encodeURIComponent(normalizedCode)}`),
      });
    }

    if (activeCheckinCode) {
      const url = checkinUrl(activeCheckinCode);
      const entry: CommandEntry = {
        id: "action-copy-checkin-link",
        label: "Copy standing check-in link",
        hint: `Action · ${url}`,
        to: "",
        Icon: QrCode,
        keywords: "copy standing check-in checkin link walkup qr ba",
        actionBadge: "↵ Run",
        run: () => copyLinkToClipboard(url, "Copied standing check-in link."),
      };
      pushScored(entry, true);
    } else if (q.length >= 2 && /(copy|check-?in|walkup|qr)/i.test(q)) {
      recordScore(76);
      out.push({
        id: "action-copy-checkin-link-unavailable",
        label: "Copy standing check-in link (unavailable)",
        hint: "Action · No standing check-in code configured for this brand",
        to: "",
        Icon: QrCode,
        actionBadge: "Info",
        run: () =>
          useAlertStore
            .getState()
            .showAlert(
              "No standing check-in code is configured for this brand.",
              "info",
            ),
      });
    }

    if (activeRequestSlug) {
      const url = sparkFormUrl(activeRequestSlug);
      const entry: CommandEntry = {
        id: "action-copy-public-request-link",
        label: "Copy public request link",
        hint: `Action · ${url}`,
        to: "",
        Icon: Link2,
        keywords: "copy public request link spark-form external form url",
        actionBadge: "↵ Run",
        run: () => copyLinkToClipboard(url, "Copied public request link."),
      };
      pushScored(entry, true);
    } else if (
      q.length >= 2 &&
      /(copy|public\s*request|spark-form|intake)/i.test(q)
    ) {
      recordScore(76);
      out.push({
        id: "action-copy-public-request-link-unavailable",
        label: "Copy public request link (unavailable)",
        hint: "Action · No public request link configured for this brand",
        to: "",
        Icon: Link2,
        actionBadge: "Info",
        run: () =>
          useAlertStore
            .getState()
            .showAlert(
              "No public request link is configured for this brand.",
              "info",
            ),
      });
    }

    const switchablePool: SwitchableTenant[] = [...tenants];
    const knownPoolUuids = new Set(switchablePool.map((t) => t.uuid));
    for (const ct of searchBuckets.clientTenants) {
      if (!knownPoolUuids.has(ct.uuid)) {
        knownPoolUuids.add(ct.uuid);
        switchablePool.push({
          id: ct.id,
          uuid: ct.uuid,
          name: ct.name,
          tenantSlug: ct.slug,
          requestUrlName: ct.slug,
          checkinCode: ct.checkinCode,
        });
      }
    }

    const brandRouteMatches = parseBrandRouteSwitchCommands(
      query,
      switchablePool,
      {
        currentTenantUuid: tenantUuid,
        isClient,
      },
    );
    for (const match of brandRouteMatches) {
      recordScore(92);
      out.push({
        id: match.id,
        label: match.label,
        hint: match.hint,
        to: "",
        Icon: ArrowLeftRight,
        keywords: `switch brand ${match.tenant.name ?? ""} ${match.route.label}`,
        actionBadge: "↵ Run",
        run: () => {
          switchWorkspace(match.tenant, {
            pathname: location.pathname,
            search: location.search,
            hash: location.hash,
            isClient,
            targetPath: match.targetPath,
            navigate,
          });
        },
      });
    }

    if (
      q.length >= 2 &&
      (tenants.length > 1 || searchBuckets.clientTenants.length > 0)
    ) {
      const strippedSwitchQuery = q
        .replace(/^(switch(?:\s+client|\s+to)?|client:?|workspace:?)\s*/i, "")
        .trim();
      const matchedTenants = tenants
        .filter((t) => t.uuid !== tenantUuid && Boolean(t.name))
        .filter((t) => {
          if (strippedSwitchQuery && tenantMatchesQuery(t, strippedSwitchQuery)) {
            return true;
          }
          return tenantMatchesQuery(t, q);
        })
        .slice(0, 5);

      const seenSwitchUuids = new Set<string>();
      for (const t of matchedTenants) {
        seenSwitchUuids.add(t.uuid);
        recordScore(85);
        out.push({
          id: `action-switch-client-${t.uuid}`,
          label: `Switch client: ${t.name}`,
          hint: [
            "Action · Instant workspace switch",
            t.tenantSlug || t.requestUrlName,
          ]
            .filter(Boolean)
            .join(" · "),
          to: "",
          Icon: ArrowLeftRight,
          keywords: `switch client workspace ${t.name ?? ""} ${t.tenantSlug ?? ""}`,
          actionBadge: "↵ Run",
          run: () => {
            switchWorkspace(t, {
              pathname: location.pathname,
              search: location.search,
              hash: location.hash,
              isClient,
              navigate,
            });
          },
        });
      }

      for (const ct of searchBuckets.clientTenants.slice(0, 3)) {
        if (ct.uuid !== tenantUuid && !seenSwitchUuids.has(ct.uuid)) {
          seenSwitchUuids.add(ct.uuid);
          recordScore(85);
          out.push({
            id: `action-switch-client-${ct.uuid}`,
            label: `Switch client: ${ct.name}`,
            hint: ["Action · Instant workspace switch", ct.slug]
              .filter(Boolean)
              .join(" · "),
            to: "",
            Icon: ArrowLeftRight,
            keywords: `switch client workspace ${ct.name} ${ct.slug ?? ""}`,
            actionBadge: "↵ Run",
            run: () => {
              switchWorkspace(
                {
                  id: ct.id,
                  uuid: ct.uuid,
                  name: ct.name,
                  tenantSlug: ct.slug,
                  requestUrlName: ct.slug,
                  checkinCode: ct.checkinCode,
                },
                {
                  pathname: location.pathname,
                  search: location.search,
                  hash: location.hash,
                  isClient,
                  navigate,
                },
              );
            },
          });
        }
        if (ct.uuid !== tenantUuid && ct.checkinCode) {
          const url = checkinUrl(ct.checkinCode);
          out.push({
            id: `action-copy-checkin-${ct.uuid}`,
            label: `Copy standing check-in link · ${ct.name}`,
            hint: `Action · ${url}`,
            to: "",
            Icon: QrCode,
            keywords: `copy standing check-in checkin link ${ct.name} ${ct.checkinCode}`,
            actionBadge: "↵ Run",
            run: () =>
              copyLinkToClipboard(
                url,
                `Copied ${ct.name} standing check-in link.`,
              ),
          });
        }
        if (ct.uuid !== tenantUuid && ct.slug) {
          const url = sparkFormUrl(ct.slug);
          out.push({
            id: `action-copy-public-req-${ct.uuid}`,
            label: `Copy public request link · ${ct.name}`,
            hint: `Action · ${url}`,
            to: "",
            Icon: Link2,
            keywords: `copy public request link spark-form ${ct.name} ${ct.slug}`,
            actionBadge: "↵ Run",
            run: () =>
              copyLinkToClipboard(
                url,
                `Copied ${ct.name} public request link.`,
              ),
          });
        }
      }
    }

    const trimmedPrompt = query.trim();
    const canAskSpark = Boolean(tenantId) || !isClient;
    let askEntry: CommandEntry | null = null;
    const waveHandoff: CommandEntry[] = [];
    if (trimmedPrompt.length >= 3) {
      askEntry = {
        id: "action-ask-spark-query",
        label: `Ask Spark: “${trimmedPrompt}”`,
        hint: tenantId
          ? "Open docked Ask Spark side-panel · grounded in your program data"
          : !isClient
            ? "Open Ask Spark in Ops · All Brands mode across every active brand"
            : "Select a brand workspace first to ask Spark",
        to: "",
        Icon: MessageSquare,
        keywords: `ask spark ai question ${trimmedPrompt}`,
        actionBadge: "↵ Ask",
        run: () => {
          if (!canAskSpark) {
            useAlertStore
              .getState()
              .showAlert("Select a brand workspace first to ask Spark.", "info");
            return;
          }
          dispatchOpenAskSpark({
            question: trimmedPrompt,
            tenantId: tenantId || undefined,
          });
        },
      };
      waveHandoff.push({
        id: "action-schedule-wave-query",
        label: `Schedule in plain English: “${trimmedPrompt}”`,
        hint: "Match Account Map stores and preview a multi-store wave",
        to: "",
        Icon: CalendarPlus,
        keywords: `schedule wave plain english bulk ${trimmedPrompt}`,
        actionBadge: "↵ Create",
        run: () => {
          navigate(
            `/requests/create?mode=wave&prompt=${encodeURIComponent(trimmedPrompt)}`,
          );
        },
      });
    }

    const actions = [
      ...out,
      ...searchBuckets.storeRequestActions,
      ...waveHandoff,
    ];
    return {
      actionEntries: viewOnly ? actions.filter(openToViewOnly) : actions,
      askSparkEntry: askEntry,
      canAskSpark,
      bestActionScore: bestScore,
    };
  }, [
    query,
    activeCheckinCode,
    activeRequestSlug,
    tenants,
    tenantId,
    tenantUuid,
    tenantSlug,
    tenantMeta?.requestUrlName,
    location.pathname,
    location.search,
    location.hash,
    isClient,
    canToggleRole,
    setRole,
    navigate,
    searchBuckets.clientTenants,
    searchBuckets.storeRequestActions,
    appearance,
    activePeriod,
    setReportingPeriod,
    hasPinnedTerritory,
    territory.mode,
    setTerritoryMode,
    missingRecapsOn,
    viewOnly,
  ]);

  const { grouped, filtered, indexById } = useMemo(() => {
    const trimmed = query.trim();
    const q = trimmed.toLowerCase();
    const visible = ENTRIES.filter(
      (e) =>
        !(isClient && (e.adminOnly || e.staffOnly)) &&
        (!viewOnly || openToViewOnly(e)) &&
        !(e.multiAgencyOnly && !showMultiAgencyLinks) &&
        !(isAgencyUser && e.hideForAgency) &&
        !(e.id === "recaps-missing" && !missingRecapsOn),
    ).map((e) => ({
      ...e,
      to: isClient && e.clientTo ? e.clientTo : e.to,
      label: isClient && e.clientLabel ? e.clientLabel : e.label,
      hint: isClient && e.clientHint ? e.clientHint : e.hint,
    }));
    const scoredPages = visible
      .map((e) => ({ entry: e, s: score(e, q) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
    const pages = scoredPages.map((x) => x.entry);
    const bestPageScore = q ? (scoredPages[0]?.s ?? 0) : 0;

    const scoredViews = savedViewEntries
      .map((e) => ({ entry: e, s: score(e, q) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
    const matchedViews = (q ? scoredViews : scoredViews.slice(0, 6)).map(
      (x) => x.entry,
    );
    const bestViewScore = q ? (scoredViews[0]?.s ?? 0) : 0;

    const recentEntries: CommandEntry[] = recents
      .filter((row) => {
        if (viewOnly && viewOnlyPageKind(row.to)) return false;
        if (!q) return true;
        return score(
          { label: row.label, hint: row.hint, keywords: row.to },
          q,
        ) > 0;
      })
      .map((row) => {
        const rawId = row.id.replace(/^recent-/, "");
        const RecentIcon = rawId.startsWith("store-")
          ? Store
          : rawId.startsWith("req-")
            ? ListChecks
            : rawId.startsWith("recap-") || rawId.startsWith("crecap-")
              ? CheckCircle2
              : Clock;
        return {
          id: row.id.startsWith("recent-") ? row.id : `recent-${row.id}`,
          label: row.label,
          hint: row.hint,
          to: row.to,
          Icon: RecentIcon,
        };
      });

    const bestCommandScore = Math.max(
      bestActionScore,
      bestPageScore,
      bestViewScore,
    );
    const hasStrongCommandHit = bestCommandScore >= 72;
    const hasExactCommandHit = bestCommandScore >= 84;
    const promoteAskSpark =
      Boolean(askSparkEntry) &&
      canAskSpark &&
      isNaturalLanguageQuestion(trimmed, { hasStrongCommandHit }) &&
      !hasExactCommandHit;

    const actionsWithAsk =
      askSparkEntry && !promoteAskSpark
        ? [...actionEntries, askSparkEntry]
        : actionEntries;

    const pool: CommandEntry[] = [
      ...recentEntries,
      ...actionsWithAsk,
      ...matchedViews,
      ...searchBuckets.recaps,
      ...searchBuckets.events,
      ...searchBuckets.stores,
      ...searchBuckets.requests,
      ...searchBuckets.clients,
      ...searchBuckets.people,
      ...pages,
    ];

    const groups: Array<{
      id: JumpGroupId | "ask";
      label: string;
      items: CommandEntry[];
    }> = [];

    if (promoteAskSpark && askSparkEntry) {
      groups.push({
        id: "ask",
        label: "Ask Spark",
        items: [askSparkEntry],
      });
    }

    for (const id of JUMP_GROUP_ORDER) {
      if (id === "recents") {
        const items = pool.filter((entry) => {
          if (jumpGroupOf(entry.id) !== "recents") return false;
          if (scope === "all") return true;
          const underlyingGroup = jumpGroupOf(entry.id.replace(/^recent-/, ""));
          return groupMatchesScope(underlyingGroup, scope);
        });
        if (items.length === 0) continue;
        groups.push({
          id,
          label: tenantId
            ? "Recent in this workspace"
            : JUMP_GROUP_LABEL[id],
          items,
        });
        continue;
      }
      if (!groupMatchesScope(id, scope)) continue;
      const items = pool.filter((entry) => jumpGroupOf(entry.id) === id);
      if (items.length === 0) continue;
      groups.push({
        id,
        label: JUMP_GROUP_LABEL[id],
        items,
      });
    }

    if (
      askSparkEntry &&
      !promoteAskSpark &&
      scope !== "all" &&
      scope !== "actions"
    ) {
      groups.push({
        id: "ask",
        label: "Ask Spark",
        items: [askSparkEntry],
      });
    }

    const flatFiltered = groups.flatMap((g) => g.items);
    const indexMap = new Map<string, number>();
    flatFiltered.forEach((item, idx) => {
      if (!indexMap.has(item.id)) indexMap.set(item.id, idx);
    });

    return {
      grouped: groups,
      filtered: flatFiltered,
      indexById: indexMap,
    };
  }, [
    query,
    scope,
    actionEntries,
    askSparkEntry,
    canAskSpark,
    bestActionScore,
    savedViewEntries,
    searchBuckets,
    recents,
    isClient,
    isAgencyUser,
    showMultiAgencyLinks,
    missingRecapsOn,
    tenantId,
    viewOnly,
  ]);

  const select = (entry: CommandEntry) => {
    if (entry.run) {
      void entry.run();
      setOpen(false);
      return;
    }
    if (!entry.id.startsWith("action-")) {
      const payload = {
        id: entry.id.replace(/^recent-/, ""),
        label: entry.label,
        hint: entry.hint,
        to: entry.to,
      };
      if (tenantId) {
        rememberWorkspaceJumpRecent(String(tenantId), payload);
      } else {
        rememberJumpRecent(payload);
      }
    }
    navigate(entry.to, entry.state ? { state: entry.state } : undefined);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    setActive((prev) =>
      filtered.length === 0 ? 0 : Math.min(prev, filtered.length - 1),
    );
  }, [open, filtered.length]);

  useEffect(() => {
    if (!open || !keyboardNavRef.current) return;
    const el = optionRefs.current.get(active);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, filtered.length]);

  const onKey: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      keyboardNavRef.current = true;
      setActive((a) =>
        filtered.length === 0 ? 0 : Math.min(filtered.length - 1, a + 1),
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      keyboardNavRef.current = true;
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Tab") {
      e.preventDefault();
      keyboardNavRef.current = false;
      setScope((prev) => {
        const idx = PALETTE_SCOPES.findIndex((s) => s.id === prev);
        const delta = e.shiftKey ? -1 : 1;
        const nextIdx =
          (idx + delta + PALETTE_SCOPES.length) % PALETTE_SCOPES.length;
        return PALETTE_SCOPES[nextIdx]?.id ?? "all";
      });
      setActive(0);
      inputRef.current?.focus();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[active] ?? filtered[0];
      if (target) select(target);
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
      const el = inputRef.current;
      const hasSelection =
        el != null &&
        el.selectionStart != null &&
        el.selectionEnd != null &&
        el.selectionStart !== el.selectionEnd;
      if (!hasSelection && filtered[active]) {
        const copyUrl = resolveCommandCopyUrl(
          filtered[active],
          window.location.origin,
        );
        if (copyUrl) {
          e.preventDefault();
          void copyLinkToClipboard(
            copyUrl,
            `Copied link to ${filtered[active].label}.`,
          );
        }
      }
    }
  };

  useEffect(() => {
    if (query === "" && prevQuery.current) {
      setGhostQuery(prevQuery.current);
      const t = window.setTimeout(() => setGhostQuery(""), 220);
      prevQuery.current = query;
      return () => window.clearTimeout(t);
    }
    prevQuery.current = query;
    if (query) setGhostQuery("");
  }, [query]);

  if (!open) return null;

  return (
    <div
      onClick={() => setOpen(false)}
      className="spark-overlay-scrim spark-overlay-scrim-enter"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        data-spark-command-palette-open="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden relative spark-overlay-panel spark-palette-panel-enter"
        style={{
          maxWidth: "36rem",
          padding: 0,
          borderRadius: "var(--spark-radius-control)",
          transformOrigin: jumpOriginCss(origin),
        }}
      >
        <div className="flex items-center gap-2.5 pl-3.5 pr-2.5 sm:pr-3">
          <Search
            size={16}
            strokeWidth={1.75}
            className="shrink-0"
            style={{ color: "var(--spark-text-meta)" }}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              keyboardNavRef.current = false;
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKey}
            placeholder="Jump anywhere, ask Spark a question, or schedule in plain English…"
            className="flex-1 min-w-0 text-[15px]"
            style={{
              background: "transparent",
              border: "none",
              outline: "none",
              color: "var(--spark-text)",
              padding: "0.9rem 0.25rem",
              fontFamily: "var(--spark-font-sans, var(--font-body))",
            }}
          />
          {searching ? (
            <span
              data-testid="cmd-palette-searching"
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 text-xs shrink-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <Loader2 size={13} className="animate-spin" aria-hidden="true" />
              <span className="hidden sm:inline">Searching…</span>
            </span>
          ) : null}
          {query.length > 0 ? (
            <button
              type="button"
              data-testid="cmd-palette-clear"
              aria-label="Clear search"
              title="Clear search"
              onClick={() => {
                keyboardNavRef.current = false;
                setQuery("");
                setActive(0);
                inputRef.current?.focus();
              }}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors cursor-pointer hover:bg-[rgba(var(--spark-ink-rgb),0.08)]"
              style={{
                background: "transparent",
                border: "none",
                color: "var(--spark-text-meta)",
              }}
            >
              <X size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            data-testid="cmd-palette-mobile-close"
            aria-label="Close command palette"
            onClick={() => setOpen(false)}
            className="sm:hidden inline-flex h-8 px-2.5 shrink-0 items-center justify-center rounded-lg text-xs font-medium cursor-pointer transition-colors"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
            }}
          >
            Close
          </button>
        </div>
        {ghostQuery ? (
          <span className="spark-ops-query-ghost" aria-hidden>
            {ghostQuery}
          </span>
        ) : null}
        <div
          data-testid="cmd-palette-scopes"
          className="px-3.5 pb-1 overflow-x-auto hide-scroll"
          style={{ scrollbarWidth: "none" }}
        >
          <LeafTabs<PaletteScope>
            variant="underline"
            size="sm"
            ariaLabel="Filter command palette scope"
            value={scope}
            onChange={(next) => {
              keyboardNavRef.current = false;
              setScope(next);
              setActive(0);
              inputRef.current?.focus();
            }}
            options={PALETTE_SCOPES.map((tab) => ({
              key: tab.id,
              label: tab.label,
            }))}
          />
        </div>
        <div
          style={{
            borderTop: "1px solid var(--spark-hairline, rgba(var(--spark-ink-rgb),0.08))",
          }}
        />
        <div
          role="listbox"
          aria-label="Command results"
          className="max-h-[60dvh] overflow-y-auto py-2 hide-scroll space-y-2.5"
          style={{ scrollbarWidth: "none" }}
        >
          {filtered.length === 0 && !searching && (
            <p
              className="px-4 py-6 text-center text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {scope !== "all" &&
              scope !== "pages" &&
              scope !== "actions" &&
              query.trim().length < 2
                ? `Type at least 2 characters to search ${scope}.`
                : "No matching pages or records."}
            </p>
          )}
          {filtered.length === 0 && searching && (
            <p
              className="px-4 py-6 text-center text-sm inline-flex w-full items-center justify-center gap-2"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              <span>Searching pages and records…</span>
            </p>
          )}
          {grouped.map((group) => (
            <div key={group.id} role="group" aria-label={group.label} className="px-1.5">
              <p
                className="px-2.5 pt-1 pb-1 text-xs font-medium select-none"
                style={{
                  color: "var(--spark-text-meta)",
                  fontFamily: "var(--spark-font-sans, var(--font-body))",
                }}
              >
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((entry) => {
                  const i = indexById.get(entry.id) ?? -1;
                  const on = i === active;
                  const Icon = entry.Icon;
                  return (
                    <Fragment key={entry.id}>
                      <button
                        ref={(el) => {
                          if (el) {
                            optionRefs.current.set(i, el);
                          } else {
                            optionRefs.current.delete(i);
                          }
                        }}
                        type="button"
                        role="option"
                        aria-selected={on}
                        data-active={on ? "true" : "false"}
                        onMouseEnter={() => {
                          keyboardNavRef.current = false;
                          setActive(i);
                        }}
                        onClick={() => select(entry)}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 min-h-[42px] rounded-md text-left transition-colors duration-75 cursor-pointer"
                        style={{
                          background: on
                            ? "var(--spark-selected-row)"
                            : "transparent",
                          color: "var(--spark-text)",
                          border: "none",
                        }}
                      >
                        <Icon
                          size={15}
                          strokeWidth={1.75}
                          className="shrink-0"
                          style={{
                            color: on
                              ? "var(--spark-text)"
                              : "var(--spark-text-meta)",
                          }}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-[13.5px] font-medium truncate leading-snug">
                            {splitHighlightSegments(entry.label, query).map(
                              (seg, sIdx) =>
                                seg.match ? (
                                  <mark
                                    key={sIdx}
                                    className="bg-transparent font-semibold underline decoration-2 underline-offset-2"
                                    style={{
                                      color: "var(--spark-text)",
                                      textDecorationColor: "var(--spark-lime)",
                                    }}
                                  >
                                    {seg.text}
                                  </mark>
                                ) : (
                                  <span key={sIdx}>{seg.text}</span>
                                ),
                            )}
                          </p>
                          <p
                            className="text-xs truncate"
                            style={{
                              color: "var(--spark-text-meta)",
                            }}
                          >
                            {splitHighlightSegments(entry.hint, query).map(
                              (seg, sIdx) =>
                                seg.match ? (
                                  <mark
                                    key={sIdx}
                                    className="bg-transparent font-medium"
                                    style={{ color: "var(--spark-text)" }}
                                  >
                                    {seg.text}
                                  </mark>
                                ) : (
                                  <span key={sIdx}>{seg.text}</span>
                                ),
                            )}
                          </p>
                        </div>
                        {on && (
                          <kbd
                            className="mono text-xs shrink-0 px-1.5 py-0.5 rounded-md"
                            style={{
                              border: "1px solid var(--spark-border)",
                              background: "var(--spark-surface)",
                              color: "var(--spark-text-secondary)",
                            }}
                          >
                            {entry.actionBadge ?? "↵ Open"}
                          </kbd>
                        )}
                      </button>
                    </Fragment>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div
          data-testid="cmd-palette-footer"
          className="hidden sm:flex items-center justify-between px-4 py-2 text-xs"
          style={{
            borderTop: "1px solid var(--spark-hairline, rgba(var(--spark-ink-rgb),0.08))",
            background: "rgba(var(--spark-ink-rgb),0.02)",
            color: "var(--spark-text-meta)",
          }}
        >
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-1">
              <kbd className="mono text-xs px-1.5 py-0.5 rounded border border-[var(--spark-border)]">
                ↑↓
              </kbd>
              <span>Navigate</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="mono text-xs px-1.5 py-0.5 rounded border border-[var(--spark-border)]">
                ↵
              </kbd>
              <span>Open</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="mono text-xs px-1.5 py-0.5 rounded border border-[var(--spark-border)]">
                Tab
              </kbd>
              <span>Scope</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="mono text-xs px-1.5 py-0.5 rounded border border-[var(--spark-border)]">
                ⌘C
              </kbd>
              <span>Copy link</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="mono text-xs px-1.5 py-0.5 rounded border border-[var(--spark-border)]">
                Esc
              </kbd>
              <span>Close</span>
            </span>
          </div>
          <kbd className="mono text-xs px-1.5 py-0.5 rounded border border-[var(--spark-border)]">
            ⌘K
          </kbd>
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
