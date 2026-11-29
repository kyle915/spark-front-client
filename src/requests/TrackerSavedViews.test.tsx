import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUseLazyLoadQuery, mockUseMutation, mockUseWorkspaceEpoch } =
  vi.hoisted(() => ({
    mockUseLazyLoadQuery: vi.fn(),
    mockUseMutation: vi.fn(() => [vi.fn(), false]),
    mockUseWorkspaceEpoch: vi.fn(() => 3),
  }));

vi.mock("react-relay/hooks", () => ({
  useLazyLoadQuery: mockUseLazyLoadQuery,
  useMutation: mockUseMutation,
}));

vi.mock("@/api/relay/environment", () => ({
  useWorkspaceEpoch: mockUseWorkspaceEpoch,
}));

vi.mock("@/store/alertStore", () => ({
  useAlertStore: (selector: (s: { showAlert: () => void }) => unknown) =>
    selector({ showAlert: vi.fn() }),
}));

import TrackerSavedViews from "./TrackerSavedViews";

describe("TrackerSavedViews", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseWorkspaceEpoch.mockReturnValue(3);
  });

  it("renders safely without crashing when useLazyLoadQuery returns undefined during Relay store reset", () => {
    mockUseLazyLoadQuery.mockReturnValue(undefined);

    const html = renderToStaticMarkup(
      <TrackerSavedViews snapshot={{}} onApply={vi.fn()} />,
    );

    expect(html).toContain("Views");
    expect(mockUseLazyLoadQuery).toHaveBeenCalledWith(
      expect.anything(),
      {},
      expect.objectContaining({
        fetchPolicy: "store-or-network",
        fetchKey: 3,
      }),
    );
  });
});
