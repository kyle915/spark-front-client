import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  coBrandPhotoCategory,
  isCoBrandPhotoCategory,
  parseCoBrandPhotoCategory,
  useCoBrandRecap,
  type CoBrandDraftState,
  type CoBrandOptions,
  type CoBrandRecapState,
} from "./coBrandRecap";
import { CoBrandSections } from "./CoBrandRecapCards";
import { enqueueRecap, flushPendingRecap, type PhotoBlobStore } from "./offlineRecap";

const SAMPLE_OPTIONS: CoBrandOptions = {
  groupName: "Beverage Co",
  requestedTenantIds: ["t-2"],
  brands: [
    {
      tenantId: "t-2",
      name: "Sibling Seltzer",
      primaryColor: "#FFFFFF",
      templateId: "tpl-2",
      products: [{ id: "p-1", name: "Lime 12oz", imageUrl: null }],
      requestedProductIds: ["p-1"],
      sections: [
        {
          id: "sec-2",
          name: "Brand display",
          fields: [
            {
              id: "f-notes",
              name: "Display notes",
              required: true,
              type: "text",
              options: [],
            },
            {
              id: "f-photo",
              name: "Brand B shelf photo",
              required: true,
              type: "photo",
              options: [],
            },
          ],
        },
      ],
    },
    {
      tenantId: "t-3",
      name: "Other Tonic",
      primaryColor: "#2563eb",
      templateId: "tpl-3",
      products: [],
      requestedProductIds: [],
      sections: [
        {
          id: "sec-3",
          name: "Photo proof",
          fields: [
            {
              id: "f-photo-3",
              name: "Tonic table photo",
              required: false,
              type: "image",
              options: [],
            },
          ],
        },
      ],
    },
  ],
};

function snapshotHook(
  options: CoBrandOptions,
  initial?: CoBrandDraftState | null,
): CoBrandRecapState {
  let captured!: CoBrandRecapState;
  function Probe() {
    captured = useCoBrandRecap(options, initial);
    return null;
  }
  renderToStaticMarkup(<Probe />);
  return captured;
}

describe("coBrandRecap photo slice routing & CoBrandSections rendering", () => {
  it("parses and identifies cobrand photo categories cleanly", () => {
    const cat = coBrandPhotoCategory("t-2", "f-photo");
    expect(cat).toBe("cobrand:t-2:f-photo");
    expect(isCoBrandPhotoCategory(cat)).toBe(true);
    expect(isCoBrandPhotoCategory(null)).toBe(false);
    expect(isCoBrandPhotoCategory("bucket-1")).toBe(false);
    expect(parseCoBrandPhotoCategory(cat)).toEqual({
      tenantId: "t-2",
      fieldId: "f-photo",
    });
  });

  it("renders photo fields inside CoBrandSections and guards white primaryColor borders", () => {
    const renderedFields: string[] = [];
    function Harness() {
      const state = useCoBrandRecap(SAMPLE_OPTIONS);
      return (
        <CoBrandSections
          state={state}
          cardStyle={{ background: "#fff" }}
          headingStyle={{ fontSize: 16 }}
          renderField={({ field }) => {
            renderedFields.push(field.id);
            return <div data-field={field.id}>{field.name}</div>;
          }}
        />
      );
    }

    const html = renderToStaticMarkup(<Harness />);
    expect(renderedFields).toEqual(["f-notes", "f-photo"]);
    expect(html).toContain("Brand B shelf photo");
    expect(html).toContain("4px solid #1c1917");
  });

  it("validates required co-brand photo fields and attaches uploaded files per brand slice", () => {
    const state = snapshotHook(SAMPLE_OPTIONS, {
      enabled: true,
      selected: ["t-2", "t-3"],
      values: { "t-2": { "f-notes": "Endcap stocked" } },
      samples: {},
    });

    const cat2 = coBrandPhotoCategory("t-2", "f-photo");
    const cat3 = coBrandPhotoCategory("t-3", "f-photo-3");

    expect(state.validate([])).toBe(
      'Sibling Seltzer: please add a photo for "Brand B shelf photo".',
    );
    expect(
      state.validate(
        [{ category: cat2, state: "failed", failedOffline: true }],
        { allowFailedOffline: true },
      ),
    ).toBeNull();

    const payload = state.payload([
      { blobName: "checkin/b2-a.jpg", category: cat2, sha256: "a".repeat(64) },
      { blobName: "checkin/b2-a.jpg", category: cat2 }, // duplicate ignored
      { blobName: "checkin/b3-only.jpg", category: cat3 },
    ]);

    expect(payload).toEqual([
      {
        tenantId: "t-2",
        fieldValues: [{ customFieldId: "f-notes", value: "Endcap stocked" }],
        productSamples: [],
        files: [{ blobName: "checkin/b2-a.jpg", sha256: "a".repeat(64) }],
      },
      {
        tenantId: "t-3",
        fieldValues: [],
        productSamples: [],
        files: [{ blobName: "checkin/b3-only.jpg" }],
      },
    ]);
  });

  it("flushes offline co-brand photos onto their sibling slice without polluting host files", async () => {
    const memStore = new Map<string, string>();
    const storage = {
      getItem: (k: string) => memStore.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memStore.set(k, v);
      },
      removeItem: (k: string) => {
        memStore.delete(k);
      },
    };
    const blobs = new Map<string, File>();
    const photoStore: PhotoBlobStore = {
      put: async (id, file) => {
        blobs.set(id, file);
      },
      get: async (id) => blobs.get(id) ?? null,
      delete: async (ids) => {
        for (const id of ids) blobs.delete(id);
      },
    };

    const hostFile = new File(["host"], "host.jpg", { type: "image/jpeg" });
    const coFile = new File(["co"], "co.jpg", { type: "image/jpeg" });
    const cat2 = coBrandPhotoCategory("t-2", "f-photo");

    await enqueueRecap(
      {
        code: "CHK-1",
        token: "tok-1",
        fieldValues: [{ customFieldId: "host-f", value: "ok" }],
        files: [
          {
            id: "ph-host",
            blobName: null,
            category: "bucket-setup",
            filename: "host.jpg",
            contentType: "image/jpeg",
          },
          {
            id: "ph-co",
            blobName: null,
            category: cat2,
            sha256: "b".repeat(64),
            filename: "co.jpg",
            contentType: "image/jpeg",
          },
        ],
        productSamples: [],
        totalEngagements: 45,
        coBrands: [
          {
            tenantId: "t-2",
            fieldValues: [{ customFieldId: "f-notes", value: "Great traffic" }],
            productSamples: [],
          },
        ],
        submittedAt: "2026-12-05T02:00:00Z",
        photoFiles: {
          "ph-host": hostFile,
          "ph-co": coFile,
        },
        id: "idem-1",
      },
      storage,
      photoStore,
    );

    const postRecap = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const outcome = await flushPendingRecap(
      {
        code: "CHK-1",
        putPhoto: async (file) => ({
          blobName: `uploaded/${file.name}`,
        }),
        postRecap,
      },
      storage,
      photoStore,
    );

    expect(outcome).toBe("flushed");
    expect(postRecap).toHaveBeenCalledTimes(1);
    const postedBody = postRecap.mock.calls[0]![0];
    expect(postedBody.files).toEqual([
      { blobName: "uploaded/host.jpg", category: "bucket-setup" },
    ]);
    expect(postedBody.coBrands).toEqual([
      {
        tenantId: "t-2",
        fieldValues: [{ customFieldId: "f-notes", value: "Great traffic" }],
        productSamples: [],
        files: [{ blobName: "uploaded/co.jpg", sha256: "b".repeat(64) }],
      },
    ]);
  });
});
