import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchQueryMock = vi.hoisted(() => vi.fn());
vi.mock("relay-runtime", async (orig) => ({
  ...(await orig<typeof import("relay-runtime")>()),
  fetchQuery: fetchQueryMock,
}));
vi.mock("@/api/relay/environment", () => ({ default: {} }));

import { isValidPrepUrl } from "./brandKitHelpers";
import { uploadBrandAsset } from "./uploadBrandAsset";

/** Same shape as the API: `<kid>.<base64url payload>.<signature>`. */
function mediaLink(key: string, end: number): string {
  const body = btoa(JSON.stringify({ b: key, e: end }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `https://api.example.com/api/public/media/o/s0.${body}.c2ln/${key.split("/").pop()}`;
}

/** Answers like the API: it names the file and picks the kind of link. */
function serve(link: (key: string) => string | null) {
  const asked: { upload?: string; download?: string } = {};
  fetchQueryMock.mockImplementation((_env, _query, vars: { filePath: string; contentType?: string }) => ({
    toPromise: async () => {
      if (vars.contentType) {
        asked.upload = vars.filePath;
        const [prefix, sub] = vars.filePath.split("/");
        return {
          getUploadUrl: {
            uploadUrl: "https://upload.example.com/put",
            blobName: `${prefix}/${sub}/0123456789abcdef0123456789abcdef.pdf`,
          },
        };
      }
      asked.download = vars.filePath;
      return { getDownloadUrl: link(vars.filePath) };
    },
  }));
  return asked;
}

const file = () => new File(["x"], "Team guide.pdf", { type: "application/pdf" });
const tenantId = "11111111-1111-4111-8111-111111111111";

describe("uploadBrandAsset", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200 })));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchQueryMock.mockReset();
  });

  it("returns a link with no end date that the save forms accept", async () => {
    const asked = serve((key) => mediaLink(key, 0));
    const out = await uploadBrandAsset(file(), tenantId);

    expect(asked.download).toBe(out.blobName);
    expect(out.url).toBe(mediaLink(out.blobName, 0));
    expect(out.inferredKind).toBe("pdf");
    expect(isValidPrepUrl(out.url)).toBe(true);
    expect(out.url.length).toBeLessThanOrEqual(500);
  });

  it("asks for a folder the API gives lasting links for, and that it keeps", async () => {
    const asked = serve((key) => mediaLink(key, 0));
    await uploadBrandAsset(file(), tenantId);

    const [prefix, sub, name] = (asked.upload ?? "").split("/");
    expect(prefix).toBe("products");
    expect(sub).toMatch(/^training-[A-Za-z0-9_-]{1,31}$/);
    expect(name).toMatch(/\.pdf$/);
  });

  it.each([
    ["a link with an end date", (key: string) => mediaLink(key, 1_800_000_000)],
    ["a plain storage address", (key: string) => `https://storage.googleapis.com/some-bucket/${key}`],
    ["a bare file key", (key: string) => key],
    ["nothing", () => null],
  ])("does not hand back %s to be saved", async (_name, link) => {
    serve(link);
    await expect(uploadBrandAsset(file(), tenantId)).rejects.toThrow(/lasting link/i);
  });

  it("stops when the upload itself fails", async () => {
    serve((key) => mediaLink(key, 0));
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 403 })));
    await expect(uploadBrandAsset(file(), tenantId)).rejects.toThrow("Upload failed (403).");
  });
});
