import { beforeEach, describe, expect, it, vi } from "vitest";

const { postGql } = vi.hoisted(() => ({ postGql: vi.fn() }));
vi.mock("@/api/httpClient", () => ({ postGql }));

import {
  addAmbassador,
  addToBrandRoster,
  alreadyInSparkMessage,
} from "./addAmbassador";

/** Relay id for brand 101. */
const BRAND = btoa("TenantType:101");

const person = { name: "Test Person One", email: " Test@Example.com ", tenantId: BRAND };

const reply = (field: string, value: unknown) =>
  postGql.mockResolvedValueOnce({ [field]: value });

describe("adding an ambassador while ambassador sign-in is off", () => {
  beforeEach(() => postGql.mockReset());

  it("creates an active ambassador, then puts them on the brand's roster", async () => {
    reply("createAmbassadorWithUser", { success: true });
    reply("createAmbassadorInvitation", { success: true, invitation: null });

    expect(await addAmbassador(person)).toEqual({
      status: "added",
      rosterProblem: null,
    });
    expect(postGql.mock.calls[0][1]).toEqual({
      input: {
        firstName: "Test",
        lastName: "Person One",
        email: "test@example.com",
        isActive: true,
      },
    });
    // The server looks the brand up by number, not by Relay id.
    expect(postGql.mock.calls[1][1]).toEqual({
      input: { email: "test@example.com", tenantId: "101" },
    });
  });

  it("skips the roster when no brand is chosen", async () => {
    reply("createAmbassadorWithUser", { success: true });
    expect(await addAmbassador({ ...person, tenantId: null })).toEqual({
      status: "added",
      rosterProblem: null,
    });
    expect(postGql).toHaveBeenCalledTimes(1);
  });

  it("says so when the person was added but the roster link failed", async () => {
    reply("createAmbassadorWithUser", { success: true });
    postGql.mockRejectedValueOnce(new Error("network"));
    expect(await addAmbassador(person)).toEqual({
      status: "added",
      rosterProblem: "network",
    });
  });

  it("tells an email that is already in Spark apart from a real failure", async () => {
    reply("createAmbassadorWithUser", { success: false, message: "Email already exists." });
    expect(await addAmbassador(person)).toEqual({ status: "exists" });

    reply("createAmbassadorWithUser", { success: false, message: "Not allowed." });
    expect(await addAmbassador(person)).toEqual({
      status: "failed",
      message: "Not allowed.",
    });
    expect(postGql).toHaveBeenCalledTimes(2);
  });
});

describe("adding an email that already has a Spark login", () => {
  const emailed = "User exists. A sign-in link was sent to a@example.com.";

  it("says what the server did, such as sending an email", () => {
    expect(alreadyInSparkMessage(emailed, BRAND)).toBe(
      `${emailed} They are on this brand now, and their role stays the same.`,
    );
  });

  it("names the brand only when there is one", () => {
    expect(alreadyInSparkMessage(emailed, null)).toBe(
      `${emailed} Their role stays the same.`,
    );
    expect(alreadyInSparkMessage(null, "")).toBe(
      "They were already in Spark. Their role stays the same.",
    );
  });
});

describe("putting an existing ambassador on a brand's roster", () => {
  beforeEach(() => postGql.mockReset());

  it("passes on what the server says", async () => {
    reply("createAmbassadorInvitation", {
      success: true,
      message: "Existing BA added to your roster.",
      invitation: null,
    });
    expect(await addToBrandRoster("a@example.com", "101")).toEqual({
      ok: true,
      message: "Existing BA added to your roster.",
    });
  });

  it("never reports an unanswered invitation as someone added", async () => {
    reply("createAmbassadorInvitation", {
      success: true,
      message: "Invitation created successfully.",
      invitation: { id: "1" },
    });
    const result = await addToBrandRoster("a@example.com", "101");
    expect(result.ok).toBe(false);
    expect(result.message).not.toMatch(/invit/i);
  });

  it("asks for a brand instead of calling the server without one", async () => {
    const result = await addToBrandRoster("a@example.com", null);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Choose a brand");
    expect(postGql).not.toHaveBeenCalled();
  });
});
