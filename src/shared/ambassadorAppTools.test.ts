import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SPARK_ROUTE_PRESETS } from "@/components/pages/help/helpKnowledgeHelpers";
import { resolveNotificationHref } from "@/layout/notificationBellApi";
import {
  AMBASSADOR_APP_TOOLS_ENABLED,
  AMBASSADOR_SIGN_IN_ENABLED,
  canOfferSignIn,
} from "@/shared/ambassadorAppTools";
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

describe("sign-in for people who are only ambassadors", () => {
  it("is switched off for them and nobody else", () => {
    expect(AMBASSADOR_SIGN_IN_ENABLED).toBe(false);
    expect(canOfferSignIn("ambassador")).toBe(false);
    expect(canOfferSignIn("Ambassador")).toBe(false);
    for (const role of ["client", "Client", "admin", "spark-admin", "member", "", null]) {
      expect(canOfferSignIn(role), String(role)).toBe(true);
    }
  });

  it("stays on for an ambassador who has another reason to sign in", () => {
    expect(canOfferSignIn("ambassador", true)).toBe(true);
    expect(canOfferSignIn("ambassador", false)).toBe(false);
  });

  it("hides every sign-in link and password button behind the switch", () => {
    const people = read("components/pages/people/SparkPeople.tsx");
    const buttons = people.split("handleResendMagicLink(p.email)").slice(0, -1);
    expect(buttons).toHaveLength(2);
    for (const before of buttons) {
      expect(before.slice(-200)).toContain(
        "canOfferSignIn(p.roleSlug, stillSignIn.has(p.uuid))",
      );
    }
    const users = read("users/UsersList.tsx");
    const at = users.indexOf("onClick={() => onChangePassword(row)}");
    expect(users.slice(at - 200, at)).toContain(
      'canOfferSignIn(row.role?.name, stillSignIn.has(row.uuid ?? ""))',
    );
    // Someone just invited as a client gets the button without a reload.
    expect(people).toContain("onInvited={reloadStillSignIn}");
  });

  it("adds ambassadors on People and Talent instead of inviting them", () => {
    const people = read("components/pages/people/InviteUserModal.tsx");
    expect(people).toContain(
      'const addingAmbassador = role === "ambassador" && !AMBASSADOR_SIGN_IN_ENABLED;',
    );
    expect(people).toContain("await addAmbassador({");
    // Clients and admins are still invited with a sign-in link.
    expect(people).toContain("Send invite →");
    expect(people).toContain("`Invite a ${role}.`");

    const talent = read("components/pages/talent/InviteNewBAModal.tsx");
    expect(talent).toContain("if (AMBASSADOR_SIGN_IN_ENABLED) invite();");
    expect(talent).toContain("else void add();");
    expect(read("components/pages/talent/SparkTalent.tsx")).toContain(
      'AMBASSADOR_SIGN_IN_ENABLED ? "+ Invite BA" : "+ Add ambassador"',
    );
  });
});
