import { useAuthStore } from "@/store/authStore";

export type StreamBrandChatSource = {
  readonly tool: string;
  readonly label: string;
  readonly detail: string;
  readonly link: string;
  readonly linkLabel: string;
};

export type StreamBrandChatLink = {
  readonly label: string;
  readonly url: string;
};

export type StreamBrandChatTurn = {
  readonly id: string;
  readonly conversationId: string;
  readonly question: string;
  readonly answer: string;
  readonly status: string;
  readonly sources: readonly StreamBrandChatSource[];
  readonly links: readonly StreamBrandChatLink[];
  readonly createdAt: string;
};

export type StreamBrandChatReply = {
  readonly ok: boolean;
  readonly reason: string | null;
  readonly conversationId: string | null;
  readonly questionsPerHour?: number;
  readonly questionsLeftThisHour: number;
  readonly turn: StreamBrandChatTurn | null;
};

export type StreamBrandChatCallbacks = {
  onStatus?: (label: string, stage?: string, tool?: string) => void;
  onDelta?: (text: string) => void;
  onConversationId?: (id: string) => void;
};

export type StreamBrandChatResult =
  | {
      readonly kind: "reply";
      readonly reply: StreamBrandChatReply;
    }
  | {
      readonly kind: "aborted";
    }
  | {
      readonly kind: "http_error";
      readonly status: number;
      readonly code: string | null;
      readonly message: string;
      readonly retryAfterSec: number | null;
      readonly fallbackEligible: boolean;
    }
  | {
      readonly kind: "stream_interrupted";
      readonly partialText: string;
      readonly conversationId: string | null;
    };

const FALLBACK_ELIGIBLE_HTTP_STATUSES = new Set([404, 405, 502, 503]);

const UTF8_LATIN1_RUN_RE = /[\u00c2-\u00f4][\u0080-\u00bf]+/g;
const MOJIBAKE_MARKERS = ["\u00e2\u0080", "\u00e2\u0086", "\u00c3", "\u00c2"] as const;

/**
 * Losslessly repairs UTF-8 byte sequences that were previously mis-decoded as
 * ISO-8859-1 (e.g. `Iâ€™m` -> `I’m`), leaving normal Unicode untouched.
 */
export function repairMojibakeText(text: string): string {
  if (!text || !MOJIBAKE_MARKERS.some((marker) => text.includes(marker))) {
    return text;
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  return text.replace(UTF8_LATIN1_RUN_RE, (chunk) => {
    const bytes = new Uint8Array(chunk.length);
    for (let i = 0; i < chunk.length; i += 1) {
      const code = chunk.charCodeAt(i);
      if (code > 0xff) return chunk;
      bytes[i] = code;
    }
    try {
      return decoder.decode(bytes);
    } catch {
      return chunk;
    }
  });
}

function parseRetryAfterHeader(
  headerValue: string | null,
  body: Record<string, unknown> | null,
): number | null {
  if (headerValue) {
    const trimmed = headerValue.trim();
    if (/^\d+$/.test(trimmed)) {
      const secs = Number.parseInt(trimmed, 10);
      if (Number.isFinite(secs) && secs > 0) return secs;
    } else {
      const targetMs = Date.parse(trimmed);
      if (Number.isFinite(targetMs)) {
        const diffSec = Math.ceil((targetMs - Date.now()) / 1000);
        if (diffSec > 0) return diffSec;
      }
    }
  }
  const rawBodyRetry = body?.retryAfterSec ?? body?.retry_after ?? body?.retryAfter;
  if (typeof rawBodyRetry === "number" && Number.isFinite(rawBodyRetry) && rawBodyRetry > 0) {
    return Math.ceil(rawBodyRetry);
  }
  if (typeof rawBodyRetry === "string" && /^\d+$/.test(rawBodyRetry.trim())) {
    const secs = Number.parseInt(rawBodyRetry.trim(), 10);
    if (Number.isFinite(secs) && secs > 0) return secs;
  }
  return null;
}

function defaultHttpErrorMessage(status: number, retryAfterSec: number | null): string {
  if (status === 429) {
    return retryAfterSec
      ? `Too many requests — try again in ${retryAfterSec}s.`
      : "Too many requests — slow down and try again shortly.";
  }
  if (status === 401) {
    return "Your session expired. Sign in again to use Ask Spark.";
  }
  if (status === 403) {
    return "Ask Spark isn't available for this account.";
  }
  if (status === 400) {
    return "Ask Spark couldn't process that request.";
  }
  return "Couldn't reach Ask Spark. Try again.";
}

function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  if (!err || typeof err !== "object") return false;
  return (err as { name?: string }).name === "AbortError";
}

function readStorage(key: string): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function cleanToken(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim();
  if (!t || t === "null" || t === "undefined") return null;
  return t;
}

/**
 * Derive `/api/brand-chat/stream` from the configured GraphQL endpoint URL
 * (supporting both full origins like `https://api.igniteproductions.co/api/...`
 * and relative paths like `/api/v615204/graphql/clients`).
 */
export function brandChatStreamUrl(graphqlEndpoint?: string | null): string | null {
  const raw = (graphqlEndpoint ?? import.meta.env.VITE_GRAPHQL_ENDPOINT ?? "").trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      return `${parsed.origin}/api/brand-chat/stream`;
    } catch {
      return null;
    }
  }
  if (raw.startsWith("/")) {
    return "/api/brand-chat/stream";
  }
  return null;
}

/**
 * Incrementally parse complete SSE frames from a text buffer, returning the
 * parsed events plus any incomplete trailing fragment to retain for the next
 * chunk.
 */
export function parseSseChunk(buffer: string): {
  events: Array<{ event: string; data: string }>;
  rest: string;
} {
  const normalized = buffer.replace(/\r\n/g, "\n");
  const blocks = normalized.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: Array<{ event: string; data: string }> = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim() || "message";
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length > 0) {
      events.push({ event: eventName, data: dataLines.join("\n") });
    }
  }

  return { events, rest };
}

function buildAuthHeaders(): Record<string, string> {
  const { token, tenantUuid, membershipUuid } = useAuthStore.getState();
  const resolvedToken = cleanToken(token) ?? cleanToken(readStorage("@token"));
  const resolvedTenant = tenantUuid ?? readStorage("@tenantUuid");
  const resolvedMembership = membershipUuid ?? readStorage("@membershipUuid");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
  };
  if (resolvedToken) headers.Authorization = `JWT ${resolvedToken}`;
  if (resolvedTenant) headers["X-Spark-Tenant"] = resolvedTenant;
  if (resolvedMembership) headers["X-Spark-Membership"] = resolvedMembership;
  return headers;
}

/**
 * Stream an Ask Spark turn over SSE (`POST /api/brand-chat/stream`).
 *
 * Returns a structured discriminated `StreamBrandChatResult` so callers only
 * fall back to the GraphQL `AskBrandChatMutation` when `fallbackEligible` is
 * explicitly `true` (HTTP 404/405/502/503 or pre-token network failure), and
 * never double-execute on 400/401/403/429 or mid-stream drops.
 */
export async function streamBrandChat(
  params: {
    tenantId?: string | null;
    question: string;
    conversationId: string | null;
    currentPath: string;
    states?: string[] | null;
    chains?: string[] | null;
    reportingPeriod?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    signal?: AbortSignal;
    endpointOverride?: string;
  },
  callbacks: StreamBrandChatCallbacks = {},
): Promise<StreamBrandChatResult> {
  const url = brandChatStreamUrl(params.endpointOverride);
  if (!url || typeof fetch === "undefined") {
    return {
      kind: "http_error",
      status: 0,
      code: "stream_unavailable",
      message: "Streaming endpoint unavailable.",
      retryAfterSec: null,
      fallbackEligible: true,
    };
  }

  let response: Response;
  try {
    const bodyPayload: Record<string, unknown> = {
      question: params.question,
      conversationId: params.conversationId,
      currentPath: params.currentPath,
    };
    if (params.tenantId) {
      bodyPayload.tenantId = params.tenantId;
    }
    if (params.states && params.states.length > 0) {
      bodyPayload.states = params.states;
    }
    if (params.chains && params.chains.length > 0) {
      bodyPayload.chains = params.chains;
    }
    if (params.reportingPeriod) {
      bodyPayload.reportingPeriod = params.reportingPeriod;
    }
    if (params.startDate) {
      bodyPayload.startDate = params.startDate;
    }
    if (params.endDate) {
      bodyPayload.endDate = params.endDate;
    }
    response = await fetch(url, {
      method: "POST",
      headers: buildAuthHeaders(),
      body: JSON.stringify(bodyPayload),
      signal: params.signal,
    });
  } catch (err) {
    if (isAbortError(err, params.signal)) {
      return { kind: "aborted" };
    }
    return {
      kind: "http_error",
      status: 0,
      code: "network_error",
      message: "Couldn't reach Ask Spark. Try again.",
      retryAfterSec: null,
      fallbackEligible: true,
    };
  }

  if (!response.ok) {
    let body: Record<string, unknown> | null = null;
    try {
      const parsed = (await response.json()) as unknown;
      if (parsed && typeof parsed === "object") {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      /* non-JSON error body */
    }
    const status = response.status;
    const retryAfterSec = parseRetryAfterHeader(
      response.headers.get("retry-after"),
      body,
    );
    const code =
      typeof body?.error === "string"
        ? body.error
        : typeof body?.code === "string"
          ? body.code
          : null;
    const rawMsg =
      typeof body?.reason === "string" && body.reason.trim()
        ? body.reason.trim()
        : typeof body?.message === "string" && body.message.trim()
          ? body.message.trim()
          : "";
    return {
      kind: "http_error",
      status,
      code,
      message: rawMsg || defaultHttpErrorMessage(status, retryAfterSec),
      retryAfterSec,
      fallbackEligible: FALLBACK_ELIGIBLE_HTTP_STATUSES.has(status),
    };
  }

  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (!response.body || !contentType.includes("text/event-stream")) {
    return {
      kind: "http_error",
      status: response.status,
      code: "non_sse_response",
      message: "Streaming endpoint returned an unexpected response.",
      retryAfterSec: null,
      fallbackEligible: true,
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let doneReply: StreamBrandChatReply | null = null;
  let partialText = "";
  let activeConversationId: string | null = params.conversationId ?? null;
  let streamErrored = false;

  const processEvent = (ev: { event: string; data: string }) => {
    let payload: Record<string, unknown> | null = null;
    try {
      payload = JSON.parse(ev.data) as Record<string, unknown>;
    } catch {
      return;
    }
    if (!payload || typeof payload !== "object") return;

    if (ev.event === "status") {
      const cid =
        typeof payload.conversationId === "string" && payload.conversationId.trim()
          ? payload.conversationId.trim()
          : typeof payload.conversation_id === "string" &&
              payload.conversation_id.trim()
            ? payload.conversation_id.trim()
            : null;
      if (cid) {
        activeConversationId = cid;
        callbacks.onConversationId?.(cid);
      }
      const label = typeof payload.label === "string" ? payload.label : "";
      const stage = typeof payload.stage === "string" ? payload.stage : undefined;
      const tool = typeof payload.tool === "string" ? payload.tool : undefined;
      if (label) callbacks.onStatus?.(label, stage, tool);
    } else if (ev.event === "delta") {
      const rawText = typeof payload.text === "string" ? payload.text : "";
      const text = rawText ? repairMojibakeText(rawText) : "";
      if (text) {
        partialText += text;
        callbacks.onDelta?.(text);
      }
    } else if (ev.event === "done") {
      const parsedReply = payload as unknown as StreamBrandChatReply;
      doneReply = parsedReply.turn
        ? {
            ...parsedReply,
            turn: {
              ...parsedReply.turn,
              question: repairMojibakeText(parsedReply.turn.question),
              answer: repairMojibakeText(parsedReply.turn.answer),
            },
          }
        : parsedReply;
      if (doneReply.conversationId) {
        activeConversationId = doneReply.conversationId;
      }
    } else if (ev.event === "error") {
      streamErrored = true;
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (value) {
        buffer += decoder.decode(value, { stream: !done });
        const parsed = parseSseChunk(buffer);
        buffer = parsed.rest;
        for (const ev of parsed.events) {
          processEvent(ev);
          if (streamErrored) {
            return {
              kind: "stream_interrupted",
              partialText,
              conversationId: activeConversationId,
            };
          }
        }
      }
      if (done) break;
    }

    if (buffer.trim()) {
      const trailing = parseSseChunk(`${buffer}\n\n`);
      for (const ev of trailing.events) {
        processEvent(ev);
        if (streamErrored) {
          return {
            kind: "stream_interrupted",
            partialText,
            conversationId: activeConversationId,
          };
        }
      }
    }
  } catch (err) {
    if (isAbortError(err, params.signal)) {
      return { kind: "aborted" };
    }
    return {
      kind: "stream_interrupted",
      partialText,
      conversationId: activeConversationId,
    };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* already released */
    }
  }

  if (params.signal?.aborted) {
    return { kind: "aborted" };
  }
  if (doneReply) {
    return { kind: "reply", reply: doneReply };
  }
  return {
    kind: "stream_interrupted",
    partialText,
    conversationId: activeConversationId,
  };
}
