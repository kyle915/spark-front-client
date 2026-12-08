import { describe, expect, it } from "vitest";
import { resolvePeopleTab } from "./peopleRoutingHelpers";
import { resolveRecapQuickPeekKey } from "@/recap/recapQuickPeek";
import { isPublicFieldPath, rescueClaimPublicUrl } from "@/utils/publicHosts";
import {
  detectWebhookWireFormat,
  webhookFormatBadgeLabel,
} from "@/pilot/webhookFormatBadge";

describe("Track B Ops Throughput & Zero-Touch Dispatch helpers", () => {
  it("routes /people?tab=compliance cleanly while preserving existing tabs", () => {
    expect(resolvePeopleTab("")).toBe("people");
    expect(resolvePeopleTab("?tab=people")).toBe("people");
    expect(resolvePeopleTab("?tab=routing")).toBe("routing");
    expect(resolvePeopleTab("?tab=notifications")).toBe("routing");
    expect(resolvePeopleTab("?tab=compliance")).toBe("compliance");
    expect(resolvePeopleTab("?tab=credentials")).toBe("compliance");
  });

  it("maps D shortcut to decline in Recap Quick Peek only when permitted", () => {
    expect(
      resolveRecapQuickPeekKey({
        key: "d",
        canApprove: true,
        canDecline: true,
        canShare: true,
      }),
    ).toBe("decline");

    expect(
      resolveRecapQuickPeekKey({
        key: "D",
        canApprove: true,
        canDecline: false,
        canShare: true,
      }),
    ).toBeNull();

    expect(
      resolveRecapQuickPeekKey({
        key: "d",
        isTypingTarget: true,
        canApprove: true,
        canDecline: true,
        canShare: true,
      }),
    ).toBeNull();
  });

  it("treats /rescue/:token as a lightweight public field path", () => {
    expect(isPublicFieldPath("/rescue/abc.123")).toBe(true);
    expect(isPublicFieldPath("/rescue")).toBe(true);
    expect(rescueClaimPublicUrl("tok-99")).toContain("/rescue/tok-99");
  });

  it("detects Slack Block Kit and MS Teams Adaptive Card webhook URLs", () => {
    expect(
      detectWebhookWireFormat("https://hooks.slack.com/services/T000/B000/XXXX"),
    ).toBe("slack");
    expect(
      webhookFormatBadgeLabel(
        detectWebhookWireFormat("https://hooks.slack.com/services/T000/B000/XXXX"),
      ),
    ).toBe("Slack Block Kit");

    expect(
      detectWebhookWireFormat(
        "https://org.webhook.office.com/webhookb2/abc/IncomingWebhook/123",
      ),
    ).toBe("teams");
    expect(
      detectWebhookWireFormat(
        "https://prod-12.westus.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke",
      ),
    ).toBe("teams");
    expect(
      webhookFormatBadgeLabel(
        detectWebhookWireFormat("https://org.webhook.office.com/webhookb2/abc"),
      ),
    ).toBe("MS Teams Card");

    expect(
      detectWebhookWireFormat("https://hooks.zapier.com/hooks/catch/123/abc"),
    ).toBe("json");
    expect(
      webhookFormatBadgeLabel(
        detectWebhookWireFormat("https://hooks.zapier.com/hooks/catch/123/abc"),
      ),
    ).toBeNull();
  });
});
