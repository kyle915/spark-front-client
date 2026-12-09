import { describe, expect, it } from "vitest";
import {
  detectWebhookProvider,
  formatWebhookDeliveryStatus,
  formatWebhookProviderLabel,
  parseRetailerTokens,
  parseStateTokens,
  toggleListValue,
} from "./digestTerritoryAndWebhooks";

describe("digestTerritoryAndWebhooks helpers", () => {
  it("parses and deduplicates US state codes and ignores invalid tokens", () => {
    expect(parseStateTokens("tx, ca; NY  invalid 99 tx")).toEqual([
      "TX",
      "CA",
      "NY",
    ]);
    expect(parseStateTokens("")).toEqual([]);
  });

  it("parses retailer tags case-insensitively and collapses whitespace", () => {
    expect(
      parseRetailerTokens("Total Wine,  Whole   Foods; total wine\nH-E-B"),
    ).toEqual(["Total Wine", "Whole Foods", "H-E-B"]);
  });

  it("toggles list values immutably", () => {
    expect(toggleListValue(["TX", "CA"], "FL")).toEqual(["TX", "CA", "FL"]);
    expect(toggleListValue(["TX", "CA"], "TX")).toEqual(["CA"]);
  });

  it("auto-detects Slack vs Microsoft Teams webhook URLs accurately", () => {
    expect(
      detectWebhookProvider("https://hooks.slack.com/services/T000/B000/XXXX"),
    ).toBe("slack");
    expect(
      detectWebhookProvider("https://hooks.slack-gov.com/services/T1/B1/KEY"),
    ).toBe("slack");
    expect(
      detectWebhookProvider(
        "https://contoso.webhook.office.com/webhookb2/abc/IncomingWebhook/def",
      ),
    ).toBe("teams");
    expect(
      detectWebhookProvider(
        "https://prod-12.westus.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke",
      ),
    ).toBe("teams");
    expect(detectWebhookProvider("https://example.com/hook")).toBe("unknown");
    expect(formatWebhookProviderLabel("slack")).toBe("Slack");
    expect(formatWebhookProviderLabel("teams")).toBe("Microsoft Teams");
    expect(formatWebhookProviderLabel("other")).toBe("Webhook");
  });

  it("formats webhook delivery health states cleanly", () => {
    expect(
      formatWebhookDeliveryStatus({
        lastDeliveryAt: null,
        lastStatusCode: null,
        consecutiveFailures: 0,
      }),
    ).toEqual({ label: "Not tested yet", tone: "muted" });

    expect(
      formatWebhookDeliveryStatus({
        lastDeliveryAt: "2026-12-09T06:00:00Z",
        lastStatusCode: 200,
        consecutiveFailures: 0,
      }),
    ).toEqual({ label: "Last delivery HTTP 200", tone: "ok" });

    expect(
      formatWebhookDeliveryStatus({
        lastDeliveryAt: "2026-12-09T06:00:00Z",
        lastStatusCode: 500,
        consecutiveFailures: 3,
      }),
    ).toEqual({ label: "3 consecutive failures (HTTP 500)", tone: "warn" });
  });
});
