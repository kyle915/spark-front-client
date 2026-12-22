import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { buildRepeatDemoHref } from "@/recap/repeatDemoUrl";
import { appRoutes } from "@/routes/AppRoutes";
import { attentionSnapshotKpis } from "@/shared/sparkStat";
import {
  CrossTenantOpsTriageStrip,
  defaultBrandTargetPath,
  resolveOpsPendingAge,
  resolveReviewOldestTarget,
  type OpsTriageBrandRow,
  type OpsTriagePayload,
} from "@/components/dashboard/CrossTenantOpsTriageStrip";
import {
  DARK_CANVAS_FALLBACK,
  LIGHT_CANVAS_FALLBACK,
  evaluateElementContrast,
} from "@/theme/wcagContrast";

const capturedNavigates: Array<{
  to: unknown;
  state?: unknown;
  replace?: boolean;
}> = [];

vi.mock("react-router", async () => {
  const actual = await vi.importActual<typeof import("react-router")>(
    "react-router",
  );
  return {
    ...actual,
    Navigate: (props: { to: unknown; state?: unknown; replace?: boolean }) => {
      capturedNavigates.push(props);
      return null;
    },
  };
});

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({
    role: "admin",
    isAdmin: true,
    isClient: false,
    canToggleRole: true,
    setRole: () => {},
  }),
  useSparkRole: () => ({
    role: "admin",
    isAdmin: true,
    isClient: false,
    canToggleRole: true,
    setRole: () => {},
  }),
}));

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

function makeBrand(over: Partial<OpsTriageBrandRow> = {}): OpsTriageBrandRow {
  return {
    id: "VGVuYW50VHlwZTox",
    uuid: "11111111-1111-1111-1111-111111111111",
    name: "Torch THC",
    tenantSlug: "keee-torch-thc",
    requestUrlName: "keee-torch-thc",
    checkinCode: "TH-2HRV3D",
    logo: null,
    pendingApprovals: 3,
    overdueApprovals72h: 1,
    recapsNeedsReview: 2,
    overdueRecaps24h: 1,
    pendingWalkups: 0,
    pendingReceipts: 0,
    awaitingPayoutReceipts: 0,
    totalActionable: 5,
    urgencyScore: 29,
    ...over,
  };
}

describe("Wave 16 Track F2 — Repeat Booking, Mobile Map, Admin Ops Cockpit & Typography Polish", () => {
  it("1. Preserves query string, hash, and state on /request/create redirect and points buildRepeatDemoHref directly to /requests/create", () => {
    const href = buildRepeatDemoHref({
      isAuthenticated: true,
      storeName: "Whole Foods Lamar",
      address: "525 N Lamar Blvd, Austin, TX",
      state: "TX",
      skuNames: ["Yuzu Ginger"],
      sourceLabel: "recap",
    });
    expect(href).toBeTruthy();
    expect(href?.startsWith("/requests/create?")).toBe(true);
    expect(href).not.toMatch(/^\/request\/create\?/);

    capturedNavigates.length = 0;
    const legacyRoute = appRoutes.find((r) => r.path === "/request/create");
    expect(legacyRoute).toBeTruthy();

    renderToStaticMarkup(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/request/create",
            search:
              "?venue=Whole+Foods+Lamar&address=525+N+Lamar+Blvd&notes=Repeat+demo",
            hash: "#prefill",
            state: { fromRecap: "recap-42" },
          },
        ]}
      >
        <Routes>
          <Route path="/request/create" element={legacyRoute!.component} />
        </Routes>
      </MemoryRouter>,
    );

    expect(capturedNavigates).toHaveLength(1);
    expect(capturedNavigates[0]).toEqual({
      to: {
        pathname: "/requests/create",
        search:
          "?venue=Whole+Foods+Lamar&address=525+N+Lamar+Blvd&notes=Repeat+demo",
        hash: "#prefill",
      },
      state: { fromRecap: "recap-42" },
      replace: true,
    });

    const routesSrc = read("src/routes/AppRoutes.tsx");
    expect(routesSrc).toContain('<PreserveQueryNavigate to="/requests/create" />');
  });

  it("2. Eliminates mobile map pill overlap below Show all stores and tucks secondary mobile toolbar actions into More menu", () => {
    const mapSrc = read("src/components/pages/map/SparkAccountMap.tsx");

    // Overlay stacks below Show all stores (top-3) on phones (< sm) and centers cleanly on sm+
    expect(mapSrc).toContain('data-testid="map-stage-overlay-pills"');
    expect(mapSrc).toContain(
      "absolute top-14 left-3 right-3 sm:top-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-10",
    );
    expect(mapSrc).not.toContain(
      'className="absolute top-3 left-1/2 -translate-x-1/2 z-10',
    );

    // Secondary actions tucked cleanly behind compact More menu on < sm while primary CTA stays visible
    expect(mapSrc).toContain('data-testid="account-map-mobile-more-btn"');
    expect(mapSrc).toContain('data-testid="account-map-mobile-more-menu"');
    expect(mapSrc).toContain("hidden sm:flex items-center gap-2");
    expect(mapSrc).toContain("w-full sm:w-auto sm:min-w-[230px]");
  });

  it("3a. Prioritizes Admin Ops Cockpit: triage strip & Needs-you above SetupChecklistCard, with Active requests demoted to quiet header link", () => {
    const tiles = attentionSnapshotKpis({
      approvals: 4,
      approvalsSlaBreach: 2,
      recapsDue: 5,
      alertsUnread: 3,
      upcoming: 19,
      tracker: 1068,
    });
    expect(tiles.map((t) => t.label)).toEqual([
      "Need your call",
      "Recaps due",
      "Unread alerts",
      "Upcoming · 14d",
    ]);
    expect(tiles[0]?.tone).toBe("orange");
    expect(tiles[1]?.tone).toBe("orange");
    expect(tiles.some((t) => t.label === "Active requests")).toBe(false);

    const dashSrc = read(
      "src/components/pages/dashboard-event/DashboardEvent.tsx",
    );
    const queueSrc = read("src/components/dashboard/AdminWorkQueue.tsx");
    const queueIdx = dashSrc.indexOf("<AdminWorkQueue");
    const setupIdx = dashSrc.indexOf("<SetupChecklistCard");

    expect(queueIdx).toBeGreaterThan(0);
    expect(setupIdx).toBeGreaterThan(queueIdx);

    // Active requests demoted to quiet header metadata link inside the unified work queue
    expect(queueSrc).toContain('data-testid="ops-active-requests-meta"');
    expect(queueSrc).toContain("Active requests: {counts.tracker.toLocaleString()}");
  });

  it("3b. Renders oldest item age chips and 1-click Review oldest CTA in CrossTenantOpsTriageStrip with graceful fallback", () => {
    const nowMs = Date.parse("2026-12-12T12:00:00Z");

    expect(
      resolveOpsPendingAge(
        { oldestPendingHours: 120, oldestPendingAgeLabel: "5d" },
        nowMs,
      ),
    ).toEqual({ label: "5d", hours: 120, overdue: true });

    expect(
      resolveOpsPendingAge({ oldestPendingAt: "2026-12-12T06:00:00Z" }, nowMs),
    ).toEqual({ label: "6h", hours: 6, overdue: false });

    const brandA = makeBrand({
      uuid: "aaaa-1111",
      name: "Liquid Death",
      oldestPendingHours: 14,
      oldestPendingAgeLabel: "14h",
      oldestPendingKind: "recap",
    });
    const brandB = makeBrand({
      uuid: "bbbb-2222",
      name: "Torch THC",
      oldestPendingHours: 112,
      oldestPendingAgeLabel: "4d",
      oldestPendingKind: "approval",
      oldestPendingTargetPath: "/approvals",
    });

    // Top-level oldestItem wins when present
    expect(
      resolveReviewOldestTarget(
        {
          brands: [brandA, brandB],
          oldestItem: {
            tenantUuid: "bbbb-2222",
            kind: "approval",
            targetPath: "/approvals",
            ageLabel: "4d",
            ageHours: 112,
          },
        },
        nowMs,
      ),
    ).toMatchObject({
      brand: brandB,
      targetPath: "/approvals",
      ageLabel: "4d",
    });

    // Without top-level oldestItem, picks brand with largest oldestPendingHours
    expect(
      resolveReviewOldestTarget({ brands: [brandA, brandB] }, nowMs),
    ).toMatchObject({
      brand: brandB,
      targetPath: "/approvals",
      ageLabel: "4d",
    });

    // Graceful fallback before backend restart (no oldest fields yet) -> highest-urgency brands[0]
    const legacyBrand = makeBrand({
      uuid: "cccc-3333",
      name: "Brew Dr",
      pendingApprovals: 0,
      overdueApprovals72h: 0,
      recapsNeedsReview: 3,
      overdueRecaps24h: 2,
    });
    expect(defaultBrandTargetPath(legacyBrand)).toBe(
      "/recaps/list?status=needs_review",
    );
    expect(
      resolveReviewOldestTarget({ brands: [legacyBrand] }, nowMs),
    ).toMatchObject({
      brand: legacyBrand,
      targetPath: "/recaps/list?status=needs_review",
      ageLabel: null,
    });

    const payload: OpsTriagePayload = {
      ok: true,
      totals: {
        pendingApprovals: 6,
        overdueApprovals72h: 2,
        recapsNeedsReview: 4,
        overdueRecaps24h: 2,
        pendingWalkups: 0,
        pendingReceipts: 0,
        awaitingPayoutReceipts: 0,
        totalActionable: 10,
        brandsWithWork: 2,
      },
      brands: [brandB, brandA],
      oldestItem: {
        tenantUuid: brandB.uuid,
        kind: "approval",
        targetPath: "/approvals",
        ageHours: 112,
        ageLabel: "4d",
      },
    };

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <CrossTenantOpsTriageStrip initialData={payload} />
      </MemoryRouter>,
    );
    expect(html).toContain('data-testid="ops-triage-review-oldest"');
    expect(html).toContain("Review oldest →");
    expect(html).toContain('data-testid="ops-triage-oldest-age"');
    expect(html).toContain("Oldest 4d");
    expect(html).toContain("Oldest 14h");
  });

  it("4. Raises Light & Dark --spark-text-meta WCAG AA contrast, enforces 11px label floor, restrains orange, and declutters mobile topbar", () => {
    const css = read("src/index.css");

    // Extract Dark Mode --spark-text-meta
    const rootStart = css.indexOf('[data-theme="spark-v2"] {');
    const rootEnd = css.indexOf("}", rootStart);
    const darkBlock = css.slice(rootStart, rootEnd);
    const darkMetaMatch = darkBlock.match(/--spark-text-meta:\s*([^;]+);/);
    expect(darkMetaMatch?.[1]).toBeTruthy();

    const darkOnBg = evaluateElementContrast({
      foreground: darkMetaMatch![1].trim(),
      backgroundLayers: ["#0A0B0D"],
      fallbackBackground: DARK_CANVAS_FALLBACK,
      fontSizePx: 12,
      fontWeight: 500,
    });
    const darkOnCard = evaluateElementContrast({
      foreground: darkMetaMatch![1].trim(),
      backgroundLayers: ["#141416", "#0A0B0D"],
      fallbackBackground: DARK_CANVAS_FALLBACK,
      fontSizePx: 12,
      fontWeight: 500,
    });
    expect(darkOnBg.passes).toBe(true);
    expect(darkOnBg.ratio).toBeGreaterThanOrEqual(6.5);
    expect(darkOnCard.passes).toBe(true);
    expect(darkOnCard.ratio).toBeGreaterThanOrEqual(6.5);

    // Extract Light Mode --spark-text-meta
    const lightStart = css.indexOf('[data-spark-mode="light"],');
    const lightEnd = css.indexOf("}", lightStart);
    const lightBlock = css.slice(lightStart, lightEnd);
    const lightMetaMatch = lightBlock.match(/--spark-text-meta:\s*([^;]+);/);
    expect(lightMetaMatch?.[1]).toBeTruthy();

    for (const surface of ["#ffffff", "#fafaf7", "#f6f6f2"]) {
      const res = evaluateElementContrast({
        foreground: lightMetaMatch![1].trim(),
        backgroundLayers: [surface],
        fallbackBackground: LIGHT_CANVAS_FALLBACK,
        fontSizePx: 12,
        fontWeight: 500,
      });
      expect(res.passes, `light meta on ${surface}`).toBe(true);
      expect(res.ratio, `light meta on ${surface}`).toBeGreaterThanOrEqual(5.5);
    }

    // Label readability floor >= 12px and high-contrast token binding
    expect(css).toMatch(
      /\.label-mini\s*\{[^}]*font-size:\s*12px;[^}]*color:\s*var\(--spark-text-meta\)/s,
    );
    expect(css).toMatch(
      /\.spark-kpi-label\s*\{[^}]*color:\s*var\(--spark-text-meta\)/s,
    );
    expect(css).toMatch(
      /\.spark-page-header\s+\.label-mini\s*\{[^}]*color:\s*var\(--spark-text-meta\)/s,
    );
    expect(css).toMatch(
      /\.spark-page-header\s+\.spark-support\s*\{[^}]*color:\s*var\(--spark-text-meta\)/s,
    );
    expect(css).toContain(
      ".text-\\[8px\\],\n.text-\\[9px\\],\n.text-\\[9\\.5px\\],\n.text-\\[10px\\],\n.text-\\[10\\.5px\\],\n.text-\\[11px\\],\n.text-\\[11\\.5px\\] {\n  font-size: 12px;",
    );

    // Restraint: neutral active nav indicators and table selection do not misuse --spark-orange
    expect(css).not.toMatch(/\.nav-item\.active::before\s*\{[^}]*var\(--spark-orange\)/s);
    expect(css).toMatch(/\.nav-item\.active::before\s*\{[^}]*background:\s*var\(--spark-lime\)/s);

    // Phones keep only menu, brand and search in the top bar; notifications,
    // territory and account live in the menu, which shows the unread dot.
    const topbarSrc = read("src/layout/SparkTopbar.tsx");
    expect(topbarSrc).toContain("hidden sm:flex md:hidden items-center gap-1.5");
    expect(topbarSrc).toContain('data-testid="topbar-menu-unread-dot"');
    const sidebarSrc = read("src/layout/SparkSidebar.tsx");
    expect(sidebarSrc).toContain('data-testid="sidebar-notifications"');
    expect(sidebarSrc).toContain("<TerritoryMobileMenuSection");
    expect(topbarSrc).toContain('data-testid="topbar-mobile-tenant-pill"');
  });
});
