import { afterEach, describe, expect, it, vi } from "vitest";
import { login } from "./login";

/** What the server says to someone whose sign-in is switched off. */
const MESSAGE =
  "Ambassadors no longer sign in to Spark. Check in and send your recap in your web browser, using the link for your event. Questions? Text us.";

const answer = (body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })),
  );

describe("password sign-in", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the server's reason in full when it comes as a request error", async () => {
    answer({ data: null, errors: [{ message: MESSAGE }] });
    await expect(login("a@example.com", "x")).rejects.toThrow(MESSAGE);
  });

  it("shows the server's reason in full when it comes with the sign-in result", async () => {
    answer({
      data: {
        tokenAuth: {
          success: false,
          errors: { nonFieldErrors: [{ message: MESSAGE, code: "x" }] },
        },
      },
    });
    await expect(login("a@example.com", "x")).rejects.toThrow(MESSAGE);
  });
});
