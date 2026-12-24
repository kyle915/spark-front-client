import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PhoneFold } from "./PhoneFold";
import { onOpenFold, openFoldAt, PhoneFoldPage, useFoldNumber, useInPhoneFold } from "./foldOnPhone";

const Card = () => {
  useFoldNumber("42 comments read");
  return <p>{useInPhoneFold() ? "in a fold" : "on its own"}</p>;
};

describe("PhoneFold", () => {
  it("is only its section on a wide screen, with no row and no second title", () => {
    const html = renderToStaticMarkup(
      <PhoneFoldPage.Provider value={true}>
        <PhoneFold title="What consumers said" note="What is in it" id="report-themes" className="space-y-4">
          <Card />
        </PhoneFold>
      </PhoneFoldPage.Provider>,
    );
    expect(html).toContain('id="report-themes"');
    expect(html).toContain("on its own");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("What consumers said");
    expect(html).not.toContain("42 comments read");
  });

  it("opens the section that holds an element, and says when there is none", () => {
    const fold = new EventTarget() as HTMLElement;
    const inside = { closest: () => fold } as unknown as Element;
    const open = vi.fn();
    const stop = onOpenFold(fold, open);
    expect(openFoldAt(inside)).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    stop();
    openFoldAt(inside);
    expect(open).toHaveBeenCalledTimes(1);
    const none = { closest: () => null, querySelector: () => null } as unknown as Element;
    expect(openFoldAt(none)).toBe(false);
    expect(openFoldAt(null)).toBe(false);
  });

  it("opens the first section of a group", () => {
    const fold = new EventTarget() as HTMLElement;
    const group = { closest: () => null, querySelector: () => fold } as unknown as Element;
    const open = vi.fn();
    const stop = onOpenFold(fold, open);
    expect(openFoldAt(group)).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    stop();
  });

  it("shows everything on paper", () => {
    const css = readFileSync(resolve(__dirname, "../index.css"), "utf8");
    const paper = css.slice(css.indexOf("@media print {\n  .phone-fold-bar"));
    expect(paper.slice(0, 200)).toMatch(/\.phone-fold-body \{\s*display: block !important;/);
  });
});
