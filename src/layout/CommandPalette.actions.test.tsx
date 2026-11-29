import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dispatchTrackerExportCsv,
  TRACKER_EXPORT_CSV_EVENT,
} from "@/requests/trackerExportSignal";

vi.mock("@/hooks/useAdoptRecordTenant", () => ({
  fetchSwitchableTenants: vi.fn(async () => []),
}));

vi.mock("@/hooks/useSparkRole", () => ({
  default: () => ({ isClient: false, isAdmin: true }),
}));

vi.mock("@/store/authStore", () => ({
  useAuthStore: () => ({
    user: { uuid: "user-1" },
    tenantId: "VGVuYW50OjEwMQ==",
    tenantUuid: "11111111-1111-4111-8111-111111111111",
    tenantSlug: "spark-demo-beverage",
    tenantMeta: {
      checkinCode: "SD-DEMO01",
      requestUrlName: "Spark Demo Beverage",
    },
  }),
}));

import CommandPalette from "./CommandPalette";

const here = dirname(fileURLToPath(import.meta.url));
const readRel = (rel: string) => readFileSync(join(here, rel), "utf8");

describe("CommandPalette action verbs & accessibility", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders dialog accessibility attributes and action verbs via SSR", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/requests/list"]}>
        <CommandPalette initialOpen />
      </MemoryRouter>,
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-label="Command palette"');
    expect(html).toContain('data-spark-command-palette-open="true"');
    expect(html).toContain("Approve pending requests");
    expect(html).toContain("Export tracker CSV");
    expect(html).toContain("Copy standing check-in link");
    expect(html).toContain("Copy public request link");
  });

  it("dispatches TRACKER_EXPORT_CSV_EVENT cleanly via dispatchTrackerExportCsv", () => {
    const target = new EventTarget();
    vi.stubGlobal("window", target);
    const listener = vi.fn();
    target.addEventListener(TRACKER_EXPORT_CSV_EVENT, listener);
    dispatchTrackerExportCsv();
    target.removeEventListener(TRACKER_EXPORT_CSV_EVENT, listener);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("normalizes trailing slash on /requests/list/ for in-place CSV export", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/requests/list/"]}>
        <CommandPalette initialOpen />
      </MemoryRouter>,
    );
    expect(html).toContain("Action · Download visible Master Tracker rows as CSV");
  });

  it("wires cross-route CSV export, Ask Spark tenantId guard, and brand+route switching", () => {
    const paletteSrc = readRel("./CommandPalette.tsx");
    expect(paletteSrc).toContain("dispatchTrackerExportCsv");
    expect(paletteSrc).toContain('/requests/list?export=csv');
    expect(paletteSrc).toContain('/requests/list?status=pending');
    expect(paletteSrc).toContain('location.pathname.replace(/\\/+$/, "") === "/requests/list"');
    expect(paletteSrc).toContain("Select a brand workspace first to ask Spark.");
    expect(paletteSrc).toContain("parseBrandRouteSwitchCommands");
    expect(paletteSrc).toContain("resolveTenantPublicLinks");
    expect(paletteSrc).toContain("targetPath: match.targetPath");

    const trackerSrc = readRel("../requests/MasterTracker.tsx");
    expect(trackerSrc).toContain("TRACKER_EXPORT_CSV_EVENT");
    expect(trackerSrc).toContain('next.delete("export")');
    expect(trackerSrc).toContain("pendingExport");
    expect(trackerSrc).toContain("[pendingExport, rowsReady, visibleRows]");
    expect(trackerSrc).toContain("rowsReady");
  });
});
