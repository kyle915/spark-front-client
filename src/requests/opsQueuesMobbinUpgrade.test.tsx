import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("react-relay/hooks", () => ({
  useMutation: () => [vi.fn(), false] as const,
  useRelayEnvironment: () => ({}),
  useLazyLoadQuery: () => ({ activationPlans: [] }),
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: (selector: (s: { showAlert: () => void; showUndoable: () => void }) => unknown) =>
    selector({ showAlert: vi.fn(), showUndoable: vi.fn() }),
}));

vi.mock("@/store/authStore", () => ({
  useAuthStore: () => ({ tenantId: "VGVuYW50OjEwMQ==" }),
}));

vi.mock("@/hooks/useSidebarCounts", () => ({
  refreshSidebarCounts: vi.fn(() => Promise.resolve()),
}));

vi.mock("@/components/pages/staffing/SparkStaffingBoard", () => ({
  BulkBaPicker: () => null,
}));

vi.mock("@/shared/map/SparkMapProvider", () => ({
  SPARK_GOOGLE_MAPS_ATTRIBUTION_IDS: [],
  SparkMapProvider: ({ children }: { children: React.ReactNode }) => children,
  getGoogleMapsApiKey: () => "test-maps-key",
  useMapsAuthFailure: () => false,
}));

import TrackerBulkBar from "./TrackerBulkBar";
import { TrackerRowOverflowMenu } from "./MasterTracker";
import LiveShiftMapPanel from "@/components/pages/staffing/LiveShiftMapPanel";

const ROOT = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Admin Operations Queues & Live Dispatch Mobbin Upgrade", () => {
  it("renders TrackerBulkBar as a single bottom-centered floating selection pill with tab-num count, Clear X, primary CTA, and embedded planSlot", () => {
    const emptyHtml = renderToStaticMarkup(
      <TrackerBulkBar rows={[]} onDone={vi.fn()} onClear={vi.fn()} />,
    );
    expect(emptyHtml).toBe("");

    const pendingHtml = renderToStaticMarkup(
      <TrackerBulkBar
        rows={[
          { id: "r1", statusSlug: "pending", eventId: "e1" },
          { id: "r2", statusSlug: "approved", eventId: "e2" },
        ]}
        onDone={vi.fn()}
        onClear={vi.fn()}
        planSlot={<button type="button">Plan</button>}
      />,
    );

    expect(pendingHtml).toContain("spark-floating-bulk-bar");
    expect(pendingHtml).toContain("fixed bottom-5");
    expect(pendingHtml).toContain("z-30");
    expect(pendingHtml).toContain("spark-floating-bulk-pill");
    expect(pendingHtml).toContain("tab-num");
    expect(pendingHtml).toContain("2 selected");
    expect(pendingHtml).toContain('aria-label="Clear selection"');
    expect(pendingHtml).toContain("spark-floating-bulk-primary");
    expect(pendingHtml).toContain("Approve (1)");
    expect(pendingHtml).toContain("Assign BA (2)");
    expect(pendingHtml).toContain(">Plan<");

    const scheduledOnlyHtml = renderToStaticMarkup(
      <TrackerBulkBar
        rows={[{ id: "r2", statusSlug: "scheduled", eventId: "e2" }]}
        onDone={vi.fn()}
        onClear={vi.fn()}
      />,
    );
    expect(scheduledOnlyHtml).toContain("1 selected");
    expect(scheduledOnlyHtml).toContain("spark-floating-bulk-primary");
    expect(scheduledOnlyHtml).toContain("Assign BA (1)");
  });

  it("renders LiveShiftMapPanel with dynamic light and dark tone tokens and tabular pin counts", () => {
    const samplePoints = [
      {
        id: "pt-1",
        lat: 30.2672,
        lng: -97.7431,
        title: "Alex · Whole Foods",
        subtitle: "BA GPS · clocked in",
        tone: "on_clock" as const,
        kind: "ba_gps" as const,
      },
    ];

    const lightHtml = renderToStaticMarkup(
      <LiveShiftMapPanel points={samplePoints} tone="light" />,
    );
    expect(lightHtml).toContain('data-map-tone="light"');
    expect(lightHtml).toContain("tab-num");
    expect(lightHtml).toContain("Live shift map (1 pin)");

    const darkHtml = renderToStaticMarkup(
      <LiveShiftMapPanel points={samplePoints} tone="dark" />,
    );
    expect(darkHtml).toContain('data-map-tone="dark"');
    expect(darkHtml).toContain("Live shift map (1 pin)");
  });

  it("aligns left-edge master checkboxes and unified floating bottom pills across MasterTracker, Approvals, and Walkups", () => {
    const tracker = read("src/requests/MasterTracker.tsx");
    const planAttach = read("src/plans/TrackerPlanAttachBar.tsx");
    const approvals = read("src/components/pages/approvals/SparkApprovals.tsx");
    const walkups = read("src/components/pages/walkups/SparkWalkups.tsx");
    const css = read("src/index.css");

    // Left-edge master select-all checkboxes
    expect(tracker).toContain("spark-table-sticky-select");
    expect(tracker).toContain("Select all visible requests");
    expect(tracker).toContain("onToggleSelectAllVisible");
    expect(tracker).toContain("planSlot={");
    expect(planAttach).toContain("embedded?: boolean");

    expect(approvals).toContain("spark-queue-header");
    expect(approvals).toContain("Select all visible pending requests");
    expect(approvals).toContain("spark-floating-bulk-bar fixed bottom-5");
    expect(approvals).toContain("spark-floating-bulk-pill");
    // Mandatory Quiet mode invariant
    expect(approvals).toContain("bulkSilent");
    expect(approvals).toContain("Quiet mode");
    expect(approvals).toContain("silent: true");

    expect(walkups).toContain("spark-queue-header");
    expect(walkups).toContain("Select all pending walk-ups");
    expect(walkups).toContain("spark-floating-bulk-bar fixed bottom-5");
    expect(walkups).toContain("spark-floating-bulk-pill");
    expect(walkups).not.toContain("☐ Select all pending");
    expect(walkups).not.toContain("☑ Deselect all");

    // Verify Walkups per-row checkbox sits on the left edge (before the right-hand actions div)
    const rowCardIdx = walkups.indexOf("rows.map((r) =>");
    const rowCheckboxIdx = walkups.indexOf("aria-label={`Select ${r.ambassadorName}'s walk-up`}", rowCardIdx);
    const rightActionsIdx = walkups.indexOf('<div className="flex items-center gap-2 shrink-0">', rowCardIdx);
    expect(rowCheckboxIdx).toBeGreaterThan(rowCardIdx);
    expect(rowCheckboxIdx).toBeLessThan(rightActionsIdx);

    // Floating pill tokens in src/index.css
    expect(css).toContain(".spark-floating-bulk-pill");
    expect(css).toContain("background: var(--spark-surface);");
    expect(css).toContain("border: 1px solid var(--spark-border);");
    expect(css).toContain("box-shadow: var(--spark-elev-2);");
    expect(css).toContain("background: var(--spark-lime);");
    expect(css).toContain("color: var(--spark-on-accent);");
  });

  it("streamlines MasterTracker inline record count & single-row filter bar, LiveBoard filters & map tone, and Approvals infoTip", () => {
    const tracker = read("src/requests/MasterTracker.tsx");
    const liveBoard = read("src/components/pages/staffing/SparkLiveBoard.tsx");
    const approvals = read("src/components/pages/approvals/SparkApprovals.tsx");

    // MasterTracker inline count + single-row popover filters
    expect(tracker).not.toContain("spark-tracker-kpis");
    expect(tracker).not.toContain("Total requests");
    expect(tracker).toContain("spark-inline-filter-row");
    expect(tracker).toContain("TrackerFilterPopover");
    expect(tracker).toContain('label="Market"');
    expect(tracker).toContain('label="Plan"');
    expect(tracker).toContain('label="Staffing"');
    expect(tracker).toContain('label="RMM"');
    expect(tracker).toContain('label="Type"');
    expect(tracker).toContain("clearRefineFilters");
    expect(tracker).toContain("spark-inline-filter-badge tab-num");
    expect(tracker).not.toContain("<ActiveFilterStrip");

    // SparkLiveBoard removes duplicate summary pills & uses useAppearance()
    expect(liveBoard).not.toContain("ON THE CLOCK</span>");
    expect(liveBoard).not.toContain("AWAITING RECAP");
    expect(liveBoard).toContain("useAppearance()");
    expect(liveBoard).toContain("tone={appearance}");
    expect(liveBoard).not.toContain('tone="dark"');
    expect(liveBoard).toContain('pillItem.id === "late" && pillItem.count > 0');
    expect(liveBoard).toContain("var(--spark-orange)");
    expect(liveBoard).toContain("tab-num");

    // SparkApprovals removes <details> routing card into SparkPageHeader infoTip
    expect(approvals).not.toContain("<details");
    expect(approvals).not.toContain("Approval routing — how it works");
    expect(approvals).toContain("Approval routing: external requests");
  });

  it("pins right-edge overflow menu on MasterTracker, uses CSS grid BARow with contact overflow on LiveBoard, and drops inline row expansion on Approvals", () => {
    const tracker = read("src/requests/MasterTracker.tsx");
    const liveBoard = read("src/components/pages/staffing/SparkLiveBoard.tsx");
    const approvals = read("src/components/pages/approvals/SparkApprovals.tsx");
    const css = read("src/index.css");

    // MasterTracker pinned right-edge ... menu, no opacity:0 until-hover actions
    expect(tracker).not.toContain("spark-row-actions--until-hover");
    expect(tracker).toContain("spark-table-sticky-actions");
    expect(tracker).toContain("spark-row-overflow-btn");
    expect(tracker).toContain("TrackerRowOverflowMenu");
    expect(tracker).toContain('aria-label="Quick edit"');
    expect(tracker).toContain("<span>Peek</span>");
    expect(tracker).toContain("<span>Open</span>");
    expect(tracker).toContain("<span>Report</span>");
    expect(tracker).toContain("<span>Clone</span>");
    expect(tracker).toContain("<span>Assign BA</span>");
    expect(tracker).toContain("<span>Post to board</span>");
    expect(tracker).toContain("spark-row-overflow-item is-danger");
    expect(tracker).toContain("<span>Delete</span>");

    expect(css).toContain(".spark-table-sticky-actions");
    expect(css).toContain("var(--spark-sticky-shadow");
    expect(css).toContain(".spark-row-overflow-item.is-danger");

    // SparkLiveBoard CSS grid BARow + right-edge ... contact menu (Text, Call, DM)
    expect(liveBoard).toContain("spark-live-ba-row");
    expect(liveBoard).toContain("spark-live-ba-more");
    expect(liveBoard).toContain("spark-row-overflow-btn");
    expect(liveBoard).toContain("<span>Text</span>");
    expect(liveBoard).toContain("<span>Call</span>");
    expect(liveBoard).toContain("<span>DM</span>");
    expect(css).toContain(".spark-live-ba-row");
    expect(css).toContain("display: grid;");

    // SparkApprovals removes duplicate inline row expansion while preserving RequestQuickPeekSheet
    expect(approvals).not.toContain("EXTERNAL · NEEDS CLIENT APPROVAL");
    expect(approvals).not.toContain("mt-3 pl-7 space-y-1.5");
    expect(approvals).toContain("<RequestQuickPeekSheet");
  });

  it("portals TrackerRowOverflowMenu to document.body, avoids the scrollIntoView close race, and renders rich client vs admin actions", () => {
    const tracker = read("src/requests/MasterTracker.tsx");

    // Portaled to document.body so parent overflow/view-transition stacking cannot clip fixed menu
    expect(tracker).toContain('import { createPortal } from "react-dom";');
    expect(tracker).toContain("createPortal(menuNode, document.body)");

    // Scroll listener repositions liveRect instead of closing on any 1px table scroll
    expect(tracker).not.toContain("const closeOnScroll = () => onClose();");
    expect(tracker).toContain("const syncPositionOrClose = () => {");
    expect(tracker).toContain("anchorEl.getBoundingClientRect()");

    // scrollIntoView only fires on keyboard j/k focus steps, not on clicking the [...] trigger or chunk loads
    expect(tracker).toContain("scrollFocusIntoViewRef = useRef(false)");
    expect(tracker).toContain("if (!focusedUuid || !scrollFocusIntoViewRef.current) return;");
    expect(tracker).not.toContain("}, [focusedUuid, visibleCount]);");

    const sampleRow = {
      uuid: "req-uuid-1",
      id: "UmVxdWVzdDoxMjM=",
      venue: "Tom Thumb 1780",
      address: "1000 Keller Pkwy, Keller, TX 76248, USA",
      eventId: "RXZlbnQ6NDU2",
      statusSlug: "pending",
    };
    const anchorRect = { top: 240, bottom: 268, left: 1180, right: 1208, width: 28, height: 28 };

    const clientHtml = renderToStaticMarkup(
      <TrackerRowOverflowMenu
        row={sampleRow}
        reqCode="REQ-NJA0"
        anchorRect={anchorRect}
        anchorEl={null}
        isClient={true}
        isExpanded={false}
        onClose={vi.fn()}
        onQuickEdit={vi.fn()}
        onPeek={vi.fn()}
        onOpen={vi.fn()}
        onOpenStore={vi.fn()}
        onApprove={vi.fn()}
        onCopyCode={vi.fn()}
        onCopyAddress={vi.fn()}
        onToggleNotes={vi.fn()}
        onReport={vi.fn()}
        onClone={vi.fn()}
        onAssignBa={vi.fn()}
        onPostBoard={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(clientHtml).toContain('role="menu"');
    expect(clientHtml).toContain('aria-label="Actions for Tom Thumb 1780"');
    expect(clientHtml).toContain("<span>Peek</span>");
    expect(clientHtml).toContain("<span>Open</span>");
    expect(clientHtml).toContain("<span>Store profile</span>");
    expect(clientHtml).toContain("<span>Approve request</span>");
    expect(clientHtml).toContain("<span>Copy REQ-NJA0</span>");
    expect(clientHtml).toContain("<span>Copy address</span>");
    expect(clientHtml).not.toContain("<span>Quick edit</span>");
    expect(clientHtml).not.toContain("<span>Assign BA</span>");
    expect(clientHtml).not.toContain("<span>Post to board</span>");
    expect(clientHtml).not.toContain("<span>Delete</span>");

    const adminHtml = renderToStaticMarkup(
      <TrackerRowOverflowMenu
        row={sampleRow}
        reqCode="REQ-NJA0"
        anchorRect={anchorRect}
        anchorEl={null}
        isClient={false}
        isExpanded={false}
        onClose={vi.fn()}
        onQuickEdit={vi.fn()}
        onPeek={vi.fn()}
        onOpen={vi.fn()}
        onOpenStore={vi.fn()}
        onApprove={vi.fn()}
        onCopyCode={vi.fn()}
        onCopyAddress={vi.fn()}
        onToggleNotes={vi.fn()}
        onReport={vi.fn()}
        onClone={vi.fn()}
        onAssignBa={vi.fn()}
        onPostBoard={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(adminHtml).toContain("<span>Quick edit</span>");
    expect(adminHtml).toContain("<span>Peek</span>");
    expect(adminHtml).toContain("<span>Open</span>");
    expect(adminHtml).toContain("<span>Store profile</span>");
    expect(adminHtml).toContain("<span>Approve request</span>");
    expect(adminHtml).toContain("<span>Copy REQ-NJA0</span>");
    expect(adminHtml).toContain("<span>Copy address</span>");
    expect(adminHtml).toContain("<span>Notes</span>");
    expect(adminHtml).toContain("<span>Report</span>");
    expect(adminHtml).toContain("<span>Clone</span>");
    expect(adminHtml).toContain("<span>Assign BA</span>");
    expect(adminHtml).toContain("<span>Post to board</span>");
    expect(adminHtml).toContain("<span>Delete</span>");
  });
});
