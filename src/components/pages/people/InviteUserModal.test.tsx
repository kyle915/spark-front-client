import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/SparkOverlay", () => ({
  default: ({ children, label }: { children: ReactNode; label: string }) => (
    <div role="dialog" aria-label={label}>
      {children}
    </div>
  ),
}));

import { InviteUserModal } from "./InviteUserModal";
import InviteNewBAModal from "@/components/pages/talent/InviteNewBAModal";

vi.mock("react-relay/hooks", async () => ({
  ...(await vi.importActual<typeof import("react-relay/hooks")>("react-relay/hooks")),
  useMutation: () => [vi.fn(), false],
  useLazyLoadQuery: () => ({ tenants: { edges: [] } }),
}));

const text = (node: ReactNode) => renderToStaticMarkup(node);

describe("adding people while ambassadors don't sign in", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    });
  });

  it("adds an ambassador without promising a sign-in", () => {
    for (const html of [
      text(<InviteUserModal role="ambassador" onClose={() => undefined} />),
      text(<InviteNewBAModal onClose={() => undefined} />),
    ]) {
      expect(html).toContain('aria-label="Add an ambassador"');
      expect(html).toContain("Add ambassador</button>");
      expect(html).toContain("sign in to Spark. They check in and");
      expect(html).not.toMatch(/invite|magic|password/i);
    }
  });

  it("passes on what the server did for someone already in Spark", () => {
    const src = readFileSync(resolve(__dirname, "InviteUserModal.tsx"), "utf8");
    expect(src).toContain("alreadyInSparkMessage(r.message, tenantForInvite)");
    expect(src).not.toContain("was already in Spark. Their role");
  });

  it("still invites clients and admins", () => {
    for (const role of ["client", "admin"] as const) {
      const html = text(<InviteUserModal role={role} onClose={() => undefined} />);
      expect(html).toContain(`aria-label="Invite a ${role}"`);
      expect(html).toContain("Send invite →");
      expect(html).not.toContain("sign in to Spark");
    }
  });
});
