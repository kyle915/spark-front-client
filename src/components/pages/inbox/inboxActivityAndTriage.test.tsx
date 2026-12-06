import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  filterClientFeedbackItems,
  parseInboxHubStream,
} from "./inboxListFilters";

const ROOT = resolve(__dirname, "../../../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Unified Inbox & Activity hub + Full-width 2-pane triage", () => {
  it("parses Inbox & Activity hub stream query params cleanly", () => {
    expect(parseInboxHubStream(null)).toBe("needs_you");
    expect(parseInboxHubStream("")).toBe("needs_you");
    expect(parseInboxHubStream("activity")).toBe("activity");
    expect(parseInboxHubStream("alerts")).toBe("activity");
    expect(parseInboxHubStream("feedback")).toBe("feedback");
    expect(parseInboxHubStream("client_feedback")).toBe("feedback");
  });

  it("filters client feedback items by open, resolved, and looks_good states", () => {
    const rows = [
      { id: "1", status: "has_feedback", resolutionNote: "" },
      { id: "2", status: "need_more_photos", resolutionNote: "Added store photos" },
      { id: "3", status: "looks_good", resolutionNote: "" },
    ];
    expect(filterClientFeedbackItems(rows, "all")).toHaveLength(3);
    expect(filterClientFeedbackItems(rows, "open").map((r) => r.id)).toEqual(["1"]);
    expect(filterClientFeedbackItems(rows, "resolved").map((r) => r.id)).toEqual(["2"]);
    expect(filterClientFeedbackItems(rows, "looks_good").map((r) => r.id)).toEqual(["3"]);
  });

  it("moves Inbox & Activity out of Insights and merges Alerts into one synced sidebar badge", () => {
    const sidebar = read("src/layout/SparkSidebar.tsx");
    expect(sidebar).toContain('label: "Inbox & Activity"');
    expect(sidebar).toContain('if (it.to === "/inbox" && counts.alertsUnread > 0)');
    expect(sidebar).not.toContain('if (it.to === "/alerts"');
    expect(sidebar).not.toContain('to: "/alerts"');

    // Insights / Analytics section should be purely analytics (no Inbox item inside it)
    const analyticsSectionMatch = sidebar.match(
      /title:\s*"Analytics"[\s\S]*?title:\s*"Workspace"/,
    );
    expect(analyticsSectionMatch?.[0]).toBeTruthy();
    expect(analyticsSectionMatch?.[0]).not.toContain('to: "/inbox"');

    const routes = read("src/routes/AppRoutes.tsx");
    expect(routes).toContain('<Navigate to="/inbox?tab=activity" replace />');
  });

  it("replaces legacy raw fetch() mutations and uppercase SLA chips in SparkInbox", () => {
    const inbox = read("src/components/pages/inbox/SparkInbox.tsx");
    expect(inbox).not.toContain("fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT");
    expect(inbox).not.toContain("SLA BREACH · OPEN >72H");
    expect(inbox).toContain("ApproveRequestMutation");
    expect(inbox).toContain("DeclineRequestMutation");
    expect(inbox).toContain("Inbox & Activity");
    expect(inbox).toContain("Needs You");
    expect(inbox).toContain("Recent Activity");
    expect(inbox).toContain("Client Feedback");
    expect(inbox).toContain("space-y-5 w-full");
    expect(inbox).not.toContain("max-w-4xl");
  });

  it("expands Client Approvals into a full-width 2-pane triage view and widens Today, Calendar, and Upcoming", () => {
    const clientApprovals = read(
      "src/components/pages/approvals/SparkClientApprovals.tsx",
    );
    expect(clientApprovals).toContain("space-y-6 w-full");
    expect(clientApprovals).not.toContain("max-w-4xl");
    expect(clientApprovals).toContain("ApprovalStoreTriagePane");

    const triagePane = read(
      "src/components/pages/approvals/ApprovalStoreTriagePane.tsx",
    );
    expect(triagePane).toContain("Live store performance");
    expect(triagePane).toContain("Past recap history");
    expect(triagePane).toContain("LazyLocationMap");
    expect(triagePane).toContain("StoreProfileQuery");

    const today = read("src/components/pages/today/SparkToday.tsx");
    expect(today).toContain("space-y-5 w-full");
    expect(today).not.toContain("max-w-7xl");

    const calendar = read("src/components/pages/calendar/SparkCalendar.tsx");
    expect(calendar).toContain("space-y-5 w-full");
    expect(calendar).not.toContain("max-w-7xl");
    expect(calendar).toContain("Day agenda");

    const upcoming = read(
      "src/components/pages/upcoming/SparkUpcomingEvents.tsx",
    );
    expect(upcoming).toContain("space-y-5 w-full");
    expect(upcoming).not.toContain("max-w-7xl");
  });
});
