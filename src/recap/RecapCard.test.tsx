import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { RecapCard, type Recap } from "./SparkRecapsList";

function makeRecap(overrides: Partial<Recap> = {}): Recap {
  return {
    kind: "custom",
    id: "Q3VzdG9tUmVjYXA6MQ==",
    uuid: "11111111-2222-3333-4444-555555555555",
    name: "Bottles Beverage Superstore Mount Pleasant Sampling",
    date: "2026-11-15",
    eventDate: "2026-11-15",
    retailerName: "Bottles Beverage Superstore Mount Pleasant",
    stateCode: "SC",
    approved: true,
    approvalMeta: "Approved by Nena · 11/15/2026 03:22 PM",
    heroImage: null,
    fileCount: 4,
    engagements: 120,
    consumersSampled: 100,
    productsSold: 24,
    isDryDemo: false,
    peopleEngaged: null,
    cansSold: null,
    packsSold: null,
    accountSpendAmount: null,
    baName: "Kathy Shoemaker",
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

describe("RecapCard event date & non-truncation (R15)", () => {
  it("renders calendar-safe Event Date in a non-truncatable slot distinct from approvalMeta on long store names", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RecapCard
          recap={makeRecap()}
          href="/recap/view-custom/11111111-2222-3333-4444-555555555555"
          onOpenRequest={null}
          onShare={() => {}}
          selected={false}
          onToggleSelect={() => {}}
          selectMode={false}
          showSla={false}
        />
      </MemoryRouter>,
    );

    expect(html).toContain('data-testid="recap-card-event-date"');
    expect(html).toContain("shrink-0 whitespace-nowrap");
    expect(html).toContain("Event");
    expect(html).toContain("Nov 15, 2026");
    expect(html).not.toContain("Nov 14, 2026");
    expect(html).toContain("Approved by Nena · 11/15/2026 03:22 PM");

    // Date must not be duplicated in the BA/retailer subtitle line
    expect(html.match(/Nov 15, 2026/g)).toHaveLength(1);

    // State code sits in its own shrink-0 whitespace-nowrap span outside the truncated retailer span
    expect(html).toContain("Bottles Beverage Superstore Mount Pleasant");
    expect(html).toContain(
      '<span class="shrink-0 whitespace-nowrap"> · SC</span>',
    );
  });

  it("falls back to Filed label when eventDate is null", () => {
    const fallbackIso = "2026-11-15T18:00:00Z";
    const expectedDate = new Date(fallbackIso).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RecapCard
          recap={makeRecap({
            eventDate: null,
            date: fallbackIso,
            approvalMeta: null,
            approved: false,
          })}
          href="/recap/view-custom/11111111-2222-3333-4444-555555555555"
          onOpenRequest={null}
          onShare={() => {}}
          selected={false}
          onToggleSelect={() => {}}
          selectMode={false}
          showSla={false}
        />
      </MemoryRouter>,
    );

    expect(html).toContain("Filed");
    expect(html).toContain(expectedDate);
  });
});
