import { useAuthStore } from "@/store/authStore";

/**
 * Authenticated GraphQL fetch helper for batched Talent Directory readiness
 * checks and bulk compliance readiness nudges.
 *
 * Uses raw POST to `VITE_GRAPHQL_ENDPOINT` (matching `SparkSystemHealth.tsx`
 * and `eventPeekClient.ts`) so it requires zero Relay compiler steps and
 * degrades gracefully if readiness lookup fails or is unavailable.
 */

export interface AmbassadorReadiness {
  ambassadorId: string;
  ambassadorNumericId: number;
  isComplianceReady: boolean;
  missingIca: boolean;
  missingWingspan: boolean;
  missingBrandCert: boolean;
  readinessMissing: string[];
}

export interface BulkReadinessNudgeResult {
  success: boolean;
  message: string;
  sentCount: number;
  skippedCount: number;
}

export const AMBASSADORS_READINESS_QUERY = `
  query AmbassadorsReadiness($ambassadorIds: [ID!]!, $tenantId: ID) {
    ambassadorsReadiness(ambassadorIds: $ambassadorIds, tenantId: $tenantId) {
      ambassadorId
      ambassadorNumericId
      isComplianceReady
      missingIca
      missingWingspan
      missingBrandCert
      readinessMissing
    }
  }
`;

export const SEND_BULK_READINESS_NUDGE_MUTATION = `
  mutation SendBulkReadinessNudge($ambassadorIds: [ID!]!, $tenantId: ID) {
    sendBulkReadinessNudge(ambassadorIds: $ambassadorIds, tenantId: $tenantId) {
      success
      message
      sentCount
      skippedCount
    }
  }
`;

const MAX_READINESS_BATCH = 500;

function readStorage(key: string): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function buildAuthHeaders(): Record<string, string> {
  const store = useAuthStore.getState();
  const rawToken = readStorage("@token") ?? store.token ?? "";
  const token =
    rawToken && rawToken !== "null" && rawToken !== "undefined"
      ? rawToken.trim()
      : "";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `JWT ${token}`,
  };
  const tenantUuid = store.tenantUuid ?? readStorage("@tenantUuid");
  const membershipUuid = store.membershipUuid ?? readStorage("@membershipUuid");
  if (tenantUuid) headers["X-Spark-Tenant"] = tenantUuid;
  if (membershipUuid) headers["X-Spark-Membership"] = membershipUuid;
  return headers;
}

type GraphQLErrorItem = { message?: string };

async function postTalentGraphQL<TData>(
  query: string,
  variables: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<{ data: TData | null; errors: string[] }> {
  const endpoint = import.meta.env.VITE_GRAPHQL_ENDPOINT;
  if (!endpoint) {
    return { data: null, errors: ["GraphQL endpoint not configured."] };
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: buildAuthHeaders(),
    body: JSON.stringify({ query, variables }),
    signal,
  });
  if (!response.ok) {
    return {
      data: null,
      errors: [`Request failed with HTTP ${response.status}`],
    };
  }
  const json = (await response.json()) as {
    data?: TData | null;
    errors?: GraphQLErrorItem[];
  };
  const errors = Array.isArray(json.errors)
    ? json.errors
        .map((e) => (e?.message ?? "").trim())
        .filter((m): m is string => Boolean(m))
    : [];
  return { data: json.data ?? null, errors };
}

type AmbassadorsReadinessPayload = {
  ambassadorsReadiness?: ReadonlyArray<{
    ambassadorId?: string | null;
    ambassadorNumericId?: number | null;
    isComplianceReady?: boolean | null;
    missingIca?: boolean | null;
    missingWingspan?: boolean | null;
    missingBrandCert?: boolean | null;
    readinessMissing?: ReadonlyArray<string | null> | null;
  } | null> | null;
};

/**
 * Fetch batched compliance readiness for the given ambassador IDs.
 * Never throws on network/permission failures — returns `{ byId, failed: true }`
 * so the directory renders cleanly even if readiness cannot be loaded.
 */
export async function fetchAmbassadorsReadiness(
  ambassadorIds: readonly string[],
  tenantId?: string | null,
  options?: { signal?: AbortSignal },
): Promise<{ byId: Map<string, AmbassadorReadiness>; failed: boolean }> {
  const uniqueIds = Array.from(
    new Set(ambassadorIds.map((id) => id.trim()).filter(Boolean)),
  );
  const byId = new Map<string, AmbassadorReadiness>();
  if (uniqueIds.length === 0) {
    return { byId, failed: false };
  }

  let failed = false;
  for (let i = 0; i < uniqueIds.length; i += MAX_READINESS_BATCH) {
    const chunk = uniqueIds.slice(i, i + MAX_READINESS_BATCH);
    try {
      const res = await postTalentGraphQL<AmbassadorsReadinessPayload>(
        AMBASSADORS_READINESS_QUERY,
        {
          ambassadorIds: chunk,
          tenantId: tenantId || null,
        },
        options?.signal,
      );
      if (res.errors.length > 0 && !res.data?.ambassadorsReadiness) {
        failed = true;
        continue;
      }
      const rows = res.data?.ambassadorsReadiness ?? [];
      for (const row of rows) {
        if (!row?.ambassadorId) continue;
        const id = String(row.ambassadorId);
        byId.set(id, {
          ambassadorId: id,
          ambassadorNumericId: Number(row.ambassadorNumericId ?? 0),
          isComplianceReady: Boolean(row.isComplianceReady),
          missingIca: Boolean(row.missingIca),
          missingWingspan: Boolean(row.missingWingspan),
          missingBrandCert: Boolean(row.missingBrandCert),
          readinessMissing: (row.readinessMissing ?? [])
            .map((item) => (item ?? "").trim())
            .filter(Boolean),
        });
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") {
        throw err;
      }
      failed = true;
    }
  }

  return { byId, failed };
}

type BulkReadinessNudgePayload = {
  sendBulkReadinessNudge?: {
    success?: boolean | null;
    message?: string | null;
    sentCount?: number | null;
    skippedCount?: number | null;
  } | null;
};

/**
 * Send compliance readiness reminders (email + SMS) to selected ambassadors.
 * Backend caps at 100 ambassadors per request and skips already-ready /
 * uncontactable / suppressed ambassadors.
 */
export async function sendBulkReadinessNudge(
  ambassadorIds: readonly string[],
  tenantId?: string | null,
): Promise<BulkReadinessNudgeResult> {
  const uniqueIds = Array.from(
    new Set(ambassadorIds.map((id) => id.trim()).filter(Boolean)),
  );
  if (uniqueIds.length === 0) {
    return {
      success: false,
      message: "Select at least one ambassador to nudge.",
      sentCount: 0,
      skippedCount: 0,
    };
  }

  try {
    const res = await postTalentGraphQL<BulkReadinessNudgePayload>(
      SEND_BULK_READINESS_NUDGE_MUTATION,
      {
        ambassadorIds: uniqueIds,
        tenantId: tenantId || null,
      },
    );
    const payload = res.data?.sendBulkReadinessNudge;
    if (!payload) {
      return {
        success: false,
        message:
          res.errors[0] || "Could not send readiness reminders. Please try again.",
        sentCount: 0,
        skippedCount: 0,
      };
    }
    return {
      success: Boolean(payload.success),
      message: (payload.message ?? "").trim(),
      sentCount: Number(payload.sentCount ?? 0),
      skippedCount: Number(payload.skippedCount ?? 0),
    };
  } catch (err) {
    return {
      success: false,
      message:
        err instanceof Error && err.message
          ? err.message
          : "Could not send readiness reminders. Please try again.",
      sentCount: 0,
      skippedCount: 0,
    };
  }
}
