import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Environment } from "relay-runtime";

const {
  mockCommitMutation,
  mockCommitLocalUpdate,
  mockFetchQuery,
  mockRefreshSidebarCounts,
  mockShowAlert,
} = vi.hoisted(() => ({
  mockCommitMutation: vi.fn(),
  mockCommitLocalUpdate: vi.fn(),
  mockFetchQuery: vi.fn(),
  mockRefreshSidebarCounts: vi.fn(() => Promise.resolve(undefined)),
  mockShowAlert: vi.fn(),
}));

vi.mock("relay-runtime", async () => {
  const actual =
    await vi.importActual<typeof import("relay-runtime")>("relay-runtime");
  return {
    ...actual,
    commitMutation: mockCommitMutation,
    commitLocalUpdate: mockCommitLocalUpdate,
    fetchQuery: mockFetchQuery,
  };
});

vi.mock("react-relay/hooks", () => ({
  useRelayEnvironment: () => ({}) as Environment,
}));

vi.mock("@/hooks/useSidebarCounts", () => ({
  refreshSidebarCounts: mockRefreshSidebarCounts,
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: {
    getState: () => ({
      showAlert: mockShowAlert,
    }),
  },
}));

vi.mock("@/store/authStore", () => ({
  useAuthStore: () => ({ tenantId: "VGVuYW50OjEwMQ==" }),
}));

import TrackerQuickEditPopover from "./TrackerQuickEditPopover";
import {
  submitTrackerQuickEdit,
  type TrackerQuickEditRow,
} from "./trackerQuickEditSubmit";

const here = dirname(fileURLToPath(import.meta.url));
const readRel = (rel: string) => readFileSync(join(here, rel), "utf8");

const SAMPLE_ROW: TrackerQuickEditRow = {
  uuid: "11111111-aaaa-4111-8111-111111111001",
  id: "UmVxdWVzdDoxMDEx",
  venue: "Whole Foods #104",
  date: "2026-12-05",
  startTime: "11:00",
  endTime: "15:00",
  statusSlug: "pending",
  eventUuid: "ev-1011",
  eventId: "RXZlbnQ6MTAxMQ==",
};

describe("TrackerQuickEditPopover & MasterTracker integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders accessible dialog with date, start/end time, status select, and Save action", () => {
    const html = renderToStaticMarkup(
      <TrackerQuickEditPopover
        row={SAMPLE_ROW}
        anchorRect={{
          top: 120,
          bottom: 148,
          left: 80,
          right: 160,
          width: 80,
          height: 28,
        }}
        formatDateLabel={(d) => d}
        onClose={vi.fn()}
        onPatched={vi.fn()}
      />,
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain("Whole Foods #104");
    expect(html).toContain('type="date"');
    expect(html).toContain('type="time"');
    expect(html).toContain("<select");
    expect(html).toContain("Pending");
    expect(html).toContain("Approved");
    expect(html).toContain("Declined");
    expect(html).toContain("Save");
  });

  it("dispatches approveRequest + rescheduleEvent and patches row when eventUuid exists", async () => {
    mockCommitMutation.mockImplementation(
      (
        _env: unknown,
        cfg: {
          variables: Record<string, unknown>;
          onCompleted: (res: unknown) => void;
        },
      ) => {
        const input = cfg.variables.input as Record<string, unknown>;
        if ("eventId" in input) {
          cfg.onCompleted({
            rescheduleEvent: { success: true, message: "Event rescheduled" },
          });
        } else {
          cfg.onCompleted({
            approveRequest: {
              success: true,
              message: "Approved",
              event: { id: "RXZlbnQ6MTAxMQ==", uuid: "ev-1011", name: "Demo" },
            },
          });
        }
      },
    );

    const onPatched = vi.fn();
    const res = await submitTrackerQuickEdit({
      environment: {} as Environment,
      tenantId: "VGVuYW50OjEwMQ==",
      row: SAMPLE_ROW,
      draft: {
        date: "2026-12-12",
        startTime: "13:00",
        endTime: "17:00",
        status: "approved",
        declineReason: "",
      },
      formatDateLabel: () => "Dec 12, 2026",
      onPatched,
    });

    expect(res).toEqual({ ok: true });
    expect(mockCommitMutation).toHaveBeenCalledTimes(2);
    expect(mockCommitLocalUpdate).toHaveBeenCalledTimes(1);
    expect(onPatched).toHaveBeenCalledWith(SAMPLE_ROW.uuid, {
      statusSlug: "approved",
      eventUuid: "ev-1011",
      eventId: "RXZlbnQ6MTAxMQ==",
      date: "2026-12-12",
      dateLabel: "Dec 12, 2026",
      startTime: "13:00",
      endTime: "17:00",
      timeLabel: "1p–5p",
      eventDate: "2026-12-12",
    });
    expect(mockRefreshSidebarCounts).toHaveBeenCalledTimes(1);
    expect(mockShowAlert).toHaveBeenCalledWith(
      "Updated Whole Foods #104.",
      "success",
    );
  });

  it("falls back to RequestUuidQuery + updateRequest when eventUuid is null", async () => {
    mockFetchQuery.mockReturnValue({
      toPromise: async () => ({
        request: {
          id: SAMPLE_ROW.id,
          name: SAMPLE_ROW.venue,
          address: "525 N Lamar Blvd",
          notes: "",
          coordinates: [30.27, -97.75],
          timezone: { id: "VHox", name: "America/Chicago", code: "CST" },
          requestType: { id: "UmVxdWVzdFR5cGU6MQ==" },
          distributor: null,
          retailer: {
            id: "UmV0YWlsZXI6MQ==",
            location: { id: "TG9jOjE=", state: { id: "U3RhdGU6VFg=" } },
          },
          billingEntity: null,
          rmmAsigned: null,
          requestorEmail: "brand@sparkdemo.example",
          storeNumber: "104",
          storeManagerName: null,
          storeManagerPhone: null,
          products: [{ id: "UHJvZHVjdDo1MDE=" }],
        },
      }),
    });

    mockCommitMutation.mockImplementation(
      (
        _env: unknown,
        cfg: {
          variables: Record<string, unknown>;
          onCompleted: (res: unknown) => void;
        },
      ) => {
        cfg.onCompleted({
          updateRequest: { success: true, message: "Request updated" },
        });
      },
    );

    const onPatched = vi.fn();
    const res = await submitTrackerQuickEdit({
      environment: {} as Environment,
      tenantId: "VGVuYW50OjEwMQ==",
      row: { ...SAMPLE_ROW, eventUuid: null, eventId: null },
      draft: {
        date: "2026-12-14",
        startTime: "14:00",
        endTime: "18:00",
        status: "pending",
        declineReason: "",
      },
      formatDateLabel: () => "Dec 14, 2026",
      onPatched,
    });

    expect(res).toEqual({ ok: true });
    expect(mockFetchQuery).toHaveBeenCalledTimes(1);
    expect(mockCommitMutation).toHaveBeenCalledTimes(1);
    const callVars = mockCommitMutation.mock.calls[0]?.[1]?.variables as {
      input: { startTime: string; endTime: string; products: unknown[] };
    };
    expect(callVars.input.startTime).toContain("2026-12-14T20:00:00");
    expect(callVars.input.endTime).toContain("2026-12-15T00:00:00");
    expect(callVars.input.products).toEqual([{ productId: "UHJvZHVjdDo1MDE=" }]);
    expect(onPatched).toHaveBeenCalledWith(SAMPLE_ROW.uuid, {
      date: "2026-12-14",
      dateLabel: "Dec 14, 2026",
      startTime: "14:00",
      endTime: "18:00",
      timeLabel: "2p–6p",
      eventDate: "2026-12-14",
    });
  });

  it("keeps popover open with inline error on validation failure or mutation error", async () => {
    const onPatched = vi.fn();
    const invalidTime = await submitTrackerQuickEdit({
      environment: {} as Environment,
      tenantId: "VGVuYW50OjEwMQ==",
      row: SAMPLE_ROW,
      draft: {
        date: "2026-12-12",
        startTime: "15:00",
        endTime: "13:00",
        status: "pending",
        declineReason: "",
      },
      formatDateLabel: () => "Dec 12, 2026",
      onPatched,
    });
    expect(invalidTime).toEqual({
      ok: false,
      error: "End time must be after start time.",
    });
    expect(mockCommitMutation).not.toHaveBeenCalled();

    mockCommitMutation.mockImplementation(
      (
        _env: unknown,
        cfg: {
          onCompleted: (res: unknown) => void;
        },
      ) => {
        cfg.onCompleted({
          declineRequest: { success: false, message: "Permission denied" },
        });
      },
    );

    const failedMut = await submitTrackerQuickEdit({
      environment: {} as Environment,
      tenantId: "VGVuYW50OjEwMQ==",
      row: SAMPLE_ROW,
      draft: {
        date: "2026-12-05",
        startTime: "11:00",
        endTime: "15:00",
        status: "declined",
        declineReason: "Conflict",
      },
      formatDateLabel: () => "Dec 5, 2026",
      onPatched,
    });
    expect(failedMut).toEqual({ ok: false, error: "Permission denied" });
    expect(onPatched).not.toHaveBeenCalled();
    expect(mockShowAlert).toHaveBeenCalledWith("Permission denied", "error");
  });

  it("wires MasterTracker keyboard nav, QuickPeek focus sync, Quick edit button outside hover-only cluster, and RequestQuickPeekSheet shared guard", () => {
    const tracker = readRel("./MasterTracker.tsx");
    expect(tracker).toContain("./masterTrackerNav.css");
    expect(tracker).toContain("spark-tracker-kbd-bar");
    expect(tracker).toContain("data-focused={isFocused ? \"true\" : undefined}");
    expect(tracker).toContain("aria-current={isFocused ? \"true\" : undefined}");
    expect(tracker).toContain("spark-row-focused");
    expect(tracker).toContain('aria-label="Quick edit"');
    expect(tracker).toContain("TRACKER_EXPORT_CSV_EVENT");
    expect(tracker).toContain('exportParam !== "csv"');
    expect(tracker).toContain("setFocusedUuid(rows[nextIdx].uuid)");
    expect(tracker).toContain('label="Linked Google Sheet"');

    const quickPeek = readRel("./RequestQuickPeekSheet.tsx");
    expect(quickPeek).toContain('from "./trackerKeyboardNav"');

    const popover = readRel("./TrackerQuickEditPopover.tsx");
    expect(popover).toContain("useDismissableLayer");
    expect(popover).toContain("LAYER_PRIORITY.POPOVER");
  });
});
