import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import InboxDetailPane, {
  type InboxActionItem,
  type InboxDetailEnrichment,
} from "./InboxDetailPane";

const ROOT = resolve(__dirname, "../../../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

const SAMPLE_PENDING_ITEM: InboxActionItem = {
  id: "UmVxdWVzdDoxMDQy",
  uuid: "req-uuid-1042",
  reqId: "REQ-1042",
  venue: "Whole Foods Market #102",
  requestName: "Weekend Sampling Demo",
  market: "Austin",
  stateCode: "TX",
  address: "525 N Lamar Blvd, Austin, TX 78703",
  dateLabel: "Dec 19, 2026",
  timeLabel: "12p–4p",
  requestType: "Retail Sampling",
  schedulingStatus: "Open",
  products: ["Classic Lime", "Mango Passionfruit"],
  statusSlug: "pending",
  statusLabel: "Pending",
  requester: "Brew Dr. Kombucha",
  eventId: "RXZlbnQ6ODg=",
  eventUuid: "ev-uuid-88",
  assignedBaCount: 1,
  confirmedBaCount: 1,
  openShiftsOpen: 0,
  recapsFiledCount: 0,
  createdAt: "2026-12-05T14:00:00Z",
  updatedAt: "2026-12-05T14:00:00Z",
  whenIso: "2026-12-05T14:00:00Z",
  kind: "sla",
  alertReadKey: "req:UmVxdWVzdDoxMDQy:2026-12-05T14:00:00.000Z",
  unread: true,
};

const SAMPLE_ENRICHMENT: InboxDetailEnrichment = {
  notes: "Endcap near refrigerated beverage aisle. Bring extra ice.",
  declineReason: null,
  onsitePoc: "Jordan Alvarez",
  storeManagerPhone: "512-555-0194",
  casesToBeShipped: "4 cases",
  baCount: 1,
  requestorEmail: "ops@brewdr.example",
  roster: [
    {
      uuid: "ba-1",
      rawName: "Taylor Morgan",
      initials: "TM",
      headshotUrl: null,
      rating: 4.9,
      state: "confirmed",
    },
  ],
  timeline: [
    {
      uuid: "log-1",
      kind: "created",
      summary: "Request submitted via client portal",
      actorName: "Sam Rivera",
      createdAt: "2026-12-05T14:00:00Z",
    },
  ],
};

function renderPane(node: React.ReactElement): string {
  return renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
}

describe("InboxDetailPane & Desktop Split-Pane Triage Workbench", () => {
  it("renders a quiet empty state when no inbox item is active", () => {
    const html = renderPane(
      <InboxDetailPane item={null} index={0} total={0} skipNetworkFetch />,
    );
    expect(html).toContain("Select an item to triage");
    expect(html).toContain("spark-card");
  });

  it("renders structured request details and 1-click inline triage actions for approvable items", () => {
    const html = renderPane(
      <InboxDetailPane
        item={SAMPLE_PENDING_ITEM}
        index={0}
        total={5}
        initialEnrichment={SAMPLE_ENRICHMENT}
        skipNetworkFetch
        onApprove={vi.fn()}
        onDeclineOpenChange={vi.fn()}
        onDeclineReasonChange={vi.fn()}
        onConfirmDecline={vi.fn()}
        onDismiss={vi.fn()}
        onMarkRead={vi.fn()}
        onOpenStore={vi.fn()}
        onStep={vi.fn()}
      />,
    );

    // Header, venue, metadata & live enrichment
    expect(html).toContain("Whole Foods Market #102");
    expect(html).toContain("Waiting 3d+ · Needs decision");
    expect(html).toContain("REQ-1042");
    expect(html).toContain("Unread");
    expect(html).toContain("Dec 19, 2026");
    expect(html).toContain("12p–4p");
    expect(html).toContain("Austin, TX");
    expect(html).toContain("525 N Lamar Blvd, Austin, TX 78703");
    expect(html).toContain("Retail Sampling");
    expect(html).toContain("Brew Dr. Kombucha");
    expect(html).toContain("Jordan Alvarez");
    expect(html).toContain("Classic Lime");
    expect(html).toContain("Mango Passionfruit");
    expect(html).toContain("4 cases");
    expect(html).toContain("Endcap near refrigerated beverage aisle");
    expect(html).toContain("Taylor Morgan");
    expect(html).toContain("4.9 rating");
    expect(html).toContain("Request submitted via client portal");

    // 1-click inline triage actions
    expect(html).toContain("Approve");
    expect(html).toContain("Decline");
    expect(html).toContain("Dismiss");
    expect(html).toContain("Mark read");
    expect(html).toContain("Open store");
    expect(html).toContain("Open full request");
    expect(html).toContain('href="/request/view/req-uuid-1042"');
    expect(html).toContain("1 of 5");
  });

  it("renders the inline expandable decline reason box without a modal backdrop", () => {
    const html = renderPane(
      <InboxDetailPane
        item={SAMPLE_PENDING_ITEM}
        index={0}
        total={2}
        declineOpen
        declineReason="Store scheduling conflict"
        initialEnrichment={SAMPLE_ENRICHMENT}
        skipNetworkFetch
        onApprove={vi.fn()}
        onDeclineOpenChange={vi.fn()}
        onDeclineReasonChange={vi.fn()}
        onConfirmDecline={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );

    expect(html).toContain("Decline reason (optional");
    expect(html).toContain("Store scheduling conflict");
    expect(html).toContain("Confirm decline");
    expect(html).toContain("var(--spark-badge-alert-bg)");
  });

  it("masks ambassador last names and internal ratings for brand clients", () => {
    const html = renderPane(
      <InboxDetailPane
        item={SAMPLE_PENDING_ITEM}
        index={0}
        total={1}
        isClient
        initialEnrichment={SAMPLE_ENRICHMENT}
        skipNetworkFetch
        onApprove={vi.fn()}
      />,
    );

    expect(html).toContain("Taylor M.");
    expect(html).not.toContain("Taylor Morgan");
    expect(html).not.toContain("4.9 rating");
  });

  it("shows recorded decline reason and hides Approve/Decline for declined items", () => {
    const declinedItem: InboxActionItem = {
      ...SAMPLE_PENDING_ITEM,
      uuid: "req-uuid-declined",
      statusSlug: "declined",
      statusLabel: "Declined",
      kind: "declined",
      unread: false,
    };
    const html = renderPane(
      <InboxDetailPane
        item={declinedItem}
        index={0}
        total={1}
        initialEnrichment={{
          ...SAMPLE_ENRICHMENT,
          declineReason: "Retailer requested next weekend",
        }}
        skipNetworkFetch
        onApprove={vi.fn()}
        onDeclineOpenChange={vi.fn()}
        onDismiss={vi.fn()}
        onOpenStore={vi.fn()}
      />,
    );

    expect(html).toContain("Recently declined · Follow up");
    expect(html).toContain("Retailer requested next weekend");
    expect(html).toContain("Dismiss");
    expect(html).toContain("Open store");
    expect(html).toContain("Open full request");
    expect(html).not.toContain("Mark read");
    expect(html).not.toContain("Approve this request (a)");
  });

  it("wires Plane + Quo desktop split-pane layout, quick-filter pills, unread dots, and mobile QuickPeek fallback in SparkInbox", () => {
    const src = read("src/components/pages/inbox/SparkInbox.tsx");
    expect(src).toContain('data-inbox-workbench="split-pane"');
    expect(src).toContain("lg:w-[400px] xl:w-[440px]");
    expect(src).toContain("sticky top-4");
    expect(src).toContain("InboxDetailPane");
    expect(src).toContain("Quick filter inbox queue");
    expect(src).toContain("Needs Action");
    expect(src).toContain("var(--spark-selected-bg)");
    expect(src).toContain("var(--spark-selected-ink)");
    expect(src).toContain("resolveNextInboxActiveUuid");
    expect(src).toContain("RequestQuickPeekSheet");
    expect(src).toContain("!isDesktopSplit && peekItem !== null");
  });
});
