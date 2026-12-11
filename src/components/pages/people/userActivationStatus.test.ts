import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  clientWelcomeStorageKey,
  describeUserActivation,
  parseBulkInviteRows,
} from "./userActivationStatus";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("userActivationStatus and self-serve client onboarding UX", () => {
  const fixedNow = new Date("2026-12-01T20:00:00Z");

  it("distinguishes active logins, password-set users, and pending invites", () => {
    expect(
      describeUserActivation(
        { lastLogin: "2026-12-01T19:45:00Z", passwordSet: true },
        fixedNow,
      ),
    ).toEqual({
      state: "active",
      label: "Active · just now",
      tone: "var(--spark-ok-ink)",
    });

    expect(
      describeUserActivation(
        { lastLogin: "2026-11-28T18:00:00Z", passwordSet: false },
        fixedNow,
      ),
    ).toEqual({
      state: "active",
      label: "Active · 3d ago",
      tone: "var(--spark-ok-ink)",
    });

    expect(
      describeUserActivation(
        { lastLogin: null, passwordSet: true },
        fixedNow,
      ),
    ).toEqual({
      state: "password_set",
      label: "Password set",
      tone: "var(--spark-sky)",
    });

    expect(
      describeUserActivation(
        { lastLogin: null, passwordSet: false },
        fixedNow,
      ),
    ).toEqual({
      state: "invited",
      label: "Invited · awaiting sign-in",
      tone: "var(--spark-gold)",
    });
  });

  it("parses both email,Name and Name: email bulk invite paste formats", () => {
    const rows = parseBulkInviteRows(
      [
        "- Andy Dunham: andy@americanice.com",
        "Andrew Farrell: andrew@americanice.com",
        "ross@liquid-death.com, Ross Hudgens",
        "solo@brand.com",
      ].join("\n"),
    );
    expect(rows).toEqual([
      { email: "andy@americanice.com", name: "Andy Dunham" },
      { email: "andrew@americanice.com", name: "Andrew Farrell" },
      { email: "ross@liquid-death.com", name: "Ross Hudgens" },
      { email: "solo@brand.com", name: "" },
    ]);
  });

  it("scopes client welcome banner dismissal per user and tenant", () => {
    expect(clientWelcomeStorageKey("u1", "39")).toBe(
      "@spark.clientWelcome.v1.u1.39",
    );
  });

  it("keeps /clients cross-workspace, upgrades /team & /clients/:tenantId, exposes Help to clients, and wires receipt Re-check", () => {
    const clients = read("src/components/pages/clients/SparkClients.tsx");
    expect(clients).toContain("{ filters: {}, first: 500 }");
    expect(clients).not.toContain("tenantId ? { tenantId }");

    const detail = read("src/components/pages/clients/SparkClientDetail.tsx");
    expect(detail).toContain("SparkClientDetailTenantQuery");
    expect(detail).toContain("Brand stakeholders");
    expect(detail).toContain("+ Invite client");
    expect(detail).toContain("RESEND INVITE");

    const team = read("src/components/pages/team/SparkTeam.tsx");
    expect(team).not.toContain('href="/users/create"');
    expect(team).toContain("+ Invite user");
    expect(team).toContain("<InviteUserModal");

    const sidebar = read("src/layout/SparkSidebar.tsx");
    expect(sidebar).toContain('clientLabel: "Help & Support"');

    const receiptsPanel = read("src/recap/RecapReceiptsPanel.tsx");
    expect(receiptsPanel).toContain("RecapReceiptsPanelRecheckMutation");
    expect(receiptsPanel).toContain("Read now");
    expect(receiptsPanel).toContain("Re-check");
  });
});
