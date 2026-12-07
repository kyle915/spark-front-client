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
    const reply = await streamBrandChat(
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
      },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.igniteproductions.co/api/brand-chat/stream",
    );
    expect(statuses).toEqual(["Reading Program KPIs…"]);
    expect(deltas.join("")).toBe("You sampled 420 consumers.");
    expect(reply).toEqual(donePayload);
  });

  it("returns null on HTTP 401 or non-SSE response so caller falls back to GraphQL", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ ok: false, reason: "Authentication required." }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const reply = await streamBrandChat({
      tenantId: "12",
      question: "How did we do?",
      conversationId: null,
      currentPath: "/",
      endpointOverride: "https://api.igniteproductions.co/api/v615204/graphql/clients",
    });
    expect(reply).toBeNull();
  });
});
