import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  isClient: true,
  mockUseLazyLoadQuery: vi.fn(),
  authState: {
    token: null as string | null,
    tenantId: "VGVuYW50OjE=" as string | null,
    tenantUuid: "tenant-uuid-1" as string | null,
    tenantSlug: "liquid-death" as string | null,
    tenantMeta: {
      requestUrlName: "abcd-liquid-death",
      logo: null as string | null,
    } as { requestUrlName?: string | null; logo?: string | null } | null,
    user: { id: "VXNlcjox", uuid: "user-1", email: "client@brand.co" } as Record<
      string,
      unknown
    >,
  },
}));

vi.mock("@/store/authStore", () => {
  const useAuthStore = ((selector?: (s: typeof hoisted.authState) => unknown) =>
    selector ? selector(hoisted.authState) : hoisted.authState) as unknown as {
    <T>(selector?: (s: typeof hoisted.authState) => T): T;
    getState: () => typeof hoisted.authState;
    setState: (patch: Partial<typeof hoisted.authState>) => void;
  };
  useAuthStore.getState = () => hoisted.authState;
  useAuthStore.setState = (patch) => {
    Object.assign(hoisted.authState, patch);
  };
  return { useAuthStore };
});

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({
    role: hoisted.isClient ? "client" : "admin",
    isClient: hoisted.isClient,
    isAdmin: !hoisted.isClient,
    canToggleRole: true,
    setRole: vi.fn(),
  }),
  useSparkRole: () => ({
    role: hoisted.isClient ? "client" : "admin",
    isClient: hoisted.isClient,
    isAdmin: !hoisted.isClient,
    canToggleRole: true,
    setRole: vi.fn(),
  }),
}));

vi.mock("@/layout/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => (
    <div data-testid="layout">{children}</div>
  ),
}));

vi.mock("react-relay/hooks", () => ({
  useRelayEnvironment: () => ({}),
  useMutation: () => [vi.fn(), false],
  useQueryLoader: () => [null, vi.fn()],
  usePreloadedQuery: () => ({}),
  useLazyLoadQuery: (query: unknown, vars: unknown) =>
    hoisted.mockUseLazyLoadQuery(query, vars),
}));

vi.mock("@/hooks/useSidebarCounts", () => ({
  default: () => ({}),
  refreshSidebarCounts: () => {},
}));

vi.mock("@/recap/useRecapTypeCounts", () => ({
  useRecapTypeCounts: () => ({ counts: null, loading: false }),
}));

vi.mock("@/motion/CountReel", () => ({
  CountReel: ({ value }: { value: number }) => <span>{value}</span>,
}));

vi.mock("@/hooks/useAdoptRecordTenant", () => ({
  useAdoptRecordTenant: () => {},
}));

vi.mock("@/layout/pageCrumb", () => ({
  useRecapPageCrumb: () => {},
}));

import { formatClientSafeRecapTitle } from "@/recap/clientRecapTitle";
import SparkRecapsList, { RecapCard, type Recap } from "@/recap/SparkRecapsList";
import SparkRecapView from "@/recap/SparkRecapView";
import RecapCustomView from "@/recap/RecapCustomView";
import { useAuthStore } from "@/store/authStore";

const ROOT = resolve(__dirname, "..");
const readSrc = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

function makeRecap(overrides: Partial<Recap> = {}): Recap {
  return {
    kind: "custom",
    id: "Q3VzdG9tUmVjYXA6MQ==",
    uuid: "11111111-2222-3333-4444-555555555555",
    name: "[WALKUP] IGN-412 - Liquid Death - Kroger #318 (Internal)",
    date: "2026-12-08",
    eventDate: "2026-12-08",
    retailerName: "Kroger #318",
    stateCode: "TX",
    approved: true,
    approvalMeta: "Approved by Ops · 12/08/2026 04:10 PM",
    heroImage: "https://storage.googleapis.com/sparkio-production/recaps/hero.jpg",
    fileCount: 8,
    photoCount: 7,
    engagements: 145,
    consumersSampled: 120,
    productsSold: 36,
    isDryDemo: false,
    peopleEngaged: null,
    cansSold: null,
    packsSold: null,
    accountSpendAmount: null,
    baName: "Alex Morgan",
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
    shareToken: "tok-123",
    sharedAt: null,
    archivedAt: null,
    ...overrides,
  };
}

describe("Wave 16 — Track F3: Recap Photo Count Parity, Client Title Hygiene & Mobile Toolbar", () => {
  beforeEach(() => {
    hoisted.isClient = true;
    hoisted.mockUseLazyLoadQuery.mockReset();
    useAuthStore.setState({
      token: null,
      tenantId: "VGVuYW50OjE=",
      tenantUuid: "tenant-uuid-1",
      tenantSlug: "liquid-death",
      tenantMeta: { requestUrlName: "abcd-liquid-death", logo: null },
      user: { id: "VXNlcjox", uuid: "user-1", email: "client@brand.co" } as never,
    });
  });

  describe("1. formatClientSafeRecapTitle pure helper", () => {
    it("strips internal tags, ops IDs, brand prefix, and parenthetical internal markers", () => {
      expect(
        formatClientSafeRecapTitle(
          "[WALKUP] IGN-412 - Liquid Death - Kroger #318 (Internal)",
          { brandName: "Liquid Death", retailerName: "Kroger #318" },
        ),
      ).toBe("Kroger #318");

      expect(
        formatClientSafeRecapTitle(
          "Mark Anthony Brands | Total Wine Austin — Event Recap",
          { brandName: "Mark Anthony Brands" },
        ),
      ).toBe("Total Wine Austin");

      expect(
        formatClientSafeRecapTitle("Retail Sampling - H-E-B #614", {
          brandName: "Torch",
        }),
      ).toBe("H-E-B #614");

      expect(
        formatClientSafeRecapTitle("Strength of Nature · Motions Xpress — Demo", {
          brandName: "Strength of Nature",
        }),
      ).toBe("Motions Xpress");
    });

    it("strips WALKUP:, WALK-UP:, IGHN-, OP-1234 -, Ignite -, [OPS-123], [MAB], [RESCHEDULED], [TEST], (Walk-up), (Walk-in), (No-Clock)", () => {
      expect(
        formatClientSafeRecapTitle(
          "[OPS-123] WALK-UP: IGHN-77 - Ignite Productions - Target #1042 (Walk-up) [RESCHEDULED]",
        ),
      ).toBe("Target #1042");

      expect(
        formatClientSafeRecapTitle(
          "OP-1234 - Ignite - Whole Foods Market (Austin, TX) (No-Clock)",
        ),
      ).toBe("Whole Foods Market (Austin, TX)");

      expect(
        formatClientSafeRecapTitle(
          "[MAB] [TEST] WALKUP: Spec's #14 · Retail Sampling Recap (Walk-in)",
        ),
      ).toBe("Spec's #14");

      expect(
        formatClientSafeRecapTitle("IGN-Total Wine & More - Custom Recap"),
      ).toBe("Total Wine & More");

      expect(
        formatClientSafeRecapTitle("Brew Dr. Kombucha — Sprouts #22", {
          brandName: "Brew Dr Kombucha",
        }),
      ).toBe("Sprouts #22");
    });

    it("preserves clean store names and hyphenated retailers without mangling", () => {
      expect(formatClientSafeRecapTitle("H-E-B #614")).toBe("H-E-B #614");
      expect(formatClientSafeRecapTitle("7-Eleven #204")).toBe("7-Eleven #204");
      expect(formatClientSafeRecapTitle("Hy-Vee Wine & Spirits")).toBe(
        "Hy-Vee Wine & Spirits",
      );
      expect(
        formatClientSafeRecapTitle("Tom Thumb 2580", {
          brandName: "Liquid Death",
          retailerName: "Tom Thumb 2580",
        }),
      ).toBe("Tom Thumb 2580");
      expect(
        formatClientSafeRecapTitle(
          "Bottles Beverage Superstore Mount Pleasant Sampling",
        ),
      ).toBe("Bottles Beverage Superstore Mount Pleasant Sampling");
    });

    it("collapses orphan delimiters and falls back safely when stripping empties the title", () => {
      expect(
        formatClientSafeRecapTitle("  ---  [INTERNAL]  |  Kroger #412  —  "),
      ).toBe("Kroger #412");

      expect(
        formatClientSafeRecapTitle("[WALKUP] (Internal)", {
          retailerName: "Kroger #412",
        }),
      ).toBe("Kroger #412");

      expect(
        formatClientSafeRecapTitle("[WALKUP] (Internal)", {
          retailerName: "—",
          locationLabel: "Austin, TX",
        }),
      ).toBe("Austin, TX");

      expect(formatClientSafeRecapTitle("[WALKUP] (Internal)")).toBe(
        "[WALKUP] (Internal)",
      );

      expect(
        formatClientSafeRecapTitle("Liquid Death — Event Recap", {
          brandName: "Liquid Death",
          retailerName: "Target #55",
        }),
      ).toBe("Target #55");

      expect(
        formatClientSafeRecapTitle("Imported from Connecteam", {
          retailerName: "Publix #801",
        }),
      ).toBe("Publix #801");

      expect(
        formatClientSafeRecapTitle(null, { retailerName: "Total Wine" }),
      ).toBe("Total Wine");
    });
  });

  describe("2. Relay list queries & SparkRecapsList photo count parity + client titles", () => {
    it("queries recapPhotosCount and customRecapPhotosCount in Relay list queries", () => {
      const recapsListSrc = readSrc("src/api/queries/RecapsListQuery.ts");
      const customListSrc = readSrc("src/api/queries/CustomRecapsListQuery.ts");
      const recapsQuerySrc = readSrc("src/api/queries/RecapsQuery.ts");
      const customQuerySrc = readSrc("src/api/queries/CustomRecapsQuery.ts");

      expect(recapsListSrc).toContain("recapFilesCount");
      expect(recapsListSrc).toContain("recapPhotosCount");
      expect(customListSrc).toContain("customRecapFilesCount");
      expect(customListSrc).toContain("customRecapPhotosCount");
      expect(recapsQuerySrc).toContain("recapPhotosCount");
      expect(customQuerySrc).toContain("customRecapPhotosCount");

      const recapsListGen = readSrc(
        "src/api/queries/__generated__/RecapsListQuery.graphql.ts",
      );
      const customListGen = readSrc(
        "src/api/queries/__generated__/CustomRecapsListQuery.graphql.ts",
      );
      expect(recapsListGen).toContain("recapPhotosCount");
      expect(customListGen).toContain("customRecapPhotosCount");
    });

    it("renders visible photo count (7 photos, never 8) and client-safe title for client RecapCard", () => {
      hoisted.isClient = true;
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <RecapCard
            recap={makeRecap({ fileCount: 8, photoCount: 7 })}
            brandName="Liquid Death"
            href="/recap/view-custom/11111111-2222-3333-4444-555555555555"
            onOpenRequest={null}
            onShare={() => {}}
            selected={false}
            onToggleSelect={() => {}}
            showSla={false}
          />
        </MemoryRouter>,
      );

      expect(html).toContain('data-testid="recap-card-photo-count"');
      expect(html).toContain("7 photos");
      expect(html).not.toContain("8 photos");
      expect(html).not.toContain("1 file");
      expect(html).toContain('aria-label="Open recap Kroger #318"');
      expect(html).toContain('aria-label="Select Kroger #318"');
      expect(html).toContain('title="Kroger #318"');
      expect(html).not.toContain("[WALKUP]");
      expect(html).not.toContain("IGN-412");
      expect(html).not.toContain("(Internal)");
    });

    it("hides photo badge for clients when photoCount is 0 even if non-photo files exist", () => {
      hoisted.isClient = true;
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <RecapCard
            recap={makeRecap({
              fileCount: 2,
              photoCount: 0,
              heroImage: null,
              approvalMeta: null,
            })}
            brandName="Liquid Death"
            href="/recap/view-custom/11111111-2222-3333-4444-555555555555"
            onOpenRequest={null}
            onShare={() => {}}
            selected={false}
            onToggleSelect={() => {}}
            showSla={false}
          />
        </MemoryRouter>,
      );

      expect(html).not.toContain('data-testid="recap-card-photo-count"');
      expect(html).not.toContain("2 photos");
      expect(html).not.toContain("2 files");
      expect(html).toContain("No photos");
    });

    it("keeps raw operational title untouched for admin RecapCard and separates extra non-photo files without inflating photo count", () => {
      hoisted.isClient = false;
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <RecapCard
            recap={makeRecap({ fileCount: 8, photoCount: 7 })}
            brandName="Liquid Death"
            href="/recap/view-custom/11111111-2222-3333-4444-555555555555"
            onOpenRequest={null}
            onShare={() => {}}
            selected={false}
            onToggleSelect={() => {}}
            showSla={false}
          />
        </MemoryRouter>,
      );

      expect(html).toContain(
        "[WALKUP] IGN-412 - Liquid Death - Kroger #318 (Internal)",
      );
      expect(html).toContain("7 photos · 1 file");
      expect(html).not.toContain("8 photos");
    });

    it("renders mobile overflow actions button on SparkRecapsList toolbar", () => {
      hoisted.isClient = true;
      hoisted.mockUseLazyLoadQuery.mockImplementation((query: unknown) => {
        const q = query as {
          params?: { name?: string };
          default?: { params?: { name?: string } };
        };
        const name = q?.params?.name ?? q?.default?.params?.name ?? "";
        if (name.includes("RecapListKinds")) {
          return { recapListKinds: { hasLegacy: false, hasCustom: true } };
        }
        if (name.includes("CustomRecapsList")) {
          return {
            customRecaps: {
              totalCount: 1,
              pageInfo: {
                hasNextPage: false,
                hasPreviousPage: false,
                startCursor: null,
                endCursor: null,
              },
              edges: [
                {
                  cursor: "c1",
                  node: {
                    id: "Q3VzdG9tUmVjYXA6MQ==",
                    uuid: "11111111-2222-3333-4444-555555555555",
                    name: "[WALKUP] Liquid Death - Kroger #318 — Event Recap",
                    createdAt: "2026-12-08T16:00:00Z",
                    totalEngagements: 95,
                    approved: true,
                    approvedAt: "2026-12-08T18:00:00Z",
                    approvedBy: { firstName: "Ops", lastName: "User", email: "ops@ignite.co" },
                    isThirdParty: false,
                    excludeFromAggregates: false,
                    sourceLabel: "",
                    coActivation: null,
                    storeMappingStatus: "",
                    shareToken: "tok-1",
                    sharedAt: null,
                    archivedAt: null,
                    eventId: "1",
                    eventDate: "2026-12-08",
                    eventAddress: "123 Main St, Austin, TX",
                    eventRetailer: "Kroger #318",
                    eventState: "TX",
                    ambassador: null,
                    customRecapTemplate: { id: "t1", name: "Retail Sampling" },
                    recapType: "retail",
                    soldUnits: 20,
                    consumersSampled: 80,
                    isDryDemo: false,
                    peopleEngaged: null,
                    heroImageUrl: null,
                    customRecapFilesCount: 8,
                    customRecapPhotosCount: 7,
                    accountSpend: null,
                    baDisplayName: "Sam R.",
                  },
                },
              ],
            },
          };
        }
        return {};
      });

      const html = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/recaps/list"]}>
          <SparkRecapsList />
        </MemoryRouter>,
      );

      expect(html).toContain('data-testid="recaps-mobile-more-btn"');
      expect(html).toContain("7 photos");
      expect(html).not.toContain("8 photos");
      expect(html).toContain("Kroger #318");
      expect(html).not.toContain("[WALKUP]");
      expect(html).not.toContain("— Event Recap");
    });
  });

  describe("3. Detail views (SparkRecapView, RecapCustomView) & PublicRecap parity", () => {
    it("SparkRecapView counts only visible image photos (excluding PDFs & client receipts) and applies client-safe title", () => {
      const legacyRecapResponse = {
        recap: {
          id: "UmVjYXA6MQ==",
          uuid: "22222222-3333-4444-5555-666666666666",
          name: "[WALKUP] IGN-412 - Liquid Death - Kroger #318 (Internal)",
          createdAt: "2026-12-08T16:00:00Z",
          updatedAt: "2026-12-08T17:00:00Z",
          approved: true,
          approvedAt: "2026-12-08T18:00:00Z",
          approvedBy: null,
          metricEdits: [],
          retailerProposal: null,
          shareToken: "tok-legacy",
          sharedAt: null,
          archivedAt: null,
          archiveReason: null,
          archivedBy: null,
          clientSignoffStatus: null,
          clientSignoffComment: null,
          clientSignoffAt: null,
          clientSignoffResolutionNote: null,
          clientSignoffResolvedAt: null,
          clientSignoffResolvedBy: null,
          totalEngagements: 100,
          productsSold: 25,
          recapType: "retail",
          totalCansSold: 25,
          totalPacksSold: null,
          totalEarnings: null,
          accountSpendAmount: null,
          trafficDescription: null,
          competitivePresence: null,
          externalBaName: null,
          job: null,
          event: {
            id: "RXZlbnQ6MQ==",
            uuid: "evt-1",
            name: "Kroger #318",
            date: "2026-12-08",
            tenantId: 1,
            tenant: { id: "VGVuYW50OjE=", uuid: "t-1", name: "Liquid Death", slug: "liquid-death" },
            timezone: null,
            startTime: null,
            endTime: null,
            address: "123 Main St, Austin, TX",
            isNational: false,
            notes: null,
            eventType: null,
            request: {
              name: "Req",
              date: "2026-12-08",
              startTime: null,
              endTime: null,
              address: "123 Main St, Austin, TX",
              id: "r1",
              retailer: { id: "ret-1", uuid: "ret-u1", name: "Kroger #318" },
            },
          },
          consumerEngagements: [{ id: "ce1", uuid: "ce1", totalConsumer: 100, firstTimeConsumers: null, brandAwareConsumers: null, willingToPurchaseConsumers: null, notWillingConsumers: null }],
          productSamples: [],
          salesPerformance: [],
          consumerFeedback: [],
          accountFeedback: [],
          recapFiles: [
            ...Array.from({ length: 7 }, (_, i) => ({
              id: `f-${i}`,
              uuid: `fu-${i}`,
              name: `photo-${i}.jpg`,
              approved: true,
              file: `recaps/photo-${i}.jpg`,
              displayUrl: `recaps/photo-${i}.jpg`,
              fileTypeId: 1,
              fileType: { id: "ft1", name: "image", extension: "jpg" },
              fileRecapCategoryId: 1,
              fileRecapCategory: { id: "c1", name: "Sampling photos" },
              createdAt: "2026-12-08T16:00:00Z",
            })),
            {
              id: "f-pdf",
              uuid: "fu-pdf",
              name: "recap.pdf",
              approved: true,
              file: "recaps/recap.pdf",
              displayUrl: "recaps/recap.pdf",
              fileTypeId: 2,
              fileType: { id: "ft2", name: "pdf", extension: "pdf" },
              fileRecapCategoryId: 1,
              fileRecapCategory: { id: "c1", name: "Sampling photos" },
              createdAt: "2026-12-08T16:00:00Z",
            },
            {
              id: "f-receipt",
              uuid: "fu-receipt",
              name: "receipt.jpg",
              approved: true,
              file: "recaps/receipt.jpg",
              displayUrl: "recaps/receipt.jpg",
              fileTypeId: 1,
              fileType: { id: "ft1", name: "image", extension: "jpg" },
              fileRecapCategoryId: 2,
              fileRecapCategory: { id: "c2", name: "Receipts" },
              createdAt: "2026-12-08T16:00:00Z",
            },
          ],
          requestStoreManagers: [],
          ambassadors: [],
        },
      };

      hoisted.mockUseLazyLoadQuery.mockImplementation((query: unknown) => {
        const q = query as {
          params?: { name?: string };
          default?: { params?: { name?: string } };
        };
        const name = q?.params?.name ?? q?.default?.params?.name ?? "";
        if (name.includes("FileRecapCategories")) return { fileRecapCategories: [] };
        if (name.includes("RecapQuery")) return legacyRecapResponse;
        return {};
      });

      // Client view: excludes PDF + receipt image -> 7 photos, cleaned title
      hoisted.isClient = true;
      const clientHtml = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/recap/view/22222222-3333-4444-5555-666666666666"]}>
          <Routes>
            <Route path="/recap/view/:uuid" element={<SparkRecapView />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(clientHtml).toContain("Photos · 7");
      expect(clientHtml).not.toContain("Photos · 8");
      expect(clientHtml).not.toContain("Photos · 9");
      expect(clientHtml).toContain(">Kroger #318</h1>");
      expect(clientHtml).not.toContain("[WALKUP]");
      expect(clientHtml).not.toContain("(Internal)");

      // Admin view: excludes PDF (8 image files total including receipt), keeps raw title
      hoisted.isClient = false;
      const adminHtml = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/recap/view/22222222-3333-4444-5555-666666666666"]}>
          <Routes>
            <Route path="/recap/view/:uuid" element={<SparkRecapView />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(adminHtml).toContain("Photos · 8");
      expect(adminHtml).not.toContain("Photos · 9");
      expect(adminHtml).toContain(
        "[WALKUP] IGN-412 - Liquid Death - Kroger #318 (Internal)",
      );
    });

    it("RecapCustomView counts only visible client photos and applies client-safe title for clients while keeping admin raw title", () => {
      const customRecapResponse = {
        customRecap: {
          id: "Q3VzdG9tUmVjYXA6MQ==",
          uuid: "33333333-4444-5555-6666-777777777777",
          name: "Mark Anthony Brands | Total Wine Austin — Event Recap",
          submittedAt: "2026-12-08T16:00:00Z",
          createdAt: "2026-12-08T16:00:00Z",
          totalEngagements: 180,
          soldUnits: 42,
          consumersSampled: 160,
          isDryDemo: false,
          peopleEngaged: null,
          recapType: "retail",
          fillingForAmbassador: false,
          late: false,
          incomplete: false,
          approved: true,
          approvedAt: "2026-12-08T18:00:00Z",
          approvedBy: null,
          metricEdits: [],
          isThirdParty: false,
          excludeFromAggregates: false,
          sourceLabel: "",
          coActivation: null,
          retailerProposal: null,
          typedStoreName: null,
          typedStoreAddress: null,
          storeMappingStatus: "",
          storeSuggestions: null,
          shareToken: "tok-custom",
          sharedAt: null,
          archivedAt: null,
          archiveReason: null,
          archivedBy: null,
          clientSignoffStatus: null,
          clientSignoffComment: null,
          clientSignoffAt: null,
          clientSignoffResolutionNote: null,
          clientSignoffResolvedAt: null,
          clientSignoffResolvedBy: null,
          usedCorpoCard: false,
          eventDate: "2026-12-08",
          eventAddress: "900 Research Blvd, Austin, TX",
          eventVenue: "Total Wine Austin",
          eventRetailer: "Total Wine Austin",
          eventCity: "Austin",
          eventState: "TX",
          event: {
            id: "RXZlbnQ6Mg==",
            name: "Total Wine Austin",
            date: "2026-12-08",
            tenant: { id: "VGVuYW50OjI=", uuid: "t-2" },
          },
          ambassador: null,
          externalBaName: null,
          job: null,
          retailer: { name: "Total Wine Austin" },
          location: { name: "Total Wine Austin" },
          state: { name: "TX" },
          customRecapTemplate: {
            id: "tpl-1",
            name: "Retail Sampling",
            layout: null,
            tenant: { id: "VGVuYW50OjI=", uuid: "t-2" },
          },
          customRecapProductSample: [],
          customRecapSalePerformance: [],
          customRecapFiles: [
            ...Array.from({ length: 7 }, (_, i) => ({
              id: `cf-${i}`,
              name: `shot-${i}.jpg`,
              url: `https://storage.googleapis.com/sparkio-production/recaps/shot-${i}.jpg`,
              displayUrl: `https://storage.googleapis.com/sparkio-production/recaps/shot-${i}.jpg`,
              approved: true,
              fileRecapCategory: { name: "Sampling photos" },
              fileType: { name: "image" },
            })),
            {
              id: "cf-receipt",
              name: "product-spend.jpg",
              url: "https://storage.googleapis.com/sparkio-production/recaps/receipt.jpg",
              displayUrl: "https://storage.googleapis.com/sparkio-production/recaps/receipt.jpg",
              approved: true,
              fileRecapCategory: { name: "Product Spend" },
              fileType: { name: "image" },
            },
            {
              id: "cf-pdf",
              name: "summary.pdf",
              url: "https://storage.googleapis.com/sparkio-production/recaps/summary.pdf",
              displayUrl: "https://storage.googleapis.com/sparkio-production/recaps/summary.pdf",
              approved: true,
              fileRecapCategory: { name: "Sampling photos" },
              fileType: { name: "pdf" },
            },
          ],
          customField: [],
        },
      };

      useAuthStore.setState({
        tenantSlug: "mark-anthony-brands",
        tenantMeta: { requestUrlName: "xxxx-mark-anthony-brands", logo: null },
      });

      hoisted.mockUseLazyLoadQuery.mockImplementation((query: unknown) => {
        const q = query as {
          params?: { name?: string };
          default?: { params?: { name?: string } };
        };
        const name = q?.params?.name ?? q?.default?.params?.name ?? "";
        if (name.includes("CustomRecapsQueryDetails")) return customRecapResponse;
        return {};
      });

      // Client view: strips brand prefix & suffix -> "Total Wine Austin", excludes Product Spend receipt & PDF -> 7 photos
      hoisted.isClient = true;
      const clientHtml = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/recap/view-custom/33333333-4444-5555-6666-777777777777"]}>
          <Routes>
            <Route path="/recap/view-custom/:uuid" element={<RecapCustomView />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(clientHtml).toContain(">Total Wine Austin</h1>");
      expect(clientHtml).not.toContain("Mark Anthony Brands |");
      expect(clientHtml).not.toContain("— Event Recap");
      expect(clientHtml).toContain("PHOTOS · 7");
      expect(clientHtml).not.toContain("PHOTOS · 8");
      expect(clientHtml).not.toContain("PHOTOS · 9");

      // Admin view: keeps exact raw operational title untouched
      hoisted.isClient = false;
      const adminHtml = renderToStaticMarkup(
        <MemoryRouter initialEntries={["/recap/view-custom/33333333-4444-5555-6666-777777777777"]}>
          <Routes>
            <Route path="/recap/view-custom/:uuid" element={<RecapCustomView />} />
          </Routes>
        </MemoryRouter>,
      );

      expect(adminHtml).toContain(
        "Mark Anthony Brands | Total Wine Austin — Event Recap",
      );
    });

    it("PublicRecap wires formatClientSafeRecapTitle for shared leave-behind headers, briefs, and exports", () => {
      const publicRecapSrc = readSrc("src/public/recaps/PublicRecap.tsx");
      expect(publicRecapSrc).toContain(
        'import { formatClientSafeRecapTitle } from "@/recap/clientRecapTitle"',
      );
      expect(publicRecapSrc).toContain("formatClientSafeRecapTitle(recap.name");
      expect(publicRecapSrc).toContain("{displayTitle}");
      expect(publicRecapSrc).not.toContain("{recap.name}");
    });
  });
});
