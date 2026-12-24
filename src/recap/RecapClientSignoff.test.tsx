import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecapClientSignoff } from "./RecapClientSignoff";

const noop = () => {};

describe("RecapClientSignoff", () => {
  /** Words that would ask a client to approve a recap. */
  const ASKS_FOR_APPROVAL = /this is great|sign-?off|approve|how does this recap look/i;

  it("offers clients one way to leave feedback, and asks for no approval", () => {
    const html = renderToStaticMarkup(
      <RecapClientSignoff approved onSubmit={noop} />,
    );
    expect(html).toContain("Something look off? Tell the Ignite team.");
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain("Leave feedback");
    expect(html).not.toMatch(ASKS_FOR_APPROVAL);
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Need more photos");
    expect(html).not.toContain("Awaiting Ignite approval");
  });

  it("opens the feedback composer directly when initialMode is feedback", () => {
    const html = renderToStaticMarkup(
      <RecapClientSignoff approved initialMode="feedback" onSubmit={noop} />,
    );
    expect(html).toContain("Your feedback");
    expect(html).toContain("<textarea");
    expect(html).toContain("Send feedback");
    expect(html).toContain("Cancel");
  });

  it("shows clients the same offer when an old record says looks_good", () => {
    const old = renderToStaticMarkup(
      <RecapClientSignoff
        approved
        existingStatus="looks_good"
        existingAt="2026-12-06T18:00:00Z"
        onSubmit={noop}
      />,
    );
    expect(old).toBe(
      renderToStaticMarkup(<RecapClientSignoff approved onSubmit={noop} />),
    );
  });

  it.each([false, true])("keeps Ignite's reply next to an old looks_good (view only: %s)", (readOnly) => {
    const html = renderToStaticMarkup(
      <RecapClientSignoff
        approved
        readOnly={readOnly}
        existingStatus="looks_good"
        resolutionNote="Updated recap numbers"
        resolvedAt="2026-12-07T18:00:00Z"
        onSubmit={noop}
      />,
    );
    expect(html).toContain("Updated recap numbers");
    expect(html.includes("Leave feedback")).toBe(!readOnly);
    expect(html).not.toMatch(ASKS_FOR_APPROVAL);
  });

  it("keeps an old request for more photos, with a way to leave feedback", () => {
    const html = renderToStaticMarkup(
      <RecapClientSignoff
        approved
        existingStatus="need_more_photos"
        existingComment="Endcap, please"
        onSubmit={noop}
      />,
    );
    expect(html).toContain("You asked for more photos.");
    expect(html).toContain("Endcap, please");
    expect(html).toContain("Leave feedback");
    expect(html).not.toMatch(ASKS_FOR_APPROVAL);
  });

  it("renders sent feedback confirmation and quoted comment for has_feedback", () => {
    const html = renderToStaticMarkup(
      <RecapClientSignoff
        approved
        existingStatus="has_feedback"
        existingComment="Sales count should be 48 cans"
        onSubmit={noop}
      />,
    );
    expect(html).toContain("Feedback sent to the Ignite team");
    expect(html).toContain("Sales count should be 48 cans");
    expect(html).toContain("Add or update comment");
    expect(html).toContain("Your feedback");
    expect(html).not.toMatch(ASKS_FOR_APPROVAL);
  });

  it("renders readOnly admin readout only when client feedback exists", () => {
    const emptyHtml = renderToStaticMarkup(
      <RecapClientSignoff readOnly onSubmit={noop} />,
    );
    expect(emptyHtml).toBe("");

    const populatedHtml = renderToStaticMarkup(
      <RecapClientSignoff
        readOnly
        existingStatus="has_feedback"
        existingComment="Wrong store number"
        onSubmit={noop}
      />,
    );
    expect(populatedHtml).toContain("Client feedback");
    expect(populatedHtml).toContain("Wrong store number");
    expect(populatedHtml).not.toContain("<textarea");
    expect(populatedHtml).not.toContain("Send feedback");
  });

  it("shows an old looks_good to staff as history, and not to a client who can only view", () => {
    const staff = renderToStaticMarkup(
      <RecapClientSignoff
        readOnly
        existingStatus="looks_good"
        onResolve={noop}
        onSubmit={noop}
      />,
    );
    expect(staff).toContain("This is great");
    const viewOnlyClient = renderToStaticMarkup(
      <RecapClientSignoff readOnly existingStatus="looks_good" onSubmit={noop} />,
    );
    expect(viewOnlyClient).toBe("");
  });

  it("never offers sign-off on an unapproved recap — shows the real approve", () => {
    const html = renderToStaticMarkup(
      <RecapClientSignoff
        approved={false}
        existingStatus="looks_good"
        onSubmit={noop}
        onApprove={noop}
      />,
    );
    expect(html).toContain("Awaiting Ignite approval");
    expect(html).toContain("The brand can’t see it until it’s");
    expect(html).toContain("Approve recap");
    expect(html).not.toMatch(/sign-?off/i);
    expect(html).not.toContain("This is great");
    expect(html).not.toContain("Leave feedback");
  });

  it("omits the approve button when no handler is wired", () => {
    const html = renderToStaticMarkup(
      <RecapClientSignoff approved={false} onSubmit={noop} />,
    );
    expect(html).toContain("Awaiting Ignite approval");
    expect(html).not.toContain("Approve recap");
  });
});
