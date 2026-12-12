import { afterEach, describe, expect, it, vi } from "vitest";
import {
  brandChatStreamUrl,
  parseSseChunk,
  streamBrandChat,
} from "./brandChatStream";

function makeSseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(enc.encode(chunk));
      }
      controller.close();
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("brandChatStream", () => {
  it("derives the SSE stream URL from absolute and relative GraphQL endpoints", () => {
    expect(
      brandChatStreamUrl("https://api.igniteproductions.co/api/v615204/graphql/clients"),
    ).toBe("https://api.igniteproductions.co/api/brand-chat/stream");
    expect(brandChatStreamUrl("/api/v615204/graphql/clients")).toBe(
      "/api/brand-chat/stream",
    );
    expect(brandChatStreamUrl("")).toBeNull();
  });

  it("parses split SSE chunks cleanly", () => {
    const first = parseSseChunk(
      'event: status\r\ndata: {"label":"Reading KPIs…"}\r\n\r\nevent: delta\ndata: {"te',
    );
    expect(first.events).toEqual([
      { event: "status", data: '{"label":"Reading KPIs…"}' },
    ]);
    const second = parseSseChunk(`${first.rest}xt":"Hello"}\n\n`);
    expect(second.events).toEqual([{ event: "delta", data: '{"text":"Hello"}' }]);
    expect(second.rest).toBe("");
  });

  it("streams status + delta events and resolves with the grounded done turn", async () => {
    const donePayload = {
      ok: true,
      reason: null,
      conversationId: "convo-1",
      questionsLeftThisHour: 19,
      turn: {
        id: "turn-1",
        conversationId: "convo-1",
        question: "How did we do?",
        answer: "You sampled 420 consumers.",
        status: "answered",
        sources: [
          {
            tool: "get_program_kpis",
            label: "Program KPIs",
            detail: "Last 30 days",
            link: "/client-dashboard#performance",
            linkLabel: "Performance",
          },
        ],
        links: [],
        createdAt: "2026-12-07T00:00:00+00:00",
      },
    };

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        makeSseStream([
          'event: status\ndata: {"stage":"tool","tool":"get_program_kpis","label":"Reading Program KPIs…"}\n\n',
          'event: delta\ndata: {"text":"You sampled "}\n\n',
          'event: delta\ndata: {"text":"420 consumers."}\n\n',
          `event: done\ndata: ${JSON.stringify(donePayload)}\n\n`,
        ]),
        {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const statuses: string[] = [];
    const deltas: string[] = [];
    const convoIds: string[] = [];
    const result = await streamBrandChat(
      {
        tenantId: "12",
        question: "How did we do?",
        conversationId: null,
        currentPath: "/client-dashboard",
        endpointOverride: "https://api.igniteproductions.co/api/v615204/graphql/clients",
      },
      {
        onStatus: (label) => statuses.push(label),
        onDelta: (text) => deltas.push(text),
        onConversationId: (id) => convoIds.push(id),
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.igniteproductions.co/api/brand-chat/stream",
    );
    expect(statuses).toEqual(["Reading Program KPIs…"]);
    expect(deltas.join("")).toBe("You sampled 420 consumers.");
    expect(result).toEqual({ kind: "reply", reply: donePayload });
  });

  it("marks HTTP 401 and 429 as non-fallbackEligible http_error with Retry-After", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: false, reason: "Authentication required." }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const authErr = await streamBrandChat({
      tenantId: "12",
      question: "How did we do?",
      conversationId: null,
      currentPath: "/",
      endpointOverride: "https://api.igniteproductions.co/api/v615204/graphql/clients",
    });
    expect(authErr.kind).toBe("http_error");
    if (authErr.kind === "http_error") {
      expect(authErr.status).toBe(401);
      expect(authErr.fallbackEligible).toBe(false);
    }

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: false, error: "rate_limited", reason: "Slow down." }), {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "45" },
        }),
      ),
    );
    const rateErr = await streamBrandChat({
      tenantId: "12",
      question: "How did we do?",
      conversationId: null,
      currentPath: "/",
      endpointOverride: "https://api.igniteproductions.co/api/v615204/graphql/clients",
    });
    expect(rateErr.kind).toBe("http_error");
    if (rateErr.kind === "http_error") {
      expect(rateErr.status).toBe(429);
      expect(rateErr.retryAfterSec).toBe(45);
      expect(rateErr.fallbackEligible).toBe(false);
    }
  });

  it("marks HTTP 503 as fallbackEligible and mid-stream drop as stream_interrupted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("Gateway unavailable", {
          status: 503,
          headers: { "Content-Type": "text/plain" },
        }),
      ),
    );
    const gwErr = await streamBrandChat({
      tenantId: "12",
      question: "How did we do?",
      conversationId: null,
      currentPath: "/",
      endpointOverride: "https://api.igniteproductions.co/api/v615204/graphql/clients",
    });
    expect(gwErr.kind).toBe("http_error");
    if (gwErr.kind === "http_error") {
      expect(gwErr.status).toBe(503);
      expect(gwErr.fallbackEligible).toBe(true);
    }

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          makeSseStream([
            'event: status\ndata: {"stage":"thinking","label":"Thinking…","conversationId":"convo-99"}\n\n',
            'event: delta\ndata: {"text":"Partial answer"}\n\n',
          ]),
          {
            status: 200,
            headers: { "Content-Type": "text/event-stream" },
          },
        ),
      ),
    );
    const seenIds: string[] = [];
    const interrupted = await streamBrandChat(
      {
        tenantId: "12",
        question: "How did we do?",
        conversationId: null,
        currentPath: "/",
        endpointOverride: "https://api.igniteproductions.co/api/v615204/graphql/clients",
      },
      { onConversationId: (id) => seenIds.push(id) },
    );
    expect(seenIds).toEqual(["convo-99"]);
    expect(interrupted).toEqual({
      kind: "stream_interrupted",
      partialText: "Partial answer",
      conversationId: "convo-99",
    });
  });

  it("repairs Latin-1 UTF-8 mojibake while leaving clean Unicode untouched", async () => {
    const { repairMojibakeText } = await import("./brandChatStream");
    const broken =
      "I\u00e2\u0080\u0099m Spark\u00e2\u0080\u0099s Ignite Ops assistant. I don\u00e2\u0080\u0099t guess \u00e2\u0080\u0094 caf\u00c3\u00a9.";
    expect(repairMojibakeText(broken)).toBe(
      "I\u2019m Spark\u2019s Ignite Ops assistant. I don\u2019t guess \u2014 caf\u00e9.",
    );
    const clean = "I\u2019m \u2022 100% \u2014 caf\u00e9";
    expect(repairMojibakeText(clean)).toBe(clean);
  });
});
