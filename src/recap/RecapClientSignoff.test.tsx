import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecapClientSignoff } from "./RecapClientSignoff";

const noop = () => {};

describe("RecapClientSignoff", () => {
  it("offers This is great / Leave feedback on an approved recap without upfront textarea", () => {
    const html = renderToStaticMarkup(
      <RecapClientSignoff approved onSubmit={noop} />,
    );
    expect(html).toContain("This is great");
    expect(html).toContain("Leave feedback");
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("Need more photos");
    expect(html).not.toContain("AWAITING IGNITE APPROVAL");
  });

  it("opens the feedback composer directly when initialMode is feedback", () => {
    const html = renderToStaticMarkup(
      <RecapClientSignoff approved initialMode="feedback" onSubmit={noop} />,
    );
    expect(html).toContain("YOUR FEEDBACK");
    expect(html).toContain("<textarea");
    expect(html).toContain("Send feedback");
    expect(html).toContain("Cancel");
  });

  it("renders confirmation for looks_good with a link to leave feedback", () => {
    const html = renderToStaticMarkup(
      <RecapClientSignoff
        approved
        existingStatus="looks_good"
        onSubmit={noop}
      />,
    );
    expect(html).toContain("This is great");
    expect(html).toContain("Leave a comment");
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
    expect(html).toContain("Mark “This is great”");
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
    expect(populatedHtml).toContain("CLIENT FEEDBACK");
    expect(populatedHtml).toContain("Client feedback");
    expect(populatedHtml).toContain("Wrong store number");
    expect(populatedHtml).not.toContain("<textarea");
    expect(populatedHtml).not.toContain("Send feedback");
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
    expect(html).toContain("AWAITING IGNITE APPROVAL");
    expect(html).toContain("Approve recap");
    expect(html).not.toContain("This is great");
    expect(html).not.toContain("Leave feedback");
  });

  it("omits the approve button when no handler is wired", () => {
    const html = renderToStaticMarkup(
      <RecapClientSignoff approved={false} onSubmit={noop} />,
    );
    expect(html).toContain("AWAITING IGNITE APPROVAL");
    expect(html).not.toContain("Approve recap");
  });
});
