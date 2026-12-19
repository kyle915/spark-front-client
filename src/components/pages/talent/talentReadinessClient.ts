import { postGql } from "@/api/httpClient";

/**
 * Authenticated GraphQL fetch helper for batched Talent Directory readiness
 * checks and bulk compliance readiness nudges.
 *
 * Uses shared `postGql` so it requires zero Relay compiler steps, gets
 * single-flight JWT refresh + tenant headers, and degrades gracefully if
 * readiness lookup fails or is unavailable.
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
      const data = await postGql<AmbassadorsReadinessPayload | null>(
        AMBASSADORS_READINESS_QUERY,
        {
          ambassadorIds: chunk,
          tenantId: tenantId || null,
        },
        options?.signal ? { signal: options.signal } : undefined,
      );
      const rows = data?.ambassadorsReadiness ?? [];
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
    const data = await postGql<BulkReadinessNudgePayload | null>(
      SEND_BULK_READINESS_NUDGE_MUTATION,
      {
        ambassadorIds: uniqueIds,
        tenantId: tenantId || null,
      },
    );
    const payload = data?.sendBulkReadinessNudge;
    if (!payload) {
      return {
        success: false,
        message: "Could not send readiness reminders. Please try again.",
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
