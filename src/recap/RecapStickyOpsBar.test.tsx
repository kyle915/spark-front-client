import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecapStickyOpsBar } from "./RecapStickyOpsBar";
import {
  orderMenuActions,
  type RecapStickyAction,
} from "./recapStickyActions";

const noop = () => {};

const actions: RecapStickyAction[] = [
  { key: "edit", label: "Edit recap", onClick: noop },
  { key: "share", label: "Share", onClick: noop },
  { key: "delete", label: "Delete", onClick: noop, tone: "danger" },
  { key: "approve-only", label: "Approve without advancing", onClick: noop },
  { key: "archive", label: "Archive", onClick: noop },
];

describe("RecapStickyOpsBar action order", () => {
  it("preserves menu order and puts Delete strictly last", () => {
    expect(orderMenuActions(actions).map((a) => a.key)).toEqual([
      "edit",
      "share",
      "approve-only",
      "archive",
      "delete",
    ]);
  });
});

describe("RecapStickyOpsBar markup", () => {
  const html = renderToStaticMarkup(
    <RecapStickyOpsBar
      actions={actions}
      queueNav={{
        index: 1,
        total: 6,
        prevHref: null,
        nextHref: "/recap/view-custom/next",
        onNavigate: noop,
      }}
    >
      <button type="button">Send back</button>
      <button type="button">Approve & next →</button>
    </RecapStickyOpsBar>,
  );

  it("keeps Prev, Next, the count, Send back, and Approve & next in the bar", () => {
    expect(html).toContain('aria-label="Previous recap in queue"');
    expect(html).toContain('aria-label="Next recap in queue"');
    expect(html).toContain("1 of 6");
    expect(html).toContain("Send back");
    expect(html).toContain("Approve &amp; next →");
    expect(html).toContain('aria-label="Recap actions"');
  });

  it("keeps secondary actions out of the inline bar at every breakpoint", () => {
    expect(html).not.toContain("recap-sticky-ops-inline");
    expect(html).not.toContain("Edit recap");
    expect(html).not.toContain("Share");
    expect(html).not.toContain("Approve without advancing");
    expect(html).not.toContain("Archive");
    expect(html).not.toContain("Delete");
  });

  it("always shows one More menu button at all breakpoints, closed until pressed", () => {
    expect(html.match(/aria-haspopup="menu"/g)).toHaveLength(1);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("display:inline-flex");
    expect(html).not.toContain('role="menu"');
  });

  it("centers stickily inside main instead of fixed to the full viewport", () => {
    expect(html).toContain("sticky bottom-");
    expect(html).toContain("max-md:fixed");
    expect(html).toContain("md:bottom-3");
    expect(html).toContain("justify-center");
    expect(html).not.toContain("fixed left-1/2");
  });

  it("has no More button when there is nothing to put in it", () => {
    const bare = renderToStaticMarkup(
      <RecapStickyOpsBar>
        <button type="button">Approve</button>
      </RecapStickyOpsBar>,
    );
    expect(bare).not.toContain('aria-haspopup="menu"');
  });
});
