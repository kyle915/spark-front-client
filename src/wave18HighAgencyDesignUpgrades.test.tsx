import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockRoleState } = vi.hoisted(() => ({
  mockRoleState: {
    role: "admin" as "admin" | "client",
    isClient: false,
    isAdmin: true,
    canToggleRole: true,
    setRole: vi.fn(),
  },
}));

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => mockRoleState,
  useSparkRole: () => mockRoleState,
}));

import { formatClientSafeRecapTitle } from "@/recap/clientRecapTitle";
import {
  isRenderablePhotoUrl,
  RecapCard,
  type Recap,
} from "@/recap/SparkRecapsList";
import { formatAskedBasis } from "@/components/pages/client-dashboard/ClientProgramSnapshot";
import { fusedKpiGridClass } from "@/components/charts/fusedKpiTabs";
import { FusedKpiHeaderBand } from "@/components/charts/FusedKpiHeaderBand";
import { WhatChangedDriversCard } from "@/components/insights/ExecutiveInsightsStrip";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

function makeRecap(overrides: Partial<Recap> = {}): Recap {
  return {
    kind: "custom",
    id: "Q3VzdG9tUmVjYXA6OTk=",
    uuid: "99999999-2222-3333-4444-555555555555",
    name: "12/10/2026 - 1908 Cassandra Ln",
    date: "2026-12-10",
    eventDate: "2026-12-10",
    retailerName: "Tom Thumb 1780",
    stateCode: "TX",
    approved: true,
    approvalMeta: "Approved by Kyle · 12/11/2026 05:45 PM",
    heroImage: null,
    fileCount: 2,
    photoCount: 2,
    engagements: 100,
    consumersSampled: 100,
    productsSold: 8,
    isDryDemo: false,
    peopleEngaged: null,
    cansSold: null,
    packsSold: null,
    accountSpendAmount: null,
    baName: "Marissa H.",
    isExternalBa: false,
    isThirdParty: false,
    excludeFromAggregates: false,
    sourceLabel: "",
    storeMappingStatus: "",
    ambassadorId: null,
    requestUuid: null,
    requestShortId: null,
    requestType: "Retail Sampling",
    recapType: "retail",
    shareToken: null,
    sharedAt: null,
    archivedAt: null,
    ...overrides,
  };
}

describe("Wave 18 — High-Agency Studio Polish & Visual Audit Fixes", () => {
  beforeEach(() => {
    mockRoleState.role = "admin";
    mockRoleState.isClient = false;
    mockRoleState.isAdmin = true;
  });

  describe("1 & 5. Recap cards, date-prefix stripping, PDF hero guard & Purchase Intent copy", () => {
    it("strips leading date prefixes from client-safe recap titles without breaking store numbers", () => {
      expect(formatClientSafeRecapTitle("12/10/2026 - 1908 Cassandra Ln")).toBe(
        "1908 Cassandra Ln",
      );
      expect(
        formatClientSafeRecapTitle("12/10/2026 - Product Seeding", {
          retailerName: "Tom Thumb 2580",
        }),
      ).toBe("Tom Thumb 2580");
      expect(formatClientSafeRecapTitle("2026-12-10 — H-E-B #614")).toBe(
        "H-E-B #614",
      );
      expect(formatClientSafeRecapTitle("Dec 10, 2026 · Total Wine")).toBe(
        "Total Wine",
      );
      expect(formatClientSafeRecapTitle("7-Eleven #204")).toBe("7-Eleven #204");
    });

    it("rejects non-image attachment URLs for hero thumbnails and accepts real image URLs", () => {
      expect(isRenderablePhotoUrl("https://cdn.example.com/recaps/signoff.pdf?sig=1")).toBe(
        false,
      );
      expect(isRenderablePhotoUrl("https://cdn.example.com/recaps/sheet.xlsx")).toBe(false);
      expect(isRenderablePhotoUrl("https://cdn.example.com/recaps/display.jpg?w=400")).toBe(
        true,
      );
      expect(isRenderablePhotoUrl("https://cdn.example.com/recaps/photo.heic")).toBe(true);
      expect(isRenderablePhotoUrl(null)).toBe(false);
    });

    it("prevents duplicated 'asked asked' phrasing on Purchase Intent sublabels", () => {
      expect(formatAskedBasis("of 835 asked")).toBe("of 835 asked");
      expect(formatAskedBasis("835")).toBe("835 asked");
      expect(formatAskedBasis("")).toBe("");
    });

    it("renders non-colliding Sampled/Reached stat label and editorial client card hygiene", () => {
      // Admin view keeps Approved badge and staff approvalMeta
      const adminHtml = renderToStaticMarkup(
        <MemoryRouter>
          <RecapCard
            recap={makeRecap()}
            href="/recap/view-custom/99999999-2222-3333-4444-555555555555"
            onOpenRequest={null}
            onShare={() => {}}
            selected={false}
            onToggleSelect={() => {}}
            showSla={false}
          />
        </MemoryRouter>,
      );
      expect(adminHtml).toContain("Sampled");
      expect(adminHtml).not.toContain(">Engagements<");
      expect(adminHtml).toContain("Approved by Kyle · 12/11/2026 05:45 PM");
      expect(adminHtml).toContain("2 photos in recap");
      expect(adminHtml).toContain("gap-1 min-w-0");

      // Client view strips leading date prefix, redundant Approved photo badge, and staff audit stamp
      mockRoleState.role = "client";
      mockRoleState.isClient = true;
      mockRoleState.isAdmin = false;
      const clientHtml = renderToStaticMarkup(
        <MemoryRouter>
          <RecapCard
            recap={makeRecap({ consumersSampled: null })}
            href="/recap/view-custom/99999999-2222-3333-4444-555555555555"
            onOpenRequest={null}
            onShare={() => {}}
            selected={false}
            onToggleSelect={() => {}}
            showSla={false}
          />
        </MemoryRouter>,
      );
      expect(clientHtml).toContain("1908 Cassandra Ln");
      expect(clientHtml).not.toContain("12/10/2026 - 1908 Cassandra Ln");
      expect(clientHtml).toContain("Reached");
      expect(clientHtml).not.toContain("Approved by Kyle");
      expect(clientHtml).not.toContain(">Approved<");
    });
  });

  describe("2. Single-row 5-up KPI strip & single quiet explainer trigger", () => {
    it("uses lg:grid-cols-5 for 5-up KPI bands and renders at most one explainer icon per tile", () => {
      expect(fusedKpiGridClass(5)).toBe("grid-cols-2 sm:grid-cols-3 lg:grid-cols-5");

      const html = renderToStaticMarkup(
        <FusedKpiHeaderBand
          items={[
            {
              key: "sampled",
              label: "Consumers sampled",
              figure: "835",
              note: "Across 24 approved recaps in window",
              infoTip: "Sum of consumers sampled across approved recaps.",
              explainSlot: (
                <button type="button" data-testid="custom-explain-only">
                  Explain
                </button>
              ),
            },
          ]}
          activeKey="sampled"
          onSelect={() => {}}
        />,
      );
      expect(html).toContain('data-testid="custom-explain-only"');
      expect(html).not.toContain('data-testid="fused-kpi-info-trigger"');
      expect(html).toContain("opacity-65 group-hover/kpi:opacity-100");
      expect(html).toContain("line-clamp-2");
    });
  });

  describe("3. Topbar Ask Spark dock with zero bottom-right FAB occlusion", () => {
    it("docks ask-spark-launcher beside Jump in SparkTopbar without Lucide Sparkles or bottom-right FAB", () => {
      const topbarSrc = readSrc("src/layout/SparkTopbar.tsx");
      const hostSrc = readSrc("src/components/ai/AskSparkHost.tsx");

      expect(topbarSrc).toContain('data-testid="ask-spark-launcher"');
      expect(topbarSrc).toContain("SparkEmblem");
      expect(topbarSrc).toContain("dispatchOpenAskSpark");
      expect(topbarSrc).not.toMatch(/\bSparkles\b/);
      expect(hostSrc).not.toContain("fixed right-6");
      expect(hostSrc).not.toMatch(/\bSparkles\b/);
    });
  });

  describe("4. Aligned Stripe/Ramp driver ledger, de-duplicated takeaway & slim Admin chrome", () => {
    it("renders aligned driver ledger rows with proportional bars and preserves data-testid", () => {
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <WhatChangedDriversCard
            chromeless
            hideText
            whatChanged={{
              text: "Samples dipped vs prior 30d.",
              conversionDeltaPts: -1.4,
              drivers: [
                {
                  dimension: "state",
                  key: "TX",
                  label: "Texas",
                  metric: "sampled",
                  delta: -8545,
                  priorValue: 9000,
                  currentValue: 455,
                  direction: "down",
                  shareOfChangePct: 72,
                },
                {
                  dimension: "chain",
                  key: "Tom Thumb",
                  label: "Tom Thumb",
                  metric: "sampled",
                  delta: 420,
                  priorValue: 180,
                  currentValue: 600,
                  direction: "up",
                  shareOfChangePct: 18,
                },
              ],
            }}
          />
        </MemoryRouter>,
      );

      expect(html).toContain('data-testid="what-changed-driver-ledger"');
      expect(html).toContain('data-testid="what-changed-driver-chip"');
      expect(html).toContain("State");
      expect(html).toContain("Texas");
      expect(html).toContain("-8,545 sampled");
      expect(html).toContain("Retailer");
      expect(html).toContain("Tom Thumb");
      expect(html).toContain("+420 sampled");
      expect(html).not.toContain("rounded-full px-2.5 py-1 text-[11.5px]");
    });

    it("suppresses duplicate WhatChangedLine on merged Client Home and flattens Admin clear row", () => {
      const dashSrc = readSrc(
        "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
      );
      const insightsSrc = readSrc(
        "src/components/pages/insights/SparkInsights.tsx",
      );
      const adminDashSrc = readSrc(
        "src/components/pages/dashboard-event/DashboardEvent.tsx",
      );

      expect(dashSrc).not.toContain("<InsightsBody");
      expect(insightsSrc).toContain("omitTakeawayText = false");
      expect(adminDashSrc).toContain('data-testid="ops-clear-inline-strip"');
    });
  });

  describe("6. Full-bleed sticky horizon bar & compact zero-state schedule/pacing cards", () => {
    it("applies full-bleed hairline divider to .spark-sticky-horizon and compact empty schedule bar", () => {
      const css = readSrc("src/index.css");
      const dashSrc = readSrc(
        "src/components/pages/client-dashboard/SparkClientDashboard.tsx",
      );
      const pacingSrc = readSrc(
        "src/components/pages/client-dashboard/ProgramPacingBar.tsx",
      );

      expect(css).toContain(".spark-sticky-horizon");
      expect(css).toContain("border-bottom: 1px solid var(--spark-hairline, var(--spark-border));");
      expect(css).toContain("margin-inline: -1.25rem;");
      expect(dashSrc).toContain("if (totalThisWeek === 0) {");
      expect(dashSrc).not.toContain('data-testid="week-ahead-empty-bar"');
      expect(pacingSrc).toContain('className="spark-card px-4 py-2.5"');
    });
  });
});
