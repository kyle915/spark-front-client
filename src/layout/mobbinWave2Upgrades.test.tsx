import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { RecapCard, type Recap } from "@/recap/SparkRecapsList";
import { TrackerRowOverflowMenu } from "@/requests/MasterTracker";

const readSrc = (rel: string) =>
  readFileSync(resolve(__dirname, "..", rel), "utf8");

describe("Mobbin Wave 2 upgrades", () => {
  it("1. Client My requests toolbar groups actions & quick-peek drawer uses sticky header/footer and flat property list", () => {
    const sheetSrc = readSrc("shared/SparkSheet.tsx");
    expect(sheetSrc).toContain("footer?: ReactNode");
    expect(sheetSrc).toContain("spark-sheet-footer");

    const peekSrc = readSrc("requests/RequestQuickPeekSheet.tsx");
    expect(peekSrc).toContain('aria-label="Open full view"');
    expect(peekSrc).toContain('aria-label="More request actions"');
    expect(peekSrc).toContain("footer={stickyFooter}");
    expect(peekSrc).toContain("<dl");
    expect(peekSrc).toContain("When");
    expect(peekSrc).toContain("Store");
    expect(peekSrc).toContain("Owner");
    expect(peekSrc).toContain("Contact");
    expect(peekSrc).toContain("Staffing");
    expect(peekSrc).toContain("Recaps");
    expect(peekSrc).toContain("Linked recap");

    const trackerSrc = readSrc("requests/MasterTracker.tsx");
    expect(trackerSrc).toContain("Actions{sheetMenuOpen");
    expect(trackerSrc).toContain("Approve all pending");
    expect(trackerSrc).toContain("Cancel event");
    expect(trackerSrc).toContain("Linked sheet");
    expect(trackerSrc).toContain("Export CSV");
    expect(trackerSrc).toContain("aria-label={`Approve ${r.venue}`}");
    expect(trackerSrc).toContain("aria-label={`Decline ${r.venue}`}");
    expect(trackerSrc).toContain("declineRequest");
    expect(trackerSrc).not.toContain("Sheet & export{sheetMenuOpen");

    const viewsSrc = readSrc("requests/TrackerSavedViews.tsx");
    expect(viewsSrc).toContain('placeholder="Search saved views…"');
    expect(viewsSrc).toContain("views.length > 3");

    const menuHtml = renderToStaticMarkup(
      <TrackerRowOverflowMenu
        row={{
          uuid: "req-1",
          id: "UmVxdWVzdDoxMjM0",
          venue: "Total Wine Austin",
          address: "100 Main St, Austin, TX 78701",
          eventId: null,
          statusSlug: "pending",
        }}
        reqCode="REQ-1234"
        anchorRect={{ top: 100, bottom: 128, left: 600, right: 628, width: 28, height: 28 }}
        anchorEl={null}
        isClient
        isExpanded={false}
        onClose={() => {}}
        onQuickEdit={() => {}}
        onPeek={() => {}}
        onOpen={() => {}}
        onApprove={() => {}}
        onDecline={() => {}}
        onToggleNotes={() => {}}
        onReport={() => {}}
      />,
    );
    expect(menuHtml).toContain("Approve request");
    expect(menuHtml).toContain("Decline request");
  });

  it("2. Recaps feed collapses toolbar to one row, replaces bento with inline summary, and puts checkbox + overflow menu on each card", () => {
    const recapsSrc = readSrc("recap/SparkRecapsList.tsx");
    expect(recapsSrc).toContain('aria-label="Filter by activation type"');
    expect(recapsSrc).toContain('aria-label="Date window"');
    expect(recapsSrc).toContain("+ More");
    expect(recapsSrc).toContain('aria-label="Sort recaps"');
    expect(recapsSrc).toContain('aria-label="Recap view layout"');
    expect(recapsSrc).toContain('aria-label="Recap totals in view"');
    expect(recapsSrc).not.toContain("<SparkBentoTile");
    expect(recapsSrc).not.toContain("<RecapTypeChips");
    expect(recapsSrc).toContain("spark-floating-bulk-pill");

    const sampleRecap: Recap = {
      id: "recap-1",
      uuid: "abcd-1234",
      kind: "legacy",
      name: "Total Wine Tasting",
      retailerName: "Total Wine",
      stateCode: "TX",
      baName: "Alex Rivera",
      isExternalBa: false,
      ambassadorId: null,
      date: "2026-11-15T18:00:00Z",
      eventDate: "2026-11-15",
      approved: true,
      approvalMeta: "Approved by Kyle · 11/15/2026 04:00 PM",
      sharedAt: null,
      archivedAt: null,
      engagements: 94,
      consumersSampled: 94,
      productsSold: 38,
      isDryDemo: false,
      peopleEngaged: null,
      cansSold: null,
      packsSold: null,
      accountSpendAmount: null,
      fileCount: 6,
      heroImage: null,
      shareToken: "tok-1",
      requestUuid: "req-uuid-1",
      requestShortId: "REQ-9A2B",
      requestType: "Retail Sampling",
      recapType: "retail",
      isThirdParty: false,
      excludeFromAggregates: false,
      sourceLabel: "",
      storeMappingStatus: "",
    };

    const cardHtml = renderToStaticMarkup(
      <MemoryRouter>
        <RecapCard
          recap={sampleRecap}
          href="/recap/view/abcd-1234"
          selected={false}
          selectMode={false}
          showSla={false}
          onToggleSelect={() => {}}
          onShare={() => {}}
          onOpenRequest={() => {}}
          onPushToPlan={() => {}}
        />
      </MemoryRouter>,
    );
    expect(cardHtml).toContain('type="checkbox"');
    expect(cardHtml).toContain('aria-label="Select Total Wine Tasting"');
    expect(cardHtml).toContain('aria-label="More actions for Total Wine Tasting"');
    expect(cardHtml).toContain("left-10");
  });

  it("3. Account map moves Upload CSV to header, floats unpitched pill without #6366f1, locks active rows, and uses floating bulk pill", () => {
    const mapSrc = readSrc("components/pages/map/SparkAccountMap.tsx");
    expect(mapSrc).toContain("{stores.length > 0 ? <AccountUploader list={list} quiet /> : null}");
    expect(mapSrc).toContain("absolute top-14 left-3 right-3 sm:top-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-10");
    expect(mapSrc).toContain("Discover unpitched doors");
    expect(mapSrc).not.toContain("#6366f1");
    expect(mapSrc).toContain('inset 0 0 0 1.5px var(--spark-text)');
    expect(mapSrc).toContain("Store details");
    expect(mapSrc).toContain("spark-floating-bulk-pill");
    expect(mapSrc).toContain("Launch Wave Schedule →");
  });

  it("4. Create Request and external brand forms label SKU tiles, filter >8 SKUs, use 36px repeat pills, and show mobile booking summary", () => {
    const createSrc = readSrc("requests/SparkRequestCreate.tsx");
    expect(createSrc).not.toContain("maxHeight: 280");
    expect(createSrc).toContain("products.length > 8");
    expect(createSrc).toContain('aria-label="Filter products"');
    expect(createSrc).toContain("line-clamp-2");
    expect(createSrc).toContain("minHeight: 36");
    expect(createSrc).toContain("+ Another visit at this venue");
    expect(createSrc).toContain("+ Repeat weekly ×3");
    expect(createSrc).toContain('aria-label="Booking summary and submit"');

    const expressSrc = readSrc("public/form/SparkPublicExpressForm.tsx");
    expect(expressSrc).toContain("products.length > 8");
    expect(expressSrc).toContain("line-clamp-2");
    expect(expressSrc).toContain("minHeight: 36");
    expect(expressSrc).toContain('aria-label="Booking summary and submit"');

    const selectorSrc = readSrc("public/form/components/ProductSelector.tsx");
    expect(selectorSrc).toContain("products.length > 8");
    expect(selectorSrc).toContain("line-clamp-2");

    const formSrc = readSrc("public/form/components/Form.tsx");
    expect(formSrc).toContain('aria-label="Mobile booking summary"');
  });
});
