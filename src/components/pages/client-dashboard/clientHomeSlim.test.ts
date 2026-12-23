import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");

function read(rel: string): string {
  return readFileSync(join(root, rel), "utf8");
}

const client = read("src/components/pages/client-dashboard/SparkClientDashboard.tsx");
const staff = read("src/components/pages/dashboard-event/DashboardEvent.tsx");
const page = read("src/components/pages/dashboard-event/ProgramDashboard.tsx");

describe("client home stays slim", () => {
  it("is the shared results page with the client's decisions on top", () => {
    expect(client).toContain("<ProgramDashboard");
    expect(client).toContain('title="Dashboard"');
    expect(client).toContain("<ClientApprovalsBody");
    expect(client).toContain("<SparkSheet");
    expect(client).toContain("Needs you");
    expect(client).not.toMatch(/staffOnly=|results=|today=|\bstaff\b\s*$/m);
  });

  it("keeps week-ahead and photos, and leaves the weekly summary to the weekly page", () => {
    expect(page).toContain("<WeekAheadPanel");
    expect(page).toContain('layout="showcase"');
    for (const src of [client, page]) {
      expect(src).not.toContain("WeeklySummaryCard");
      expect(src).not.toContain("WeeklyNarrationCard");
      expect(src).not.toContain("tenantWeeklySummary");
      // The Quick links card repeated the sidebar and was removed (Nov 2026).
      expect(src).not.toContain(">Quick links<");
    }
  });

  it("shows program performance on first paint, with no way for a client to hide it", () => {
    expect(page).toContain("hideHeaderActions");
    expect(page).toContain("forceMount={!staff ||");
    expect(page).toContain(
      "onHideResults={results ? () => results.setHidden(true) : undefined}",
    );
  });
});

describe("one results page for staff and clients", () => {
  it("builds both from the same component, with results written once", () => {
    expect(staff).toContain("<ProgramDashboard");
    for (const src of [client, staff]) {
      expect(src).not.toContain("<ProgramPerformanceStage");
      expect(src).not.toContain("<ProgramReportBody");
      expect(src).not.toContain("<ClientFieldProofStrip");
    }
  });

  it("never imports staff-only parts into the shared page or client Home", () => {
    for (const src of [client, page]) {
      for (const part of [
        "AdminWorkQueue",
        "StaffToday",
        "StaffResults",
        "DemoCompletion",
        "ClockSummary",
        "StaffingGlance",
        "OnTheSheets",
        "WhatToDoNext",
        "nextSteps",
        "MetroBreakdown",
      ]) {
        expect(src, part).not.toContain(part);
      }
    }
  });

  it("has one place for links to the store and product lists, at the lists themselves", () => {
    const stage = read("src/components/charts/ProgramPerformanceStage.tsx");
    expect(page).not.toContain('id="report-velocity"');
    expect(stage.match(/id="report-velocity"/g)).toHaveLength(1);
    expect(stage).toMatch(/id="report-velocity"[^<]*<Suspense[^>]*\/>\}>\s*<StageRankedLists/);
  });

  it("shows neither page until it knows staff are signed in", () => {
    expect(staff).toContain("return !user || isClient ? <DashboardSkeleton /> : <StaffDashboard />;");
  });
});
