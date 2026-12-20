import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import {
  crumbHidesRepeatedParent,
  documentTitleFor,
  humanizeSegment,
  routeTitleFor,
} from "./routeTitles";
import {
  feedbackMailto,
  hasUnseenWhatsNewBadge,
  markWhatsNewBadgeSeen,
} from "./whatsNewBadge";
import { useLocation, useNavigate } from "react-router";
import {
  Check,
  ChevronDown,
  HelpCircle,
  Keyboard,
  Link2,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Sun,
} from "lucide-react";
import { LeafTabs } from "@/motion/LeafTabs";
import { useAuthStore } from "@/store/authStore";
import NotificationBell from "./NotificationBell";
import useSparkRole from "@/hooks/useSparkRole";
import { shouldRedirectRootToClientDashboard } from "@/hooks/sparkRoleAccess";
import { looksLikeRouteId, usePageCrumb } from "./pageCrumb";
import { dispatchOpenJump } from "@/motion/opsMotion";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import { SparkEmblem } from "@/components/ai/SparkEmblem";
import { publicFormCtaLabel } from "./publicFormCtaLabel";
import { usePublicFormLink } from "@/hooks/usePublicFormLink";
import { useMobileNav } from "./MobileNavContext";
import { TenantLogo } from "./TenantLogo.tsx";
import { setAppearance, useAppearance } from "@/theme/appearance";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  TerritoryControl,
  TerritoryMobileMenuSection,
} from "./TerritoryControl";
import DistributorScopeBadge from "./DistributorScopeBadge";

/**
 * Spark v2 topbar — wireframe-faithful version of spark-demo/index.html
 * lines 467–490.
 *
 *   spark.app / DASHBOARD                         [Search ⌘K] [Admin|Client] avatar Logout
 */

type Role = "admin" | "client";

type CrumbParts = { parent: string; current: string };

const useBreadcrumb = (isClient: boolean): CrumbParts => {
  const { pathname } = useLocation();
  const pageCrumb = usePageCrumb();
  return useMemo(() => {
    if (pageCrumb) {
      return { parent: pageCrumb.parent, current: pageCrumb.title };
    }
    const known = routeTitleFor(pathname, { isClient });
    if (known) return { parent: known.parent, current: known.title };
    const parts = pathname.split("/").filter(Boolean);
    const last = parts[parts.length - 1] ?? "";
    if (looksLikeRouteId(last)) {
      const parent = parts[parts.length - 2] ?? "page";
      return {
        parent: humanizeSegment(parent),
        current: "Detail",
      };
    }
    const current = humanizeSegment(last);
    const parent =
      parts.length > 1 ? humanizeSegment(parts[parts.length - 2]) : "Spark";
    return { parent, current };
  }, [pathname, pageCrumb, isClient]);
};

/**
 * Account-menu twin of the public request / check-in link, so it stays
 * one click away without crowding the topbar.
 */
function PublicLinkMenuItem({ onDone }: { onDone: () => void }) {
  const publicForm = usePublicFormLink();
  const [copied, setCopied] = useState(false);
  if (!publicForm?.url) return null;
  const label = publicFormCtaLabel(publicForm.kind);
  return (
    <button
      type="button"
      role="menuitem"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(publicForm.url ?? "");
          setCopied(true);
          window.setTimeout(onDone, 900);
        } catch {
          window.open(publicForm.url ?? "", "_blank", "noopener,noreferrer");
          onDone();
        }
      }}
      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
      style={{ color: "var(--spark-text)" }}
    >
      {copied ? (
        <Check
          size={14}
          strokeWidth={1.85}
          className="shrink-0"
          style={{ color: "var(--spark-ok-ink)" }}
          aria-hidden="true"
        />
      ) : (
        <Link2
          size={14}
          strokeWidth={1.85}
          className="shrink-0"
          style={{ color: "var(--spark-text-meta)" }}
          aria-hidden="true"
        />
      )}
      <span className="truncate">
        {copied ? "Link copied" : `Copy ${label.toLowerCase()}`}
      </span>
    </button>
  );
}

const loadTopbarInfoModal = () => import("./TopbarInfoModal");
const LazyTopbarInfoModal = lazy(loadTopbarInfoModal);
const LazyTerritoryMobileSheet = lazy(() => import("./TerritoryMobileSheet"));

const ROLE_TAB_OPTIONS = [
  { key: "admin" as const, label: "Admin", title: "Ignite admin workspace view" },
  { key: "client" as const, label: "Client", title: "Preview brand client view" },
] as const;

export const SparkTopbar: React.FC = () => {
  const { user, tenantId, tenantMeta, tenantSlug } = useAuthStore();
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { role, isClient, setRole, canToggleRole } = useSparkRole();
  const crumb = useBreadcrumb(isClient);
  const { current: crumbCurrent, parent: crumbParent } = crumb;
  // Browser tab title follows the page, so several Spark tabs are tellable apart.
  useEffect(() => {
    const page =
      crumbCurrent === "Detail"
        ? `${crumbParent} detail`
        : crumbCurrent === "Recap Detail"
          ? "Recap detail"
          : crumbCurrent;
    document.title = documentTitleFor(page);
  }, [crumbCurrent, crumbParent]);
  const { toggle: toggleNav } = useMobileNav();
  const initial = (user?.firstName ?? user?.email ?? "U")
    .charAt(0)
    .toUpperCase();

  useEffect(() => {
    if (shouldRedirectRootToClientDashboard(user, role, pathname)) {
      navigate("/client-dashboard", { replace: true });
    }
  }, [user, role, pathname, navigate]);

  // Account menu (avatar). On phones it also holds the Admin/Client
  // preview toggle and Logout so the bar stays on one row.
  const [menuOpen, setMenuOpen] = useState(false);
  const appearance = useAppearance();
  const menuRef = useRef<HTMLDivElement | null>(null);
  useDismissableLayer(menuOpen, () => setMenuOpen(false), menuRef, {
    priority: LAYER_PRIORITY.MENU,
  });
  const clientName = tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug);
  const [territorySheetOpen, setTerritorySheetOpen] = useState(false);
  const [panel, setPanel] = useState<null | "whatsNew" | "shortcuts">(null);
  const [unseenNews, setUnseenNews] = useState(() => hasUnseenWhatsNewBadge(isClient));
  // Staff vs client feeds can tip on different ids; recompute when Admin/Client toggles.
  useEffect(() => {
    setUnseenNews(hasUnseenWhatsNewBadge(isClient));
  }, [isClient]);
  useEffect(() => {
    if (menuOpen) {
      void loadTopbarInfoModal().catch(() => {});
    }
  }, [menuOpen]);
  const openPanel = useCallback(
    (which: "whatsNew" | "shortcuts") => {
      setMenuOpen(false);
      setPanel(which);
      if (which === "whatsNew") {
        markWhatsNewBadgeSeen(isClient);
        setUnseenNews(false);
      }
    },
    [isClient],
  );

  useEffect(() => {
    const onOpenInfoPanel = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (detail === "whatsNew" || detail === "shortcuts") {
        openPanel(detail);
      }
    };
    window.addEventListener("spark:open-info-panel", onOpenInfoPanel);
    return () => {
      window.removeEventListener("spark:open-info-panel", onOpenInfoPanel);
    };
  }, [openPanel]);

  const onLogout = () => {
    logout();
    navigate("/login");
  };

  const onRole = (next: Role) => {
    setRole(next);
    navigate(next === "client" ? "/client-dashboard" : "/");
  };

  const openJump = (el: HTMLElement) => {
    dispatchOpenJump(el);
  };

  const warmAskSpark = () => {
    void (isClient
      ? import("@/components/ai/BrandChatPanel")
      : import("@/components/ai/AskAiModal")
    ).catch(() => {});
  };

  return (
    <header
      className="sticky top-0 z-30 min-h-[48px] md:min-h-[51px] px-3 sm:px-6 py-1.5 flex items-center justify-between gap-2 sm:gap-3 flex-nowrap"
      style={{
        background: "color-mix(in srgb, var(--spark-bg) 92%, transparent)",
        borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
        WebkitBackdropFilter: "saturate(180%) blur(16px)",
        backdropFilter: "saturate(180%) blur(16px)",
      }}
    >
      {/* Left: menu + quiet breadcrumb + client scope controls */}
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
        <button
          type="button"
          className="md:hidden inline-flex items-center justify-center rounded-lg hover:bg-[var(--spark-surface-2)] text-spark-text transition-colors shrink-0 cursor-pointer"
          style={{
            minWidth: "var(--spark-hit, 44px)",
            minHeight: "var(--spark-hit, 44px)",
            background: "transparent",
            border: "none",
          }}
          aria-label="Open menu"
          onClick={toggleNav}
        >
          <Menu size={19} strokeWidth={1.85} />
        </button>
        {isClient ? (
          <div className="md:hidden flex items-center gap-2 min-w-0 max-w-[180px] sm:max-w-[260px] overflow-hidden">
            <div className="shrink-0 max-w-[100px] sm:max-w-[132px] overflow-hidden">
              <TenantLogo
                variant="header"
                tone={appearance === "dark" ? "dark" : "light"}
                name={clientName || tenantMeta?.requestUrlName}
                requestUrlName={tenantMeta?.requestUrlName}
                tenantSlug={tenantSlug}
                image={tenantMeta?.logo}
              />
            </div>
            <span
              className="text-xs font-medium truncate"
              data-testid="topbar-mobile-route-title"
              style={{ color: "var(--spark-text-secondary)" }}
              title={crumb.current}
            >
              {crumb.current}
            </span>
          </div>
        ) : null}
        {/* On phones staff see the client chip instead of the crumb: the
            page title sits right below and the sidebar (which names the
            client on desktop) is closed. */}
        <div
          className={`min-w-0 ${isClient || clientName ? "hidden md:block" : ""}`}
        >
        <nav className="spark-crumb spark-scale min-w-0" aria-label="Breadcrumb">
          {crumbHidesRepeatedParent(pathname, crumb.parent, crumb.current) ? null : (
            <>
              <span className="spark-crumb-root hidden sm:inline">
                {crumb.parent}
              </span>
              <span className="spark-crumb-sep hidden sm:inline" aria-hidden>
                /
              </span>
            </>
          )}
          <span
            className="spark-crumb-current truncate"
            style={{ maxWidth: "min(26vw, 280px)" }}
            title={crumb.current}
          >
            {crumb.current}
          </span>
        </nav>
        </div>

        {(!isClient || canToggleRole) && clientName ? (
          <button
            type="button"
            data-testid="topbar-mobile-tenant-pill"
            onClick={toggleNav}
            className="inline-flex md:hidden items-center gap-1 px-2 py-1 rounded-[6px] text-xs font-medium truncate max-w-[180px] sm:max-w-[240px] cursor-pointer hover:bg-[var(--spark-surface-2)] transition-colors"
            style={{
              color: "var(--spark-text)",
              border: "1px solid var(--spark-border)",
              background: "var(--spark-surface)",
            }}
            aria-label={`Workspace: ${clientName}. Open switcher`}
            title={`Working in ${clientName}. Tap to switch workspaces.`}
          >
            <span className="truncate">{clientName}</span>
            <ChevronDown size={11} strokeWidth={2} className="shrink-0 opacity-70" aria-hidden="true" />
          </button>
        ) : null}

        {isClient ? <TerritoryControl /> : null}
        {isClient ? <DistributorScopeBadge /> : null}
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Tablet quick CTA; on phones (< sm) tucked into Account menu so
            Menu, brand mark, Jump, Notifications, and Account fit cleanly. */}
        <button
          type="button"
          onClick={() => navigate("/requests/create")}
          className="hidden sm:flex md:hidden items-center gap-1.5 h-8 px-3 sm:px-3.5 rounded-[8px] text-xs font-semibold transition hover:opacity-90 active:scale-[0.99]"
          aria-label="Create Request"
          style={{
            background: "var(--spark-lime)",
            color: "var(--spark-on-accent)",
          }}
          title={
            isClient
              ? "Create a request in Spark for the current client tenant"
              : "Create a request in Spark"
          }
        >
          <span aria-hidden>+</span>
          <span>New</span>
        </button>

        <div
          className="inline-flex items-center h-8 rounded-[8px] overflow-hidden"
          style={{
            border: "1px solid var(--spark-border)",
            background: "var(--spark-surface)",
          }}
        >
          <button
            type="button"
            data-spark-jump
            onClick={(e) => openJump(e.currentTarget)}
            className="spark-focus-ring inline-flex items-center h-full gap-1.5 px-2.5 text-xs font-medium transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
            style={{
              color: "var(--spark-text-secondary)",
              background: "transparent",
              border: "none",
            }}
            aria-label="Jump to a page or recap"
          >
            <Search size={13} strokeWidth={1.85} aria-hidden="true" />
            <span className="hidden sm:inline">Jump</span>
            <span
              className="hidden lg:inline ml-1 mono-code text-xs px-1.5 py-0.5 rounded-[5px]"
              style={{
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
              }}
            >
              ⌘K
            </span>
          </button>

          {Boolean(tenantId) || !isClient ? (
            <>
              <span
                aria-hidden="true"
                className="hidden md:block self-stretch w-px shrink-0"
                style={{ background: "var(--spark-hairline, var(--spark-border))" }}
              />
              <button
                type="button"
                data-testid="ask-spark-launcher"
                onMouseEnter={warmAskSpark}
                onFocus={warmAskSpark}
                onClick={() =>
                  dispatchOpenAskSpark({
                    tenantId: tenantId ? String(tenantId) : undefined,
                  })
                }
                className="spark-focus-ring hidden md:inline-flex items-center h-full gap-1.5 px-2.5 text-xs font-medium cursor-pointer transition-colors hover:bg-[var(--spark-surface-2)] active:scale-[0.985]"
                style={{
                  color: "var(--spark-text)",
                  background: "transparent",
                  border: "none",
                }}
                aria-label="Open Ask Spark (⌘J)"
                title="Ask Spark about your program (⌘J)"
              >
                <SparkEmblem size={13} />
                <span className="leading-none">Ask Spark</span>
                <span
                  className="hidden lg:inline ml-0.5 mono-code text-xs px-1.5 py-0.5 rounded-[5px]"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  ⌘J
                </span>
              </button>
            </>
          ) : null}
        </div>

        {canToggleRole ? (
          <div className="hidden lg:flex items-center gap-1.5">
            <span
              className="hidden xl:inline text-xs font-medium whitespace-nowrap"
              style={{ color: "var(--spark-text-meta)" }}
            >
              View as
            </span>
            <LeafTabs
              ariaLabel="Workspace role view"
              value={role}
              onChange={(v) => onRole(v)}
              options={ROLE_TAB_OPTIONS}
            />
          </div>
        ) : null}

        <NotificationBell />

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={unseenNews ? "Account menu, what's new" : "Account menu"}
            className="spark-focus-ring relative w-8 h-8 rounded-[8px] text-xs font-semibold flex items-center justify-center transition"
            style={{
              background: "var(--spark-surface-2)",
              color: "var(--spark-text)",
              boxShadow: "inset 0 0 0 1px var(--spark-border)",
            }}
          >
            {initial}
            {unseenNews ? (
              <span
                aria-hidden
                className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full"
                title="What's new"
                style={{
                  background: "var(--spark-orange)",
                  boxShadow: "0 0 0 2px var(--spark-bg)",
                }}
              />
            ) : null}
          </button>
          {menuOpen ? (
            <div
              role="menu"
              className="spark-popover absolute right-0 mt-2 w-60 rounded-xl p-1.5 z-40"
              style={{
                background: "var(--spark-surface, #0f1310)",
                border: "1px solid var(--spark-border)",
                boxShadow: "var(--spark-elev-2)",
              }}
            >
              <div className="px-2.5 py-2">
                <p className="text-sm font-semibold truncate">
                  {[user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
                    "Signed in"}
                </p>
                {user?.email ? (
                  <p
                    className="text-xs truncate"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {user.email}
                  </p>
                ) : null}
                {!isClient && clientName ? (
                  <p
                    className="text-xs mt-1.5 truncate"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    Client: {clientName}
                  </p>
                ) : null}
                {canToggleRole ? (
                  <div className="mt-2.5 lg:hidden">
                    <p
                      className="text-xs mb-1.5"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      View as
                    </p>
                    <LeafTabs
                      ariaLabel="Workspace role view"
                      value={role}
                      onChange={(v) => {
                        setMenuOpen(false);
                        onRole(v);
                      }}
                      options={ROLE_TAB_OPTIONS}
                    />
                  </div>
                ) : null}
                {isClient ? (
                  <TerritoryMobileMenuSection
                    onEdit={() => {
                      setMenuOpen(false);
                      setTerritorySheetOpen(true);
                    }}
                    onToggleDone={() => setMenuOpen(false)}
                  />
                ) : null}
              </div>

              <div
                className="my-1 border-t"
                style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
              />

              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="topbar-mobile-create-request"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate("/requests/create");
                  }}
                  className="sm:hidden w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] font-semibold text-left transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <Plus
                    size={14}
                    strokeWidth={2}
                    className="shrink-0"
                    style={{ color: "var(--spark-text)" }}
                    aria-hidden="true"
                  />
                  <span>Create Request</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openPanel("whatsNew")}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Megaphone
                      size={14}
                      strokeWidth={1.85}
                      className="shrink-0"
                      style={{ color: "var(--spark-text-meta)" }}
                      aria-hidden="true"
                    />
                    <span className="truncate">What's new</span>
                  </span>
                  {unseenNews ? (
                    <span
                      className="text-xs font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                      style={{
                        background: "var(--spark-orange)",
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
                  onClick={() => openPanel("shortcuts")}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <Keyboard
                    size={14}
                    strokeWidth={1.85}
                    className="shrink-0"
                    style={{ color: "var(--spark-text-meta)" }}
                    aria-hidden="true"
                  />
                  <span>Keyboard shortcuts</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate("/email-preferences");
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <Mail
                    size={14}
                    strokeWidth={1.85}
                    className="shrink-0"
                    style={{ color: "var(--spark-text-meta)" }}
                    aria-hidden="true"
                  />
                  <span>Email preferences</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setAppearance(appearance === "light" ? "dark" : "light");
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <span className="flex items-center gap-2.5">
                    {appearance === "light" ? (
                      <Sun
                        size={14}
                        strokeWidth={1.85}
                        className="shrink-0"
                        style={{ color: "var(--spark-text-meta)" }}
                        aria-hidden="true"
                      />
                    ) : (
                      <Moon
                        size={14}
                        strokeWidth={1.85}
                        className="shrink-0"
                        style={{ color: "var(--spark-text-meta)" }}
                        aria-hidden="true"
                      />
                    )}
                    <span>Appearance</span>
                  </span>
                  <span
                    className="text-xs"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {appearance === "light" ? "Light" : "Dark"}
                  </span>
                </button>
                <Suspense fallback={null}>
                  <PublicLinkMenuItem onDone={() => setMenuOpen(false)} />
                </Suspense>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate("/help");
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                  style={{ color: "var(--spark-text)" }}
                >
                  <HelpCircle
                    size={14}
                    strokeWidth={1.85}
                    className="shrink-0"
                    style={{ color: "var(--spark-text-meta)" }}
                    aria-hidden="true"
                  />
                  <span>Help &amp; Support</span>
                </button>
                <a
                  role="menuitem"
                  href={feedbackMailto({
                    pageTitle: crumb.current,
                    // Path only — query strings can carry filter values.
                    pageUrl: `${window.location.origin}${pathname}`,
                    clientName,
                  })}
                  onClick={() => setMenuOpen(false)}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors hover:bg-[var(--spark-surface-2)] cursor-pointer"
                  style={{ textDecoration: "none", color: "var(--spark-text)" }}
                >
                  <MessageSquare
                    size={14}
                    strokeWidth={1.85}
                    className="shrink-0"
                    style={{ color: "var(--spark-text-meta)" }}
                    aria-hidden="true"
                  />
                  <span>Send feedback</span>
                </a>
              </div>

              <div
                className="my-1 border-t"
                style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
              />

              <button
                type="button"
                role="menuitem"
                onClick={onLogout}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-[8px] text-[13px] text-left transition-colors text-spark-text hover:bg-[var(--spark-surface-2)] hover:text-spark-danger cursor-pointer"
              >
                <LogOut size={14} strokeWidth={1.85} className="shrink-0" aria-hidden="true" />
                <span>Log out</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* Lazy-mounted modal: keeps ~78 kB whatsNew prose + framer-motion out of cold boot. */}
      {panel !== null ? (
        <Suspense fallback={null}>
          <LazyTopbarInfoModal
            panel={panel}
            isClient={isClient}
            onClose={() => setPanel(null)}
          />
        </Suspense>
      ) : null}
      {isClient && territorySheetOpen ? (
        <Suspense fallback={null}>
          <LazyTerritoryMobileSheet
            open={territorySheetOpen}
            onOpenChange={setTerritorySheetOpen}
          />
        </Suspense>
      ) : null}
    </header>
  );
};

export default SparkTopbar;
