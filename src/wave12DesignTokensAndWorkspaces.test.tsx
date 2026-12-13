import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-relay/hooks", () => ({
  useMutation: () => [vi.fn(), false] as const,
  useRelayEnvironment: () => ({}),
  useLazyLoadQuery: () => ({}),
}));

import { RecapCard, type Recap } from "@/recap/SparkRecapsList";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 12 — Light/Dark Surface & Shadow Tokens, Chrome Polish & Quiet Ops Workspaces", () => {
  it("Item #5a: fixes AdminPunchControls light-mode contrast slab and crisp 32px inputs", () => {
    const src = read("src/components/staffing/AdminPunchControls.tsx");
    expect(src).not.toContain('rgba(0,0,0,0.35)');
    expect(src).toContain('background: "var(--spark-surface-2)"');
    expect(src).toContain('border: "1px solid var(--spark-border)"');
    expect(src).toContain('boxShadow: "var(--spark-elev-1)"');
    expect(src).toContain("minHeight: 32");
  });

  it("Item #5b: upgrades SparkTopbar Account Menu to borderless rows, elev-2 shadow, orange New pill, and 2 hairline dividers", () => {
    const src = read("src/layout/SparkTopbar.tsx");
    expect(src).not.toContain("0 16px 40px rgba(0,0,0,0.45)");
    expect(src).toContain('boxShadow: "var(--spark-elev-2)"');
    expect(src).toContain("hover:bg-[var(--spark-surface-2)]");
    expect(src).toContain('background: "var(--spark-orange)"');
    expect(src).not.toContain('background: "var(--spark-sky)"');

    const menuStart = src.indexOf('role="menu"');
    const menuEnd = src.indexOf("Log out", menuStart);
    expect(menuStart).toBeGreaterThan(0);
    expect(menuEnd).toBeGreaterThan(menuStart);
    const menuBlock = src.slice(menuStart, menuEnd);
    const dividerMatches = menuBlock.match(/className="my-1 border-t"/g) ?? [];
    expect(dividerMatches).toHaveLength(2);
    expect(menuBlock).not.toContain('style={{ border: "1px solid var(--spark-border)" }}');
  });

  it("Item #5c: fixes light/dark shadow tokens, removes duplicate :root --spark-elev clobber, adds thin scrollbars, and preserves check-in placeholder rule", () => {
    const css = read("src/index.css");

    // Tokenized shadows on interactive cards, popovers, and sticky recap ops chrome
    expect(css).toMatch(/\.hov:hover\s*\{[^}]*box-shadow:\s*var\(--spark-elev-1\)/s);
    expect(css).toMatch(/\.spark-popover\s*\{[^}]*box-shadow:\s*var\(--spark-elev-2\)/s);
    expect(css).toMatch(/\.recap-sticky-ops\s*\{[^}]*box-shadow:\s*var\(--spark-elev-2\)/s);
    expect(css).toMatch(/\.recap-sticky-ops-menu\s*\{[^}]*box-shadow:\s*var\(--spark-elev-2\)/s);
    expect(css).not.toContain("0 12px 40px rgba(0, 0, 0, 0.35)");
    expect(css).not.toContain("0 12px 32px rgba(0, 0, 0, 0.5)");

    // Exactly one dark :root declaration and one light-mode override for --spark-elev-1 (no trailing :root clobber)
    const elev1Matches = css.match(/--spark-elev-1:\s*[^;]+;/g) ?? [];
    expect(elev1Matches).toHaveLength(2);

    // Light-mode selection & selected-row tokens defined cleanly
    const lightStart = css.indexOf('[data-spark-mode="light"],');
    const lightEnd = css.indexOf("}", lightStart);
    const lightBlock = css.slice(lightStart, lightEnd);
    expect(lightBlock).toContain("--spark-selection-bg:");
    expect(lightBlock).toContain("--spark-selected-row:");
    expect(lightBlock).toContain("--spark-elev-1:");

    // Contradictory dead collapsed-rail .nav-badge absolute positioning removed
    expect(css).not.toMatch(/\.spark-sidebar\.is-collapsed\s+\.nav-badge\s*\{\s*position:\s*absolute/s);

    // Unified thin scrollbar includes .spark-table-scroll and .spark-scroll-thin
    expect(css).toContain(".spark-table-scroll,");
    expect(css).toContain(".spark-scroll-thin");

    // Guardrail: .spark-checkin placeholder contrast rule stays intact
    const placeholderBlock = css.match(
      /\.spark-checkin input::placeholder,\s*\.spark-checkin textarea::placeholder\s*\{[^}]+\}/,
    );
    expect(placeholderBlock?.[0]).toContain("color: #44403c");
  });

  it("Item #5d: aligns SparkSidebar collapsed width to 4.5rem and mounts .spark-sidebar-glyph mark", () => {
    const sidebar = read("src/layout/SparkSidebar.tsx");
    expect(sidebar).toContain("md:w-[4.5rem]");
    expect(sidebar).toContain("is-collapsed md:w-[4.5rem]");
    expect(sidebar).toContain('className="spark-sidebar-glyph"');
  });

  it("Item #6a: quiets MasterTracker status chips, demotes secondary micro-badges, collapses kbd bar behind ?, and unifies header scale", () => {
    const tracker = read("src/requests/MasterTracker.tsx");
    expect(tracker).not.toContain('"● "');
    expect(tracker).not.toContain('outline: "1.5px solid currentColor"');
    expect(tracker).not.toContain("chip chip-gold");
    expect(tracker).not.toContain("chip chip-purple");
    expect(tracker).not.toContain("chip chip-sky");
    expect(tracker).toContain("TrackerStatusBadge");
    expect(tracker).toContain("QUIET_OK_BADGE_STYLE");
    expect(tracker).toContain("venueMetaParts");
    expect(tracker).toContain("kbdHintsOpen");
    expect(tracker).toContain('aria-label="Keyboard shortcuts"');
    expect(tracker).toContain("spark-tracker-kbd-bar");
    expect(tracker).not.toContain('titleClassName="text-3xl md:text-4xl font-bold"');
  });

  it("Item #6b: polishes SparkRecapsList toolbar hierarchy, pill-group view switcher, --spark-ok-ink tokens, and calm RecapCard", () => {
    const recaps = read("src/recap/SparkRecapsList.tsx");
    expect(recaps).not.toContain("var(--spark-lime-ink");
    expect(recaps).not.toContain('titleClassName="text-3xl md:text-4xl font-bold"');
    expect(recaps).not.toContain("radial-gradient(circle at 50% 50%");
    expect(recaps).toContain('aria-label="Recap view layout"');
    expect(recaps).toContain("pill-group shrink-0");
    expect(recaps).toContain("var(--spark-ok-ink)");
    expect(recaps).toContain("var(--spark-ok-border)");

    const sampleRecap: Recap = {
      id: "recap-w12",
      uuid: "abcd-9999-w12a",
      kind: "custom",
      name: "Whole Foods Lamar Sampling",
      retailerName: "Whole Foods",
      stateCode: "TX",
      baName: "Jordan Lee",
      isExternalBa: false,
      ambassadorId: null,
      date: "2026-12-10T18:00:00Z",
      eventDate: "2026-12-10",
      approved: true,
      approvalMeta: "Approved by Ops · 12/10/2026 04:00 PM",
      sharedAt: null,
      archivedAt: null,
      engagements: 88,
      consumersSampled: 88,
      productsSold: 29,
      isDryDemo: false,
      peopleEngaged: null,
      cansSold: null,
      packsSold: null,
      accountSpendAmount: null,
      fileCount: 4,
      heroImage: null,
      shareToken: "tok-w12",
      requestUuid: "req-w12",
      requestShortId: "REQ-W12A",
      requestType: "Retail Sampling",
      recapType: "retail",
      isThirdParty: false,
      excludeFromAggregates: false,
      sourceLabel: "",
      storeMappingStatus: "",
    };

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RecapCard
          recap={sampleRecap}
          href="/recap/view-custom/abcd-9999-w12a"
          selected={false}
          selectMode={false}
          showSla={false}
          onToggleSelect={() => {}}
          onShare={() => {}}
          onOpenRequest={() => {}}
        />
      </MemoryRouter>,
    );

    // Calm flat placeholder background (no radial lime glow)
    expect(html).toContain("background:var(--spark-surface-2)");
    expect(html).not.toContain("radial-gradient");

    // R-XXXX lives in card metadata next to the title rather than overlaid on the hero photo
    const photoEndIdx = html.indexOf('<div class="p-3.5">');
    expect(photoEndIdx).toBeGreaterThan(0);
    expect(html.slice(0, photoEndIdx)).not.toContain("R-W12A");
    expect(html.slice(photoEndIdx)).toContain("R-W12A");
  });

  it("Item #6c: calms SparkAccountMap store rows, styles prospect select & checkboxes, adds thin scrollbar and tab-num", () => {
    const map = read("src/components/pages/map/SparkAccountMap.tsx");
    expect(map).toContain("checkbox checkbox-xs cursor-pointer");
    expect(map).toContain('accentColor: "var(--spark-lime)"');
    expect(map).toContain("overflow-y-auto flex-1 spark-scroll-thin");
    expect(map).toContain("chip chip-muted tab-num cursor-pointer");
    expect(map).toContain("spark-focus-ring text-xs font-medium py-1 pl-2.5 pr-6 rounded-full");
    expect(map).toContain("Store details");
    expect(map).toContain("Launch Wave Schedule →");
    expect(map).toContain("Discover unpitched doors");
    expect(map).toContain("memo(function StoreRow");
  });

  it("Item #6d: polishes SparkToday corners, thin scrollbar, tab-num, and unified masthead scale across StoreProfile & Insights", () => {
    const today = read("src/components/pages/today/SparkToday.tsx");
    expect(today).toContain("overflow-y-auto flex-1 spark-scroll-thin");
    expect(today).toContain("rounded-[8px]");
    expect(today).toContain("text-xs mt-1 tab-num");
    expect(today.toLowerCase()).not.toContain("mobile app");

    const storeProfile = read("src/components/pages/store/SparkStoreProfile.tsx");
    expect(storeProfile).not.toContain('titleClassName="text-3xl md:text-4xl font-bold"');

    const insights = read("src/components/pages/insights/SparkInsights.tsx");
    expect(insights).not.toContain('titleClassName="text-2xl lg:text-3xl font-bold"');
  });
});
