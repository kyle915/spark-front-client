import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { changeBadge, percentChange } from "@/lib/periodDelta";
import { KpiDeltaBadge } from "./StudioKpiCard";

const events = (current: number, previous: number) =>
  changeBadge(
    percentChange({
      current,
      previous,
      currentCount: current,
      previousCount: previous,
      priorLabel: "the prior 30 days",
    }),
  );

describe("KpiDeltaBadge with a shared change", () => {
  it("reads the whole sentence to a screen reader once", () => {
    const badge = events(90, 120);
    const html = renderToStaticMarkup(<KpiDeltaBadge {...badge!} />);
    expect(html).toContain('<span class="sr-only">Down 25% from 120 in the prior 30 days</span>');
    expect(html).toContain('aria-hidden="true"');
  });

  it("never colours a fall as a problem", () => {
    const html = renderToStaticMarkup(<KpiDeltaBadge {...events(90, 120)!} />);
    expect(html).not.toMatch(/orange|red/);
  });

  it("has nothing to render when the change is hidden", () => {
    expect(events(90, 2)).toBeNull();
  });
});
