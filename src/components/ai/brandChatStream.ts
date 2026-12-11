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
};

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
 * Returns the authoritative grounded `StreamBrandChatReply` once `event: done`
 * arrives, or `null` whenever streaming is unavailable / rejected / interrupted
 * before completion — signalling the caller to fall back transparently to the
 * standard GraphQL `AskBrandChatMutation`.
 */
export async function streamBrandChat(
  params: {
    tenantId?: string | null;
    question: string;
    conversationId: string | null;
    currentPath: string;
    states?: string[] | null;
    chains?: string[] | null;
    signal?: AbortSignal;
    endpointOverride?: string;
  },
  callbacks: StreamBrandChatCallbacks = {},
): Promise<StreamBrandChatReply | null> {
  const url = brandChatStreamUrl(params.endpointOverride);
  if (!url || typeof fetch === "undefined") return null;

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
    response = await fetch(url, {
      method: "POST",
      headers: buildAuthHeaders(),
      body: JSON.stringify(bodyPayload),
      signal: params.signal,
    });
  } catch {
    return null;
  }

  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (!response.ok || !response.body || !contentType.includes("text/event-stream")) {
    return null;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let doneReply: StreamBrandChatReply | null = null;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (value) {
        buffer += decoder.decode(value, { stream: !done });
        const parsed = parseSseChunk(buffer);
        buffer = parsed.rest;
        for (const ev of parsed.events) {
          let payload: Record<string, unknown> | null = null;
          try {
            payload = JSON.parse(ev.data) as Record<string, unknown>;
          } catch {
            continue;
          }
          if (!payload || typeof payload !== "object") continue;

          if (ev.event === "status") {
            const label = typeof payload.label === "string" ? payload.label : "";
            const stage = typeof payload.stage === "string" ? payload.stage : undefined;
            const tool = typeof payload.tool === "string" ? payload.tool : undefined;
            if (label) callbacks.onStatus?.(label, stage, tool);
          } else if (ev.event === "delta") {
            const text = typeof payload.text === "string" ? payload.text : "";
            if (text) callbacks.onDelta?.(text);
          } else if (ev.event === "done") {
            doneReply = payload as unknown as StreamBrandChatReply;
          } else if (ev.event === "error") {
            return null;
          }
        }
      }
      if (done) break;
    }

    if (buffer.trim()) {
      const trailing = parseSseChunk(`${buffer}\n\n`);
      for (const ev of trailing.events) {
        if (ev.event === "done") {
          try {
            doneReply = JSON.parse(ev.data) as StreamBrandChatReply;
          } catch {
            /* ignore malformed trailing frame */
          }
        }
      }
    }
  } catch {
    return null;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* already released */
    }
  }

  return doneReply;
}
