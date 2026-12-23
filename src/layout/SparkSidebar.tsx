import React, {
  Suspense,
  createContext,
  lazy,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router";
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
import { useAlertStore } from "@/store/alertStore";
import { showsMissingRecaps } from "@/field/missingRecaps";
import { isTorchTenant } from "@/field/torch";
import useSparkRole from "@/hooks/useSparkRole";
import { useViewOnly, useViewOnlyPending } from "@/hooks/useViewOnly";
import { CanEdit } from "@/shared/ViewOnly";
import { viewOnlyPageKind } from "./viewOnlyPages";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { setAppearance, useAppearance } from "@/theme/appearance";
import { feedbackMailto, hasUnseenWhatsNewBadge } from "./whatsNewBadge";
import { routeTitleFor } from "./routeTitles";
import { pageUsesTerritory } from "./territoryPages";
import { TerritoryMobileMenuSection } from "./TerritoryControl";
import { useNotificationBellStore } from "./notificationBellStore";
import { PublicLinkMenuItem } from "./PublicLinkMenuItem";
const TenantPicker = lazy(() => import("./TenantPicker"));
const LazyTerritoryMobileSheet = lazy(() => import("./TerritoryMobileSheet"));
import {
  ArrowLeftRight,
  Bell,
  ChevronDown,
  ChevronRight,
  Compass,
  Keyboard,
  LogOut,
  Mail,
  MessageSquare,
  Moon,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  X,
} from "lucide-react";
import useSidebarCounts from "@/hooks/useSidebarCounts";
import ErrorBoundary from "@/components/ErrorBoundary";
import useChatUnreadCount from "@/hooks/useChatUnreadCount";
import { AMBASSADOR_APP_TOOLS_ENABLED } from "@/shared/ambassadorAppTools";
import { useMobileNav } from "./MobileNavContext";
import { prefetchRouteChunk } from "@/routes/routeChunkPrefetch";
import {
  Activity,
  LayoutDashboard,
  ListChecks,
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
  hint?: string;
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
        Icon: Compass,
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
    clientTitle: "Recaps & Insights",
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
        label: "Reports & ROI",
        Icon: BarChart3,
        to: "/reports",
        clientLabel: "Reports & ROI",
        clientOnly: true,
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
    pinned: true,
    adminOnly: true,
    items: [
      {
        label: "Reports & ROI",
        Icon: BarChart3,
        to: "/reports",
        clientLabel: "Reports & ROI",
      },
      {
        label: "Weekly Summaries",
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
        label: "Demo Costs",
        Icon: DollarSign,
        to: "/demo-costs",
        clientLabel: "Demo Costs",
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
      ...(AMBASSADOR_APP_TOOLS_ENABLED
        ? [{ label: "Chat", Icon: MessageCircle, to: "/chat", adminOnly: true }]
        : []),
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
      { label: "Pay cycles", Icon: Clock, to: "/payroll" },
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
      {
        label: "Billing & Invoices",
        hint: "Invoices & payments",
        Icon: DollarSign,
        to: "/billing",
      },
      {
        label: "Plans & Usage",
        hint: "Workspace tier & seats",
        Icon: CreditCard,
        to: "/plans-billing",
        adminOnly: true,
      },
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

type RailTipPayload = {
  label: string;
  badgeText?: string;
  badgeTone?: ChipTone;
  quietBadge?: boolean;
  shortcut?: string;
};

type RailTipState = RailTipPayload & {
  top: number;
  visible: boolean;
};

type RailTipContextValue = {
  showTip: (el: HTMLElement, payload: RailTipPayload, immediate?: boolean) => void;
  hideTip: (immediate?: boolean) => void;
};

const RailTipContext = createContext<RailTipContextValue>({
  showTip: () => undefined,
  hideTip: () => undefined,
});

const dotToneClass = (tone: ChipTone): string => {
  if (tone === "gold") return "spark-rail-dot spark-rail-dot--gold";
  if (tone === "lime") return "spark-rail-dot spark-rail-dot--lime";
  return "spark-rail-dot";
};

const RailTooltip: React.FC<{ tip: RailTipState | null }> = ({ tip }) => {
  if (!tip) return null;
  const node = (
    <div
      role="tooltip"
      data-testid="spark-rail-tooltip"
      className="spark-dark-surface spark-rail-tip hidden md:inline-flex"
      style={{
        transform: `translate3d(${tip.visible ? 0 : -4}px, calc(${tip.top}px - 50%), 0)`,
        opacity: tip.visible ? 1 : 0,
      }}
    >
      <span>{tip.label}</span>
      {tip.badgeText ? (
        tip.quietBadge ? (
          <span
            className="text-xs tabular-nums"
            style={{ color: "rgba(242, 243, 238, 0.54)" }}
          >
            {tip.badgeText}
          </span>
        ) : (
          <span className={`nav-badge ${badgeClass(tip.badgeTone ?? "orange")}`}>
            {tip.badgeText}
          </span>
        )
      ) : null}
      {tip.shortcut ? (
        <kbd className="spark-rail-tip-kbd">{tip.shortcut}</kbd>
      ) : null}
    </div>
  );
  if (typeof document !== "undefined" && document.body) {
    return createPortal(node, document.body);
  }
  return node;
};

const RailMoreFlyout: React.FC<{
  sections: NavSection[];
  activePath: string | null;
  onStub: (label: string) => void;
  isClient: boolean;
}> = ({ sections, activePath, onStub, isClient }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [panelTop, setPanelTop] = useState(140);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const { setOpen } = useMobileNav();
  const { showTip, hideTip } = useContext(RailTipContext);

  useDismissableLayer(menuOpen, () => setMenuOpen(false), containerRef, {
    priority: LAYER_PRIORITY.MENU,
    ignoreRefs: [flyoutRef],
  });

  const attention = useMemo(() => {
    let total = 0;
    let tone: ChipTone = "lime";
    for (const s of sections) {
      const chip = summarizeCollapsedSectionChip(s);
      if (!chip) continue;
      const n = Number.parseInt(chip.text.replace(/[^0-9]/g, ""), 10);
      total += Number.isFinite(n) ? n : 1;
      if (chip.tone === "orange" || chip.tone === "gold") tone = chip.tone;
    }
    return total > 0
      ? { text: total > 99 ? "99+" : String(total), tone }
      : null;
  }, [sections]);

  const hasActiveChild = useMemo(
    () =>
      sections.some((s) =>
        s.items.some((it) => {
          const to = isClient && it.clientTo ? it.clientTo : it.to;
          return Boolean(to) && to === activePath;
        }),
      ),
    [sections, activePath, isClient],
  );

  const toggleMenu = () => {
    hideTip(true);
    setMenuOpen((prev) => {
      if (!prev && triggerRef.current && typeof window !== "undefined") {
        const rect = triggerRef.current.getBoundingClientRect();
        const estimatedHeight = Math.min(window.innerHeight * 0.72, 460);
        const clampedTop = Math.max(
          16,
          Math.min(rect.top - 12, window.innerHeight - estimatedHeight - 16),
        );
        setPanelTop(Math.round(clampedTop));
      }
      return !prev;
    });
  };

  if (sections.length === 0) return null;

  return (
    <div ref={containerRef} className="spark-rail-section hidden md:flex">
      <button
        ref={triggerRef}
        type="button"
        data-testid="spark-rail-more-trigger"
        onClick={toggleMenu}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label="More navigation sections"
        onMouseEnter={(e) => {
          if (!menuOpen) {
            showTip(e.currentTarget, {
              label: "More pages",
              badgeText: attention?.text,
              badgeTone: attention?.tone,
            });
          }
        }}
        onMouseLeave={() => hideTip()}
        onFocus={(e) => {
          if (!menuOpen) {
            showTip(
              e.currentTarget,
              {
                label: "More pages",
                badgeText: attention?.text,
                badgeTone: attention?.tone,
              },
              true,
            );
          }
        }}
        onBlur={() => hideTip()}
        className={`spark-rail-more-btn spark-focus-ring cursor-pointer ${
          hasActiveChild ? "text-[#f2f3ee]" : ""
        }`}
        style={{ background: "transparent", border: "none" }}
      >
        <MoreHorizontal size={17} strokeWidth={1.85} aria-hidden="true" />
        {attention ? (
          <span className={dotToneClass(attention.tone)} aria-hidden="true" />
        ) : null}
      </button>

      {menuOpen
        ? (() => {
            const flyoutNode = (
              <div
                ref={flyoutRef}
                role="menu"
                data-testid="spark-rail-more-flyout"
                aria-label="Secondary navigation"
                className="spark-dark-surface spark-rail-flyout spark-scale spark-scroll-thin fixed left-[78px] z-[85] w-[252px] max-h-[min(72vh,460px)] overflow-y-auto rounded-xl p-1.5"
                style={{
                  top: panelTop,
                  background: "var(--spark-obsidian-elev, #131519)",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                  fontFamily: "var(--spark-font-sans, var(--font-body))",
                  boxShadow:
                    "0 20px 48px rgba(0, 0, 0, 0.52), 0 0 0 1px rgba(255, 255, 255, 0.04)",
                }}
              >
                {sections.map((section, idx) => {
                  const sectionTitle =
                    isClient && section.clientTitle ? section.clientTitle : section.title;
                  return (
                    <div
                      key={section.title}
                      className={idx > 0 ? "mt-1.5 pt-1.5" : ""}
                      style={
                        idx > 0
                          ? { borderTop: "1px solid rgba(255, 255, 255, 0.08)" }
                          : undefined
                      }
                    >
                      <div
                        className="px-2.5 py-1 text-xs font-medium select-none"
                        style={{ color: "rgba(242, 243, 238, 0.48)" }}
                      >
                        {sectionTitle}
                      </div>
                      <div className="space-y-0.5">
                        {section.items.map((item) => {
                          const effectiveTo =
                            isClient && item.clientTo ? item.clientTo : item.to;
                          const active =
                            Boolean(effectiveTo) && effectiveTo === activePath;
                          const Icon = item.Icon;
                          const label =
                            isClient && item.clientLabel ? item.clientLabel : item.label;
                          const rowClass =
                            "w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-[8px] text-[13px] transition-colors cursor-pointer text-left no-underline";
                          const rowStyle: React.CSSProperties = {
                            background: active
                              ? "rgba(255, 255, 255, 0.1)"
                              : "transparent",
                            color: active
                              ? "#f2f3ee"
                              : "rgba(242, 243, 238, 0.78)",
                            fontWeight: active ? 600 : 500,
                          };
                          const rowInner = (
                            <>
                              <Icon
                                size={15}
                                strokeWidth={1.75}
                                className="shrink-0 opacity-85"
                                aria-hidden="true"
                              />
                              <span className="truncate flex-1">{label}</span>
                              {item.chip && !item.chip.quiet ? (
                                <span className={`nav-badge ${badgeClass(item.chip.tone)}`}>
                                  {item.chip.text}
                                </span>
                              ) : null}
                            </>
                          );
                          if (item.stub || !effectiveTo) {
                            return (
                              <button
                                key={item.label}
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenuOpen(false);
                                  onStub(item.label);
                                }}
                                className={`${rowClass} hover:bg-white/[0.07]`}
                                style={{ ...rowStyle, border: "none" }}
                              >
                                {rowInner}
                              </button>
                            );
                          }
                          return (
                            <Link
                              key={item.label}
                              to={effectiveTo}
                              role="menuitem"
                              onClick={() => {
                                setMenuOpen(false);
                                setOpen(false);
                              }}
                              onPointerEnter={() => prefetchRouteChunk(effectiveTo)}
                              className={`${rowClass} hover:bg-white/[0.07]`}
                              style={rowStyle}
                            >
                              {rowInner}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
            if (typeof document !== "undefined" && document.body) {
              return createPortal(flyoutNode, document.body);
            }
            return flyoutNode;
          })()
        : null}
    </div>
  );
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
      <div className="spark-rail-section">
        <div className="nav-section select-none" aria-hidden="true">
          <span>{title}</span>
        </div>
        <div className="spark-rail-section-items space-y-0.5 px-1">
          {section.items.map((item) => (
            <NavRow
              key={item.label}
              item={item}
              activePath={activePath}
              collapsedRail={collapsedRail}
              onStub={onStub}
              isClient={isClient}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={isOpen ? "spark-rail-section" : "spark-sidebar-expand-only"}>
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
        <div className="spark-rail-section-items space-y-0.5 px-1">
          {section.items.map((item) => (
            <NavRow
              key={item.label}
              item={item}
              activePath={activePath}
              collapsedRail={collapsedRail}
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
  collapsedRail?: boolean;
  onStub: (label: string) => void;
  isClient?: boolean;
}> = ({ item, activePath, collapsedRail = false, onStub, isClient }) => {
  const { setOpen } = useMobileNav();
  const { showTip, hideTip } = useContext(RailTipContext);
  const effectiveTo =
    isClient && item.clientTo ? item.clientTo : item.to;
  const active = Boolean(effectiveTo) && effectiveTo === activePath;
  const cls = `nav-item ${active ? "active" : ""}`;
  const Icon = item.Icon;
  const label = isClient && item.clientLabel ? item.clientLabel : item.label;
  const tipPayload: RailTipPayload = {
    label,
    badgeText: item.chip?.text,
    badgeTone: item.chip?.tone,
    quietBadge: item.chip?.quiet,
  };
  const showDot = collapsedRail && Boolean(item.chip && !item.chip.quiet);
  const content = (
    <>
      <span
        className="shrink-0 flex items-center justify-center"
        style={{ width: 22, opacity: active ? 1 : 0.85 }}
        aria-hidden
      >
        <Icon size={16} strokeWidth={active ? 1.95 : 1.75} />
      </span>
      <span className="min-w-0 flex-1 spark-sidebar-label">
        <span className="block truncate">{label}</span>
        {item.hint ? (
          <span
            className="block truncate text-xs font-normal leading-tight mt-0.5"
            style={{ color: "rgba(242, 243, 238, 0.5)" }}
          >
            {item.hint}
          </span>
        ) : null}
      </span>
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
      {showDot && item.chip ? (
        <span className={dotToneClass(item.chip.tone)} aria-hidden="true" />
      ) : null}
    </>
  );
  if (item.stub || !effectiveTo) {
    return (
      <button
        type="button"
        onClick={() => onStub(item.label)}
        className={cls}
        title={collapsedRail ? undefined : label}
        aria-label={label}
        onMouseEnter={(e) => {
          if (collapsedRail) showTip(e.currentTarget, tipPayload);
        }}
        onMouseLeave={() => {
          if (collapsedRail) hideTip();
        }}
        onFocus={(e) => {
          if (collapsedRail) showTip(e.currentTarget, tipPayload, true);
        }}
        onBlur={() => {
          if (collapsedRail) hideTip();
        }}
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
      title={collapsedRail ? undefined : label}
      aria-label={label}
      onClick={() => {
        hideTip(true);
        setOpen(false);
      }}
      onPointerEnter={warmTarget}
      onMouseEnter={(e) => {
        warmTarget();
        if (collapsedRail) showTip(e.currentTarget, tipPayload);
      }}
      onMouseLeave={() => {
        if (collapsedRail) hideTip();
      }}
      onFocus={(e) => {
        warmTarget();
        if (collapsedRail) showTip(e.currentTarget, tipPayload, true);
      }}
      onBlur={() => {
        if (collapsedRail) hideTip();
      }}
    >
      {content}
    </Link>
  );
};

const onStub = (label: string) => {
  useAlertStore.getState().showAlert(`${label} ships in a later phase.`, "info");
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
  const chatUnread = useChatUnreadCount(AMBASSADOR_APP_TOOLS_ENABLED);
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
  const { hideTip } = useContext(RailTipContext);

  return (
    <nav
      className="spark-rail-nav flex-1 min-h-0 overflow-y-auto px-2 pt-1.5 pb-4 hide-scroll"
      style={{ scrollPaddingBottom: 16 }}
      onScroll={() => {
        if (collapsed) hideTip(true);
      }}
    >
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
          className="mx-2 my-1.5 spark-sidebar-expand-only"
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
      {collapsed ? (
        <RailMoreFlyout
          sections={secondarySections}
          activePath={activePath}
          onStub={onStub}
          isClient={isClient}
        />
      ) : null}
    </nav>
  );
};

export const SparkSidebar: React.FC = () => {
  const { user, token, tenantId, tenantUuid, tenantMeta, tenantSlug, workspaceRole } =
    useAuthStore();
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { isClient, setRole, canToggleRole } = useSparkRole();
  const unreadNotifications = useNotificationBellStore((s) => s.unread);
  const openNotifications = useNotificationBellStore((s) => s.setOpen);
  const [territorySheetOpen, setTerritorySheetOpen] = useState(false);
  const appearance = useAppearance();
  const workspaceEpoch = useWorkspaceEpoch();
  const { open, setOpen, collapsed, toggleCollapsed } = useMobileNav();
  const [railTip, setRailTip] = useState<RailTipState | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountMenuPos, setAccountMenuPos] = useState<{
    left: number;
    bottom: number;
  }>({ left: 12, bottom: 72 });
  const accountContainerRef = useRef<HTMLDivElement | null>(null);
  const accountTriggerRef = useRef<HTMLButtonElement | null>(null);
  const accountFlyoutRef = useRef<HTMLDivElement | null>(null);
  const showTimerRef = useRef<number | null>(null);
  const warmUntilRef = useRef<number>(0);

  useDismissableLayer(accountOpen, () => setAccountOpen(false), accountContainerRef, {
    priority: LAYER_PRIORITY.MENU,
    ignoreRefs: [accountFlyoutRef],
  });

  const clearTipTimers = useCallback(() => {
    if (showTimerRef.current !== null) {
      window.clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
  }, []);

  const hideTip = useCallback(
    (immediate = false) => {
      clearTipTimers();
      if (!immediate) {
        warmUntilRef.current = Date.now() + 320;
      } else {
        warmUntilRef.current = 0;
      }
      setRailTip((prev) => (prev ? { ...prev, visible: false } : null));
    },
    [clearTipTimers],
  );

  const showTip = useCallback(
    (el: HTMLElement, payload: RailTipPayload, immediate = false) => {
      if (!collapsed) return;
      clearTipTimers();
      const rect = el.getBoundingClientRect();
      const top = Math.round(rect.top + rect.height / 2);
      const isWarm = immediate || Date.now() < warmUntilRef.current;
      if (isWarm) {
        warmUntilRef.current = Date.now() + 320;
        setRailTip({ ...payload, top, visible: true });
        return;
      }
      showTimerRef.current = window.setTimeout(() => {
        warmUntilRef.current = Date.now() + 320;
        setRailTip({ ...payload, top, visible: true });
        showTimerRef.current = null;
      }, 120);
    },
    [collapsed, clearTipTimers],
  );

  useEffect(() => {
    if (!collapsed) {
      clearTipTimers();
      warmUntilRef.current = 0;
      setRailTip(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hideTip(true);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTipTimers();
    };
  }, [collapsed, clearTipTimers, hideTip]);

  const railTipCtx = useMemo(
    () => ({ showTip, hideTip }),
    [showTip, hideTip],
  );

  const handleToggleCollapsed = useCallback(() => {
    hideTip(true);
    toggleCollapsed();
  }, [hideTip, toggleCollapsed]);

  const handleCompactWorkspaceHover = useCallback(
    (el: HTMLElement, label: string, meta?: string) => {
      showTip(el, {
        label,
        badgeText: meta,
        quietBadge: true,
      });
    },
    [showTip],
  );

  const handleCompactWorkspaceLeave = useCallback(() => {
    hideTip();
  }, [hideTip]);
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

  // A view-only login has no agency links, and the server turns its question down.
  const viewOnly = useViewOnly();
  const viewOnlyPending = useViewOnlyPending();
  useEffect(() => {
    if (!isClient || !token || viewOnly || viewOnlyPending) {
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
  }, [isClient, token, tenantId, tenantUuid, workspaceEpoch, viewOnly, viewOnlyPending]);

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
        (it) =>
          !it.to ||
          (!MULTI_AGENCY_SIDEBAR_PATHS.has(it.to) && it.to !== "/demo-costs"),
      );
    }
    if (viewOnly) items = items.filter((it) => !viewOnlyPageKind(it.to));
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
      Icon: Compass,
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
      className="spark-tenant-single flex items-center gap-2 px-3 py-2 rounded-[8px]"
      style={{
        background: "rgba(var(--spark-ink-rgb),0.025)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <span
        className="w-5 h-5 rounded-[6px] text-xs leading-none font-semibold flex items-center justify-center shrink-0"
        style={{
          background: "rgba(var(--spark-accent-rgb),0.12)",
          color: "var(--spark-lime)",
          boxShadow: "inset 0 0 0 1px rgba(var(--spark-ink-rgb),0.16)",
        }}
      >
        {tenantDisplay.slice(0, 2).toUpperCase()}
      </span>
      <span
        className="spark-tenant-label text-sm truncate flex-1"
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
    <nav
      className="spark-rail-nav flex-1 min-h-0 overflow-y-auto px-2 pt-1.5 pb-4 hide-scroll"
      style={{ scrollPaddingBottom: 16 }}
    >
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
          className="mx-2 my-1.5 spark-sidebar-expand-only"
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
      {collapsed ? (
        <RailMoreFlyout
          sections={secondaryFallback}
          activePath={activePath}
          onStub={onStub}
          isClient={isClient}
        />
      ) : null}
    </nav>
  );

  const ctaLabel = "Create Request";
  const userName = user?.firstName ?? user?.email ?? "User";
  const userFullName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ") || userName;
  const userRoleLabel = isClient ? "Client view" : "Ignite Productions";

  const toggleAccountMenu = () => {
    hideTip(true);
    setAccountOpen((prev) => {
      if (!prev && accountTriggerRef.current && typeof window !== "undefined") {
        const rect = accountTriggerRef.current.getBoundingClientRect();
        const bottom = Math.max(
          16,
          Math.round(window.innerHeight - rect.top + 8),
        );
        const left = collapsed
          ? 78
          : Math.max(12, Math.round(rect.left));
        setAccountMenuPos({
          left,
          bottom: collapsed ? Math.max(16, Math.round(window.innerHeight - rect.bottom)) : bottom,
        });
      }
      return !prev;
    });
  };

  return (
    <RailTipContext.Provider value={railTipCtx}>
      <aside
        className={[
          "spark-sidebar spark-dark-surface shrink-0 flex flex-col h-dvh min-h-0 w-64",
          collapsed ? "is-collapsed md:w-[4.5rem]" : "md:w-64",
          "fixed inset-y-0 left-0 z-50 backdrop-blur-md md:backdrop-blur-none transition-[width,transform] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:sticky md:top-0 md:bottom-auto md:translate-x-0 md:z-40",
          open ? "translate-x-0" : "-translate-x-full md:translate-x-0",
        ].join(" ")}
        style={{
          background: "var(--spark-obsidian-elev, #131519)",
          borderRight: "1px solid rgba(255, 255, 255, 0.1)",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
        aria-label="Main navigation"
      >
        {/* Whisper-quiet clickable rail edge seam for fluid desktop toggle */}
        <div
          role="presentation"
          aria-hidden="true"
          onClick={handleToggleCollapsed}
          className="spark-sidebar-edge-handle"
        />

        {/* Brand header — aligned to 58px desktop studio topbar height.
            Expanded shows the full white Spark wordmark + collapse button;
            collapsed shows the crisp vector /favicon.svg monogram that smoothly
            morphs into PanelLeftOpen on hover/focus. */}
        <div
          className={`spark-sidebar-brand h-[58px] shrink-0 flex items-center gap-2 ${
            collapsed
              ? "md:px-0 md:justify-center px-5 justify-between"
              : "px-5 justify-between"
          }`}
          style={{ borderBottom: "1px solid rgba(255, 255, 255, 0.08)" }}
        >
          <img
            src="/legal/spark-logo.png"
            alt="Spark by Ignite"
            className={collapsed ? "md:hidden block" : "block"}
            style={{
              height: 26,
              width: "auto",
              filter: "invert(1) hue-rotate(180deg)",
            }}
          />
          {collapsed ? (
            <button
              type="button"
              data-testid="sidebar-collapse-toggle"
              onClick={handleToggleCollapsed}
              onMouseEnter={(e) =>
                showTip(e.currentTarget, {
                  label: "Expand sidebar",
                  shortcut: "[",
                })
              }
              onMouseLeave={() => hideTip()}
              onFocus={(e) =>
                showTip(
                  e.currentTarget,
                  { label: "Expand sidebar", shortcut: "[" },
                  true,
                )
              }
              onBlur={() => hideTip()}
              className="spark-sidebar-brand-toggle spark-focus-ring hidden md:inline-flex relative items-center justify-center w-[38px] h-[38px] rounded-[10px] cursor-pointer"
              style={{ background: "transparent", border: "none", padding: 0 }}
              aria-label="Expand sidebar ([)"
            >
              <span className="spark-sidebar-glyph" aria-hidden="true">
                <img src="/favicon.svg" alt="" width={32} height={32} />
              </span>
              <span className="spark-sidebar-glyph-expand" aria-hidden="true">
                <PanelLeftOpen size={17} strokeWidth={1.85} />
              </span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="sidebar-collapse-toggle"
              onClick={handleToggleCollapsed}
              className="hidden md:inline-flex items-center justify-center rounded-lg p-2 transition hover:bg-white/10 cursor-pointer"
              style={{ color: "rgba(255,255,255,0.72)" }}
              aria-label="Collapse sidebar ([)"
              title="Collapse sidebar ([)"
            >
              <PanelLeftClose size={16} strokeWidth={1.75} />
            </button>
          )}
          <button
            type="button"
            className="md:hidden inline-flex items-center justify-center rounded-lg hover:bg-white/10 text-[#f2f3ee] transition-colors shrink-0 cursor-pointer"
            style={{
              minWidth: "var(--spark-hit, 44px)",
              minHeight: "var(--spark-hit, 44px)",
              background: "transparent",
              border: "none",
            }}
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Unified workspace switcher — full searchable dropdown when expanded
            or in mobile drawer; compact 38×38 brand avatar + floating flyout
            when collapsed on desktop. */}
        <div
          className="spark-sidebar-workspace px-3 py-2.5 shrink-0"
          style={{ borderBottom: "1px solid rgba(255, 255, 255, 0.08)" }}
        >
          <ErrorBoundary fallback={tenantFallback}>
            <Suspense fallback={tenantFallback}>
              <TenantPicker
                compactRail={collapsed}
                onCompactHover={handleCompactWorkspaceHover}
                onCompactLeave={handleCompactWorkspaceLeave}
              />
            </Suspense>
          </ErrorBoundary>
        </div>

        <CanEdit>
        <div className="spark-sidebar-cta-wrap px-3 pt-2.5 pb-1 shrink-0">
          <Link
            to="/requests/create"
            title={ctaLabel}
            aria-label={ctaLabel}
            onClick={() => {
              hideTip(true);
              setOpen(false);
            }}
            onPointerEnter={() => prefetchRouteChunk("/requests/create")}
            onMouseEnter={(e) => {
              prefetchRouteChunk("/requests/create");
              if (collapsed) showTip(e.currentTarget, { label: ctaLabel });
            }}
            onMouseLeave={() => {
              if (collapsed) hideTip();
            }}
            onFocus={(e) => {
              prefetchRouteChunk("/requests/create");
              if (collapsed) showTip(e.currentTarget, { label: ctaLabel }, true);
            }}
            onBlur={() => {
              if (collapsed) hideTip();
            }}
            className="spark-sidebar-cta"
          >
            <Plus size={16} strokeWidth={2.2} className="shrink-0" />
            <span className="spark-sidebar-label truncate">{ctaLabel}</span>
          </Link>
        </div>
        </CanEdit>

        {/* Phones have no room for these in the top bar. */}
        <div className="md:hidden px-3 pb-1 shrink-0">
          <button
            type="button"
            data-testid="sidebar-notifications"
            onClick={() => {
              setOpen(false);
              openNotifications(true);
            }}
            className="spark-focus-ring w-full flex items-center gap-2.5 min-h-[var(--spark-hit,44px)] px-2.5 rounded-[8px] text-sm text-left cursor-pointer hover:bg-white/[0.07]"
            style={{ background: "transparent", border: "none", color: "#f2f3ee" }}
          >
            <Bell size={16} strokeWidth={1.85} className="shrink-0 opacity-75" aria-hidden="true" />
            <span className="flex-1">Notifications</span>
            {unreadNotifications > 0 ? (
              <span className="text-xs font-semibold tab-num">
                {unreadNotifications} unread
              </span>
            ) : null}
          </button>
          {isClient && pageUsesTerritory(pathname) ? (
            <TerritoryMobileMenuSection
              onEdit={() => {
                setOpen(false);
                setTerritorySheetOpen(true);
              }}
              onToggleDone={() => setOpen(false)}
            />
          ) : null}
        </div>

        {/* Nav — collapsed by default except pinned groups and the section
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

        {/* Footer — hidden on desktop when expanded so the top-right account
            menu stays the single account trigger (also gives Workspace extra
            breathing room on 1440×900). Kept on mobile drawer and as the quiet
            expand trigger on the collapsed desktop rail. */}
        <div
          ref={accountContainerRef}
          className={`spark-sidebar-footer px-3 py-3 shrink-0 flex items-center gap-2 ${
            collapsed ? "" : "md:hidden"
          }`}
          style={{ borderTop: "1px solid rgba(255, 255, 255, 0.08)" }}
        >
          {collapsed ? (
            <button
              type="button"
              data-testid="sidebar-footer-expand"
              onClick={handleToggleCollapsed}
              onMouseEnter={(e) =>
                showTip(e.currentTarget, {
                  label: "Expand sidebar",
                  shortcut: "[",
                })
              }
              onMouseLeave={() => hideTip()}
              onFocus={(e) =>
                showTip(
                  e.currentTarget,
                  { label: "Expand sidebar", shortcut: "[" },
                  true,
                )
              }
              onBlur={() => hideTip()}
              aria-label="Show full navigation"
              className="hidden md:inline-flex spark-focus-ring items-center justify-center w-[34px] h-[34px] rounded-[9px] transition-colors hover:bg-white/10 active:scale-95 cursor-pointer"
              style={{
                background: "transparent",
                border: "none",
                color: "rgba(255, 255, 255, 0.56)",
              }}
            >
              <PanelLeftOpen size={15} strokeWidth={1.8} />
            </button>
          ) : null}
          <button
            ref={accountTriggerRef}
            type="button"
            data-testid="sidebar-account-trigger"
            aria-haspopup="menu"
            aria-expanded={accountOpen}
            aria-label={`Account menu for ${userFullName}`}
            onClick={toggleAccountMenu}
            onMouseEnter={(e) => {
              if (collapsed && !accountOpen) {
                showTip(e.currentTarget, {
                  label: userName,
                  badgeText: userRoleLabel,
                  quietBadge: true,
                });
              }
            }}
            onMouseLeave={() => {
              if (collapsed) hideTip();
            }}
            onFocus={(e) => {
              if (collapsed && !accountOpen) {
                showTip(
                  e.currentTarget,
                  {
                    label: userName,
                    badgeText: userRoleLabel,
                    quietBadge: true,
                  },
                  true,
                );
              }
            }}
            onBlur={() => {
              if (collapsed) hideTip();
            }}
            className={`md:hidden spark-focus-ring flex items-center gap-3 rounded-[10px] text-left transition-colors hover:bg-white/[0.07] cursor-pointer ${
              collapsed
                ? "p-1 -m-1 flex-1 min-w-0"
                : "flex-1 min-w-0 p-1.5 -m-1.5"
            }`}
            style={{ background: "transparent", border: "none", color: "inherit" }}
          >
            <span className="spark-avatar shrink-0" aria-hidden="true">
              {initial}
            </span>
            <span className="flex-1 min-w-0 spark-sidebar-expand-only">
              <span className="block text-sm font-semibold truncate">
                {userName}
              </span>
              <span
                className="block text-xs truncate"
                style={{ color: "rgba(242, 243, 238, 0.56)" }}
              >
                {userRoleLabel}
              </span>
            </span>
          </button>
        </div>

        {accountOpen
          ? (() => {
              const sidebarUnseenNews = hasUnseenWhatsNewBadge(isClient);
              const menuNode = (
                <div
                  ref={accountFlyoutRef}
                  role="menu"
                  data-testid="sidebar-account-menu"
                  aria-label="Account actions"
                  className="spark-dark-surface spark-rail-flyout fixed z-[85] w-60 rounded-xl p-1.5"
                  style={{
                    left: accountMenuPos.left,
                    bottom: accountMenuPos.bottom,
                    background: "var(--spark-obsidian-elev, #131519)",
                    color: "#f2f3ee",
                    border: "1px solid rgba(255, 255, 255, 0.1)",
                    fontFamily: "var(--spark-font-sans, var(--font-body))",
                    boxShadow:
                      "0 20px 48px rgba(0, 0, 0, 0.52), 0 0 0 1px rgba(255, 255, 255, 0.04)",
                  }}
                >
                  <div className="px-2.5 py-2">
                    <p className="text-sm font-semibold truncate text-[#f2f3ee]">
                      {userFullName}
                    </p>
                    {user?.email ? (
                      <p
                        className="text-xs truncate"
                        style={{ color: "rgba(242, 243, 238, 0.58)" }}
                      >
                        {user.email}
                      </p>
                    ) : null}
                    <p
                      className="text-xs mt-1 truncate"
                      style={{ color: "rgba(242, 243, 238, 0.48)" }}
                    >
                      {userRoleLabel}
                    </p>
                  </div>
                  <div
                    className="my-1"
                    style={{ borderTop: "1px solid rgba(255, 255, 255, 0.08)" }}
                  />
                  <div className="space-y-0.5">
                    {canToggleRole ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          setOpen(false);
                          setRole(isClient ? "admin" : "client");
                          navigate(isClient ? "/" : "/client-dashboard");
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-white/[0.08] cursor-pointer"
                        style={{ background: "transparent", border: "none", color: "#f2f3ee" }}
                      >
                        <ArrowLeftRight size={14} strokeWidth={1.85} className="shrink-0 opacity-75" aria-hidden="true" />
                        <span>{isClient ? "View as admin" : "View as client"}</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        setOpen(false);
                        window.dispatchEvent(
                          new CustomEvent("spark:open-info-panel", {
                            detail: "whatsNew",
                          }),
                        );
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-white/[0.08] cursor-pointer"
                      style={{ background: "transparent", border: "none", color: "#f2f3ee" }}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Megaphone size={14} strokeWidth={1.85} className="shrink-0 opacity-75" aria-hidden="true" />
                        <span className="truncate">What's new</span>
                      </span>
                      {sidebarUnseenNews ? (
                        <span
                          className="text-xs font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                          style={{
                            background: "var(--spark-orange, #d9480f)",
                            color: "var(--spark-badge-alert-ink, #ffffff)",
                          }}
                        >
                          New
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        setOpen(false);
                        window.dispatchEvent(
                          new CustomEvent("spark:open-info-panel", {
                            detail: "shortcuts",
                          }),
                        );
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-white/[0.08] cursor-pointer"
                      style={{ background: "transparent", border: "none", color: "#f2f3ee" }}
                    >
                      <Keyboard size={14} strokeWidth={1.85} className="shrink-0 opacity-75" aria-hidden="true" />
                      <span>Keyboard shortcuts</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        setOpen(false);
                        navigate("/email-preferences");
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-white/[0.08] cursor-pointer"
                      style={{ background: "transparent", border: "none", color: "#f2f3ee" }}
                    >
                      <Mail size={14} strokeWidth={1.85} className="shrink-0 opacity-75" aria-hidden="true" />
                      <span>Email preferences</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAppearance(appearance === "light" ? "dark" : "light");
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-white/[0.08] cursor-pointer"
                      style={{ background: "transparent", border: "none", color: "#f2f3ee" }}
                    >
                      <span className="flex items-center gap-2.5">
                        {appearance === "light" ? (
                          <Sun size={14} strokeWidth={1.85} className="shrink-0 opacity-75" aria-hidden="true" />
                        ) : (
                          <Moon size={14} strokeWidth={1.85} className="shrink-0 opacity-75" aria-hidden="true" />
                        )}
                        <span>Appearance</span>
                      </span>
                      <span
                        className="text-xs"
                        style={{ color: "rgba(242, 243, 238, 0.58)" }}
                      >
                        {appearance === "light" ? "Light" : "Dark"}
                      </span>
                    </button>
                    <Suspense fallback={null}>
                      <PublicLinkMenuItem
                        onDone={() => {
                          setAccountOpen(false);
                          setOpen(false);
                        }}
                        className="hover:bg-white/[0.08]"
                      />
                    </Suspense>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountOpen(false);
                        setOpen(false);
                        navigate("/help");
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-white/[0.08] cursor-pointer"
                      style={{ background: "transparent", border: "none", color: "#f2f3ee" }}
                    >
                      <HelpCircle size={14} strokeWidth={1.85} className="shrink-0 opacity-75" aria-hidden="true" />
                      <span>Help &amp; Support</span>
                    </button>
                    <a
                      role="menuitem"
                      href={feedbackMailto({
                        pageTitle: routeTitleFor(pathname, { isClient })?.title ?? "Spark",
                        // Path only — query strings can carry filter values.
                        pageUrl: `${window.location.origin}${pathname}`,
                        clientName: tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug),
                      })}
                      onClick={() => {
                        setAccountOpen(false);
                        setOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-white/[0.08] cursor-pointer"
                      style={{ textDecoration: "none", color: "#f2f3ee" }}
                    >
                      <MessageSquare size={14} strokeWidth={1.85} className="shrink-0 opacity-75" aria-hidden="true" />
                      <span>Send feedback</span>
                    </a>
                  </div>
                  <div
                    className="my-1"
                    style={{ borderTop: "1px solid rgba(255, 255, 255, 0.08)" }}
                  />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAccountOpen(false);
                      setOpen(false);
                      logout();
                      navigate("/login");
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-white/[0.08] text-[#f2f3ee] hover:text-[#ff7a7a] cursor-pointer"
                    style={{ background: "transparent", border: "none" }}
                  >
                    <LogOut size={14} strokeWidth={1.85} className="shrink-0" aria-hidden="true" />
                    <span>Log out</span>
                  </button>
                </div>
              );
              if (typeof document !== "undefined" && document.body) {
                return createPortal(menuNode, document.body);
              }
              return menuNode;
            })()
          : null}

        {collapsed ? <RailTooltip tip={railTip} /> : null}
      </aside>
      {isClient && territorySheetOpen ? (
        <Suspense fallback={null}>
          <LazyTerritoryMobileSheet
            open={territorySheetOpen}
            onOpenChange={setTerritorySheetOpen}
          />
        </Suspense>
      ) : null}
    </RailTipContext.Provider>
  );
};

export default SparkSidebar;
