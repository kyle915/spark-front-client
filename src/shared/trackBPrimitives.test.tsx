import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LeafTabs } from "@/motion/LeafTabs";
import DataTableRelay from "@/shared/DataTableRelay";
import { KeyboardShortcutsSheet } from "@/shared/KeyboardShortcutsSheet";
import { isEditableKeyboardTarget } from "@/shared/useOpsQueueKeyboard";
import { activeMobileDockKey } from "@/layout/mobileDockItems";
import { COMMAND_PALETTE_ROUTES } from "@/layout/commandPaletteActions";

describe("Track B design primitives, dock mapping, and command palette routes", () => {
  it("renders LeafTabs pill (default) and underline variants cleanly", () => {
    const pillHtml = renderToStaticMarkup(
      <LeafTabs
        ariaLabel="Test pill tabs"
        value="a"
        onChange={() => {}}
        options={[
          { key: "a", label: "First", count: 3 },
          { key: "b", label: "Second" },
        ]}
      />,
    );
    expect(pillHtml).toContain("pill-group spark-leaf-tabs");
    expect(pillHtml).toContain("spark-leaf-indicator");
    expect(pillHtml).toContain("spark-leaf-tab-btn");
    expect(pillHtml).toContain("First");

    const underlineHtml = renderToStaticMarkup(
      <LeafTabs
        variant="underline"
        size="sm"
        ariaLabel="Test underline tabs"
        value="b"
        onChange={() => {}}
        options={[
          { key: "a", label: "First" },
          { key: "b", label: "Second", count: 5 },
        ]}
      />,
    );
    expect(underlineHtml).toContain("spark-leaf-tabs--underline");
    expect(underlineHtml).toContain("spark-leaf-indicator--underline");
    expect(underlineHtml).toContain("spark-leaf-tab-btn--underline");
    expect(underlineHtml).toContain("aria-selected=\"true\"");
  });

  it("renders DataTableRelay sticky thead, sort indicator, and selection checkboxes", () => {
    const html = renderToStaticMarkup(
      <DataTableRelay<{ id: string; name: string; count: number }>
        columns={[
          { key: "name", label: "Name" },
          { key: "count", label: "Count" },
        ]}
        edges={[
          { cursor: "c1", node: { id: "1", name: "Store A", count: 4 } },
          { cursor: "c2", node: { id: "2", name: "Store B", count: 8 } },
        ]}
        totalCount={2}
        currentPage={1}
        onNext={() => {}}
        onPrevious={() => {}}
        sortKey="count"
        sortDir="desc"
        onSort={() => {}}
        selectedRowKeys={new Set(["1"])}
        onToggleRow={() => {}}
        onToggleAll={() => {}}
      />,
    );
    expect(html).toContain("spark-sticky-thead");
    expect(html).toContain('aria-sort="descending"');
    expect(html).toContain('aria-label="Select all visible rows"');
    expect(html).toContain("spark-row-selected");
  });

  it("detects editable targets for useOpsQueueKeyboard", () => {
    expect(isEditableKeyboardTarget(null)).toBe(false);
    expect(isEditableKeyboardTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(isEditableKeyboardTarget({ tagName: "TEXTAREA" } as unknown as EventTarget)).toBe(true);
    expect(isEditableKeyboardTarget({ tagName: "SELECT" } as unknown as EventTarget)).toBe(true);
    expect(
      isEditableKeyboardTarget({ tagName: "DIV", isContentEditable: true } as unknown as EventTarget),
    ).toBe(true);
    expect(
      isEditableKeyboardTarget({ tagName: "BUTTON", isContentEditable: false } as unknown as EventTarget),
    ).toBe(false);
  });

  it("renders KeyboardShortcutsSheet with accessible markup when open and null when closed", () => {
    expect(
      renderToStaticMarkup(
        <KeyboardShortcutsSheet open={false} onClose={() => {}} items={[["j", "Next"]]} />,
      ),
    ).toBe("");
    const openHtml = renderToStaticMarkup(
      <KeyboardShortcutsSheet
        open
        onClose={() => {}}
        items={[
          ["j / ↓", "Next item"],
          ["?", "Show shortcuts"],
        ]}
      />,
    );
    expect(openHtml).toContain("KEYBOARD SHORTCUTS");
    expect(openHtml).toContain("Next item");
    expect(openHtml).toContain("j / ↓");
  });

  it("maps updated mobile dock routes and excludes /billing from reports", () => {
    expect(activeMobileDockKey("/requests/list")).toBe("home");
    expect(activeMobileDockKey("/requests/create")).toBe("home");
    expect(activeMobileDockKey("/request/view/abc")).toBe("home");
    expect(activeMobileDockKey("/account-map")).toBe("schedule");
    expect(activeMobileDockKey("/brand-kit")).toBe("home");
    expect(activeMobileDockKey("/sample-stock")).toBe("reports");
    expect(activeMobileDockKey("/help")).toBe("home");
    expect(activeMobileDockKey("/setup-guide")).toBe("home");
    expect(activeMobileDockKey("/billing")).toBeNull();
  });

  it("includes missing admin-gated routes in COMMAND_PALETTE_ROUTES", () => {
    const byPath = new Map(COMMAND_PALETTE_ROUTES.map((r) => [r.to, r]));
    for (const p of [
      "/campaign-cost",
      "/pnl",
      "/payroll",
      "/receipts",
      "/receipt-checks",
      "/weekly-summaries",
      "/clients",
      "/people",
      "/recaps/templates",
      "/customize-theme",
      "/legal-acceptances",
      "/settings",
    ]) {
      expect(byPath.get(p)?.adminOnly, `${p} should be adminOnly`).toBe(true);
    }
    expect(byPath.get("/billing")).toBeDefined();
    expect(byPath.get("/email-preferences")).toBeDefined();
    expect(byPath.get("/calendar")).toBeDefined();
  });
});
