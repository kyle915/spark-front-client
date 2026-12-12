import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import WalkupQuickInspectPane, {
  type WalkupInspectRow,
} from "@/components/pages/walkups/WalkupQuickInspectPane";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 12 Track 4: Ops Command Bars & Calm Live Board Design", () => {
  it("calms SparkLiveBoard shift surfaces, BARow badges, and moves Edit in / Edit out into the row overflow menu", () => {
    const src = read("src/components/pages/staffing/SparkLiveBoard.tsx");

    // Shift cards use canonical .spark-card surface + inset orange accent on no-shows
    expect(src).not.toContain("var(--spark-panel");
    expect(src).toContain('className="spark-card p-4"');
    expect(src).toContain('"inset 3px 0 0 var(--spark-orange)"');

    // Healthy certified default is a quiet icon instead of a loud bordered CERTIFIED pill
    expect(src).toContain("<BadgeCheck");
    expect(src).not.toContain(">CERTIFIED<");

    // Exception indicators unified onto .chip .chip-sm tokens
    expect(src).toContain('className="chip chip-sm chip-orange whitespace-nowrap"');
    expect(src).toContain('className="chip chip-sm chip-gold whitespace-nowrap"');
    expect(src).toContain("UNCERTIFIED");
    expect(src).toContain("PENDING RECAP");

    // Secondary Edit in / Edit out moved into spark-live-ba-more overflow menu while keeping inline primary action calm
    const moreIdx = src.indexOf('className="spark-live-ba-more"');
    const editInMenuIdx = src.indexOf("<span>Edit in</span>", moreIdx);
    const editOutMenuIdx = src.indexOf("<span>Edit out</span>", moreIdx);
    expect(moreIdx).toBeGreaterThan(0);
    expect(editInMenuIdx).toBeGreaterThan(moreIdx);
    expect(editOutMenuIdx).toBeGreaterThan(editInMenuIdx);
    expect(src).toContain("clockInAt={punchEditKind ? ba.clockInAt : null}");
    expect(src).toContain("clockOutAt={punchEditKind ? ba.clockOutAt : null}");

    // Critical Relay & timezone invariants preserved
    expect(src).toContain('"network-only"');
    expect(src).toContain("referenceLocalIso={shiftStartLocal}");
    expect(src).toContain("tenantId={tenantId || null}");
    expect(src).toContain("NoShowCascadeAlertsQuery");
    expect(src).toContain("<GeofenceBadge");
    expect(src).toContain("useAppearance()");
  });

  it("refactors SparkWalkups into a 2-zone command bar with Tools popover, 12px cards, and crisp 12px Geist metadata", () => {
    const walkups = read("src/components/pages/walkups/SparkWalkups.tsx");
    const pane = read("src/components/pages/walkups/WalkupQuickInspectPane.tsx");

    expect(walkups).toContain('data-testid="walkups-command-bar"');
    expect(walkups).toContain('data-testid="walkups-tools-trigger"');
    expect(walkups).toContain('className="pill-group"');
    expect(walkups).toContain("Copy Brief");
    expect(walkups).toContain("Export Walk-ups CSV");
    expect(walkups).toContain('data-testid="walkups-split-inspect-toggle"');

    // Harmonized 12px .spark-card corners across queue and docked inspector
    expect(walkups).not.toContain("borderRadius: 16");
    expect(pane).not.toContain("borderRadius: 16");

    // Hard-to-read wide-tracked 10px mono metadata upgraded to crisp 12px Geist + tab-num
    expect(walkups).not.toContain('mono text-[10px]');
    expect(walkups).toContain('<span className="tab-num">IN {fmt(r.clockInAt)}</span>');
    expect(walkups).toContain('<span className="tab-num">OUT {fmt(r.clockOutAt)}</span>');

    // SSR render WalkupQuickInspectPane safely without RelayEnvironmentProvider
    const sampleRow: WalkupInspectRow = {
      ambassadorEventUuid: "ae-w12",
      eventUuid: "ev-w12",
      eventName: "Whole Foods Domain",
      brandName: "Meadowlark",
      ambassadorName: "Casey Kim",
      isApproved: false,
      clockInAt: "2026-12-11T16:00:00Z",
      clockOutAt: "2026-12-11T20:00:00Z",
      distanceFromVenueMi: 0.22,
      hasRecap: true,
    };
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <WalkupQuickInspectPane
          row={sampleRow}
          index={0}
          total={1}
          busy={false}
          onPrev={vi.fn()}
          onNext={vi.fn()}
          onConfirmAndNext={vi.fn()}
          onReject={vi.fn()}
          onClose={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('data-testid="walkup-docked-inspector"');
    expect(html).not.toContain("border-radius:16px");
    expect(html).not.toContain('data-testid="walkup-inspector-punch-controls"');
  });

  it("adopts SparkPageHeader, unified Tools menu, and high-contrast alert pills on SparkPayroll", () => {
    const src = read("src/components/pages/staffing/SparkPayroll.tsx");

    expect(src).toContain("<SparkPageHeader");
    expect(src).toContain('className="spark-kpi-band mb-4"');
    expect(src).toContain('data-testid="payroll-command-bar"');
    expect(src).toContain('data-testid="payroll-tools-trigger"');
    expect(src).toContain('data-testid="payroll-review-only-pill"');
    expect(src).toContain('data-testid="payroll-high-only-pill"');
    expect(src).toContain("Reconcile Wingspan Payouts");
    expect(src).toContain("Copy Closeout Brief");
    expect(src).toContain("Time sheet (per shift)");

    // Active orange warning pills use high-contrast alert background + white ink
    expect(src).toContain('reviewOnly ? "#ffffff" : "var(--spark-orange)"');
    expect(src).toContain('highOnly ? "#ffffff" : "var(--spark-orange)"');
    expect(src).toContain('"var(--spark-badge-alert-bg, #c2410c)"');
    expect(src).not.toContain('reviewOnly ? "var(--spark-on-accent)"');
  });

  it("compresses SparkInbox chrome into a fused urgency/filter strip, ? shortcut popover, and standard floating bulk bar", () => {
    const src = read("src/components/pages/inbox/SparkInbox.tsx");

    expect(src).toContain('data-testid="inbox-fused-urgency-strip"');
    expect(src).not.toContain("grid-cols-1 sm:grid-cols-3 gap-3");
    expect(src).toContain('data-testid="inbox-shortcuts-trigger"');
    expect(src).toContain('data-testid="inbox-shortcuts-popover"');
    expect(src).not.toContain("Shortcuts: / search · j/k move");

    // Floating bulk bar migrated off bespoke glass blur onto Spark's standard floating bulk pill
    expect(src).toContain("spark-floating-bulk-bar");
    expect(src).toContain("spark-floating-bulk-pill");
    expect(src).toContain("spark-floating-bulk-primary");
    expect(src).not.toContain('backdropFilter: "saturate(180%) blur(12px)"');
    expect(src).toContain("safe-area-inset-bottom");
    expect(src).toContain("Quick filter inbox queue");
    expect(src).toContain("Bulk inbox actions");
  });

  it("fuses SparkApprovals KPIs into .spark-kpi-band and fixes active slaOnly contrast", () => {
    const src = read("src/components/pages/approvals/SparkApprovals.tsx");

    expect(src).toContain('className="spark-kpi-band"');
    expect(src).toContain('color: slaOnly ? "#ffffff" : "var(--spark-orange)"');
    expect(src).toContain('"var(--spark-badge-alert-bg, #c2410c)"');
    expect(src).not.toContain('color: slaOnly ? "var(--spark-on-accent)"');
  });

  it("wraps SparkReceipts .pill-btn toggles inside .pill-group and replaces raw Unicode symbols with Lucide icons", () => {
    const src = read("src/components/pages/receipts/SparkReceipts.tsx");

    expect(src).toContain('className="pill-group flex-wrap"');
    expect(src).toContain('data-testid="receipts-view-toggle"\n            className="pill-group"');
    expect(src).toContain("AlertTriangle");
    expect(src).toContain("Pause");
    expect(src).toContain("Play");
    expect(src).toContain("Pencil");
    expect(src).toContain("Download");
    expect(src).toContain("Check");

    // Zero raw Unicode control symbols remain in UI chrome
    for (const symbol of ["⬇", "⏸", "▶", "✎", "✓", "⚠"]) {
      expect(src, `SparkReceipts should not contain raw symbol ${symbol}`).not.toContain(
        symbol,
      );
    }
  });
});
