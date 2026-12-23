import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { NextStep } from "./nextSteps";
import { WhatToDoNextView, type WhatToDoNextViewProps } from "./WhatToDoNext";

const step = (n: number, over: Partial<NextStep> = {}): NextStep => ({
  id: `step-${n}`,
  group: "fix",
  subject: `Store ${n}`,
  store: `Store ${n}`,
  label: "Low sales",
  text: `Store ${n} converted 4%.`,
  dates: "Nov 2 – Dec 1, 2026",
  end: "2026-12-01",
  draft: false,
  recommendation: null,
  evidence: [],
  main: { kind: "link", label: "See the recaps", to: `/recaps/list?retailer=${n}` },
  more: [{ kind: "link", label: "Schedule demo", to: "/requests/create" }],
  ...over,
});

const view = (props: Partial<WhatToDoNextViewProps>) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <WhatToDoNextView
        steps={[]}
        wave={null}
        failed={[]}
        onRetry={() => {}}
        onSaved={() => {}}
        {...props}
      />
    </MemoryRouter>,
  );

describe("what to do next", () => {
  it("shows five rows, each with its dates and one main action, then offers the rest", () => {
    const html = view({ steps: Array.from({ length: 8 }, (_, i) => step(i + 1)) });
    expect(html.match(/<li/g)).toHaveLength(5);
    expect(html.match(/>See the recaps</g)).toHaveLength(5);
    expect(html.match(/aria-label="More for Store \d"/g)).toHaveLength(5);
    expect(html).toContain("Nov 2 – Dec 1, 2026");
    expect(html).toContain(">Show all 8<");
    expect(view({ steps: [step(1)] })).not.toContain("Show all");
  });

  it("keeps the wave and the buyer table in reach", () => {
    const html = view({ steps: [step(1)], wave: { count: 3, href: "/account-map?wave=1" } });
    expect(html).toContain("Book all 3 go-back stores as a wave");
    expect(html).toContain('href="/buyer-report"');
  });

  it("is orange only for stock and price", () => {
    expect(view({ steps: [step(1)] })).not.toContain("--spark-flag-ink");
    expect(view({ steps: [step(1, { group: "stock_or_price" })] })).toContain("--spark-flag-ink");
  });

  it("marks drafts and says who sees them", () => {
    const html = view({ steps: [step(1, { draft: true })] });
    expect(html).toContain("· Draft");
    expect(html).toContain("The brand sees a finding only once it is published.");
    expect(view({ steps: [step(1)] })).not.toContain("published");
  });

  it("is one plain line with nothing to do", () => {
    const html = view({});
    expect(html).toContain("Nothing stands out for these dates.");
    expect(html).not.toContain("spark-card");
  });

  it("says which source did not load and still shows the others", () => {
    const html = view({ steps: [step(1)], failed: ["Unusual results"] });
    expect(html).toContain("Unusual results did not load.");
    expect(html).toContain("Try again");
    expect(html).toContain("Store 1 converted 4%.");
    expect(view({ failed: ["Insights"] })).not.toContain("Nothing stands out");
  });
});
