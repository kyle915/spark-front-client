import { describe, expect, it } from "vitest";
import {
  buildQuickEditStatusOptions,
  computePopoverPosition,
  formatQuickEditTimeRange,
  hasBlockingOverlay,
  isEditableElement,
  isInteractiveControl,
  patchRequestAndEventInStore,
  resolveTrackerKeyAction,
  stepTrackerFocusIndex,
} from "./trackerKeyboardNav";

type FakeRecord = {
  id: string;
  type: string;
  values: Record<string, unknown>;
  links: Record<string, FakeRecord>;
  setValue: (val: unknown, key: string) => void;
  setLinkedRecord: (rec: FakeRecord, key: string) => void;
};

function makeFakeStore(records: Record<string, FakeRecord>) {
  return {
    get: (id: string) => records[id] ?? null,
    create: (id: string, type: string): FakeRecord => {
      const rec: FakeRecord = {
        id,
        type,
        values: {},
        links: {},
        setValue(val, key) {
          this.values[key] = val;
        },
        setLinkedRecord(linked, key) {
          this.links[key] = linked;
        },
      };
      records[id] = rec;
      return rec;
    },
  };
}

function makeFakeRecord(
  id: string,
  type: string,
  links: Record<string, FakeRecord> = {},
): FakeRecord {
  return {
    id,
    type,
    values: {},
    links,
    setValue(val, key) {
      this.values[key] = val;
    },
    setLinkedRecord(linked, key) {
      this.links[key] = linked;
    },
  };
}

describe("trackerKeyboardNav", () => {
  it("steps and clamps focus index within [0, total - 1]", () => {
    expect(stepTrackerFocusIndex(-1, 0, 1)).toBe(-1);
    expect(stepTrackerFocusIndex(0, 0, -1)).toBe(-1);
    expect(stepTrackerFocusIndex(-1, 4, 1)).toBe(0);
    expect(stepTrackerFocusIndex(-1, 4, -1)).toBe(3);
    expect(stepTrackerFocusIndex(0, 4, -1)).toBe(0);
    expect(stepTrackerFocusIndex(0, 4, 1)).toBe(1);
    expect(stepTrackerFocusIndex(3, 4, 1)).toBe(3);
    expect(stepTrackerFocusIndex(3, 4, -1)).toBe(2);
  });

  it("identifies editable elements and interactive controls safely", () => {
    expect(isEditableElement({ tagName: "INPUT" } as unknown as EventTarget)).toBe(
      true,
    );
    expect(
      isEditableElement({ tagName: "TEXTAREA" } as unknown as EventTarget),
    ).toBe(true);
    expect(
      isEditableElement({ tagName: "SELECT" } as unknown as EventTarget),
    ).toBe(true);
    expect(
      isEditableElement({
        tagName: "DIV",
        isContentEditable: true,
      } as unknown as EventTarget),
    ).toBe(true);
    expect(
      isEditableElement({
        tagName: "SPAN",
        closest: (sel: string) =>
          sel.includes("contenteditable") ? ({} as Element) : null,
      } as unknown as EventTarget),
    ).toBe(true);
    expect(isEditableElement({ tagName: "BODY" } as unknown as EventTarget)).toBe(
      false,
    );

    expect(
      isInteractiveControl({ tagName: "BUTTON" } as unknown as EventTarget),
    ).toBe(true);
    expect(isInteractiveControl({ tagName: "A" } as unknown as EventTarget)).toBe(
      true,
    );
    expect(
      isInteractiveControl({
        tagName: "SPAN",
        getAttribute: (name: string) => (name === "role" ? "menuitem" : null),
      } as unknown as EventTarget),
    ).toBe(true);
    expect(
      isInteractiveControl({
        tagName: "SPAN",
        closest: (sel: string) =>
          sel.includes('[role="option"]') ? ({} as Element) : null,
      } as unknown as EventTarget),
    ).toBe(true);
    expect(
      isInteractiveControl({ tagName: "TR" } as unknown as EventTarget),
    ).toBe(false);
  });

  it("detects blocking overlays from DOM querySelector", () => {
    expect(hasBlockingOverlay(null)).toBe(false);
    expect(
      hasBlockingOverlay({
        querySelector: () => null,
      }),
    ).toBe(false);
    expect(
      hasBlockingOverlay({
        querySelector: (selector: string) =>
          selector.includes('[role="dialog"]') ? ({} as Element) : null,
      }),
    ).toBe(true);
  });

  it("resolves j/k/ArrowDown/ArrowUp/Space/Enter/x and suppresses inside guards", () => {
    const cleanTarget = { tagName: "DIV" } as unknown as EventTarget;
    const noOverlayDoc = { querySelector: () => null };

    expect(
      resolveTrackerKeyAction(
        { key: "j", target: cleanTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBe("next");
    expect(
      resolveTrackerKeyAction(
        { key: "ArrowDown", target: cleanTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBe("next");
    expect(
      resolveTrackerKeyAction(
        { key: "k", target: cleanTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBe("prev");
    expect(
      resolveTrackerKeyAction(
        { key: "ArrowUp", target: cleanTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBe("prev");
    expect(
      resolveTrackerKeyAction(
        { key: " ", target: cleanTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBe("peek");
    expect(
      resolveTrackerKeyAction(
        { key: "Enter", target: cleanTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBe("peek");
    expect(
      resolveTrackerKeyAction(
        { key: "x", target: cleanTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBe("toggle_select");

    // Disabled selection suppresses x
    expect(
      resolveTrackerKeyAction(
        { key: "x", target: cleanTarget },
        { selectionEnabled: false, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBeNull();

    // Empty rows suppresses all shortcuts
    expect(
      resolveTrackerKeyAction(
        { key: "j", target: cleanTarget },
        { selectionEnabled: true, rowCount: 0, document: noOverlayDoc },
      ),
    ).toBeNull();

    // Modifiers suppress shortcuts
    expect(
      resolveTrackerKeyAction(
        { key: "k", metaKey: true, target: cleanTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBeNull();
    expect(
      resolveTrackerKeyAction(
        { key: "x", ctrlKey: true, target: cleanTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBeNull();
    expect(
      resolveTrackerKeyAction(
        { key: "j", altKey: true, target: cleanTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBeNull();

    // Editable target suppresses all shortcuts
    expect(
      resolveTrackerKeyAction(
        { key: "j", target: { tagName: "INPUT" } as unknown as EventTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBeNull();

    // Interactive controls suppress Space/Enter/x
    const btnTarget = { tagName: "BUTTON" } as unknown as EventTarget;
    expect(
      resolveTrackerKeyAction(
        { key: " ", target: btnTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBeNull();
    expect(
      resolveTrackerKeyAction(
        { key: "Enter", target: btnTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBeNull();
    expect(
      resolveTrackerKeyAction(
        { key: "x", target: btnTarget },
        { selectionEnabled: true, rowCount: 4, document: noOverlayDoc },
      ),
    ).toBeNull();

    // Blocking overlay (React state or DOM dialog/CommandPalette) suppresses shortcuts
    expect(
      resolveTrackerKeyAction(
        { key: "j", target: cleanTarget },
        {
          selectionEnabled: true,
          blockingOverlayOpen: true,
          rowCount: 4,
          document: noOverlayDoc,
        },
      ),
    ).toBeNull();
    expect(
      resolveTrackerKeyAction(
        { key: "x", target: cleanTarget },
        {
          selectionEnabled: true,
          rowCount: 4,
          document: { querySelector: () => ({}) as Element },
        },
      ),
    ).toBeNull();
  });

  it("builds deduplicated status options and formats quick-edit time ranges", () => {
    expect(buildQuickEditStatusOptions("pending")).toEqual([
      { value: "pending", label: "Pending" },
      { value: "approved", label: "Approved" },
      { value: "declined", label: "Declined" },
    ]);
    expect(buildQuickEditStatusOptions("queue")).toEqual([
      { value: "queue", label: "Queue for Ignite" },
      { value: "approved", label: "Approved" },
      { value: "declined", label: "Declined" },
    ]);
    expect(buildQuickEditStatusOptions("approved")).toEqual([
      { value: "approved", label: "Approved" },
      { value: "declined", label: "Declined" },
    ]);
    expect(buildQuickEditStatusOptions("scheduled")).toEqual([
      { value: "scheduled", label: "Scheduled" },
      { value: "declined", label: "Declined" },
    ]);

    expect(formatQuickEditTimeRange("13:00", "17:00")).toBe("1p–5p");
    expect(formatQuickEditTimeRange("11:30", "14:45")).toBe("11:30a–2:45p");
  });

  it("clamps quick-edit popover coordinates inside viewport bounds", () => {
    const posRightBottom = computePopoverPosition(
      { top: 760, bottom: 784, left: 1180, right: 1250, width: 70, height: 24 },
      { width: 312, height: 320 },
      { width: 1280, height: 800 },
    );
    expect(posRightBottom.left).toBe(1280 - 312 - 12);
    expect(posRightBottom.top).toBe(760 - 320 - 6);

    const posTopLeft = computePopoverPosition(
      { top: 4, bottom: 28, left: 2, right: 72, width: 70, height: 24 },
      { width: 312, height: 320 },
      { width: 1280, height: 800 },
    );
    expect(posTopLeft.left).toBe(12);
    expect(posTopLeft.top).toBe(34);
  });

  it("patches Request, RequestType, and Event records in Relay store without mutating shared status nodes", () => {
    const sharedPending = makeFakeRecord("RequestStatus:pending", "RequestStatus");
    sharedPending.values = { slug: "pending", name: "Pending" };

    const reqRecord = makeFakeRecord("Request:UmVxdWVzdDoxMDEx", "Request", {
      status: sharedPending,
    });
    const evRecord = makeFakeRecord("Event:RXZlbnQ6MTAxMQ==", "Event");
    const store = makeFakeStore({
      "Request:UmVxdWVzdDoxMDEx": reqRecord,
      "Event:RXZlbnQ6MTAxMQ==": evRecord,
    });

    patchRequestAndEventInStore(
      store as unknown as Parameters<typeof patchRequestAndEventInStore>[0],
      {
        requestId: "UmVxdWVzdDoxMDEx",
        eventId: "RXZlbnQ6MTAxMQ==",
        date: "2026-12-12",
        startTime: "13:00",
        endTime: "17:00",
        statusSlug: "approved",
      },
    );

    expect(reqRecord.values.date).toBe("2026-12-12");
    expect(reqRecord.values.startTime).toBe("2026-12-12T13:00:00");
    expect(reqRecord.values.endTime).toBe("2026-12-12T17:00:00");
    expect(reqRecord.links.status.values.slug).toBe("approved");
    expect(sharedPending.values.slug).toBe("pending");

    expect(evRecord.values.date).toBe("2026-12-12");
    expect(evRecord.values.startTime).toBe("2026-12-12T13:00:00");
    expect(evRecord.values.endTime).toBe("2026-12-12T17:00:00");

    // Also verify RequestType:<id> getDataID resolution (E2E mock compatibility)
    const mockTypeRecord = makeFakeRecord("RequestType:UmVxdWVzdDoy", "RequestType");
    const mockStore = makeFakeStore({
      "RequestType:UmVxdWVzdDoy": mockTypeRecord,
    });
    patchRequestAndEventInStore(
      mockStore as unknown as Parameters<typeof patchRequestAndEventInStore>[0],
      {
        requestId: "UmVxdWVzdDoy",
        statusSlug: "declined",
        declineReason: "Out of stock",
      },
    );
    expect(mockTypeRecord.links.status.values.slug).toBe("declined");
    expect(mockTypeRecord.values.declineReason).toBe("Out of stock");
  });
});
