import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { imageFieldSrc, useUploadPreviews } from "./useUploadPreviews";

const KEY = "recaps/11111111/new.jpg";
const LINK = "https://api.test/api/public/media/o/s0.abc.def/new.jpg";

describe("imageFieldSrc", () => {
  it("uses the API's link for the saved picture", () => {
    expect(
      imageFieldSrc({ value: KEY, savedValue: KEY, mediaUrl: LINK, previews: { [KEY]: "blob:x" } }),
    ).toEqual({ displayUrl: LINK, rawUrl: LINK });
  });

  it("shows the browser's copy right after an upload, not the picture it replaces", () => {
    expect(
      imageFieldSrc({
        value: KEY,
        savedValue: "recaps/11111111/old.jpg",
        mediaUrl: "https://api.test/api/public/media/o/s0.old.def/old.jpg",
        previews: { [KEY]: "blob:x" },
      }),
    ).toEqual({ displayUrl: "blob:x", rawUrl: "blob:x" });
  });

  it("keeps the browser's copy after saving until the API has a link", () => {
    expect(
      imageFieldSrc({ value: KEY, savedValue: KEY, mediaUrl: null, previews: { [KEY]: "blob:x" } }),
    ).toEqual({ displayUrl: "blob:x", rawUrl: "blob:x" });
  });

  it("gives nothing for a file key alone and passes a link through", () => {
    expect(imageFieldSrc({ value: KEY, savedValue: KEY, mediaUrl: null, previews: {} })).toEqual({
      displayUrl: "",
      rawUrl: "",
    });
    expect(
      imageFieldSrc({ value: "https://x.test/a.heic", savedValue: null, previews: {} }),
    ).toEqual({ displayUrl: "https://x.test/a.jpg", rawUrl: "https://x.test/a.heic" });
    expect(imageFieldSrc({ value: "", savedValue: "", previews: {} }).displayUrl).toBe("");
  });
});

/** Enough of an element for React to mount a component that draws nothing. */
function bareContainer(): Element {
  const events = { addEventListener: () => {}, removeEventListener: () => {} };
  const doc = { nodeType: 9, activeElement: null, ...events };
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", { document: doc, HTMLIFrameElement: class {}, ...events });
  return {
    nodeType: 1,
    nodeName: "DIV",
    tagName: "DIV",
    namespaceURI: "http://www.w3.org/1999/xhtml",
    ownerDocument: doc,
    textContent: "",
    ...events,
  } as unknown as Element;
}

describe("useUploadPreviews", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("remembers each upload by its key and lets go of them when the page closes", () => {
    let n = 0;
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:${++n}`);
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    let hook!: ReturnType<typeof useUploadPreviews>;
    const Probe = () => {
      hook = useUploadPreviews();
      return null;
    };
    const root = createRoot(bareContainer());
    act(() => root.render(<Probe />));
    act(() => {
      hook.rememberUpload("a", new File(["1"], "a.jpg", { type: "image/jpeg" }));
      hook.rememberUpload("b", new File(["2"], "b.jpg", { type: "image/jpeg" }));
      hook.rememberUpload("c");
    });
    expect(hook.previews).toEqual({ a: "blob:1", b: "blob:2" });
    expect(revoke).not.toHaveBeenCalled();

    act(() => root.unmount());
    expect(revoke.mock.calls.map(([url]) => url)).toEqual(["blob:1", "blob:2"]);
  });
});
