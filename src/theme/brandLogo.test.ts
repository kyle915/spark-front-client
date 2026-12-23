import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadBrandLogo, uploadBrandLogo } from "./brandLogo";

const API = "https://api.test/graphql";
const PUT_URL = "https://store.test/uploads/new.png?signed";
const LINK = "https://api.test/api/public/media/o/s0.abc.def/new.png";

type Sent = { url: string; auth: string | undefined; body: unknown };
let sent: Sent[];

/** A server that, like the real one, answers signed-in people only. */
function serve(url: string, init: RequestInit): Response {
  const auth = (init.headers as Record<string, string>).Authorization;
  const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
  sent.push({ url, auth, body });
  if (url === PUT_URL) return new Response(null, { status: 200 });
  if (auth !== "JWT my-token") {
    return Response.json({ data: null, errors: [{ message: "Sign in first." }] });
  }
  const query: string = body.query;
  if (query.includes("GetUploadUrl")) {
    return Response.json({
      data: { getUploadUrl: { uploadUrl: PUT_URL, blobName: "uploads/new.png" } },
    });
  }
  const tenant = { id: "7", image: LINK };
  return Response.json({
    data: query.includes("UpdateTenantLogo")
      ? { updateTenant: { success: true, message: null, tenant } }
      : { tenant },
  });
}

beforeEach(() => {
  sent = [];
  vi.stubEnv("VITE_GRAPHQL_ENDPOINT", API);
  vi.stubGlobal("localStorage", { getItem: (key: string) => (key === "@token" ? "my-token" : null) });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => serve(url, init));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const logo = () => new File(["x"], "logo.png", { type: "image/png" });

it("uploads a logo as the signed-in person and saves its key", async () => {
  await expect(uploadBrandLogo("7", logo())).resolves.toBe(LINK);
  expect(sent.map(({ url, auth }) => [url, auth])).toEqual([
    [API, "JWT my-token"],
    [PUT_URL, undefined], // the sign-in stays with Spark
    [API, "JWT my-token"],
  ]);
  expect(sent[2].body).toMatchObject({
    variables: { input: { id: "7", image: "uploads/new.png" } },
  });
});

it("loads the saved logo as the signed-in person", async () => {
  await expect(loadBrandLogo("7")).resolves.toBe(LINK);
});

it("says why an upload was refused", async () => {
  vi.stubGlobal("localStorage", { getItem: () => null });
  await expect(uploadBrandLogo("7", logo())).rejects.toThrow("Sign in first.");
  expect(sent).toHaveLength(1);
});
