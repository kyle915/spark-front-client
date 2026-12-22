import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SPARK_ROUTE_PRESETS } from "@/components/pages/help/helpKnowledgeHelpers";
import { resolveNotificationHref } from "@/layout/notificationBellApi";
import { AMBASSADOR_APP_TOOLS_ENABLED } from "@/shared/ambassadorAppTools";
import { COMMUNICATION_HUB_TABS } from "@/shared/sparkHubNav";

const read = (rel: string) =>
  readFileSync(resolve(__dirname, "..", rel), "utf8");

/** The switch must sit just before the thing it hides. */
const guarded = (src: string, needle: string, within = 400) => {
  const at = src.indexOf(needle);
  expect(at, needle).toBeGreaterThan(-1);
  expect(src.slice(Math.max(0, at - within), at), needle).toContain(
    "AMBASSADOR_APP_TOOLS_ENABLED",
  );
};

describe("tools that only reached ambassadors through the retired phone app", () => {
  it("are switched off", () => {
    expect(AMBASSADOR_APP_TOOLS_ENABLED).toBe(false);
  });

  it("leave Inbox and Announcements in the Inbox tabs, without Chat", () => {
    expect(COMMUNICATION_HUB_TABS.map((t) => t.label)).toEqual([
      "Inbox",
      "Announcements",
    ]);
  });

  it("send old chat notifications to the Inbox and drop Chat from help links", () => {
    expect(
      resolveNotificationHref(
        { kind: "", dataJson: JSON.stringify({ screen: "chat" }) },
        { isAdmin: true },
      ),
    ).toBe("/inbox");
    expect(SPARK_ROUTE_PRESETS.map((r) => r.path)).not.toContain("/chat");
  });

  it("hide every way into Chat and the sign-in list", () => {
    guarded(read("layout/SparkSidebar.tsx"), 'to: "/chat"');
    guarded(read("layout/CommandPalette.tsx"), 'to: "/chat"');
    guarded(read("routes/AppRoutes.tsx"), "<SparkChatPage />");
    guarded(read("components/pages/help/SparkHelpKnowledgePage.tsx"), 'to="/chat"');
    guarded(read("components/pages/staffing/SparkLiveBoard.tsx"), "/chat?q=");
    guarded(
      read("components/pages/jobs/SparkJobDetail.tsx"),
      "onClick={() => messageApplicant(",
    );
    guarded(read("components/pages/talent/BAProfileModal.tsx"), "onClick={openDM}");
    guarded(read("components/pages/people/SparkPeople.tsx"), "<BaActivationPanel />");
  });

  it("never say a held recap was sent to the ambassador", () => {
    const src = read("recap/SparkRecapView.tsx");
    guarded(src, "commitOpenChatThread({", 900);
    guarded(src, '"Notify ambassador in Spark chat"', 200);
    guarded(src, '"Send back to BA"', 200);
    expect(src).toContain("Text or email them to the ambassador.");
    expect(src).toContain("the note couldn't be copied");
  });
});
