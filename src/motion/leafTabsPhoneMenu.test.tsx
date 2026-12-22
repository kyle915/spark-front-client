import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LeafTabs } from "./LeafTabs";

const PRESETS = [
  { key: "7", label: "7 days" },
  { key: "30", label: "30 days", count: 4 },
  { key: "90", label: "90 days" },
];
const noop = () => {};

describe("LeafTabs date ranges on phones", () => {
  it("adds one menu with every preset and keeps the tabs for desktop", () => {
    const html = renderToStaticMarkup(
      <LeafTabs ariaLabel="Reporting date range" options={PRESETS} value="30" onChange={noop} />,
    );
    expect(html).toContain('<select class="spark-phone-range-menu"');
    expect(html).toContain('<option value="30" selected="">30 days (4)</option>');
    expect(html.match(/<option/g)).toHaveLength(3);
    expect(html).toContain('role="tablist"');
  });

  it("does not claim a preset is selected when the value is not one", () => {
    const html = renderToStaticMarkup(
      <LeafTabs ariaLabel="Date window" options={PRESETS} value="custom" onChange={noop} />,
    );
    expect(html).toContain('<option value="" disabled="" selected="">Choose dates</option>');
  });

  it("leaves other segmented controls as tabs", () => {
    const html = renderToStaticMarkup(
      <LeafTabs ariaLabel="Filter invoices by status" options={PRESETS} value="7" onChange={noop} />,
    );
    expect(html).not.toContain("<select");
  });
});
