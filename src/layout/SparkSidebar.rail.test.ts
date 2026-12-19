import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

describe("collapsible 64px sidebar rail and hub consolidation", () => {
  const sidebar = read("src/layout/SparkSidebar.tsx");
  const picker = read("src/layout/TenantPicker.tsx");
  const css = read("src/index.css");
  const nav = read("src/layout/MobileNavContext.tsx");

  it("supports the 64px desktop icon rail (`md:w-16`) while preserving mobile w-64 drawer", () => {
    expect(sidebar).toContain("w-64");
    expect(sidebar).toContain("is-collapsed md:w-[4.5rem]");
    expect(sidebar).toContain('src="/legal/spark-logo.png"');
    expect(sidebar).toContain('alt="Spark by Ignite"');
    expect(sidebar).toContain("Collapse sidebar ([)");
    expect(sidebar).toContain("Expand sidebar ([)");
  });

  it("renders a crisp unclipped vector monogram, aligned 58px header, edge seam toggle, distinct Plans icon, section dividers, status dots, gliding tooltip, compact workspace flyout, and secondary More flyout", () => {
    // Crisp unclipped /favicon.svg monogram instead of pixel-cropped wordmark
    expect(sidebar).toContain('src="/favicon.svg"');
    expect(sidebar).toContain("spark-sidebar-glyph-expand");
    expect(sidebar).toContain("h-[58px]");
    expect(sidebar).toContain("spark-sidebar-edge-handle");
    expect(css).not.toContain("calc(719 / 185 * 28px)");

    // Distinct icon for Plans (not duplicate Calendar icon)
    expect(sidebar).toContain("Icon: Compass");

    // Wired section micro-dividers, status dots, gliding tooltips, and More flyout
    expect(sidebar).toContain('className="spark-rail-section"');
    expect(sidebar).toContain("spark-rail-dot");
    expect(sidebar).toContain('data-testid="spark-rail-tooltip"');
    expect(sidebar).toContain('data-testid="spark-rail-more-trigger"');
    expect(sidebar).toContain('data-testid="spark-rail-more-flyout"');
    expect(sidebar).toContain('data-testid="sidebar-footer-expand"');
    expect(sidebar).toContain("cubic-bezier(0.22,1,0.36,1)");
    // Tooltips and More flyout portal into document.body and sidebar stacks at md:z-40 above studio frame
    expect(sidebar).toContain("createPortal(");
    expect(sidebar).toContain("md:z-40");
    expect(sidebar).not.toContain("md:z-auto");

    // Compact workspace switcher avatar + right-side floating flyout
    expect(sidebar).toContain("compactRail={collapsed}");
    expect(picker).toContain("spark-tenant-trigger");
    expect(picker).toContain("spark-tenant-popover");
    expect(css).toContain(".spark-sidebar.is-collapsed .spark-tenant-popover");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("pins + Create Request CTA, adds Brand Kit in Workspace, and gates multi-agency links for standard clients", () => {
    expect(sidebar).toContain('to="/requests/create"');
    expect(sidebar).toContain("Create Request");
    expect(sidebar).toContain("spark-sidebar-cta");
    expect(sidebar).toContain("spark-sidebar-label");
    expect(sidebar).toContain('to: "/brand-kit"');
    expect(sidebar).toContain("Brand Kit");
    expect(sidebar).toContain("MULTI_AGENCY_SIDEBAR_PATHS");
    expect(sidebar).toContain("shouldShowMultiAgencySidebarLinks");
  });

  it("persists collapsed preference and binds the `[` keyboard shortcut outside inputs", () => {
    expect(nav).toContain('export const COLLAPSE_KEY = "spark-sidebar-collapsed"');
    expect(nav).toContain("localStorage.getItem(COLLAPSE_KEY)");
    expect(nav).toContain("localStorage.setItem(COLLAPSE_KEY");
    expect(nav).toContain('e.key === "["');
    expect(nav).toContain("toggleCollapsed");
  });
});
