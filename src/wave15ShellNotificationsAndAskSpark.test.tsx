import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const roleState = {
  isAdmin: true,
  isClient: false,
  canToggleRole: true,
  setRole: vi.fn(),
};

const authState: {
  user: { uuid: string };
  tenantId: string | null;
  tenantUuid: string | null;
  tenantSlug: string | null;
  tenantMeta: { checkinCode?: string | null; requestUrlName?: string | null } | null;
  workspaceRole: string | null;
} = {
  user: { uuid: "user-w15" },
  tenantId: "VGVuYW50OjE1",
  tenantUuid: "11111111-1111-4111-8111-111111111115",
  tenantSlug: "sunburst-beverage",
  tenantMeta: {
    checkinCode: "SB-15TEST",
    requestUrlName: "Sunburst Beverage",
  },
  workspaceRole: null,
};

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => roleState,
  useSparkRole: () => roleState,
}));

vi.mock("@/store/authStore", () => ({
  useAuthStore: (selector?: (s: typeof authState) => unknown) =>
    typeof selector === "function" ? selector(authState) : authState,
}));

vi.mock("@/hooks/useAdoptRecordTenant", () => ({
  fetchSwitchableTenants: vi.fn(async () => []),
}));

vi.mock("@/api/queries/PilotQueriesWorkspaceContextsQuery", () => ({
  PilotQueriesWorkspaceContextsQuery: {},
}));

vi.mock("@/api/mutations/PilotMutationsSwitchContextMutation", () => ({
  PilotMutationsSwitchContextMutation: {},
}));

import {
  isActionNeededNotification,
  parseNotificationData,
  resolveNotificationHref,
} from "@/layout/notificationBellApi";
import NotificationBell from "@/layout/NotificationBell";
import NotificationBellPopover from "@/layout/NotificationBellPopover";
import AskSparkPopoverFrame from "@/components/ai/AskSparkPopoverFrame";
import CommandPalette from "@/layout/CommandPalette";
import { WorkspaceSwitcherView } from "@/layout/TenantPicker";
import type { UnifiedWorkspaceOption } from "@/pilot/pilotHelpers";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 15 Track F1 — Item #3: Brand Client Notifications & Triage Drawer", () => {
  beforeEach(() => {
    roleState.isAdmin = true;
    roleState.isClient = false;
    authState.tenantId = "VGVuYW50OjE1";
    authState.workspaceRole = null;
  });

  it("maps notification dataJson entity keys, screens, safe URLs, and kinds via resolveNotificationHref", () => {
    // Explicit internal url/path/route works; protocol-relative or external URLs are rejected
    expect(
      resolveNotificationHref({
        kind: "custom",
        dataJson: JSON.stringify({ url: "/recaps/list?status=approved" }),
      }),
    ).toBe("/recaps/list?status=approved");
    expect(
      resolveNotificationHref({
        kind: "custom",
        dataJson: JSON.stringify({ path: "/brand-kit" }),
      }),
    ).toBe("/brand-kit");
    expect(
      resolveNotificationHref({
        kind: "custom",
        dataJson: JSON.stringify({ url: "//evil.example/steal" }),
      }),
    ).toBeNull();
    expect(
      resolveNotificationHref({
        kind: "custom",
        dataJson: JSON.stringify({ path: "https://evil.example/phish" }),
      }),
    ).toBeNull();

    // Entity deep links
    expect(
      resolveNotificationHref({
        kind: "recap_deck_ready",
        dataJson: JSON.stringify({ screen: "reports", deckUuid: "deck-42" }),
      }),
    ).toBe("/reports?deck=deck-42");

    expect(
      resolveNotificationHref({
        kind: "buyer_inquiry",
        dataJson: JSON.stringify({
          screen: "client-dashboard",
          deckUuid: "deck-99",
          storeKey: "s412",
        }),
      }),
    ).toBe("/store/s412");

    expect(
      resolveNotificationHref({
        kind: "buyer_inquiry",
        dataJson: JSON.stringify({
          screen: "client-dashboard",
          deckUuid: "deck-99",
        }),
      }),
    ).toBe("/buyer-report?deck=deck-99");

    expect(
      resolveNotificationHref({
        kind: "brand_kit_proposal_reviewed",
        dataJson: JSON.stringify({
          screen: "brand-kit",
          proposalUuid: "prop-77",
        }),
      }),
    ).toBe("/brand-kit?proposal=prop-77");

    expect(
      resolveNotificationHref({
        kind: "shift_status",
        dataJson: JSON.stringify({ screen: "tracker", eventUuid: "ev-88" }),
      }),
    ).toBe("/event/view/ev-88");

    expect(
      resolveNotificationHref({
        kind: "recap_approved",
        dataJson: JSON.stringify({ recapUuid: "rc-12" }),
      }),
    ).toBe("/recap/view-custom/rc-12");

    expect(
      resolveNotificationHref({
        kind: "recap_approved",
        dataJson: JSON.stringify({ recapUuid: "rc-12", recapKind: "legacy" }),
      }),
    ).toBe("/recap/view/rc-12");

    expect(
      resolveNotificationHref({
        kind: "request_updated",
        dataJson: JSON.stringify({ requestUuid: "req-55" }),
      }),
    ).toBe("/request/view/req-55");

    expect(
      resolveNotificationHref(
        {
          kind: "rebate_submitted",
          dataJson: JSON.stringify({ campaignSlug: "summer-sip" }),
        },
        { isAdmin: false },
      ),
    ).toBe("/reports/rebates?campaign=summer-sip");

    // Screen and kind fallbacks respect role
    expect(
      resolveNotificationHref(
        { kind: "generic", dataJson: JSON.stringify({ screen: "approvals" }) },
        { isAdmin: false },
      ),
    ).toBe("/my-approvals");
    expect(
      resolveNotificationHref(
        { kind: "generic", dataJson: JSON.stringify({ screen: "approvals" }) },
        { isAdmin: true },
      ),
    ).toBe("/approvals");
    expect(
      resolveNotificationHref({ kind: "recap_deck_ready", dataJson: null }),
    ).toBe("/reports");
    expect(
      resolveNotificationHref({ kind: "brand_kit_faq_draft", dataJson: "{bad json" }),
    ).toBe("/brand-kit");

    // parseNotificationData safely handles malformed / non-object JSON
    expect(parseNotificationData(null)).toEqual({});
    expect(parseNotificationData("[1,2,3]")).toEqual({});
    expect(parseNotificationData("{broken")).toEqual({});

    // Action-needed classification
    expect(isActionNeededNotification({ kind: "buyer_inquiry" })).toBe(true);
    expect(isActionNeededNotification({ kind: "brand_kit_proposal" })).toBe(true);
    expect(isActionNeededNotification({ kind: "pos_alias_review" })).toBe(true);
    expect(isActionNeededNotification({ kind: "recap_deck_ready" })).toBe(false);
  });

  it("unblocks Brand Clients in NotificationBell & Popover, stops auto-wipe on open, adds visibility-aware polling, and removes DaisyUI/emoji/heroicons", () => {
    const bellSrc = read("src/layout/NotificationBell.tsx");
    const popSrc = read("src/layout/NotificationBellPopover.tsx");

    // Unblocked client unread badge + visibility-aware 30s poll
    expect(bellSrc).not.toContain("@heroicons");
    expect(bellSrc).toContain('from "lucide-react"');
    expect(bellSrc).not.toMatch(/isAdmin\s*\?\s*postNotificationGql/);
    expect(bellSrc).toContain("myUnreadNotificationCount");
    expect(bellSrc).toContain("document.hidden");
    expect(bellSrc).toContain('addEventListener("visibilitychange"');
    expect(bellSrc).toContain('removeEventListener("visibilitychange"');

    // Popover queries myNotifications + dataJson for BOTH clients & admins, keeping pendingShiftExtensions admin-only
    expect(popSrc).toContain("dataJson");
    expect(popSrc).toContain("myNotifications(limit: 30)");
    expect(popSrc).toContain("pendingShiftExtensions(limit: 50)");
    expect(popSrc).toMatch(/isAdmin\s*\?\s*postNotificationGql<\{\s*pendingShiftExtensions/s);
    expect(popSrc).toContain("resolveNotificationHref");

    // Does NOT auto-wipe unread state inside load()
    const loadStart = popSrc.indexOf("const load = useCallback");
    const loadEnd = popSrc.indexOf("}, [isAdmin, tenantId]);", loadStart);
    expect(loadStart).toBeGreaterThan(0);
    expect(loadEnd).toBeGreaterThan(loadStart);
    const loadBody = popSrc.slice(loadStart, loadEnd);
    expect(loadBody).not.toContain("MARK_READ_M");
    expect(loadBody).not.toContain("onUnreadCleared()");

    // Single-item click marks single uuid read + closes drawer; explicit Mark all read button
    expect(popSrc).toContain("postNotificationGql(MARK_READ_M, { uuids: [item.uuid] })");
    expect(popSrc).toContain('data-testid="notif-mark-all-read"');
    expect(popSrc).toContain("onClose?.()");

    // Zero DaisyUI classes, zero raw clock emoji, crisp Lucide icons, 44px mobile / 32px desktop dismiss target
    for (const legacy of [
      "text-base-content",
      "bg-base-300",
      "hover:bg-base-300",
      "text-error",
      "⏱",
      "@heroicons",
    ]) {
      expect(popSrc, `NotificationBellPopover should drop ${legacy}`).not.toContain(
        legacy,
      );
      expect(bellSrc, `NotificationBell should drop ${legacy}`).not.toContain(legacy);
    }
    expect(popSrc).toContain("w-11 h-11 sm:w-8 sm:h-8");
    expect(popSrc).toContain("rounded-t-2xl sm:rounded-xl");
    expect(popSrc).toContain("--spark-orange");
    expect(popSrc).toContain("--spark-surface-2");
    expect(popSrc).toContain("ArrowUpRight");
    expect(popSrc).toContain("CheckCheck");

    // SSR smoke check for Client NotificationBell & NotificationBellPopover
    roleState.isAdmin = false;
    roleState.isClient = true;
    const bellHtml = renderToStaticMarkup(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    );
    expect(bellHtml).toContain('data-testid="notification-bell-trigger"');

    const popHtml = renderToStaticMarkup(
      <MemoryRouter>
        <NotificationBellPopover
          isAdmin={false}
          tenantId="VGVuYW50OjE1"
          onClose={vi.fn()}
          onUnreadCleared={vi.fn()}
          onRefreshCount={vi.fn()}
          onBusyChange={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(popHtml).toContain('data-testid="notification-bell-drawer"');
    expect(popHtml).toContain('data-testid="notif-filter-tabs"');
    expect(popHtml).toContain('data-testid="notif-mark-all-read"');
    expect(popHtml).toContain('data-testid="notif-mobile-scrim"');
    expect(popHtml).toContain("pill-group");
    expect(popHtml).toContain("All");
    expect(popHtml).toContain("Unread");
    expect(popHtml).toContain("Action needed");
    expect(popHtml).toContain("Notifications");
    expect(popHtml).not.toContain("text-base-content");
  });
});

describe("Wave 15 Track F1 — Item #4A: Ask Spark State Persistence, Retry & Mobile Polish", () => {
  it("preserves Ask Spark draft & thread across ⌘J toggles without remounting or refetching", () => {
    const hostSrc = read("src/components/ai/AskSparkHost.tsx");
    expect(hostSrc).not.toContain("requestKey");
    expect(hostSrc).toContain('key="client-ask-spark"');
    expect(hostSrc).toContain('key="admin-ask-spark"');
    expect(hostSrc).toContain("hasOpened");
    expect(hostSrc).toContain("open={state.open}");
    expect(hostSrc).toContain("questionSeq");
    expect(hostSrc).toContain("open: !prev.open");

    const frameSrc = read("src/components/ai/AskSparkPopoverFrame.tsx");
    expect(frameSrc).toContain("useEscapeClose(open, onClose");
    expect(frameSrc).toContain('data-testid="ask-spark-mobile-scrim"');
    expect(frameSrc).toContain('data-testid="ask-spark-mobile-handle"');

    // SSR open vs minimized states of AskSparkPopoverFrame
    const openHtml = renderToStaticMarkup(
      <AskSparkPopoverFrame open onClose={vi.fn()}>
        <p>Draft preserved</p>
      </AskSparkPopoverFrame>,
    );
    expect(openHtml).toContain('data-testid="ask-spark-mobile-scrim"');
    expect(openHtml).toContain('data-testid="ask-spark-mobile-handle"');
    expect(openHtml).toContain('data-ask-spark-open="true"');
    expect(openHtml).toContain("Draft preserved");

    const hiddenHtml = renderToStaticMarkup(
      <AskSparkPopoverFrame open={false} onClose={vi.fn()}>
        <p>Draft preserved</p>
      </AskSparkPopoverFrame>,
    );
    expect(hiddenHtml).not.toContain('data-testid="ask-spark-mobile-scrim"');
    expect(hiddenHtml).toContain('data-ask-spark-open="false"');
    expect(hiddenHtml).toContain('aria-hidden="true"');
    expect(hiddenHtml).toContain("Draft preserved");
  });

  it("adds loadError Retry & single-thread delete in BrandChatPanel, plus pointer-fine focus, clear confirmation & timestamps in AskAiModal", () => {
    const clientSrc = read("src/components/ai/BrandChatPanel.tsx");
    expect(clientSrc).toContain('data-testid="brand-chat-retry-btn"');
    expect(clientSrc).toContain("retryLoad");
    expect(clientSrc).toContain("loadAttempt");
    expect(clientSrc).toContain("deleteThread");
    expect(clientSrc).toContain('testIdPrefix="brand-chat"');
    expect(clientSrc).toContain("ClearBrandChatMutation");
    expect(clientSrc).toContain("Clear all");
    expect(clientSrc).toContain('window.matchMedia("(pointer: fine)").matches');

    const adminSrc = read("src/components/ai/AskAiModal.tsx");
    expect(adminSrc).not.toMatch(/\bautoFocus\b/);
    expect(adminSrc).toContain('window.matchMedia("(pointer: fine)").matches');
    expect(adminSrc).toContain('testIdPrefix="ask-ai"');

    // Both panels share one history/options menu.
    const menuSrc = read("src/components/ai/AskSparkMenu.tsx");
    expect(menuSrc).toContain("-delete-thread-");
    expect(menuSrc).toContain("-clear-btn`");
    expect(menuSrc).toContain("-confirm-clear-btn`");
    expect(menuSrc).toContain("-cancel-clear-btn`");
    expect(menuSrc).toContain("formatSessionTimestamp(t.lastAt)");
  });
});

describe("Wave 15 Track F1 — Item #4A: Command Palette (⌘K) Scroll, Routes, Searching & Mobile", () => {
  beforeEach(() => {
    roleState.isAdmin = true;
    roleState.isClient = false;
    authState.tenantId = "VGVuYW50OjE1";
    authState.workspaceRole = null;
  });

  it("wires scrollIntoView, inline Searching indicator, Admin All-Brands Ask Spark, clear/mobile-close controls, and desktop-only footer", () => {
    const paletteSrc = read("src/layout/CommandPalette.tsx");

    expect(paletteSrc).toContain('scrollIntoView?.({ block: "nearest" })');
    expect(paletteSrc).toContain('data-testid="cmd-palette-searching"');
    expect(paletteSrc).toContain("Searching…");
    expect(paletteSrc).toContain("filtered.length === 0 && !searching");
    expect(paletteSrc).toContain('data-testid="cmd-palette-clear"');
    expect(paletteSrc).toContain('data-testid="cmd-palette-mobile-close"');
    expect(paletteSrc).toContain("hidden sm:flex items-center justify-between");
    expect(paletteSrc).toContain("const canAskSpark = Boolean(tenantId) || !isClient;");
    expect(paletteSrc).toContain("Ops · All Brands");

    // All 9 missing routes exist in ENTRIES
    for (const route of [
      "/weekly-summaries",
      "/announcements",
      "/setup-guide",
      "/retailer-pos",
      "/roi-pacing",
      "/campaign-cost",
      "/portfolio",
      "/ai-connector",
      "/customize-theme",
    ]) {
      expect(paletteSrc, `CommandPalette should include ${route}`).toContain(
        `to: "${route}"`,
      );
    }
  });

  it("enforces role and agency gating for the 9 newly added CommandPalette routes", () => {
    // 1. Admin sees all 9 routes + mobile close + desktop-only footer
    roleState.isAdmin = true;
    roleState.isClient = false;
    authState.tenantId = null; // Also verifies Admin without tenantId renders cleanly
    const adminHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/"]}>
        <CommandPalette initialOpen />
      </MemoryRouter>,
    );
    for (const label of [
      "Weekly Summaries",
      "Announcements",
      "Setup Guide",
      "Retailer POS &amp; ROI",
      "Budget Pacing &amp; ROI",
      "Campaign Cost",
      "Portfolio",
      "AI Connector",
      "Brand Theme",
    ]) {
      expect(adminHtml, `Admin palette should include ${label}`).toContain(label);
    }
    expect(adminHtml).toContain('data-testid="cmd-palette-mobile-close"');
    expect(adminHtml).toContain("hidden sm:flex");

    // 2. Brand Client sees client-eligible routes and never adminOnly routes
    roleState.isAdmin = false;
    roleState.isClient = true;
    authState.tenantId = "VGVuYW50OjE1";
    authState.workspaceRole = "brand_admin";
    const clientHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/client-dashboard"]}>
        <CommandPalette initialOpen />
      </MemoryRouter>,
    );
    expect(clientHtml).toContain("Setup Guide");
    expect(clientHtml).toContain("Retailer POS &amp; ROI");
    expect(clientHtml).toContain("Budget Pacing &amp; ROI");
    expect(clientHtml).not.toContain("Portfolio");
    expect(clientHtml).toContain("AI Connector");
    expect(clientHtml).not.toContain("Weekly Summaries");
    expect(clientHtml).not.toContain("Announcements");
    expect(clientHtml).not.toContain("Campaign Cost");
    expect(clientHtml).not.toContain("Brand Theme");

    // 3. Agency user hides hideForAgency routes while keeping Setup Guide & AI Connector
    authState.workspaceRole = "provider_manager";
    const agencyHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/client-dashboard"]}>
        <CommandPalette initialOpen />
      </MemoryRouter>,
    );
    expect(agencyHtml).toContain("Setup Guide");
    expect(agencyHtml).toContain("AI Connector");
    expect(agencyHtml).not.toContain("Retailer POS &amp; ROI");
    expect(agencyHtml).not.toContain("Budget Pacing &amp; ROI");
    expect(agencyHtml).not.toContain(">Portfolio<");
  });
});

describe("Wave 15 Track F1 — Item #4A: TenantPicker Keyboard Nav & Pure Spark Tokens", () => {
  const sampleOptions: UnifiedWorkspaceOption[] = [
    {
      key: "tenant:uuid-a",
      tenantId: "Tenant:a",
      tenantUuid: "uuid-a",
      membershipUuid: null,
      name: "Alpine Brew",
      logo: "https://cdn.example/alpine.png",
      requestUrlName: "alpine-brew",
      tenantSlug: "alpine-brew",
      checkinCode: "AB-111",
      workspaceRole: "brand_admin",
      providerUuid: null,
      providerName: null,
      displayLabel: "Alpine Brew · Managed Workspace",
      fromWorkspaceContext: true,
      isCurrent: true,
    },
    {
      key: "tenant:uuid-b",
      tenantId: "Tenant:b",
      tenantUuid: "uuid-b",
      membershipUuid: null,
      name: "Bramble Soda",
      logo: "https://cdn.example/bramble.png",
      requestUrlName: "bramble-soda",
      tenantSlug: "bramble-soda",
      checkinCode: "BS-222",
      workspaceRole: "brand_admin",
      providerUuid: null,
      providerName: null,
      displayLabel: "Bramble Soda · Managed Workspace",
      fromWorkspaceContext: true,
      isCurrent: false,
    },
  ];

  it("adds ArrowUp/ArrowDown/Enter keyboard nav with scrollIntoView and eliminates all DaisyUI classes and 9px uppercase headers", () => {
    const pickerSrc = read("src/layout/TenantPicker.tsx");

    // Keyboard navigation & scrollIntoView
    expect(pickerSrc).toContain('e.key === "ArrowDown"');
    expect(pickerSrc).toContain('e.key === "ArrowUp"');
    expect(pickerSrc).toContain('e.key === "Enter"');
    expect(pickerSrc).toContain('scrollIntoView?.({ block: "nearest" })');
    expect(pickerSrc).toContain("aria-activedescendant");
    expect(pickerSrc).toContain("data-highlighted");

    // Zero legacy DaisyUI classes & zero 9px wide-tracked headers
    for (const legacy of [
      "bg-base-300",
      "border-base-300",
      "text-base-content",
      "bg-primary",
      "text-primary",
      "hover:border-primary",
      "focus:border-primary",
      "text-[9px]",
      "tracking-[0.16em]",
    ]) {
      expect(pickerSrc, `TenantPicker should drop ${legacy}`).not.toContain(legacy);
    }

    // Sentence-case 12px headers & Spark tokens
    expect(pickerSrc).not.toContain("text-[11px]");
    expect(pickerSrc).toContain("text-xs");
    expect(pickerSrc).toContain("Favorites");
    expect(pickerSrc).toContain("Recent");
    expect(pickerSrc).toContain("Workspaces");

    // SSR render check
    const html = renderToStaticMarkup(
      <WorkspaceSwitcherView
        options={sampleOptions}
        tenantUuid="uuid-a"
        defaultOpen
        showPortfolioLink
        onOpenPortfolio={vi.fn()}
        onSelectOption={vi.fn()}
      />,
    );
    expect(html).toContain('aria-activedescendant="workspace-option-0"');
    expect(html).toContain('data-highlighted="true"');
    expect(html).toContain("Active");
    expect(html).toContain("Multi-brand");
    expect(html).not.toContain("bg-base-300");
    expect(html).not.toContain("text-base-content");
    expect(html).not.toContain("text-primary");
  });
});
