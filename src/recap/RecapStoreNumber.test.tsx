import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  role: { isAdmin: true, canToggleRole: true, isClient: false },
  query: vi.fn(),
}));
vi.mock("@/hooks/useSparkRole", () => ({ default: () => hoisted.role }));
vi.mock("react-relay/hooks", () => ({
  useLazyLoadQuery: hoisted.query,
  useMutation: () => [vi.fn(), false],
}));

import RecapStoreNumber, { RecapStoreNumberRow, type StoreNumber } from "./RecapStoreNumber";

const BLANK: StoreNumber = {
  chain: "H-E-B",
  number: "",
  sourceLabel: "",
  sourceUrl: "",
  note: "",
  otherBlankRecaps: 0,
  suggestion: null,
};
const SUGGESTED: StoreNumber = {
  ...BLANK,
  otherBlankRecaps: 2,
  suggestion: {
    number: "91",
    reason: "Named on heb.com, but not checked.",
    sourceUrl: "https://www.heb.com/heb-store/91",
  },
};

const row = (data: StoreNumber) =>
  renderToStaticMarkup(<RecapStoreNumberRow data={data} busy={false} onDecide={() => {}} />);

describe("the store number row on a recap", () => {
  beforeEach(() => {
    hoisted.role = { isAdmin: true, canToggleRole: true, isClient: false };
    hoisted.query.mockReset().mockReturnValue({ recapStoreNumber: SUGGESTED });
  });

  it("shows the number and where it came from", () => {
    const html = row({ ...BLANK, number: "614", sourceLabel: "Typed by the BA" });
    expect(html).toContain("#614");
    expect(html).toContain("Typed by the BA");
    expect(html).toContain("Change");
    expect(html).not.toContain("Accept");
  });

  it("offers a suggestion to accept or dismiss, and says what else it fills", () => {
    const html = row(SUGGESTED);
    expect(html).toContain("Not known");
    expect(html).toContain("#91");
    expect(html).toContain("Accept");
    expect(html).toContain("Dismiss");
    expect(html).toContain("Accepting also fills 2 other visits to this store.");
    expect(html).toContain('href="https://www.heb.com/heb-store/91"');
  });

  it("says when the sources disagree, and never links to anything but https", () => {
    const note = "The sources disagree: the request says 614; a receipt says 615.";
    expect(row({ ...BLANK, note })).toContain(note);
    const odd = { ...SUGGESTED.suggestion!, sourceUrl: "javascript:alert(1)" };
    expect(row({ ...SUGGESTED, suggestion: odd })).not.toContain("javascript:");
  });

  it("is for staff only: a client never even asks for it", () => {
    expect(renderToStaticMarkup(<RecapStoreNumber recapId="1" />)).toContain("#91");
    hoisted.query.mockClear();
    for (const role of [
      { isAdmin: false, canToggleRole: false, isClient: true },
      { isAdmin: true, canToggleRole: true, isClient: true },
      { isAdmin: true, canToggleRole: false, isClient: false },
    ]) {
      hoisted.role = role;
      expect(renderToStaticMarkup(<RecapStoreNumber recapId="1" />)).toBe("");
    }
    expect(hoisted.query).not.toHaveBeenCalled();
  });

  it("shows nothing when the recap has no store number to have", () => {
    hoisted.query.mockReturnValue({ recapStoreNumber: null });
    expect(renderToStaticMarkup(<RecapStoreNumber recapId="1" />)).toBe("");
  });
});
