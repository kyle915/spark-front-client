import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_SAVED_REQUEST_TEMPLATES,
  REQUEST_TEMPLATES_PREFS_KEY,
  REQUEST_TEMPLATES_STORAGE_KEY,
  deleteSavedRequestTemplate,
  mergeSavedRequestTemplates,
  parseSavedRequestTemplates,
  readLocalRequestTemplates,
  upsertSavedRequestTemplate,
  writeLocalRequestTemplates,
  type SavedRequestTemplate,
  type TemplateStorageLike,
} from "./requests/requestTemplateHelpers";
import {
  computeRecurringSeriesDates,
  formatRecurringDatePreview,
} from "./requests/recurringSeriesHelpers";

const hoisted = vi.hoisted(() => ({
  rollupRows: [
    {
      tenantId: "t-liquid",
      tenantName: "Liquid Death",
      unbilledEventsCount: 5,
      estimatedRevenue: 1750,
      earliestDate: "2026-11-02",
      latestDate: "2026-11-28",
    },
    {
      tenantId: "t-brew",
      tenantName: "Brew Dr. Kombucha",
      unbilledEventsCount: 3,
      estimatedRevenue: 960,
      earliestDate: "2026-11-05",
      latestDate: "2026-11-21",
    },
    {
      tenantId: "t-norate",
      tenantName: "New Brand Co",
      unbilledEventsCount: 2,
      estimatedRevenue: 0,
      earliestDate: "2026-11-10",
      latestDate: "2026-11-15",
    },
  ],
}));

vi.mock("./public/form/layout/FormLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    createElement("div", { "data-testid": "mock-form-layout" }, children),
}));

vi.mock("./public/form/hooks", () => ({
  usePublicProducts: () => ({
    products: [
      { id: "p1", name: "Original 12oz", image: null, productType: { name: "Core" } },
      { id: "p2", name: "Lime 12oz", image: null, productType: { name: "Core" } },
    ],
    loading: false,
    hasMore: false,
    loadMore: vi.fn(),
  }),
  usePublicProductTypes: () => ({ productTypes: [] }),
  usePublicRequestTypes: () => ({
    requestTypes: [{ id: "rt-retail", name: "Retail Sampling" }],
  }),
  usePublicTimeZones: () => ({
    timeZones: [{ id: "tz-central", name: "Central" }],
  }),
  usePublicDistributors: () => ({
    distributors: [{ id: "d-rndc", name: "RNDC", location: null }],
  }),
}));

vi.mock("./public/form/hooks/useCreateRequest", () => ({
  useCreateRequest: () => ({ submit: vi.fn(), loading: false }),
}));

vi.mock("./public/form/hooks/usePublicRetailer", () => ({
  usePublicRetailerMix: () => ({ regional: 0 }),
  usePublicStoreAccountSearch: () => ({ matches: [], searching: false }),
}));

vi.mock("react-relay/hooks", () => ({
  useLazyLoadQuery: (query: unknown) => {
    const qName =
      typeof query === "object" && query !== null && "params" in query
        ? String((query as { params?: { name?: string } }).params?.name ?? "")
        : "";
    if (qName.includes("UnbilledRevenueRollup")) {
      return {
        unbilledRevenueRollup: {
          startDate: "2026-11-01",
          endDate: "2026-11-30",
          totalUnbilledEvents: 10,
          totalEstimatedRevenue: 2710,
          rows: hoisted.rollupRows,
        },
      };
    }
    return { invoices: [] };
  },
  useMutation: () => [vi.fn(), false] as const,
  usePreloadedQuery: () => ({}),
  useQueryLoader: () => [null, vi.fn(), vi.fn()] as const,
}));

vi.mock("@/layout/Layout", () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    createElement("div", { "data-testid": "mock-layout" }, children),
}));

vi.mock("@/store/authStore", () => ({
  useAuthStore: () => ({
    tenantId: "t-liquid",
    user: { id: "u1", uuid: "u-uuid", email: "ops@ignite.co", firstName: "Ops", lastName: "Lead" },
    tenantMeta: null,
    tenantSlug: "liquid-death",
  }),
}));

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({ isAdmin: true, isClient: false, role: "admin" }),
  useSparkRole: () => ({ isAdmin: true, isClient: false, role: "admin" }),
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: (selector: (s: { showAlert: ReturnType<typeof vi.fn> }) => unknown) =>
    selector({ showAlert: vi.fn() }),
}));

import SparkPublicExpressForm from "./public/form/SparkPublicExpressForm";
import SparkBilling from "./components/pages/billing/SparkBilling";

const SRC_ROOT = resolve(__dirname);
const readSrc = (relPath: string) =>
  readFileSync(resolve(SRC_ROOT, relPath), "utf8");

function makeMemoryStorage(): TemplateStorageLike & {
  dump: () => Record<string, string>;
} {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

describe("Wave 13 Track F1 — Feature #9A: Saved Request Templates", () => {
  it("parses templates from prefs object, JSON string, or raw array with tenant scoping", () => {
    const prefsPayload = {
      timezone: "America/Chicago",
      [REQUEST_TEMPLATES_PREFS_KEY]: [
        {
          id: "tpl-a",
          name: "Weekend 4hr Retail",
          tenantId: "tenant-1",
          tactic: "rt-retail",
          tacticName: "Retail Sampling",
          productIds: ["sku-1", "sku-2", "sku-1"],
          startTime: "12:00",
          endTime: "16:00",
          baCount: 2,
          distributor: "dist-1",
          distributorName: "RNDC",
          notes: "Bring ice chest",
          coBrandSelection: { "sib-1": ["sib-sku-1"] },
          updatedAt: "2026-12-10T10:00:00.000Z",
        },
        {
          id: "tpl-b",
          name: "Other Brand Template",
          tenantId: "tenant-2",
          tactic: "rt-event",
          productIds: ["sku-99"],
          baCount: 4,
          updatedAt: "2026-12-11T10:00:00.000Z",
        },
        {
          id: "tpl-global",
          name: "Standard 3hr Demo",
          startTime: "14:00",
          endTime: "17:00",
          baCount: 99, // should clamp to 20
          updatedAt: "2026-12-11T12:00:00.000Z",
        },
        { id: "bad", name: "   " },
        null,
      ],
    };

    const forTenant1 = parseSavedRequestTemplates(prefsPayload, "tenant-1");
    expect(forTenant1.map((t) => t.id)).toEqual(["tpl-global", "tpl-a"]);
    expect(forTenant1[0].baCount).toBe(20);
    expect(forTenant1[1].productIds).toEqual(["sku-1", "sku-2"]);
    expect(forTenant1[1].coBrandIds).toEqual(["sib-1"]);
    expect(forTenant1[1].coBrandSelection).toEqual({ "sib-1": ["sib-sku-1"] });

    // Other tenant's template is hidden from tenant-1, visible to tenant-2
    const forTenant2 = parseSavedRequestTemplates(
      JSON.stringify(prefsPayload),
      "tenant-2",
    );
    expect(forTenant2.map((t) => t.id)).toEqual(["tpl-global", "tpl-b"]);

    // Unscoped parse returns all 3 valid entries sorted newest-first
    const all = parseSavedRequestTemplates(
      prefsPayload[REQUEST_TEMPLATES_PREFS_KEY],
    );
    expect(all.map((t) => t.id)).toEqual(["tpl-global", "tpl-b", "tpl-a"]);

    // Malformed / empty inputs fail safely
    expect(parseSavedRequestTemplates(null)).toEqual([]);
    expect(parseSavedRequestTemplates("{not valid json")).toEqual([]);
  });

  it("upserts, deduplicates by name/id within tenant scope, enforces 20-template cap, and deletes cleanly", () => {
    let list: SavedRequestTemplate[] = [];
    list = upsertSavedRequestTemplate(list, {
      name: "Standard Retail",
      tenantId: "tenant-1",
      tactic: "rt-1",
      productIds: ["p1"],
      startTime: "12:00",
      endTime: "16:00",
      baCount: 1,
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
    expect(list).toHaveLength(1);
    const firstId = list[0].id;

    // Case-insensitive name match in SAME tenant updates in place and keeps stable id
    list = upsertSavedRequestTemplate(list, {
      name: "  standard retail  ",
      tenantId: "tenant-1",
      tactic: "rt-1",
      productIds: ["p1", "p2"],
      startTime: "13:00",
      endTime: "17:00",
      baCount: 2,
      updatedAt: "2026-12-02T00:00:00.000Z",
    });
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(firstId);
    expect(list[0].productIds).toEqual(["p1", "p2"]);
    expect(list[0].baCount).toBe(2);

    // Same name in a DIFFERENT tenant creates a separate template
    list = upsertSavedRequestTemplate(list, {
      name: "Standard Retail",
      tenantId: "tenant-2",
      tactic: "rt-2",
      updatedAt: "2026-12-03T00:00:00.000Z",
    });
    expect(list).toHaveLength(2);
    expect(list[0].tenantId).toBe("tenant-2");

    // Blank name is ignored
    const unchanged = upsertSavedRequestTemplate(list, { name: "   " });
    expect(unchanged).toHaveLength(2);

    // Delete by id removes only that template
    const afterDelete = deleteSavedRequestTemplate(list, firstId);
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0].tenantId).toBe("tenant-2");

    // Cap at MAX_SAVED_REQUEST_TEMPLATES (20)
    let big: SavedRequestTemplate[] = [];
    for (let i = 1; i <= MAX_SAVED_REQUEST_TEMPLATES + 5; i += 1) {
      big = upsertSavedRequestTemplate(big, {
        name: `Template ${i}`,
        tenantId: "tenant-1",
        updatedAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
      });
    }
    expect(big).toHaveLength(MAX_SAVED_REQUEST_TEMPLATES);
    expect(big[0].name).toBe(`Template ${MAX_SAVED_REQUEST_TEMPLATES + 5}`);
    expect(big.some((t) => t.name === "Template 1")).toBe(false);
  });

  it("merges remote preferences with localStorage fallback and persists safely under @spark.requestTemplates.v1", () => {
    const storage = makeMemoryStorage();
    const local: SavedRequestTemplate[] = [
      {
        id: "tpl-1",
        name: "Core 4hr",
        tenantId: "t1",
        baCount: 2,
        updatedAt: "2026-12-10T15:00:00.000Z",
      },
      {
        id: "tpl-local-only",
        name: "Local Draft Preset",
        tenantId: "t1",
        updatedAt: "2026-12-10T16:00:00.000Z",
      },
    ];
    const remote: SavedRequestTemplate[] = [
      {
        id: "tpl-1",
        name: "Core 4hr",
        tenantId: "t1",
        baCount: 3,
        updatedAt: "2026-12-10T18:00:00.000Z",
      },
    ];

    const merged = mergeSavedRequestTemplates(remote, local);
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ id: "tpl-1", baCount: 3 });
    expect(merged[1].id).toBe("tpl-local-only");

    writeLocalRequestTemplates(merged, storage);
    expect(storage.getItem(REQUEST_TEMPLATES_STORAGE_KEY)).toBeTruthy();
    expect(readLocalRequestTemplates("t1", storage)).toHaveLength(2);
    expect(readLocalRequestTemplates("t2", storage)).toHaveLength(0);

    // Storage errors never throw
    const brokenStorage: TemplateStorageLike = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(() => writeLocalRequestTemplates(merged, brokenStorage)).not.toThrow();
    expect(readLocalRequestTemplates("t1", brokenStorage)).toEqual([]);
  });

  it("wires Templates strip, MyPreferences sync, and venue/date-preserving apply in SparkRequestCreate.tsx", () => {
    const src = readSrc("requests/SparkRequestCreate.tsx");
    expect(src).toContain("MyPreferencesQuery");
    expect(src).toContain("SetMyPreferencesMutation");
    expect(src).toContain("REQUEST_TEMPLATES_PREFS_KEY");
    expect(src).toContain('data-testid="request-templates-strip"');
    expect(src).toContain('data-testid="request-templates-trigger"');
    expect(src).toContain('data-testid="request-template-save-toggle"');
    expect(src).toContain('data-testid="request-template-name-input"');
    expect(src).toContain('data-testid="request-template-save-confirm"');
    expect(src).toContain("Applied template '${tpl.name}'");
    expect(src).toContain("Save as template");

    // Extract handleApplyTemplate body and confirm it never clobbers venue/address/date/storeNumber
    const applyIdx = src.indexOf("const handleApplyTemplate = useCallback(");
    expect(applyIdx).toBeGreaterThan(-1);
    const applyBlock = src.slice(applyIdx, applyIdx + 3600);
    expect(applyBlock).toContain("setRequestTypeId");
    expect(applyBlock).toContain("setSelectedProducts");
    expect(applyBlock).toContain("setStartTime");
    expect(applyBlock).toContain("setEndTime");
    expect(applyBlock).toContain("setBaCount");
    expect(applyBlock).toContain("setDistributorId");
    expect(applyBlock).toContain("setCoBrandSelection");
    expect(applyBlock).toContain("setNotes");
    expect(applyBlock).not.toContain("setVenue(");
    expect(applyBlock).not.toContain("setAddress(");
    expect(applyBlock).not.toContain("setDate(");
    expect(applyBlock).not.toContain("setExtraDates(");
    expect(applyBlock).not.toContain("setStoreNumber(");
  });
});

describe("Wave 13 Track F1 — Feature #9B: Public Express Repeat Cadence & Keep Setup", () => {
  const prevWindow = (globalThis as unknown as { window?: unknown }).window;

  afterEach(() => {
    (globalThis as unknown as { window?: unknown }).window = prevWindow;
  });

  it("generates deterministic weekly & biweekly repeat dates across 2x/3x/4x/6x without duplicates", () => {
    const weekly4 = computeRecurringSeriesDates("2026-10-30", "weekly", 4);
    // Crosses US DST fallback (Nov 1, 2026) cleanly without shifting days
    expect(weekly4).toEqual([
      "2026-10-30",
      "2026-11-06",
      "2026-11-13",
      "2026-11-20",
    ]);
    expect(new Set(weekly4).size).toBe(4);
    expect(formatRecurringDatePreview(weekly4)).toBe(
      "4 visits: Oct 30, Nov 6, Nov 13, Nov 20",
    );

    const biweekly3 = computeRecurringSeriesDates("2026-12-18", "biweekly", 3);
    // Crosses year boundary cleanly
    expect(biweekly3).toEqual(["2026-12-18", "2027-01-01", "2027-01-15"]);

    const weekly6 = computeRecurringSeriesDates("2026-05-01", "weekly", 6);
    expect(weekly6).toHaveLength(6);
    expect(weekly6[0]).toBe("2026-05-01");
    expect(weekly6[5]).toBe("2026-06-05");
  });

  it("pre-fills contact & distributor from @spark.expressContact.v1 without overwriting URL params", () => {
    const storage = makeMemoryStorage();
    storage.setItem(
      "@spark.expressContact.v1",
      JSON.stringify({
        name: "Saved Rep",
        email: "saved@dist.co",
        phone: "512-555-0101",
        distributorId: "d-rndc",
        distributorName: "RNDC",
      }),
    );
    (globalThis as unknown as { window: unknown }).window = {
      localStorage: storage,
    };

    // Visit without URL params: restores saved contact & distributor + checks Remember checkbox
    const htmlFromStorage = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ["/spark-form/liquid-death"] },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: "/spark-form/:tenantSlug",
            element: createElement(SparkPublicExpressForm),
          }),
        ),
      ),
    );
    expect(htmlFromStorage).toContain('value="Saved Rep"');
    expect(htmlFromStorage).toContain('value="saved@dist.co"');
    expect(htmlFromStorage).toContain('value="512-555-0101"');
    expect(htmlFromStorage).toContain('value="RNDC"');
    expect(htmlFromStorage).toContain('data-testid="express-remember-contact"');
    expect(htmlFromStorage).toContain("checked");
    expect(htmlFromStorage).toContain('data-testid="express-repeat-weekly"');
    expect(htmlFromStorage).toContain('data-testid="express-repeat-biweekly"');
    expect(htmlFromStorage).toContain('data-testid="express-repeat-count-2"');
    expect(htmlFromStorage).toContain('data-testid="express-repeat-count-3"');
    expect(htmlFromStorage).toContain('data-testid="express-repeat-count-4"');
    expect(htmlFromStorage).toContain('data-testid="express-repeat-count-6"');

    // Visit WITH URL params: URL values win over localStorage values
    const htmlWithUrlOverride = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        {
          initialEntries: [
            "/spark-form/liquid-death?name=UrlRep&email=url@brand.co&phone=310-555-0199&distributor=Breakthru",
          ],
        },
        createElement(
          Routes,
          null,
          createElement(Route, {
            path: "/spark-form/:tenantSlug",
            element: createElement(SparkPublicExpressForm),
          }),
        ),
      ),
    );
    expect(htmlWithUrlOverride).toContain('value="UrlRep"');
    expect(htmlWithUrlOverride).toContain('value="url@brand.co"');
    expect(htmlWithUrlOverride).toContain('value="310-555-0199"');
    expect(htmlWithUrlOverride).toContain('value="Breakthru"');
    expect(htmlWithUrlOverride).not.toContain('value="Saved Rep"');
    expect(htmlWithUrlOverride).not.toContain('value="saved@dist.co"');

    // Malformed localStorage JSON does not crash form render
    storage.setItem("@spark.expressContact.v1", "{bad-json");
    expect(() =>
      renderToStaticMarkup(
        createElement(
          MemoryRouter,
          { initialEntries: ["/spark-form/liquid-death"] },
          createElement(
            Routes,
            null,
            createElement(Route, {
              path: "/spark-form/:tenantSlug",
              element: createElement(SparkPublicExpressForm),
            }),
          ),
        ),
      ),
    ).not.toThrow();
  });

  it("wires Next venue (keep SKUs & setup) preservation and repeat cadence in SparkPublicExpressForm.tsx", () => {
    const src = readSrc("public/form/SparkPublicExpressForm.tsx");
    expect(src).toContain("@spark.expressContact.v1");
    expect(src).toContain("Remember my contact &amp; distributor on this device");
    expect(src).toContain("computeRecurringSeriesDates");
    expect(src).toContain('data-testid="express-repeat-clear"');
    expect(src).toContain('data-testid="express-repeat-preview"');
    expect(src).toContain('data-testid="express-next-venue-keep-setup"');
    expect(src).toContain("Start fresh request");

    const nextVenueIdx = src.indexOf('data-testid="express-next-venue-keep-setup"');
    expect(nextVenueIdx).toBeGreaterThan(-1);
    const nextVenueEnd = src.indexOf("</button>", nextVenueIdx);
    const nextVenueBlock = src.slice(nextVenueIdx, nextVenueEnd);
    // Resets venue/store/address/dates
    expect(nextVenueBlock).toContain('setVenue("")');
    expect(nextVenueBlock).toContain('setAddress("")');
    expect(nextVenueBlock).toContain("clearStoreAccount()");
    expect(nextVenueBlock).toContain('setDate("")');
    expect(nextVenueBlock).toContain("setExtraDates([])");
    expect(nextVenueBlock).toContain('setRepeatCadence("none")');
    // Preserves SKUs, staffing, times, notes, scheduling, contact & distributor
    expect(nextVenueBlock).toContain("setProductIds(snap.productIds)");
    expect(nextVenueBlock).toContain("setBaCount(snap.baCount)");
    expect(nextVenueBlock).toContain("setStartTime(snap.startTime)");
    expect(nextVenueBlock).toContain("setEndTime(snap.endTime)");
    expect(nextVenueBlock).toContain("setNotes(snap.notes)");
    expect(nextVenueBlock).toContain("setSchedulingStatus(snap.schedulingStatus)");
    expect(nextVenueBlock).toContain("setRequestorName(snap.requestorName)");
    expect(nextVenueBlock).toContain("setRequestorEmail(snap.requestorEmail)");
    expect(nextVenueBlock).toContain("setRequestorPhone(snap.requestorPhone)");
    expect(nextVenueBlock).toContain("setDistributorId(snap.distributorId)");
    expect(nextVenueBlock).toContain("setDistributorName(snap.distributorName)");
  });
});

describe("Wave 13 Track F1 — Feature #10A: Month-End Batch Draft Invoicing", () => {
  it("renders enabled checkboxes for ready brands, disables rows needing a rate card, and offers Select all ready", () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: ["/billing"] },
        createElement(SparkBilling),
      ),
    );

    expect(html).toContain('data-testid="billing-batch-select-all"');
    expect(html).toContain('data-testid="billing-batch-select-all-ready"');
    expect(html).toContain("Select all ready (2)");
    expect(html).toContain('data-testid="billing-batch-row-checkbox-t-liquid"');
    expect(html).toContain('data-testid="billing-batch-row-checkbox-t-brew"');
    expect(html).toContain('data-testid="billing-batch-row-checkbox-t-norate"');

    // Ready brand checkbox is enabled; missing-rate-card checkbox has HTML disabled="" attribute + tooltip
    const readyInputMatch = html.match(
      /<input[^>]*data-testid="billing-batch-row-checkbox-t-liquid"[^>]*>/,
    );
    expect(readyInputMatch?.[0]).toBeTruthy();
    expect(readyInputMatch?.[0]).not.toMatch(/\sdisabled(?:=""|\s|\/|>)/);

    const missingRateInputMatch = html.match(
      /<input[^>]*data-testid="billing-batch-row-checkbox-t-norate"[^>]*>/,
    );
    expect(missingRateInputMatch?.[0]).toBeTruthy();
    expect(missingRateInputMatch?.[0]).toMatch(/\sdisabled(?:=""|\s|\/|>)/);
    expect(missingRateInputMatch?.[0]).toContain(
      "Rate card needed before generating a draft invoice",
    );
  });

  it("wires SparkConfirm confirmation, sequential GenerateDraftInvoiceMutation runner, progress bar, and summary banner", () => {
    const src = readSrc("components/pages/billing/SparkBilling.tsx");

    expect(src).toContain("function isBatchDraftEligible(");
    expect(src).toContain('data-testid="billing-batch-generate-drafts"');
    expect(src).toContain("Generate Drafts for Selected (");
    expect(src).toContain('data-testid="billing-batch-progress"');
    expect(src).toContain('data-testid="billing-batch-summary"');
    expect(src).toContain('kicker="Month-end batch"');
    expect(src).toContain("Generating {batchProgress.current} of {batchProgress.total}:");
    expect(src).toContain("Batch draft run complete:");
    expect(src).toContain("onBatchGenerated()");
    expect(src).toContain('fetchPolicy: refreshKey > 0 ? "network-only" : "store-and-network"');

    // Ensure sequential batch loop runs each brand without aborting on per-brand error
    const runnerIdx = src.indexOf("const runBatchDraftGeneration = async () => {");
    expect(runnerIdx).toBeGreaterThan(-1);
    const runnerEnd = src.indexOf("if (!rollup) return null;", runnerIdx);
    const runnerBlock = src.slice(runnerIdx, runnerEnd);
    expect(runnerBlock).toContain("for (let i = 0; i < targets.length; i += 1)");
    expect(runnerBlock).toContain("commitBatchGenerate({");
    expect(runnerBlock).toContain("errors.push({");
    expect(runnerBlock).toContain("created.push({");
    expect(runnerBlock).toContain("onBatchGenerated()");
  });
});
