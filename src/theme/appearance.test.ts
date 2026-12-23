import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { APPEARANCE_ATTR, endFirstPaintAppearance, holdAppearance } from "./appearance";

// No DOM in this test run: stand in for <html> and localStorage.
const attrs = new Map<string, string>();
const saved = new Map<string, string>();
Object.assign(globalThis, {
  document: {
    documentElement: {
      setAttribute: (k: string, v: string) => attrs.set(k, v),
      removeAttribute: (k: string) => attrs.delete(k),
      getAttribute: (k: string) => attrs.get(k) ?? null,
    },
  },
  localStorage: {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => saved.set(k, v),
    clear: () => saved.clear(),
  },
});

const mode = () => document.documentElement.getAttribute(APPEARANCE_ATTR);

describe("holdAppearance", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute(APPEARANCE_ATTR);
  });

  it("stays light when the old shell leaves after the new one arrived", () => {
    const signInShell = holdAppearance();
    const nextShell = holdAppearance();
    signInShell();
    expect(mode()).toBe("light");
    nextShell();
    expect(mode()).toBeNull();
  });

  it("ignores a second release from the same shell", () => {
    const a = holdAppearance();
    const b = holdAppearance();
    a();
    a();
    expect(mode()).toBe("light");
    b();
  });

  it("keeps an explicit dark choice", () => {
    localStorage.setItem("@spark.appearance", "dark");
    const release = holdAppearance();
    expect(mode()).toBeNull();
    release();
  });
});

describe("endFirstPaintAppearance", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.setAttribute(APPEARANCE_ATTR, "light");
  });

  it("takes the first paint's light off when a page outside the app arrives", () => {
    endFirstPaintAppearance();
    expect(mode()).toBeNull();
  });

  it("leaves a page alone that holds the appearance itself", () => {
    const release = holdAppearance();
    endFirstPaintAppearance();
    expect(mode()).toBe("light");
    release();
  });
});

describe("the first paint script in index.html", () => {
  const html = readFileSync(path.resolve(import.meta.dirname, "../../index.html"), "utf8");
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  const firstPaint = (pathname: string, storage: unknown = localStorage) => {
    document.documentElement.removeAttribute(APPEARANCE_ATTR);
    new Function("location", "localStorage", "window", script)(
      { hostname: "client.example.test", pathname },
      storage,
      { matchMedia: () => ({ matches: true }) },
    );
    return mode();
  };

  beforeEach(() => localStorage.clear());

  it("is light when nothing was chosen, even on a computer set to dark", () => {
    expect(firstPaint("/")).toBe("light");
    expect(firstPaint("/login")).toBe("light");
  });

  it("is light when storage is blocked", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    expect(firstPaint("/", blocked)).toBe("light");
  });

  it("keeps an explicit choice, under the key the app saves it", () => {
    localStorage.setItem("@spark.appearance", "dark");
    expect(firstPaint("/")).toBeNull();
    localStorage.setItem("@spark.appearance", "light");
    expect(firstPaint("/")).toBe("light");
  });

  it("stays dark on the pages that are always dark", () => {
    for (const page of ["/welcome", "/onboarding", "/provider-submit/abc"]) {
      expect(firstPaint(page), page).toBeNull();
    }
    expect(firstPaint("/onboarding-notes")).toBe("light");
  });
});
