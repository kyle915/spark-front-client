import { expect, test, type Page, type Route } from "@playwright/test";
import {
  TENANT_A,
  installMockGraphql,
  seedSparkSession,
  type MockPersona,
} from "./fixtures/mockGraphql";

interface M3dMockOptions {
  persona?: MockPersona;
  legalNeedsAcceptance?: boolean;
  initialRepairCount?: number;
}

interface M3dMockController {
  getAccountMapCalls: () => number;
  getRepairCalls: () => number;
  getStoreProfileKeys: () => string[];
}

function extractOperationName(queryText: string, explicitOp?: string): string {
  if (explicitOp) return explicitOp;
  const match = /\b(?:query|mutation)\s+([A-Za-z0-9_]+)/.exec(queryText);
  return match ? match[1] : "";
}

async function installM3dMocks(
  page: Page,
  options: M3dMockOptions = {},
): Promise<M3dMockController> {
  const persona = options.persona ?? "admin-multi";
  await installMockGraphql(page, { persona });

  let accountMapCalls = 0;
  let repairCalls = 0;
  const storeProfileKeys: string[] = [];
  const persistedQueries = new Map<string, string>();

  const emptyConnection = {
    totalCount: 0,
    pageInfo: {
      hasNextPage: false,
      hasPreviousPage: false,
      startCursor: null,
      endCursor: null,
    },
    edges: [],
  };

  const handleM3dGraphql = async (route: Route) => {
    const req = route.request();
    if (req.method() !== "POST") {
      await route.fallback();
      return;
    }

    let payload: {
      query?: string;
      operationName?: string;
      variables?: Record<string, unknown>;
      extensions?: {
        persistedQuery?: {
          version?: number;
          sha256Hash?: string;
        };
      };
    } = {};
    try {
      payload = req.postDataJSON() as typeof payload;
    } catch {
      payload = {};
    }

    const hash = payload.extensions?.persistedQuery?.sha256Hash;
    let queryText = payload.query ?? "";
    if (queryText && hash) {
      persistedQueries.set(hash, queryText);
    } else if (!queryText && hash) {
      const cached = persistedQueries.get(hash);
      if (cached) {
        queryText = cached;
      } else {
        await route.fallback();
        return;
      }
    }

    const op = extractOperationName(queryText, payload.operationName);
    const vars = payload.variables ?? {};

    const fulfill = async (data: Record<string, unknown>) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data }),
      });
    };

    if (
      options.legalNeedsAcceptance &&
      (op === "legalStatusQuery" || queryText.includes("myLegalStatus"))
    ) {
      await fulfill({
        myLegalStatus: {
          required: true,
          needsAcceptance: true,
          currentVersion: "2026-11-29",
          isUpdate: false,
          changeSummary: null,
          documents: [
            {
              document: "terms",
              title: "Terms of Service",
              path: "/legal/terms.html",
              version: "2026-11-29",
              acceptedVersion: null,
              acceptedAt: null,
              needsAcceptance: true,
            },
          ],
        },
      });
      return;
    }

    if (
      op === "RecapListKindsQuery" ||
      queryText.includes("recapListKinds(")
    ) {
      await fulfill({
        recapListKinds: {
          hasLegacy: false,
          hasCustom: true,
        },
      });
      return;
    }

    if (op === "RecapsListQuery" || queryText.includes("recaps(")) {
      await fulfill({
        recaps: emptyConnection,
      });
      return;
    }

    if (op === "CustomRecapsListQuery" || queryText.includes("customRecaps(")) {
      await fulfill({
        customRecaps: {
          totalCount: 1,
          pageInfo: {
            hasNextPage: false,
            hasPreviousPage: false,
            startCursor: "c-1",
            endCursor: "c-1",
          },
          edges: [
            {
              cursor: "c-1",
              node: {
                id: "Q3VzdG9tUmVjYXA6MTAx",
                uuid: "11111111-2222-4333-8444-555555555101",
                name: "Bottles Beverage Superstore Mount Pleasant Sampling",
                createdAt: "2026-11-16T18:00:00Z",
                totalEngagements: 120,
                approved: true,
                approvedAt: "2026-11-16T20:22:00Z",
                approvedBy: {
                  firstName: "Nena",
                  lastName: "Admin",
                  email: "nena@sparkdemo.example",
                },
                isThirdParty: false,
                excludeFromAggregates: false,
                sourceLabel: null,
                coActivation: null,
                storeMappingStatus: "mapped",
                shareToken: null,
                sharedAt: null,
                archivedAt: null,
                eventDate: "2026-11-15",
                eventAddress: "1525 Highway 17 N, Mount Pleasant, SC 29464",
                eventRetailer: "Bottles Beverage Superstore Mount Pleasant",
                eventState: "SC",
                ambassador: {
                  id: "QW1iYXNzYWRvcjo1",
                  user: {
                    firstName: "Kathy",
                    lastName: "Shoemaker",
                  },
                },
                customRecapTemplate: {
                  id: "VGVtcGxhdGU6MQ==",
                  name: "Standard Retail Sampling",
                },
                recapType: "retail",
                soldUnits: 24,
                consumersSampled: 100,
                isDryDemo: false,
                peopleEngaged: 120,
                heroImageUrl: null,
                customRecapFilesCount: 4,
                accountSpend: 250,
                baDisplayName: "Kathy Shoemaker",
              },
            },
          ],
        },
      });
      return;
    }

    if (
      op === "RecapBaRosterQuery" ||
      queryText.includes("chatRecipientAmbassadors(")
    ) {
      await fulfill({
        chatRecipientAmbassadors: [
          {
            id: "QW1iYXNzYWRvcjo1",
            uuid: "ba-uuid-5",
            name: "Kathy Shoemaker",
            email: "kathy@sparkdemo.example",
          },
          {
            id: "QW1iYXNzYWRvcjo2",
            uuid: "ba-uuid-6",
            name: "Marcus Rivera",
            email: "marcus@sparkdemo.example",
          },
        ],
      });
      return;
    }

    if (op === "DistributorsQuery" || queryText.includes("distributors(")) {
      await fulfill({
        distributors: {
          ...emptyConnection,
          totalCount: 1,
          edges: [
            {
              cursor: "dist-1",
              node: {
                __typename: "DistributorType",
                id: "RGlzdHJpYnV0b3I6MQ==",
                uuid: "dist-uuid-1",
                name: "UNFI Beverage",
                email: null,
                location: null,
              },
            },
          ],
        },
      });
      return;
    }

    if (op === "RmmClientsQuery" || queryText.includes("rmmClients(")) {
      await fulfill({
        rmmClients: [
          {
            id: "VXNlcjo1",
            uuid: "rmm-uuid-1",
            username: "jordan.rmm",
            firstName: "Jordan",
            lastName: "RMM",
          },
        ],
      });
      return;
    }

    if (
      op === "RecapDashboardQuery" ||
      queryText.includes("recapDashboard(")
    ) {
      await fulfill({
        recapDashboard: {
          metrics: {
            totalConsumersSampled: 1200,
            totalPurchases: 300,
            conversionRate: 25,
            revenueGenerated: 1500,
            comparisonPeriod: "prior period",
            comparisonValues: {
              totalConsumersSampled: 1000,
              totalPurchases: 240,
              conversionRate: 24,
              revenueGenerated: 1200,
            },
          },
          monthlyTrends: { dataPoints: [] },
          performanceInsights: {
            newCustomersSampled: 900,
            newCustomersPercentage: 75,
            brandAwareness: 82,
            brandAwarenessPercentage: 82,
            willingToPurchase: 600,
            highestWillingnessToBuy: { marketName: "Austin, TX", willingCount: 200 },
            strongestBrandAwareness: { marketName: "Austin, TX", brandAwareCount: 250 },
            topConvertingMarket: { marketName: "Austin, TX", conversionRate: 28 },
            willingToPurchasePercentage: 50,
            bestMonth: { month: "2026-11", recapsCount: 12, consumersCount: 1200 },
            growthRate: 15,
          },
          marketAnalysis: { dataPoints: [] },
          rmmPerformance: { dataPoints: [] },
        },
        recapDashboardFilterOptions: {
          distributors: [],
          rmms: [],
          quarters: [],
          tenants: [],
        },
      });
      return;
    }

    if (op === "StatesQuery" || /\bstates\s*\(/.test(queryText)) {
      await fulfill({
        states: {
          ...emptyConnection,
          totalCount: 2,
          edges: [
            {
              cursor: "st-1",
              node: {
                __typename: "StateType",
                id: "U3RhdGU6MQ==",
                uuid: "st-tx",
                name: "Texas",
                code: "TX",
              },
            },
            {
              cursor: "st-2",
              node: {
                __typename: "StateType",
                id: "U3RhdGU6Mg==",
                uuid: "st-sc",
                name: "South Carolina",
                code: "SC",
              },
            },
          ],
        },
      });
      return;
    }

    if (
      op === "RequestsQuery" ||
      (queryText.includes("requests(") && queryText.includes("schedulingStatus"))
    ) {
      await fulfill({
        requests: emptyConnection,
      });
      return;
    }

    if (
      op === "ClientsQuery" ||
      op === "RetailersQuery" ||
      op === "RequestTypesQuery" ||
      op === "RequestStatusesQuery"
    ) {
      const rootField =
        op === "ClientsQuery"
          ? "clients"
          : op === "RetailersQuery"
            ? "retailers"
            : op === "RequestTypesQuery"
              ? "requestTypes"
              : "requestStatuses";
      await fulfill({ [rootField]: emptyConnection });
      return;
    }

    if (
      op === "MyAiConnectionsQuery" ||
      queryText.includes("myAiConnections")
    ) {
      await fulfill({
        myAiConnections: {
          connectorUrl: "https://mcp.igniteproductions.co/mcp",
          dailyCallLimit: 500,
          isAdminView: true,
          connections: [],
        },
      });
      return;
    }

    if (
      op === "SavedViewsWebhooksQueriesWorkspaceWebhooksQuery" ||
      queryText.includes("workspaceWebhooks(")
    ) {
      await fulfill({
        workspaceWebhooks: {
          tenantName: TENANT_A.name,
          canManage: true,
          supportedEvents: [
            {
              event: "recap.approved",
              label: "Recap approved",
              description: "Fires when a recap is approved.",
            },
          ],
          endpoints: [],
        },
      });
      return;
    }

    if (
      op === "RepairAccountMapPinsMutation" ||
      queryText.includes("repairAccountMapPins(")
    ) {
      repairCalls += 1;
      const repaired =
        repairCalls === 1 ? (options.initialRepairCount ?? 2) : 0;
      await fulfill({
        repairAccountMapPins: {
          repaired,
          notFound: 0,
          remaining: 0,
          lookupAvailable: true,
        },
      });
      return;
    }

    if (
      op === "AccountMapQuery" ||
      queryText.includes("accountMapPins(")
    ) {
      accountMapCalls += 1;
      const pins = [
        {
          id: "RXZlbnQ6NDI=",
          name: "Total Wine Event Store",
          address: "100 Main St, Austin, TX 78701",
          lat: 30.26,
          lng: -97.74,
          statusSlug: "done",
          date: "2026-11-15",
          retailerName: "Total Wine Event Store",
          locationName: "Austin",
          stateCode: "TX",
          coverageClass: "sampled",
          visitCount: 1,
          planned: false,
          storeKey: "e42",
          locationSource: "event",
          lastVisitDate: "2026-11-15",
        },
      ];
      await fulfill({
        accountMapPinTotal: pins.length,
        accountMapPins: pins,
        accountMapCoverage: {
          rosterTotal: pins.length,
          sampled: 1,
          repeat: 0,
          neverVisited: 0,
          planned: 0,
        },
      });
      return;
    }

    if (
      op === "StoreProfileQuery" ||
      queryText.includes("storeProfile(")
    ) {
      const storeKey = String(vars.storeKey ?? "");
      storeProfileKeys.push(storeKey);
      await fulfill({
        storeProfile: {
          storeKey: storeKey || "e42",
          name: "Total Wine Event Store",
          address: "100 Main St, Austin, TX 78701",
          city: "Austin",
          state: "TX",
          summary: "Strong evening sampling velocity from recap-derived event store.",
          summarySource: "ai",
          visitTotal: 1,
          logisticsNotes: "",
          logisticsNotesUpdatedAt: null,
          totals: {
            visits: 1,
            upcoming: 0,
            approvedRecaps: 1,
            consumers: 120,
            unitsSold: 24,
            conversion: 20,
            averageConsumers: 120,
            averageUnitsSold: 24,
            firstVisit: "2026-11-15",
            lastVisit: "2026-11-15",
          },
          visits: [
            {
              eventId: "RXZlbnQ6NDI=",
              eventUuid: "event-uuid-42",
              requestUuid: null,
              title: "Total Wine Event Store Sampling",
              date: "2026-11-15",
              activationType: "Retail Sampling",
              status: "done",
              recapUuid: "11111111-2222-4333-8444-555555555142",
              recapKind: "custom",
              consumers: 120,
              unitsSold: 24,
              conversion: 20,
            },
          ],
          products: [
            {
              label: "Citrus Spark 12oz",
              samples: 120,
              sold: 24,
            },
          ],
          comments: [],
          photos: [],
          staff: null,
        },
      });
      return;
    }

    await route.fallback();
  };

  await page.route("**/graphql", handleM3dGraphql);
  await page.route("**/undefined", handleM3dGraphql);

  return {
    getAccountMapCalls: () => accountMapCalls,
    getRepairCalls: () => repairCalls,
    getStoreProfileKeys: () => storeProfileKeys,
  };
}

function attachCrashGuards(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (
        !/net::ERR_|Failed to load resource|googleapis\.com|gstatic\.com|ResizeObserver/i.test(
          text,
        )
      ) {
        consoleErrors.push(text);
      }
    }
  });
  return { pageErrors, consoleErrors };
}

test.describe("M3d Escape LIFO, Recap Event Dates & Event-Derived Account Map Stores", () => {
  test("R14 /recaps/list menus, filter inputs, nested BaNameFilter LIFO & R15 RecapCard eventDate without truncation", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await seedSparkSession(page, {
      appearance: "light",
      authenticated: true,
      persona: "admin-multi",
    });
    await installM3dMocks(page, { persona: "admin-multi" });

    await page.goto("/recaps/list?status=approved&range=all", {
      waitUntil: "domcontentloaded",
    });

    // R14: More ▾ menu opens, switches to Cards view, and closes on Escape
    const moreBtn = page.getByRole("button", { name: /^More/ });
    await expect(moreBtn).toBeVisible({ timeout: 20_000 });
    await moreBtn.click();
    await expect(moreBtn).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("menu")).toBeVisible();
    await page.getByRole("button", { name: "Cards", exact: true }).click();

    await page.keyboard.press("Escape");
    await expect(moreBtn).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("menu")).toBeHidden();

    // R15: RecapCard renders long store name & calendar-safe "Nov 15, 2026" (never Nov 14), visible, not clipped
    const eventDateEl = page.getByTestId("recap-card-event-date").first();
    await expect(eventDateEl).toBeVisible({ timeout: 20_000 });
    await expect(eventDateEl).toContainText("Nov 15, 2026");
    await expect(eventDateEl).not.toContainText("Nov 14, 2026");

    const card = eventDateEl.locator("xpath=ancestor::*[contains(@class,'spark-card')][1]");
    await expect(card).toContainText("Bottles Beverage Superstore Mount Pleasant");
    await expect(card).toContainText("SC");

    const layoutCheck = await eventDateEl.evaluate((el) => {
      const dateRect = el.getBoundingClientRect();
      const cardEl = el.closest(".spark-card") ?? el.parentElement?.parentElement;
      const cardRect = cardEl?.getBoundingClientRect();
      return {
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
        insideCard:
          Boolean(cardRect) &&
          dateRect.left >= cardRect!.left - 1 &&
          dateRect.right <= cardRect!.right + 1 &&
          dateRect.bottom <= cardRect!.bottom + 1,
      };
    });
    expect(layoutCheck.scrollWidth).toBeLessThanOrEqual(layoutCheck.clientWidth + 1);
    expect(layoutCheck.insideCard).toBe(true);

    // Reopen More ▾ -> Export / Import… closes on outside click and Escape
    await moreBtn.click();
    await page.getByRole("button", { name: "Export / Import…" }).click();
    await expect(page.getByText("EXPORT / IMPORT")).toBeVisible();
    await page.locator("h1").first().click();
    await expect(page.getByText("EXPORT / IMPORT")).toBeHidden();

    await moreBtn.click();
    await page.getByRole("button", { name: "Export / Import…" }).click();
    await expect(page.getByText("EXPORT / IMPORT")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("EXPORT / IMPORT")).toBeHidden();

    // R14: Filters ▾ closes on Escape even when focus is inside a <select>
    const filtersBtn = page.getByRole("button", { name: /^Filters/ });
    await filtersBtn.click();
    await expect(filtersBtn).toHaveAttribute("aria-expanded", "true");

    const retailerSelect = page
      .locator("select")
      .filter({ hasText: "All retailers" })
      .first();
    await retailerSelect.focus();
    await page.keyboard.press("Escape");
    await expect(filtersBtn).toHaveAttribute("aria-expanded", "false");

    // R14: Nested BaNameFilter -> Filters ▾ LIFO Escape
    await filtersBtn.click();
    await expect(filtersBtn).toHaveAttribute("aria-expanded", "true");

    const baInput = page.getByRole("textbox", {
      name: "Search brand ambassador by name",
    });
    await baInput.click();
    await baInput.fill("Kathy");
    const baOption = page.getByRole("option", { name: /Kathy Shoemaker/ });
    await expect(baOption).toBeVisible();

    // 1st Escape closes BaNameFilter suggestions (MENU = 20), Filters stays open (FILTER = 10)
    await page.keyboard.press("Escape");
    await expect(baOption).toBeHidden();
    await expect(filtersBtn).toHaveAttribute("aria-expanded", "true");

    // 2nd Escape closes Filters even with focus inside the input
    await page.keyboard.press("Escape");
    await expect(filtersBtn).toHaveAttribute("aria-expanded", "false");

    expect(guards.pageErrors).toEqual([]);
    expect(guards.consoleErrors).toEqual([]);
  });

  test("R14 nested FormAutocomplete (POPOVER 35) vs Filters (FILTER 10) & :popover-open FormDatePicker", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await seedSparkSession(page, {
      appearance: "light",
      authenticated: true,
      persona: "admin-multi",
    });
    await installM3dMocks(page, { persona: "admin-multi" });

    // 1. /retail-dashboard FiltersPanel + Quarter FormAutocomplete LIFO
    await page.goto("/retail-dashboard", { waitUntil: "domcontentloaded" });
    const filtersHeading = page.getByRole("heading", { name: "Filters" });
    await expect(filtersHeading).toBeVisible({ timeout: 20_000 });
    await filtersHeading.click();

    const quarterInput = page.getByPlaceholder("Select Quarter");
    await expect(quarterInput).toBeVisible();
    await quarterInput.click();
    const q1Option = page.getByText(/Q1 \d{4} · Jan–Mar/);
    await expect(q1Option).toBeVisible();

    // 1st Escape closes FormAutocomplete (POPOVER = 35), FiltersPanel remains open
    await page.keyboard.press("Escape");
    await expect(q1Option).toBeHidden();
    await expect(quarterInput).toBeVisible();

    // 2nd Escape collapses FiltersPanel (FILTER = 10)
    await page.keyboard.press("Escape");
    await expect
      .poll(
        () =>
          quarterInput.evaluate(
            (el) =>
              (el.closest('[style*="max-height"]') as HTMLElement | null)?.style
                .maxHeight ?? "",
          ),
        { timeout: 10_000 },
      )
      .toBe("0px");

    // 2. /requests/edited RequestsList Filters + :popover-open FormDatePicker + FormAutocomplete
    await page.goto("/requests/edited", { waitUntil: "domcontentloaded" });
    const reqFiltersHeading = page.getByRole("heading", { name: "Filters" });
    await expect(reqFiltersHeading).toBeVisible({ timeout: 20_000 });
    await reqFiltersHeading.click();

    // Native :popover-open FormDatePicker yields cleanly on Escape without closing Filters
    const dateBtn = page.locator("button[popovertarget]").first();
    await expect(dateBtn).toBeVisible();
    await dateBtn.click();
    const openNativePopover = page.locator('[popover="auto"]:popover-open');
    await expect(openNativePopover).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(openNativePopover).toBeHidden();
    await expect(dateBtn).toBeVisible();

    // FormAutocomplete inside RequestsList Filters closes before Filters card
    const stateInput = page.getByPlaceholder("Search state...").first();
    await stateInput.click();
    const texasOpt = page.getByText("Texas (TX)").first();
    await expect(texasOpt).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(texasOpt).toBeHidden();
    await expect(stateInput).toBeVisible();

    await page.keyboard.press("Escape");
    await expect
      .poll(
        () =>
          dateBtn.evaluate(
            (el) =>
              (el.closest('[style*="max-height"]') as HTMLElement | null)?.style
                .maxHeight ?? "",
          ),
        { timeout: 10_000 },
      )
      .toBe("0px");

    expect(guards.pageErrors).toEqual([]);
    expect(guards.consoleErrors).toEqual([]);
  });

  test("R14 Radix Popover focus restore, <details open> & .dropdown:focus-within fallback, and LegalClickwrap non-bypass", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await page.setViewportSize({ width: 1280, height: 860 });

    // 1. Radix Popover focus restoration on /client-dashboard (TerritoryControl)
    await seedSparkSession(page, {
      appearance: "light",
      authenticated: true,
      persona: "client-single",
    });
    await installM3dMocks(page, { persona: "client-single" });

    await page.goto("/client-dashboard", { waitUntil: "domcontentloaded" });
    const territoryTrigger = page.getByTestId("territory-pin-trigger");
    await expect(territoryTrigger).toBeVisible({ timeout: 20_000 });
    await territoryTrigger.focus();
    await territoryTrigger.click();
    await expect(page.getByText("Save territory").first()).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByText("Save territory")).toBeHidden();
    await expect(territoryTrigger).toBeFocused();

    // 2. Native <details open> + .dropdown:focus-within fallback on /ai-connector
    await seedSparkSession(page, {
      appearance: "light",
      authenticated: true,
      persona: "admin-multi",
    });
    await page.goto("/ai-connector", { waitUntil: "domcontentloaded" });
    const summary = page.locator("details > summary").first();
    await expect(summary).toBeVisible({ timeout: 20_000 });
    await summary.click();
    const details = page.locator("details[open]").first();
    await expect(details).toBeVisible();
    await summary.focus();

    await page.keyboard.press("Escape");
    await expect(page.locator("details[open]")).toHaveCount(0);
    const summaryFocused = await summary.evaluate(
      (el) => document.activeElement === el,
    );
    expect(summaryFocused).toBe(true);

    // Test DaisyUI .dropdown:focus-within blur fallback in live App
    await page.evaluate(() => {
      const wrap = document.createElement("div");
      wrap.className = "dropdown";
      wrap.id = "e2e-fallback-dropdown";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "e2e-fallback-dropdown-btn";
      btn.textContent = "Dropdown Trigger";
      wrap.appendChild(btn);
      document.body.appendChild(wrap);
      btn.focus();
    });
    expect(
      await page.evaluate(
        () => document.activeElement?.id === "e2e-fallback-dropdown-btn",
      ),
    ).toBe(true);
    await page.keyboard.press("Escape");
    expect(
      await page.evaluate(
        () => document.activeElement?.id !== "e2e-fallback-dropdown-btn",
      ),
    ).toBe(true);

    // 3. LegalClickwrap non-bypass on Escape
    await seedSparkSession(page, {
      appearance: "light",
      authenticated: true,
      persona: "admin-multi",
    });
    await installM3dMocks(page, {
      persona: "admin-multi",
      legalNeedsAcceptance: true,
    });
    await page.goto("/recaps/list?status=approved&range=all", {
      waitUntil: "domcontentloaded",
    });
    const legalGate = page.locator(".legal-gate[role='dialog']");
    await expect(legalGate).toBeVisible({ timeout: 20_000 });
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(legalGate).toBeVisible();

    expect(guards.pageErrors).toEqual([]);
    expect(guards.consoleErrors).toEqual([]);
  });

  test("R16-FE 'e<pk>' Account Map pin opens vaul StoreSheet (Esc closes) & /stores/e<pk>, plus repairAccountMapPins refetch", async ({
    page,
  }) => {
    const guards = attachCrashGuards(page);
    await page.setViewportSize({ width: 1280, height: 860 });
    await seedSparkSession(page, {
      appearance: "light",
      authenticated: true,
      persona: "admin-multi",
    });
    const mocks = await installM3dMocks(page, {
      persona: "admin-multi",
      initialRepairCount: 2,
    });

    await page.goto("/account-map", { waitUntil: "domcontentloaded" });
    await expect(
      page.locator("li p", { hasText: "Total Wine Event Store" }).first(),
    ).toBeVisible({ timeout: 20_000 });

    // Repair mutation returned repaired: 2 -> triggers AccountMapQuery refetch
    await expect
      .poll(() => mocks.getRepairCalls(), { timeout: 10_000 })
      .toBeGreaterThanOrEqual(1);
    await expect
      .poll(() => mocks.getAccountMapCalls(), { timeout: 10_000 })
      .toBeGreaterThanOrEqual(2);

    // Open StoreSheet (vaul SparkSheet) from "e42" store row
    const storeProfileBtn = page
      .getByRole("button", { name: "Store profile" })
      .first();
    await storeProfileBtn.click();

    const sheetDialog = page.getByRole("dialog");
    await expect(sheetDialog).toBeVisible();
    await expect(sheetDialog).toContainText("Total Wine Event Store");
    await expect(sheetDialog).toContainText(
      "Strong evening sampling velocity from recap-derived event store.",
    );
    expect(mocks.getStoreProfileKeys()).toContain("e42");

    // vaul SparkSheet closes on Escape
    await page.keyboard.press("Escape");
    await expect(sheetDialog).toBeHidden();

    // Reopen StoreSheet and follow "Open full page ↗" to /stores/e42
    await storeProfileBtn.click();
    await expect(sheetDialog).toBeVisible();
    await page.getByRole("link", { name: /Open full page/ }).click();

    await expect(page).toHaveURL(/\/store\/e42$/);
    await expect(
      page.getByRole("heading", { name: "Total Wine Event Store" }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByText(
        "Strong evening sampling velocity from recap-derived event store.",
      ),
    ).toBeVisible();

    expect(guards.pageErrors).toEqual([]);
    expect(guards.consoleErrors).toEqual([]);
  });
});
