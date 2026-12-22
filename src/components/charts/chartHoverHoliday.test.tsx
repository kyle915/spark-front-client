import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChartHoverCard } from "./ChartHoverCard";

describe("ChartHoverCard holiday line", () => {
  const data = { label: "Nov 23", current: 270, previous: 240 } as never;
  it("names the holiday only when the week has one", () => {
    expect(
      renderToStaticMarkup(<ChartHoverCard data={data} holiday="Thanksgiving, Nov 26" />),
    ).toContain("Thanksgiving, Nov 26");
    expect(renderToStaticMarkup(<ChartHoverCard data={data} holiday="" />)).not.toContain(
      "Thanksgiving",
    );
  });
});
