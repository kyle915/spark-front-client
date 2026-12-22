import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CanEdit, CanEditPanel, ViewOnlyNote } from "@/shared/ViewOnly";
import { ViewOnlyGate } from "./ViewOnlyGate";
import { VIEW_ONLY_LINK_CSS, viewOnlyPageKind } from "./viewOnlyPages";

const login = vi.hoisted(() => ({ viewOnly: false, pending: false }));
vi.mock("@/hooks/useViewOnly", () => ({
  useViewOnly: () => login.viewOnly,
  useViewOnlyPending: () => login.pending,
}));

const at = (path: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <ViewOnlyGate>
        <p>The page</p>
      </ViewOnlyGate>
    </MemoryRouter>,
  );

describe("view-only logins", () => {
  beforeEach(() => {
    login.viewOnly = true;
    login.pending = false;
  });

  it("sorts pages into forms, whole-brand pages, and pages to read", () => {
    expect(viewOnlyPageKind("/requests/create?date=2026-12-22")).toBe("write");
    expect(viewOnlyPageKind("/event/edit/abc")).toBe("write");
    expect(viewOnlyPageKind("/goals/create/")).toBe("write");
    expect(viewOnlyPageKind("/buyer-report")).toBe("brand");
    expect(viewOnlyPageKind("/reports/client-recap/abc")).toBe("brand");
    for (const path of [
      "/client-dashboard",
      "/my-approvals",
      "/requests/list",
      "/request/view/abc",
      "/recap/view-custom/abc",
      "/reports",
      "/account-map",
      "/ai-connector",
      undefined,
    ]) {
      expect(viewOnlyPageKind(path), String(path)).toBeNull();
    }
  });

  it("does not mistake a longer page name for a closed one", () => {
    expect(viewOnlyPageKind("/imports-history")).toBeNull();
    expect(viewOnlyPageKind("/workspaces")).toBeNull();
    expect(VIEW_ONLY_LINK_CSS).toContain('a[href^="/workspace/"]');
    expect(VIEW_ONLY_LINK_CSS).not.toContain('a[href^="/workspace"]');
  });

  it("closes the deck photo wall", () => {
    expect(viewOnlyPageKind("/photo-wall?pinned=1")).toBe("brand");
    expect(viewOnlyPageKind("/photos")).toBeNull();
  });

  it("holds a panel that loads its own data until the login is known", () => {
    const panel = () =>
      renderToStaticMarkup(
        <CanEditPanel>
          <p>Panel</p>
        </CanEditPanel>,
      );
    expect(panel()).toBe("");
    login.viewOnly = false;
    login.pending = true;
    expect(panel()).toBe("");
    login.pending = false;
    expect(panel()).toBe("<p>Panel</p>");
  });

  it("leaves out buttons and says why in one line", () => {
    const html = renderToStaticMarkup(
      <>
        <ViewOnlyNote />
        <CanEdit>
          <button>Approve</button>
        </CanEdit>
      </>,
    );
    expect(html).toContain("Your login is view only.");
    expect(html).not.toContain("Approve");
  });

  it("shows a calm sentence in place of a form or a whole-brand page", () => {
    expect(at("/requests/create")).toContain("but not add or change them");
    expect(at("/requests/create")).not.toContain("The page");
    expect(at("/buyer-report")).toContain("This page covers the whole brand.");
    expect(at("/client-dashboard")).toContain("The page");
  });

  it("changes nothing for every other login", () => {
    login.viewOnly = false;
    expect(at("/requests/create")).toBe("<p>The page</p>");
    expect(at("/buyer-report")).toBe("<p>The page</p>");
    expect(
      renderToStaticMarkup(
        <>
          <ViewOnlyNote />
          <CanEdit>
            <button>Approve</button>
          </CanEdit>
        </>,
      ),
    ).toBe("<button>Approve</button>");
  });
});
