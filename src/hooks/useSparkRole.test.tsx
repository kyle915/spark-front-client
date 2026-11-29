import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shouldRedirectRootToClientDashboard } from "./sparkRoleAccess";
import { useSparkRole, type SparkRole } from "./useSparkRole";

type MockUser = {
  id: string;
  uuid: string;
  email: string;
  firstName: string;
  lastName: string;
  role: { id: string; name: string } | null;
} | null;

const { mockAuthState } = vi.hoisted(() => ({
  mockAuthState: { user: null as MockUser },
}));

vi.mock("@/store/authStore", () => {
  const useAuthStore = (selector: (s: { user: MockUser }) => unknown) =>
    selector(mockAuthState);
  useAuthStore.getState = () => mockAuthState;
  return { useAuthStore };
});

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

function readHookResult(): ReturnType<typeof useSparkRole> {
  let captured!: ReturnType<typeof useSparkRole>;
  function Probe() {
    captured = useSparkRole();
    return null;
  }
  renderToStaticMarkup(<Probe />);
  return captured;
}

describe("useSparkRole cold-boot & auth-bound gating", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal("localStorage", createMemoryStorage());
    mockAuthState.user = null;
  });

  afterEach(() => {
    mockAuthState.user = null;
    vi.unstubAllGlobals();
  });

  it("does not force client role while user === null during cold-boot fetchMe()", () => {
    const res = readHookResult();
    expect(res.role).toBe("admin");
    expect(res.isAdmin).toBe(true);
    expect(res.isClient).toBe(false);
    expect(res.canToggleRole).toBe(false);
  });

  it("respects saved role preference while user === null", () => {
    vi.stubGlobal("localStorage", createMemoryStorage({ "@spark.role": "client" }));
    const res = readHookResult();
    expect(res.role).toBe("client");
    expect(res.isClient).toBe(true);
    expect(res.canToggleRole).toBe(false);
  });

  it("forces client role once user resolves as a brand user even if @spark.role is admin", () => {
    vi.stubGlobal("localStorage", createMemoryStorage({ "@spark.role": "admin" }));
    mockAuthState.user = {
      id: "UserNode:10",
      uuid: "u-10",
      email: "rep@brand.example",
      firstName: "Brand",
      lastName: "Admin",
      role: { id: "Role:2", name: "Brand Admin" },
    };

    const res = readHookResult();
    expect(res.role).toBe("client");
    expect(res.isClient).toBe(true);
    expect(res.isAdmin).toBe(false);
    expect(res.canToggleRole).toBe(false);
  });

  it("preserves admin/client toggle once user resolves as Ignite staff", () => {
    vi.stubGlobal("localStorage", createMemoryStorage({ "@spark.role": "admin" }));
    mockAuthState.user = {
      id: "UserNode:1",
      uuid: "u-1",
      email: "ops@igniteproductions.co",
      firstName: "Ignite",
      lastName: "Staff",
      role: { id: "Role:1", name: "Spark Admin" },
    };

    const adminRes = readHookResult();
    expect(adminRes.role).toBe("admin");
    expect(adminRes.isAdmin).toBe(true);
    expect(adminRes.canToggleRole).toBe(true);

    vi.stubGlobal("localStorage", createMemoryStorage({ "@spark.role": "client" }));
    const previewRes = readHookResult();
    expect(previewRes.role).toBe("client");
    expect(previewRes.isClient).toBe(true);
    expect(previewRes.canToggleRole).toBe(true);
  });

  it("never redirects / or /dashboard to /client-dashboard while user === null", () => {
    const roles: SparkRole[] = ["admin", "client"];
    for (const r of roles) {
      expect(shouldRedirectRootToClientDashboard(null, r, "/")).toBe(false);
      expect(shouldRedirectRootToClientDashboard(null, r, "/dashboard")).toBe(
        false,
      );
    }

    const loadedUser = { id: "UserNode:10" };
    expect(shouldRedirectRootToClientDashboard(loadedUser, "client", "/")).toBe(
      true,
    );
    expect(
      shouldRedirectRootToClientDashboard(loadedUser, "client", "/dashboard"),
    ).toBe(true);
    expect(
      shouldRedirectRootToClientDashboard(loadedUser, "client", "/workspace"),
    ).toBe(false);
    expect(shouldRedirectRootToClientDashboard(loadedUser, "admin", "/")).toBe(
      false,
    );

    const topbarSrc = readFileSync(
      resolve(__dirname, "../layout/SparkTopbar.tsx"),
      "utf8",
    );
    expect(topbarSrc).toContain(
      "shouldRedirectRootToClientDashboard(user, role, pathname)",
    );
  });
});
