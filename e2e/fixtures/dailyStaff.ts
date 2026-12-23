import type { Page } from "@playwright/test";
import {
  installMockGraphql,
  seedSparkSession,
  TENANT_A,
  TENANT_B,
  type MockPersona,
} from "./mockGraphql";

/** Made-up brands, stores and people for a staff member's daily pages. */
export { TENANT_A, TENANT_B };

type Vars = Record<string, unknown>;
type Answer = (vars: Vars) => unknown | Promise<unknown>;
export type Answers = Record<string, Answer>;
export interface Call {
  op: string;
  vars: Vars;
}

/** The day `n` days ago, as the server sends it. */
export const daysAgo = (n: number) =>
  new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

/**
 * Open a page with answers for the named requests. Anything not named falls
 * through to the shared mock. Returns the requests made, newest last.
 */
export async function openDaily(
  page: Page,
  url: string,
  answers: Answers,
  opts: { persona?: MockPersona; delayMs?: number } = {},
) {
  const persona = opts.persona ?? "admin-multi";
  const calls: Call[] = [];
  const texts = new Map<string, string>();
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSparkSession(page, { appearance: "light", authenticated: true, persona });
  await installMockGraphql(page, { persona });
  await page.addInitScript(() => {
    const w = window as unknown as { __addressChanges: number };
    w.__addressChanges = 0;
    const replace = history.replaceState.bind(history);
    history.replaceState = (...args: Parameters<History["replaceState"]>) => {
      w.__addressChanges += 1;
      return replace(...args);
    };
  });
  await page.route(/graphql/, async (route) => {
    const body = (route.request().postDataJSON() ?? {}) as {
      query?: string;
      operationName?: string;
      variables?: Vars;
      extensions?: { persistedQuery?: { sha256Hash?: string } };
    };
    const hash = body.extensions?.persistedQuery?.sha256Hash ?? "";
    if (body.query && hash) texts.set(hash, body.query);
    const text = body.query ?? texts.get(hash) ?? "";
    const op =
      body.operationName ?? /(?:query|mutation)\s+(\w+)/.exec(text)?.[1] ?? "";
    const answer = answers[op];
    if (!answer) return route.fallback();
    const vars = body.variables ?? {};
    calls.push({ op, vars });
    if (opts.delayMs) await new Promise((done) => setTimeout(done, opts.delayMs));
    const data = await answer(vars);
    if (data === undefined) return route.fallback();
    return route.fulfill({ json: { data } });
  });
  await page.goto(url, { waitUntil: "domcontentloaded" });
  return calls;
}

export const addressChanges = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __addressChanges: number }).__addressChanges,
  );

/** Which brand a request is for: named in it, or in the header the page sends. */
export function brandOf(page: Page) {
  let header: string | null = null;
  page.on("request", (request) => {
    if (/graphql/.test(request.url())) {
      header = request.headers()["x-spark-tenant"] ?? header;
    }
  });
  return (vars: Vars = {}): "A" | "B" => {
    const text = JSON.stringify(vars);
    if (text.includes(TENANT_B.id) || text.includes(TENANT_B.uuid)) return "B";
    if (text.includes(TENANT_A.id) || text.includes(TENANT_A.uuid)) return "A";
    return header === TENANT_B.uuid ? "B" : "A";
  };
}

export async function switchToSecondBrand(page: Page) {
  await page.getByRole("button", { name: new RegExp(TENANT_A.name) }).first().click();
  await page.locator("aside, nav").getByText("summit-cold-brew").first().click();
}

export interface RecapRow {
  brand: "A" | "B";
  kind: "custom" | "legacy";
  store: string;
  label: "clean" | "needs_eyes";
  ago: number;
  approved: boolean;
  id: string;
  uuid: string;
}

export function recapRow(
  n: number,
  store: string,
  more: Partial<RecapRow> = {},
): RecapRow {
  const brand = more.brand ?? "A";
  return {
    brand,
    kind: "custom",
    store,
    label: "clean",
    ago: 2,
    approved: false,
    id: btoa(`${more.kind === "legacy" ? "Recap" : "CustomRecap"}:${brand}${100 + n}`),
    uuid: `${brand === "A" ? "a" : "b"}1111111-2222-4333-8444-${String(n).padStart(12, "0")}`,
    ...more,
  };
}

const recapNode = (r: RecapRow) => ({
  id: r.id,
  uuid: r.uuid,
  name: `${r.store} Sampling`,
  createdAt: `${daysAgo(r.ago)}T18:00:00Z`,
  totalEngagements: 120,
  approved: r.approved,
  approvedAt: r.approved ? new Date().toISOString() : null,
  approvedBy: null,
  isThirdParty: false,
  excludeFromAggregates: false,
  sourceLabel: null,
  coActivation: null,
  storeMappingStatus: "mapped",
  shareToken: `share-${r.uuid}`,
  sharedAt: null,
  archivedAt: null,
  eventId: `ev-${r.uuid}`,
  eventDate: daysAgo(r.ago),
  eventAddress: "1 Test St, Austin, TX 78701",
  eventRetailer: r.store,
  eventState: "TX",
  ambassador: null,
  customRecapTemplate: { id: "VGVtcGxhdGU6MQ==", name: "Standard Retail Sampling" },
  recapType: "retail",
  soldUnits: 24,
  productsSold: 24,
  consumersSampled: 100,
  isDryDemo: false,
  peopleEngaged: 120,
  heroImageUrl: null,
  customRecapFilesCount: 0,
  customRecapPhotosCount: 0,
  accountSpend: 0,
  baDisplayName: "Test Person",
});

/** The recap list's requests, answered from `rows` as they are at that moment. */
export function recapAnswers(
  rows: RecapRow[],
  brand: (vars: Vars) => "A" | "B",
): Answers {
  const page = (kind: RecapRow["kind"], vars: Vars) => {
    const f = (vars.filters ?? {}) as {
      approved?: boolean | null;
      retailerName?: string | null;
      startDate?: string | null;
    };
    const q = String(vars.q ?? "").toLowerCase();
    const found = rows.filter(
      (r) =>
        r.kind === kind &&
        r.brand === brand(vars) &&
        (f.approved == null || r.approved === f.approved) &&
        (!f.retailerName || r.store === f.retailerName) &&
        (!f.startDate || daysAgo(r.ago) >= f.startDate) &&
        (!q || r.store.toLowerCase().includes(q)),
    );
    const from = found.findIndex((r) => r.uuid === vars.after) + 1;
    const shown = found.slice(from, from + Number(vars.first ?? found.length));
    return {
      totalCount: found.length,
      pageInfo: {
        hasNextPage: from + shown.length < found.length,
        hasPreviousPage: false,
        startCursor: null,
        endCursor: shown.at(-1)?.uuid ?? null,
      },
      edges: shown.map((r) => ({ cursor: r.uuid, node: recapNode(r) })),
    };
  };
  // The server reads the first 50 of a request and leaves out the rest.
  const byId = (vars: Vars) =>
    (vars.recapIds as string[])
      .slice(0, 50)
      .map((id) => [id, rows.find((r) => r.id === id)] as const);
  return {
    RecapListKindsQuery: (vars) => ({
      recapListKinds: {
        hasLegacy: rows.some((r) => r.brand === brand(vars) && r.kind === "legacy"),
        hasCustom: rows.some((r) => r.brand === brand(vars) && r.kind === "custom"),
      },
    }),
    CustomRecapsListQuery: (vars) => ({ customRecaps: page("custom", vars) }),
    RecapsListQuery: (vars) => ({ recaps: page("legacy", vars) }),
    RecapReviewFlagsQuery: (vars) => ({
      recapReviewFlags: byId(vars).map(([recapId]) => ({ recapId, flags: [] })),
    }),
    RecapReviewTriageQuery: (vars) => ({
      recapReviewTriage: byId(vars).map(([recapId, r]) => ({
        recapId,
        label: r?.label ?? "clean",
        why: null,
        whySource: "rules",
        reasons: [],
        merchandisingSignals: [],
      })),
    }),
    SidebarCountsQuery: (vars) => ({
      sidebarRequestCounts: {
        tracker: 14,
        approvals: 0,
        approvalsSlaBreach: 0,
        upcoming: 0,
        done30d: 0,
        recapsDue: brand(vars) === "B" ? 1 : 2,
      },
      sidebarAlertCandidates: [],
      pendingWalkupCount: 0,
      recapsNeedsReview: {
        total: rows.filter((r) => r.brand === brand(vars) && !r.approved).length,
      },
    }),
    BulkApproveRecapsMutation: (vars) => {
      const input = vars.input as {
        recapIds?: string[];
        customRecapIds?: string[];
        onlyClean?: boolean;
      };
      let updatedCount = 0;
      let skippedCount = 0;
      for (const id of [...(input.recapIds ?? []), ...(input.customRecapIds ?? [])]) {
        const row = rows.find((r) => r.id === id);
        if (!row) continue;
        if (input.onlyClean && (row.approved || row.label !== "clean")) {
          skippedCount += 1;
          continue;
        }
        row.approved = true;
        updatedCount += 1;
      }
      return {
        bulkApproveRecaps: {
          success: true,
          message: `Updated ${updatedCount} recap(s).`,
          updatedCount,
          skippedCount,
        },
      };
    },
  };
}
