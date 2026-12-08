export type NativeWebhookFormat = "slack" | "teams" | "json";

/**
 * Mirrors backend `pilot/webhook_cards.py` URL detection so Spark's webhook &
 * regional-alert UIs display the active native card format automatically.
 */
export function detectWebhookWireFormat(
  rawUrl: string | null | undefined,
): NativeWebhookFormat {
  const value = (rawUrl ?? "").trim();
  if (!value) return "json";
  try {
    const host = new URL(value).hostname.toLowerCase();
    if (host === "hooks.slack.com" || host === "hooks.slack-gov.com") {
      return "slack";
    }
    if (
      host.endsWith(".webhook.office.com") ||
      host.endsWith(".logic.azure.com") ||
      host.endsWith(".powerplatform.com") ||
      host.endsWith(".api.powerplatform.com")
    ) {
      return "teams";
    }
  } catch {
    return "json";
  }
  return "json";
}

export function webhookFormatBadgeLabel(format: NativeWebhookFormat): string | null {
  if (format === "slack") return "Slack Block Kit";
  if (format === "teams") return "MS Teams Card";
  return null;
}
