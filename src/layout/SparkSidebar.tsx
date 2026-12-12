import React, { Suspense, lazy, useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { fetchQuery } from "react-relay";
import environment, { useWorkspaceEpoch } from "@/api/relay/environment";
import { pickActivePath } from "./navActive";
import {
  hasActiveItemInSection,
  navSectionStorageKey,
  resolveNavSectionOpen,
  summarizeCollapsedSectionChip,
} from "./sidebarSections";
import {
  MULTI_AGENCY_SIDEBAR_PATHS,
  shouldShowMultiAgencySidebarLinks,
  type WorkspaceCapabilitySnapshot,
} from "./clientSidebarNav";
import { SidebarWorkspaceCapabilitiesQuery } from "@/api/queries/SidebarWorkspaceCapabilitiesQuery";
import type { SidebarWorkspaceCapabilitiesQuery as SidebarWorkspaceCapabilitiesQueryType } from "@api/queries/__generated__/SidebarWorkspaceCapabilitiesQuery.graphql";
import { ComplianceDocumentsSummaryQuery } from "@/api/queries/ComplianceDocumentsQueries";
import type { ComplianceDocumentsQueriesSummaryQuery as ComplianceSummaryQueryType } from "@api/queries/__generated__/ComplianceDocumentsQueriesSummaryQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { showsMissingRecaps } from "@/field/missingRecaps";
import { isTorchTenant } from "@/field/torch";
import useSparkRole from "@/hooks/useSparkRole";
const TenantPicker = lazy(() => import("./TenantPicker"));
import { ChevronDown, ChevronRight, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import useSidebarCounts from "@/hooks/useSidebarCounts";
import ErrorBoundary from "@/components/ErrorBoundary";
import useChatUnreadCount from "@/hooks/useChatUnreadCount";
import { useMobileNav } from "./MobileNavContext";
import { prefetchRouteChunk } from "@/routes/routeChunkPrefetch";
import {
  Activity,
  LayoutDashboard,
  ListChecks,
  Calendar,
  MapPin,
  CheckCircle2,
  Hammer,
  Users,
  Star,
  FileText,
  Images,
  BarChart3,
  MessageCircle,
  Megaphone,
  Clock,
  CreditCard,
  DollarSign,
  Upload,
  Building2,
  UsersRound,
  Settings,
  CalendarClock,
  HelpCircle,
  CalendarRange,
  Inbox,
  Plus,
  Receipt,
  ShieldCheck,
  Package,
  Store,
  Truck,
  Tags,
  ClipboardList,
  QrCode,
  Plug,
  BookOpen,
  Palette,
} from "lucide-react";

/**
 * Spark v2 sidebar — uses the verbatim .nav-item / .nav-section / .nav-badge
 * classes lifted from spark-demo/index.html so React renders the same pixels.
 */

type ChipTone = "lime" | "orange" | "sky" | "purple" | "gold" | "muted";

type NavItem = {
  label: string;
  Icon: React.ComponentType<{
    className?: string;
    size?: number;
    strokeWidth?: number;
  }>;
  to?: string;
  chip?: {
    text: string;
    tone: ChipTone;
    /** Spoken form, when the number alone is not enough. */
    label?: string;
    /** Plain text. A pill is reserved for a count that needs a person. */
    quiet?: boolean;
  };
  stub?: boolean;
  adminOnly?: boolean;
  clientOnly?: boolean;
  // Optional alternate label for the client view.
  clientLabel?: string;
  // Optional alternate route for the client view — used so the
  // Dashboard item points at /client-dashboard for client users
  // while admins continue to land on the full /dashboard.
  clientTo?: string;
};

type NavSection = {
  title: string;
  items: NavItem[];
  pinned?: boolean;
  adminOnly?: boolean;
  clientOnly?: boolean;
  clientTitle?: string;
};

// Daily core loop stays pinned open at top; low-frequency workspace/setup,
// admin ops, build, catalog, and system groups collapse into clean disclosure
// drawers (persisted in localStorage, auto-opening when an inner route is active).
const SECTIONS: NavSection[] = [
  {
    title: "Today",
    pinned: true,
    items: [
      {
        label: "Dashboard",
        Icon: LayoutDashboard,
        to: "/",
        clientTo: "/client-dashboard",
      },
      {
        label: "Inbox & Activity",
        Icon: Inbox,
        to: "/inbox",
        clientLabel: "Inbox & Activity",
      },
      {
        label: "Schedule",
        Icon: CalendarRange,
        to: "/upcoming",
        clientLabel: "Schedule",
      },
      {
        label: "Account Map",
        Icon: MapPin,
        to: "/account-map",
        clientLabel: "Account Map",
      },
    ],
  },
  {
    title: "Requests",
    pinned: true,
    items: [
      {
        label: "Master Tracker",
        Icon: ListChecks,
        to: "/requests/list",
        clientLabel: "My Requests",
      },
      {
        label: "Approvals",
        Icon: CheckCircle2,
        to: "/approvals",
        clientTo: "/my-approvals",
        clientLabel: "Approvals",
      },
      {
        label: "All Plans",
        Icon: Calendar,
        to: "/plans",
        clientLabel: "Plans",
      },
      {
        label: "Walk-ups",
        Icon: QrCode,
        to: "/walkups",
        adminOnly: true,
      },
    ],
  },
  {
    title: "Recaps",
    pinned: true,
    items: [
      {
        label: "Recaps",
        Icon: FileText,
        to: "/recaps/list",
        clientLabel: "My Recaps",
      },
      {
        label: "Photos",
        Icon: Images,
        to: "/photos",
        clientLabel: "Photos",
      },
      {
        label: "Missing Recaps",
        Icon: FileText,
        to: "/recaps/missing",
        adminOnly: true,
      },
    ],
  },
  {
    title: "Analytics",
    clientTitle: "Insights",
    pinned: true,
    items: [
      {
        label: "Reports & ROI",
        Icon: BarChart3,
        to: "/reports",
        clientLabel: "Reports & ROI",
      },
      {
        label: "Client summaries",
        Icon: FileText,
        to: "/weekly-summaries",
        adminOnly: true,
      },
    ],
  },
  {
    title: "Brand & Account",
    pinned: true,
    clientOnly: true,
    items: [
      {
        label: "Sample Stock",
        Icon: Package,
        to: "/sample-stock",
        clientLabel: "Sample Stock",
        clientOnly: true,
      },
      {
        label: "Billing & Invoices",
        Icon: DollarSign,
        to: "/billing",
        clientLabel: "Billing & Invoices",
        clientOnly: true,
      },
      {
        label: "Brand Kit",
        Icon: Palette,
        to: "/brand-kit",
        clientLabel: "Brand Kit",
        clientOnly: true,
      },
    ],
  },
  {
    title: "Workspace",
    clientTitle: "Workspace & setup",
    items: [
      {
        label: "Bulk Upload",
        Icon: Upload,
        to: "/requests/bulk-upload",
        clientLabel: "Bulk Upload",
      },
      {
        label: "Brand Kit",
        Icon: Palette,
        to: "/brand-kit",
        adminOnly: true,
      },
      {
        label: "AI connector",
        Icon: Plug,
        to: "/ai-connector",
      },
      {
        label: "Workspace & Agencies",
        Icon: Building2,
        to: "/workspace",
        clientLabel: "Workspace & Agencies",
      },
      {
        label: "Provider CSV Imports",
        Icon: Upload,
        to: "/imports",
        clientLabel: "Provider Imports",
      },
      {
        label: "Finance Queue",
        Icon: ShieldCheck,
        to: "/finance-queue",
        clientLabel: "Finance Queue",
      },
      {
        label: "Setup Guide",
        Icon: BookOpen,
        to: "/setup-guide",
        clientLabel: "Setup Guide",
      },
      {
        label: "Help",
        Icon: HelpCircle,
        to: "/help",
        clientLabel: "Help & Support",
      },
    ],
  },
  {
    title: "People & talent",
    adminOnly: true,
    items: [
      {
        label: "People",
        Icon: UsersRound,
        to: "/people",
        adminOnly: true,
      },
      {
        label: "Compliance",
        Icon: ShieldCheck,
        to: "/people/compliance",
        adminOnly: true,
      },
      { label: "Search Talent", Icon: Users, to: "/talent" },
      { label: "Jobs", Icon: Hammer, to: "/jobs", adminOnly: true },
      { label: "Favorites", Icon: Star, to: "/favorites" },
    ],
  },
  {
    title: "Communication",
    adminOnly: true,
    items: [
      { label: "Chat", Icon: MessageCircle, to: "/chat", adminOnly: true },
      { label: "Announcements", Icon: Megaphone, to: "/announcements", adminOnly: true },
      { label: "AI Knowledge Base", Icon: BookOpen, to: "/help-knowledge", adminOnly: true },
    ],
  },
  {
    title: "Operations",
    adminOnly: true,
    items: [
      {
        label: "Inventory & Kits",
        Icon: Package,
        to: "/inventory",
        adminOnly: true,
      },
      {
        label: "Receipts",
        Icon: Receipt,
        to: "/receipts",
        adminOnly: true,
      },
      {
        label: "Receipt checks",
        Icon: ShieldCheck,
        to: "/receipt-checks",
        adminOnly: true,
      },
      {
        label: "Timesheet",
        Icon: Receipt,
        to: "/timesheet",
        adminOnly: true,
      },
      { label: "Payroll · Hours", Icon: Clock, to: "/payroll" },
      { label: "Payments · Wingspan", Icon: CreditCard, to: "/payments" },
    ],
  },
  {
    title: "Build",
    adminOnly: true,
    items: [
      { label: "Recap Templates", Icon: Star, to: "/recaps/templates" },
      { label: "Products", Icon: Package, to: "/products/products-list" },
      { label: "Clients", Icon: Building2, to: "/clients" },
      { label: "Team", Icon: UsersRound, to: "/team" },
    ],
  },
  {
    title: "Catalogs",
    adminOnly: true,
    items: [
      { label: "Locations (Towns)", Icon: MapPin, to: "/catalogs/locations/list" },
      { label: "Retailers", Icon: Store, to: "/catalogs/retailers/list" },
      { label: "Store names", Icon: ListChecks, to: "/catalogs/store-names" },
      { label: "Distributors", Icon: Truck, to: "/catalogs/distributors/list" },
      { label: "Event Types", Icon: CalendarRange, to: "/catalogs/event-types/list" },
      { label: "Product Types", Icon: Tags, to: "/catalogs/product-types/list" },
      { label: "Request Types", Icon: ClipboardList, to: "/catalogs/request-types/list" },
    ],
  },
  {
    title: "System",
    adminOnly: true,
    items: [
      { label: "System Health", Icon: Activity, to: "/system-health" },
      { label: "Settings", Icon: Settings, to: "/settings" },
      { label: "Calendar Sync", Icon: CalendarClock, to: "/settings/calendar" },
      { label: "Billing", Icon: DollarSign, to: "/billing" },
      { label: "Plans & Billing", Icon: CreditCard, to: "/plans-billing", adminOnly: true },
    ],
  },
];

// Icons referenced for future expansion / future Billing page — kept
// imported so the linter doesn't strip them before we wire those entries.
void DollarSign;
void Clock;
void CreditCard;
void Building2;
void HelpCircle;

const slugToName = (slug: string | null | undefined): string => {
  if (!slug) return "—";
  const parts = slug.split("-").filter(Boolean);
  const drop = new Set(["ighn", "ig", "ign"]);
  const brand =
    parts.length > 1 && drop.has(parts[0].toLowerCase())
      ? parts.slice(1)
      : parts;
  return brand
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join(" ");
};


// Sidebar counts are solid pills, in the manner of an app-icon badge: one
// strong colour for "needs someone", a quiet fill for a plain count. They do
// not blink; a filled mark is already the loudest thing in the column.
const badgeClass = (tone: ChipTone): string => {
  switch (tone) {
    case "orange":
    case "gold":
      return "nav-badge--alert";
    case "muted":
    case "sky":
    case "purple":
      return "nav-badge--count";
    default:
      return "nav-badge--new";
  }
};

const CollapsibleNavSection: React.FC<{
  section: NavSection;
  activePath: string | null;
  activeInSection: boolean;
  collapsedRail?: boolean;
  defaultOpen?: boolean;
  onStub: (label: string) => void;
  isClient?: boolean;
}> = ({
  section,
  activePath,
  activeInSection,
  collapsedRail = false,
  defaultOpen = false,
  onStub,
  isClient,
}) => {
  const storageKey = navSectionStorageKey(section.title);
  const [persistedValue, setPersistedValue] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  });
  const isOpen = resolveNavSectionOpen({
    pinned: section.pinned,
    collapsedRail,
    activeInSection,
    persistedValue,
    defaultOpen,
  });
  const toggleOpen = () => {
    const next = !isOpen;
    const raw = next ? "1" : "0";
    setPersistedValue(raw);
    try {
      window.localStorage.setItem(storageKey, raw);
    } catch {
      /* ignore */
    }
  };
  const title =
    isClient && section.clientTitle ? section.clientTitle : section.title;
  const collapsedChip = !isOpen
    ? summarizeCollapsedSectionChip(section)
    : null;

  if (section.pinned) {
    return (
      <div>
        <div className="nav-section select-none" aria-hidden="true">
          <span>{title}</span>
        </div>
        <div className="space-y-0.5 px-1">
          {section.items.map((item) => (
            <NavRow
              key={item.label}
              item={item}
              activePath={activePath}
              onStub={onStub}
              isClient={isClient}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={toggleOpen}
        aria-expanded={isOpen}
        className="nav-section w-full flex items-center justify-between gap-1.5 transition hover:text-[var(--spark-text)]"
        style={{ background: "transparent", border: "none", cursor: "pointer" }}
      >
        <span className="truncate">{title}</span>
        <span className="inline-flex items-center gap-1.5 shrink-0">
          {collapsedChip ? (
            <span
              className={`nav-badge ${badgeClass(collapsedChip.tone)}`}
              aria-label={collapsedChip.label}
            >
              {collapsedChip.text}
            </span>
          ) : null}
          {isOpen ? (
            <ChevronDown size={11} strokeWidth={1.75} />
          ) : (
            <ChevronRight size={11} strokeWidth={1.75} />
          )}
        </span>
      </button>
      {isOpen && (
        <div className="space-y-0.5 px-1">
          {section.items.map((item) => (
            <NavRow
              key={item.label}
              item={item}
              activePath={activePath}
              onStub={onStub}
              isClient={isClient}
            />
          ))}
        </div>
      )}
    </div>
  );
};

const NavRow: React.FC<{
  item: NavItem;
  activePath: string | null;
  onStub: (label: string) => void;
  isClient?: boolean;
}> = ({ item, activePath, onStub, isClient }) => {
  const { setOpen } = useMobileNav();
  const effectiveTo =
    isClient && item.clientTo ? item.clientTo : item.to;
  const active = Boolean(effectiveTo) && effectiveTo === activePath;
  const cls = `nav-item ${active ? "active" : ""}`;
  const Icon = item.Icon;
  const label = isClient && item.clientLabel ? item.clientLabel : item.label;
  const content = (
    <>
      <span
        className="shrink-0 flex items-center justify-center"
        style={{ width: 22, opacity: 0.85 }}
        aria-hidden
      >
        <Icon size={16} strokeWidth={1.75} />
      </span>
      <span className="truncate spark-sidebar-label">{label}</span>
      {item.chip?.quiet ? (
        <span className="nav-count-quiet" aria-label={item.chip.label ?? item.chip.text}>
          {item.chip.text}
        </span>
      ) : item.chip ? (
        <span
          className={`nav-badge ${badgeClass(item.chip.tone)}`}
          aria-label={item.chip.label}
        >
          {item.chip.text}
        </span>
      ) : null}
    </>
  );
  if (item.stub || !effectiveTo) {
    return (
      <button
        onClick={() => onStub(item.label)}
        className={cls}
        title={label}
        aria-label={label}
      >
        {content}
      </button>
    );
  }
  const warmTarget = () => {
    prefetchRouteChunk(effectiveTo);
    const tenantId = useAuthStore.getState().tenantId;
    if (!tenantId) return;
    void Promise.all([
      import("@/api/relay/environment"),
      import("@/lib/prefetchHotRelayData"),
    ])
      .then(([envMod, prefetchMod]) => {
        prefetchMod.prefetchRouteDataOnIntent(
          envMod.default,
          tenantId,
          effectiveTo,
          { isClient },
        );
      })
      .catch(() => {});
  };
  return (
    <Link
      to={effectiveTo}
      className={cls}
      title={label}
      aria-label={label}
      onClick={() => setOpen(false)}
      onPointerEnter={warmTarget}
      onMouseEnter={warmTarget}
      onFocus={warmTarget}
    >
      {content}
    </Link>
  );
};

const onStub = (label: string) => {
  const id = "spark-stub-toast";
  document.getElementById(id)?.remove();
  const el = document.createElement("div");
  el.id = id;
  el.className = "spark-toast fixed bottom-6 left-6 z-50 px-4 py-3 max-w-xs";
  el.style.cssText = "border-color: var(--spark-border);";
  const kicker = document.createElement("p");
  kicker.style.cssText =
    "font-family:'JetBrains Mono',monospace;font-size:10px;letter-spacing:0.16em;color:var(--spark-lime);margin-bottom:0.25rem;";
  kicker.textContent = "COMING SOON";
  const body = document.createElement("p");
  body.style.cssText = "font-size:0.875rem;color:var(--spark-text);";
  body.textContent = `${label} ships in a later phase.`;
  el.append(kicker, body);
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2400);
};

// Inner component reads the counts query (suspending), then applies them
// to nav items as chip badges before rendering the nav. Keeps the
// Suspense boundary clean.
const SidebarNav: React.FC<{
  sections: NavSection[];
  pathname: string;
  isClient: boolean;
  complianceAttentionCount?: number;
  onStub: (label: string) => void;
}> = ({ sections, pathname, isClient, complianceAttentionCount = 0, onStub }) => {
  const { collapsed } = useMobileNav();
  const counts = useSidebarCounts();
  // Chat unread is on its own polled hook (60s) so it can refresh
  // without re-pulling the heavy RequestsQuery that useSidebarCounts
  // owns. Lime tone matches the mobile badge.
  const chatUnread = useChatUnreadCount();
  const withChips: NavSection[] = sections.map((s) => ({
    ...s,
    items: s.items.map((it) => {
      let chip: NavItem["chip"];
      if (it.to === "/chat" && chatUnread > 0) {
        chip = {
          text: chatUnread > 99 ? "99+" : String(chatUnread),
          tone: "lime",
        };
      }
      if (it.to === "/requests/list" && counts.tracker > 0) {
        // Catalog size, not a queue. Quiet text so it does not sit next to
        // the orange pills that need a person.
        chip = {
          text: counts.tracker.toLocaleString("en-US"),
          tone: "muted",
          quiet: true,
          label: `${counts.tracker.toLocaleString("en-US")} tracker requests`,
        };
      }
      if (it.to === "/approvals" && counts.approvals > 0)
        chip = {
          // Pulse orange when there's at least one SLA-breached pending
          // request (>72h). Without a breach we use the calmer gold tone
          // so the sidebar doesn't scream just because requests exist.
          text: String(counts.approvals),
          tone: counts.approvalsSlaBreach > 0 ? "orange" : "gold",
        };
      if (it.to === "/recaps/list" && !isClient && counts.recapsNeedsReview > 0)
        chip = {
          text: String(counts.recapsNeedsReview),
          tone: "gold",
        };
      if (it.to === "/recaps/missing" && counts.recapsDue > 0)
        chip = {
          text: String(counts.recapsDue),
          label: `${counts.recapsDue} recaps due`,
          tone: "orange",
        };
      if (it.to === "/walkups" && counts.pendingWalkups > 0)
        chip = {
          // Walk-ups awaiting confirmation — gold (a review queue, not an
          // alarm); pulse only when the pile grows past a handful.
          text: String(counts.pendingWalkups),
          tone: "gold",
        };
      if (it.to === "/inbox" && counts.alertsUnread > 0)
        chip = {
          text: counts.alertsUnread > 99 ? "99+" : String(counts.alertsUnread),
          tone: "orange",
          label: `${counts.alertsUnread} unread in Inbox & Activity`,
        };
      if (it.to === "/people/compliance" && !isClient && complianceAttentionCount > 0)
        chip = {
          text:
            complianceAttentionCount > 99
              ? "99+"
              : String(complianceAttentionCount),
          tone: "orange",
          label: `${complianceAttentionCount} compliance items need review`,
        };
      return chip ? { ...it, chip } : it;
    }),
  }));

  const activePath = pickActivePath(withChips, pathname, isClient);
  const pinnedSections = withChips.filter((s) => s.pinned);
  const secondarySections = withChips.filter((s) => !s.pinned);

  return (
    <nav className="flex-1 overflow-y-auto px-2 py-2 hide-scroll">
      {pinnedSections.map((section) => (
        <CollapsibleNavSection
          key={section.title}
          section={section}
          activePath={activePath}
          activeInSection={hasActiveItemInSection(section, pathname, isClient)}
          collapsedRail={collapsed}
          defaultOpen
          onStub={onStub}
          isClient={isClient}
        />
      ))}
      {secondarySections.length > 0 ? (
        <div
          className="mx-2 my-2 spark-sidebar-expand-only"
          style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
          aria-hidden="true"
        />
      ) : null}
      {secondarySections.map((section) => (
        <CollapsibleNavSection
          key={section.title}
          section={section}
          activePath={activePath}
          activeInSection={hasActiveItemInSection(section, pathname, isClient)}
          collapsedRail={collapsed}
          defaultOpen={false}
          onStub={onStub}
          isClient={isClient}
        />
      ))}
    </nav>
  );
};

export const SparkSidebar: React.FC = () => {
  const { user, token, tenantId, tenantUuid, tenantMeta, tenantSlug, workspaceRole } =
    useAuthStore();
  const { pathname } = useLocation();
  const { isClient } = useSparkRole();
  const workspaceEpoch = useWorkspaceEpoch();
  const { open, setOpen, collapsed, toggleCollapsed } = useMobileNav();
  const [capabilities, setCapabilities] = useState<Pick<
    WorkspaceCapabilitySnapshot,
    "contexts" | "workspaceOverview"
  > | null>(null);
  const [complianceAttentionCount, setComplianceAttentionCount] = useState(0);

  useEffect(() => {
    if (isClient || !token) {
      setComplianceAttentionCount(0);
      return;
    }
    let cancelled = false;
    fetchQuery<ComplianceSummaryQueryType>(
      environment,
      ComplianceDocumentsSummaryQuery,
      {},
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .then((res) => {
        if (cancelled || !res) return;
        setComplianceAttentionCount(
          res.complianceDocumentsSummary?.totalAttentionCount ?? 0,
        );
      })
      .catch(() => {
        /* ignore when offline/unmocked */
      });
    return () => {
      cancelled = true;
    };
  }, [isClient, token, tenantId, workspaceEpoch]);

  useEffect(() => {
    if (!isClient || !token) {
      setCapabilities(null);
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
        /* keep conservative client defaults when offline/unmocked */
      });
    return () => {
      cancelled = true;
    };
  }, [isClient, token, tenantId, tenantUuid, workspaceEpoch]);

  const showMultiAgencyLinks = shouldShowMultiAgencySidebarLinks({
    isClient,
    workspaceRole,
    contexts: capabilities?.contexts,
    workspaceOverview: capabilities?.workspaceOverview,
  });

  // Filter sections + items by role and tenant workspace capabilities.
  const torch = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const missingRecapsOn = showsMissingRecaps(
    tenantSlug,
    tenantMeta?.requestUrlName,
  );
  const visibleSections: NavSection[] = SECTIONS.filter(
    (s) => (!s.adminOnly || !isClient) && (!s.clientOnly || isClient),
  ).map((s) => {
    let items = s.items.filter(
      (it) => (!it.adminOnly || !isClient) && (!it.clientOnly || isClient),
    );
    if (!showMultiAgencyLinks) {
      items = items.filter(
        (it) => !it.to || !MULTI_AGENCY_SIDEBAR_PATHS.has(it.to),
      );
    }
    if (s.title === "Recaps") {
      if (!missingRecapsOn) {
        items = items.filter((it) => it.to !== "/recaps/missing");
      }
      return { ...s, items };
    }
    if (s.title !== "Requests" || !torch) return { ...s, items };
    // Torch: one Plans nav (field marketing). Hide Activation Plans.
    items = items.filter((it) => it.to !== "/plans");
    const trackerAt = items.findIndex((it) => it.to === "/requests/list");
    const plansItem: NavItem = {
      label: "Plans",
      Icon: CalendarRange,
      to: "/field-marketing",
      clientLabel: "Plans",
    };
    if (trackerAt < 0) return { ...s, items: [...items, plansItem] };
    const next = items.slice();
    next.splice(trackerAt + 1, 0, plansItem);
    return { ...s, items: next };
  });
  const initial = (user?.firstName ?? user?.email ?? "U")
    .charAt(0)
    .toUpperCase();
  const tenantDisplay = slugToName(tenantMeta?.requestUrlName);

  const tenantFallback = (
    <div
      className="flex items-center gap-2 px-3 py-2 rounded-[8px]"
      style={{
        background: "rgba(var(--spark-ink-rgb),0.025)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <span
        className="w-5 h-5 rounded-[6px] text-[10px] font-semibold flex items-center justify-center shrink-0"
        style={{
          background: "rgba(var(--spark-accent-rgb),0.12)",
          color: "var(--spark-lime)",
          boxShadow: "inset 0 0 0 1px rgba(var(--spark-ink-rgb),0.16)",
        }}
      >
        {tenantDisplay.slice(0, 2).toUpperCase()}
      </span>
      <span
        className="text-sm truncate flex-1"
        style={{ color: "var(--spark-text-meta)" }}
      >
        {tenantDisplay}
      </span>
    </div>
  );

  // The nav rendered WITHOUT badge counts. Used both as the Suspense
  // fallback (while the counts query loads) AND as the ErrorBoundary
  // fallback below — so if the counts query ever throws, the nav stays
  // fully usable (just no badge numbers) instead of blanking the app.
  const activePath = pickActivePath(visibleSections, pathname, isClient);
  const pinnedFallback = visibleSections.filter((s) => s.pinned);
  const secondaryFallback = visibleSections.filter((s) => !s.pinned);
  const navFallback = (
    <nav className="flex-1 overflow-y-auto px-2 py-2 hide-scroll">
      {pinnedFallback.map((section) => (
        <CollapsibleNavSection
          key={section.title}
          section={section}
          activePath={activePath}
          activeInSection={hasActiveItemInSection(section, pathname, isClient)}
          collapsedRail={collapsed}
          defaultOpen
          onStub={onStub}
          isClient={isClient}
        />
      ))}
      {secondaryFallback.length > 0 ? (
        <div
          className="mx-2 my-2 spark-sidebar-expand-only"
          style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
          aria-hidden="true"
        />
      ) : null}
      {secondaryFallback.map((section) => (
        <CollapsibleNavSection
          key={section.title}
          section={section}
          activePath={activePath}
          activeInSection={hasActiveItemInSection(section, pathname, isClient)}
          collapsedRail={collapsed}
          defaultOpen={false}
          onStub={onStub}
          isClient={isClient}
        />
      ))}
    </nav>
  );

  return (
    <aside
      className={[
        "spark-sidebar shrink-0 flex flex-col h-dvh min-h-0 w-64",
        collapsed ? "md:w-16 is-collapsed md:w-[4.5rem]" : "md:w-64",
        "fixed inset-y-0 left-0 z-50 transition-[width,transform] duration-200 ease-out md:sticky md:top-0 md:bottom-auto md:translate-x-0 md:z-auto",
        open ? "translate-x-0" : "-translate-x-full md:translate-x-0",
      ].join(" ")}
      style={{
        background: "rgba(var(--spark-bg-rgb),0.92)",
        borderRight: "1px solid var(--spark-border)",
        backdropFilter: "blur(12px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
      aria-label="Main navigation"
    >
      {/* Brand mark — real Spark logo PNG, inverted to white for the
          dark sidebar (the source logo is black on transparent). */}
      <div
        className={`spark-sidebar-brand flex items-center gap-2 py-4 ${
          collapsed ? "md:px-2 md:justify-center px-5 justify-between" : "px-5 justify-between"
        }`}
        style={{ borderBottom: "1px solid var(--spark-border)" }}
      >
        <img
          src="/legal/spark-logo.png"
          alt="Spark by Ignite"
          className={collapsed ? "md:hidden block" : "block"}
          style={{
            height: 28,
            width: "auto",
            filter: "invert(1) hue-rotate(180deg)",
          }}
        />
        {collapsed ? (
          <span className="spark-sidebar-glyph" aria-hidden="true">
            <img src="/legal/spark-logo.png" alt="" />
          </span>
        ) : null}
        <button
          type="button"
          onClick={toggleCollapsed}
          className="hidden md:inline-flex items-center justify-center rounded-lg p-2 transition hover:bg-white/10"
          style={{ color: "rgba(255,255,255,0.75)" }}
          aria-label={collapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
          title={collapsed ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
        >
          {collapsed ? (
            <PanelLeftOpen size={16} strokeWidth={1.75} />
          ) : (
            <PanelLeftClose size={16} strokeWidth={1.75} />
          )}
        </button>
        <button
          type="button"
          className="md:hidden btn btn-ghost btn-sm btn-square"
          style={{ minWidth: "var(--spark-hit, 44px)", minHeight: "var(--spark-hit, 44px)" }}
          aria-label="Close menu"
          onClick={() => setOpen(false)}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Unified workspace switcher (desktop + mobile drawer) */}
      <div
        className="px-3 py-3 spark-sidebar-expand-only"
        style={{ borderBottom: "1px solid var(--spark-border)" }}
      >
        <div className="label-mini mb-1.5 px-1">Workspace</div>
        <ErrorBoundary fallback={tenantFallback}>
          <Suspense fallback={tenantFallback}>
            <TenantPicker />
          </Suspense>
        </ErrorBoundary>
      </div>

      <div
        className={
          collapsed
            ? "px-2 pt-2.5 pb-1 flex justify-center"
            : "px-3 pt-2.5 pb-1"
        }
      >
        <Link
          to="/requests/create"
          title={isClient ? "New Request" : "Create Request"}
          aria-label={isClient ? "New Request" : "Create Request"}
          onClick={() => setOpen(false)}
          onPointerEnter={() => prefetchRouteChunk("/requests/create")}
          className="spark-sidebar-cta"
        >
          <Plus size={16} strokeWidth={2.2} className="shrink-0" />
          <span className="spark-sidebar-label truncate">
            {isClient ? "New Request" : "Create Request"}
          </span>
        </Link>
      </div>

      {/* Nav — collapsed by default except Workspace and the section
          containing the active route. Counts on chip badges come from
          useSidebarCounts (suspends on first load). */}
      {/* ErrorBoundary OUTSIDE Suspense: if the counts query throws (not
          just suspends), fall back to the same count-less nav instead of
          letting the throw blank the whole app (the sidebar is chrome,
          above the page-content boundary in Layout). */}
      <ErrorBoundary fallback={navFallback}>
        <Suspense fallback={navFallback}>
          <SidebarNav
            sections={visibleSections}
            pathname={pathname}
            isClient={isClient}
            complianceAttentionCount={complianceAttentionCount}
            onStub={onStub}
          />
        </Suspense>
      </ErrorBoundary>

      {/* Footer */}
      <div
        className="spark-sidebar-footer px-3 py-3 flex items-center gap-3"
        style={{ borderTop: "1px solid var(--spark-border)" }}
      >
        <span className="spark-avatar">{initial}</span>
        <div className="flex-1 min-w-0 spark-sidebar-expand-only">
          <p className="text-sm font-semibold truncate">
            {user?.firstName ?? user?.email ?? "User"}
          </p>
          <p
            className="text-xs truncate"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {isClient ? "Client view" : "Ignite Productions"}
          </p>
        </div>
      </div>
    </aside>
  );
};

export default SparkSidebar;
