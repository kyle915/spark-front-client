/**
 * Ignite Admin REST client for `/api/admin/ops/*` endpoints:
 *  - POST /api/admin/ops/workspace-preview
 *  - GET/POST /api/admin/ops/field-markets
 *  - GET /api/admin/ops/system-ops-summary
 */

export interface FieldMarketRow {
  key: string;
  label: string;
  managerName: string;
  managerEmail: string;
  managerPhone: string;
}

export interface WorkspacePreviewResponse {
  ok: boolean;
  mode: "seed" | "purge";
  apply: boolean;
  tenant: string;
  counts?: Record<string, number>;
  wouldCreate?: Record<string, number>;
  suppressedOutbound?: Record<string, number>;
  marker?: string;
}

export interface SystemOpsSummary {
  photoLibrary: {
    tagged: number;
    excluded: number;
    unreadable: number;
    excludedReasons: Array<{ status: string; reason: string; count: number }>;
  };
  opsQueue: {
    brandsWithPending: number;
    approvals: number;
    overdueApprovals72h: number;
    recaps: number;
    overdueRecaps24h: number;
    walkups: number;
    receipts: number;
    awaitingPayoutReceipts: number;
  };
}

function apiOrigin(): string {
  const endpoint = (import.meta.env.VITE_GRAPHQL_ENDPOINT ?? "").trim();
  if (!endpoint) return "";
  try {
    return new URL(endpoint).origin;
  } catch {
    return "";
  }
}

function authHeader(): Record<string, string> {
  try {
    const token = window.localStorage.getItem("@token") ?? "";
    return token ? { Authorization: `JWT ${token}` } : {};
  } catch {
    return {};
  }
}

async function readErrorMessage(resp: Response, fallback: string): Promise<string> {
  try {
    const body = (await resp.json()) as { message?: string; error?: string };
    if (body?.message) return body.message;
    if (body?.error) return body.error;
  } catch {
    /* ignore malformed JSON */
  }
  return `${fallback} (${resp.status})`;
}

export async function runWorkspacePreview(params: {
  tenantId: string;
  mode: "seed" | "purge";
  apply: boolean;
}): Promise<WorkspacePreviewResponse> {
  const resp = await fetch(`${apiOrigin()}/api/admin/ops/workspace-preview`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...authHeader(),
    },
    body: JSON.stringify(params),
  });
  if (!resp.ok) {
    throw new Error(await readErrorMessage(resp, "Workspace preview request failed"));
  }
  return (await resp.json()) as WorkspacePreviewResponse;
}

export async function fetchFieldMarkets(tenantId: string): Promise<FieldMarketRow[]> {
  const url = `${apiOrigin()}/api/admin/ops/field-markets?tenantId=${encodeURIComponent(tenantId)}`;
  const resp = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      ...authHeader(),
    },
  });
  if (!resp.ok) {
    throw new Error(await readErrorMessage(resp, "Could not load field markets"));
  }
  const body = (await resp.json()) as { markets?: FieldMarketRow[] };
  return Array.isArray(body.markets) ? body.markets : [];
}

export async function saveFieldMarkets(
  tenantId: string,
  markets: FieldMarketRow[],
): Promise<FieldMarketRow[]> {
  const resp = await fetch(`${apiOrigin()}/api/admin/ops/field-markets`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...authHeader(),
    },
    body: JSON.stringify({ tenantId, markets }),
  });
  if (!resp.ok) {
    throw new Error(await readErrorMessage(resp, "Could not save field markets"));
  }
  const body = (await resp.json()) as { markets?: FieldMarketRow[] };
  return Array.isArray(body.markets) ? body.markets : [];
}

export async function fetchSystemOpsSummary(): Promise<SystemOpsSummary> {
  const resp = await fetch(`${apiOrigin()}/api/admin/ops/system-ops-summary`, {
    method: "GET",
    headers: {
      Accept: "application/json",
      ...authHeader(),
    },
  });
  if (!resp.ok) {
    throw new Error(await readErrorMessage(resp, "Could not load ops summary"));
  }
  const body = (await resp.json()) as Partial<SystemOpsSummary>;
  return {
    photoLibrary: body.photoLibrary ?? {
      tagged: 0,
      excluded: 0,
      unreadable: 0,
      excludedReasons: [],
    },
    opsQueue: body.opsQueue ?? {
      brandsWithPending: 0,
      approvals: 0,
      overdueApprovals72h: 0,
      recaps: 0,
      overdueRecaps24h: 0,
      walkups: 0,
      receipts: 0,
      awaitingPayoutReceipts: 0,
    },
  };
}
