import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import {
  normalizeTerritoryChains,
  normalizeTerritoryStates,
  US_STATE_CODES,
} from "@/shared/usStates";

export interface DigestTerritoryScope {
  states: string[];
  retailers: string[];
}

export interface ClientChannelWebhook {
  uuid: string;
  name: string;
  provider: string;
  url: string;
  urlPreview: string;
  events: string[];
  isActive: boolean;
  lastDeliveryAt: string | null;
  lastStatusCode: number | null;
  consecutiveFailures: number;
}

export interface WebhookEventOption {
  key: string;
  label: string;
  detail: string;
}

export const POPULAR_US_STATES: readonly string[] = [
  "CA",
  "TX",
  "FL",
  "NY",
  "IL",
  "GA",
  "CO",
  "WA",
  "AZ",
  "NC",
  "OH",
  "PA",
  "MA",
  "MI",
  "TN",
  "NJ",
  "VA",
  "OR",
];

export const SUGGESTED_RETAILERS: readonly string[] = [
  "Total Wine",
  "Whole Foods",
  "H-E-B",
  "Target",
  "Kroger",
  "Costco",
  "Sprouts",
  "Trader Joe's",
];

export const CLIENT_WEBHOOK_EVENTS: readonly WebhookEventOption[] = [
  {
    key: "recap.approved",
    label: "Recap approved",
    detail: "Posted when a field activation recap is approved for client review.",
  },
  {
    key: "request.created",
    label: "Request created",
    detail: "Posted when a new retail demo or event activation request is submitted.",
  },
  {
    key: "shelf.oos_detected",
    label: "Shelf OOS detected",
    detail: "Posted when an ambassador reports an out-of-stock SKU on shelf.",
  },
  {
    key: "event.completed",
    label: "Event completed",
    detail: "Posted when a scheduled field activation wraps up.",
  },
  {
    key: "invoice.sent",
    label: "Invoice sent",
    detail: "Posted when a new program invoice is issued.",
  },
];

export const DEFAULT_WEBHOOK_EVENTS: readonly string[] = [
  "recap.approved",
  "shelf.oos_detected",
];

export function parseStateTokens(raw: string): string[] {
  const parts = raw
    .split(/[\s,;]+/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => US_STATE_CODES.has(s));
  return normalizeTerritoryStates(parts);
}

export function parseRetailerTokens(raw: string): string[] {
  const parts = raw
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return normalizeTerritoryChains(parts);
}

export function toggleListValue(
  list: readonly string[],
  value: string,
): string[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];
}

export function detectWebhookProvider(
  rawUrl: string | null | undefined,
): "slack" | "teams" | "unknown" {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return "unknown";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === "hooks.slack.com" || host === "hooks.slack-gov.com") {
      return "slack";
    }
    if (
      host === "webhook.office.com" ||
      host.endsWith(".webhook.office.com") ||
      host.endsWith(".logic.azure.com") ||
      host.endsWith(".powerplatform.com") ||
      host === "outlook.office.com" ||
      host === "outlook.office365.com"
    ) {
      return "teams";
    }
  } catch {
    const lower = trimmed.toLowerCase();
    if (lower.includes("hooks.slack.com") || lower.includes("hooks.slack-gov.com")) {
      return "slack";
    }
    if (
      lower.includes("webhook.office.com") ||
      lower.includes("logic.azure.com") ||
      lower.includes("powerplatform.com") ||
      lower.includes("outlook.office")
    ) {
      return "teams";
    }
  }
  return "unknown";
}

export function formatWebhookProviderLabel(provider: string | null | undefined): string {
  const p = (provider ?? "").trim().toLowerCase();
  if (p === "slack") return "Slack";
  if (p === "teams" || p === "ms_teams" || p === "microsoft_teams") {
    return "Microsoft Teams";
  }
  return "Webhook";
}

export function formatWebhookDeliveryStatus(
  webhook: Pick<
    ClientChannelWebhook,
    "lastDeliveryAt" | "lastStatusCode" | "consecutiveFailures"
  >,
): { label: string; tone: "ok" | "warn" | "muted" } {
  if (webhook.consecutiveFailures > 0) {
    return {
      label: `${webhook.consecutiveFailures} consecutive failure${
        webhook.consecutiveFailures === 1 ? "" : "s"
      }${webhook.lastStatusCode ? ` (HTTP ${webhook.lastStatusCode})` : ""}`,
      tone: "warn",
    };
  }
  if (webhook.lastStatusCode != null) {
    const ok = webhook.lastStatusCode >= 200 && webhook.lastStatusCode < 300;
    return {
      label: ok
        ? `Last delivery HTTP ${webhook.lastStatusCode}`
        : `Last response HTTP ${webhook.lastStatusCode}`,
      tone: ok ? "ok" : "warn",
    };
  }
  if (webhook.lastDeliveryAt) {
    return { label: "Delivered", tone: "ok" };
  }
  return { label: "Not tested yet", tone: "muted" };
}

const WEBHOOK_FIELDS = `
  uuid
  name
  provider
  url
  urlPreview
  events
  isActive
  lastDeliveryAt
  lastStatusCode
  consecutiveFailures
`;

export async function fetchMyDigestTerritoryScope(): Promise<DigestTerritoryScope> {
  const res = await executeAuthenticatedGraphQL<{
    myDigestTerritoryScope?: DigestTerritoryScope | null;
  }>(
    `query MyDigestTerritoryScopeQuery {
      myDigestTerritoryScope {
        states
        retailers
      }
    }`,
    {},
    { operationKind: "query", bypassCache: true },
  );
  if (res.errors?.length) {
    throw new Error(res.errors[0].message || "Couldn't load territory filter.");
  }
  return {
    states: normalizeTerritoryStates(res.data?.myDigestTerritoryScope?.states ?? []),
    retailers: normalizeTerritoryChains(res.data?.myDigestTerritoryScope?.retailers ?? []),
  };
}

export async function saveMyDigestTerritoryScope(
  scope: DigestTerritoryScope,
): Promise<{ message: string; scope: DigestTerritoryScope }> {
  const res = await executeAuthenticatedGraphQL<{
    setMyDigestTerritoryScope?: {
      success: boolean;
      message: string;
      scope: DigestTerritoryScope;
    } | null;
  }>(
    `mutation SetMyDigestTerritoryScopeMutation($input: SetMyDigestTerritoryScopeInput!) {
      setMyDigestTerritoryScope(input: $input) {
        success
        message
        scope {
          states
          retailers
        }
      }
    }`,
    {
      input: {
        states: normalizeTerritoryStates(scope.states),
        retailers: normalizeTerritoryChains(scope.retailers),
      },
    },
    { operationKind: "mutation" },
  );
  if (res.errors?.length) {
    throw new Error(res.errors[0].message || "Couldn't save territory filter.");
  }
  const payload = res.data?.setMyDigestTerritoryScope;
  if (!payload?.success) {
    throw new Error(payload?.message || "Couldn't save territory filter.");
  }
  return {
    message: payload.message || "Territory filter saved.",
    scope: {
      states: normalizeTerritoryStates(payload.scope?.states ?? []),
      retailers: normalizeTerritoryChains(payload.scope?.retailers ?? []),
    },
  };
}

function isPermissionDeniedError(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes("permission") ||
    m.includes("forbidden") ||
    m.includes("not allowed") ||
    m.includes("unauthorized") ||
    m.includes("admin")
  );
}

export async function fetchClientChannelWebhooks(
  tenantId: string,
): Promise<{ permitted: boolean; webhooks: ClientChannelWebhook[] }> {
  const res = await executeAuthenticatedGraphQL<{
    clientChannelWebhooks?: ClientChannelWebhook[] | null;
  }>(
    `query ClientChannelWebhooksQuery($tenantId: ID!) {
      clientChannelWebhooks(tenantId: $tenantId) {
        ${WEBHOOK_FIELDS}
      }
    }`,
    { tenantId },
    { operationKind: "query", bypassCache: true },
  );
  if (res.errors?.length) {
    const msg = res.errors[0].message || "";
    if (isPermissionDeniedError(msg)) {
      return { permitted: false, webhooks: [] };
    }
    throw new Error(msg || "Couldn't load channel webhooks.");
  }
  return {
    permitted: true,
    webhooks: res.data?.clientChannelWebhooks ?? [],
  };
}

export async function upsertClientChannelWebhook(input: {
  tenantId: string;
  name: string;
  webhookUuid?: string | null;
  url?: string | null;
  events: string[];
  isActive: boolean;
}): Promise<{ message: string; webhook: ClientChannelWebhook | null }> {
  const res = await executeAuthenticatedGraphQL<{
    upsertClientChannelWebhook?: {
      success: boolean;
      message: string;
      webhook: ClientChannelWebhook | null;
    } | null;
  }>(
    `mutation UpsertClientChannelWebhookMutation($input: UpsertClientChannelWebhookInput!) {
      upsertClientChannelWebhook(input: $input) {
        success
        message
        webhook {
          ${WEBHOOK_FIELDS}
        }
      }
    }`,
    {
      input: {
        tenantId: input.tenantId,
        name: input.name.trim(),
        webhookUuid: input.webhookUuid || null,
        url: input.url?.trim() || null,
        events: input.events,
        isActive: input.isActive,
      },
    },
    { operationKind: "mutation" },
  );
  if (res.errors?.length) {
    throw new Error(res.errors[0].message || "Couldn't save channel webhook.");
  }
  const payload = res.data?.upsertClientChannelWebhook;
  if (!payload?.success) {
    throw new Error(payload?.message || "Couldn't save channel webhook.");
  }
  return {
    message: payload.message || "Channel webhook saved.",
    webhook: payload.webhook ?? null,
  };
}

export async function testClientChannelWebhook(
  tenantId: string,
  webhookUuid: string,
): Promise<{
  success: boolean;
  message: string;
  httpStatus: number | null;
  webhook: ClientChannelWebhook | null;
}> {
  const res = await executeAuthenticatedGraphQL<{
    testClientChannelWebhook?: {
      success: boolean;
      message: string;
      httpStatus: number | null;
      webhook: ClientChannelWebhook | null;
    } | null;
  }>(
    `mutation TestClientChannelWebhookMutation($tenantId: ID!, $webhookUuid: String!) {
      testClientChannelWebhook(tenantId: $tenantId, webhookUuid: $webhookUuid) {
        success
        message
        httpStatus
        webhook {
          ${WEBHOOK_FIELDS}
        }
      }
    }`,
    { tenantId, webhookUuid },
    { operationKind: "mutation" },
  );
  if (res.errors?.length) {
    throw new Error(res.errors[0].message || "Couldn't send test card.");
  }
  const payload = res.data?.testClientChannelWebhook;
  if (!payload) {
    throw new Error("Couldn't send test card.");
  }
  return {
    success: Boolean(payload.success),
    message: payload.message || (payload.success ? "Test card delivered." : "Delivery failed."),
    httpStatus: payload.httpStatus ?? null,
    webhook: payload.webhook ?? null,
  };
}

export async function deleteClientChannelWebhook(
  tenantId: string,
  webhookUuid: string,
): Promise<string> {
  const res = await executeAuthenticatedGraphQL<{
    deleteClientChannelWebhook?: {
      success: boolean;
      message: string;
    } | null;
  }>(
    `mutation DeleteClientChannelWebhookMutation($tenantId: ID!, $webhookUuid: String!) {
      deleteClientChannelWebhook(tenantId: $tenantId, webhookUuid: $webhookUuid) {
        success
        message
      }
    }`,
    { tenantId, webhookUuid },
    { operationKind: "mutation" },
  );
  if (res.errors?.length) {
    throw new Error(res.errors[0].message || "Couldn't remove channel webhook.");
  }
  const payload = res.data?.deleteClientChannelWebhook;
  if (!payload?.success) {
    throw new Error(payload?.message || "Couldn't remove channel webhook.");
  }
  return payload.message || "Channel webhook removed.";
}
