import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { checkinSteps } from "./checkinSteps";
import { buildShiftReceiptMetrics } from "./checkinReceiptAndSync";
import { ShiftReceiptCard } from "./CheckinReceiptCard";
import RecapForm from "./RecapForm";
import {
  hasCheckinBrandBadge,
  sanitizePhotosOnlyContext,
  scrubPhotosOnlyEventName,
} from "./photosOnlyCheckin";
import type { Context } from "./checkinTypes";

describe("unbranded photosOnly check-in mode", () => {
  it("hides TenantLogo badge when brand payload is unbranded", () => {
    expect(
      hasCheckinBrandBadge({
        name: "",
        primaryColor: null,
        image: null,
        logoUrl: null,
        requestUrlName: null,
      }),
    ).toBe(false);
    expect(hasCheckinBrandBadge(null)).toBe(false);
    expect(
      hasCheckinBrandBadge({
        name: "Liquid Death",
        primaryColor: "#000000",
        image: null,
        logoUrl: null,
        requestUrlName: "ighn-liquid-death",
      }),
    ).toBe(true);
  });

  it("scrubs any cached Kalshi brand/recap artifacts when photosOnly is enabled", () => {
    const dirty: Context = {
      mode: "tenant",
      photosOnly: true,
      brand: {
        name: "Kalshi",
        primaryColor: "#09C285",
        image: "https://storage.googleapis.com/sparkio-production/tenants/1794433508781_kalshi-logo.svg",
        logoUrl: "https://storage.googleapis.com/sparkio-production/tenants/1794433508781_kalshi-logo.svg",
        requestUrlName: "rjhq-kalshi",
      },
      event: {
        uuid: "ev-1",
        name: "10/24/2026 - West Mall Drive, Cleveland, Ohio 44114 (Kalshi)",
        address: "West Mall Drive, Cleveland, Ohio 44114",
        startTime: null,
        endTime: null,
        storeManagerName: "Kalshi Lead",
        storeManagerPhone: "555-0100",
        eventType: { id: "139", name: "Event Activation" },
      },
      recentLocations: [
        {
          name: "10/24/2026 - West Mall Drive, Cleveland, Ohio 44114 (Kalshi)",
          address: "West Mall Drive, Cleveland, Ohio 44114",
        },
      ],
      resources: [{ label: "Kalshi Deck", kind: "pdf", url: "https://example.com/k.pdf" }],
      trainingUrl: "https://example.com/k.pdf",
      template: {
        id: "12",
        name: "Kalshi · Event Activation Recap",
        productSamples: true,
        sections: [
          {
            id: "s1",
            name: "Feedback",
            fields: [
              {
                id: "f1",
                name: "What percent of consumer had heard of or tried Kalshi before?",
                required: true,
                type: "text",
                options: [],
              },
            ],
          },
        ],
        products: [{ id: "p1", name: "Kalshi Merch", imageUrl: null }],
      },
      photoBuckets: [
        {
          id: "b1",
          name: "Kalshi Activation Photos",
          helper: "Kalshi photos",
          min: 3,
          accept: "image/*,video/*",
        },
      ],
    };

    const cleaned = sanitizePhotosOnlyContext(dirty);
    expect(JSON.stringify(cleaned).toLowerCase()).not.toContain("kalshi");
    expect(cleaned.brand.name).toBe("");
    expect(cleaned.brand.image).toBeNull();
    expect(cleaned.brand.logoUrl).toBeNull();
    expect(cleaned.template?.sections).toEqual([]);
    expect(cleaned.template?.products).toEqual([]);
    expect(cleaned.photoBuckets?.[0]?.name).toBe("Photos");
    expect(scrubPhotosOnlyEventName("Kalshi")).toBe("Shift");
  });

  it("renders Your info -> Clock in -> Photos -> Clock out in step bar", () => {
    const steps = checkinSteps({
      identified: true,
      clockState: "clocked_in",
      hasRecap: false,
      photosOnly: true,
    });
    expect(steps.map((s) => `${s.label}:${s.state}`)).toEqual([
      "Your info:done",
      "Clock in:done",
      "Photos:current",
      "Clock out:todo",
    ]);
  });

  it("omits Samples column on ShiftReceiptCard in photosOnly mode", () => {
    const metrics = buildShiftReceiptMetrics({
      workedHoursValue: 4.5,
      clockInAt: "2026-12-08T14:00:00Z",
      clockOutAt: "2026-12-08T18:30:00Z",
      photosOnly: true,
      snapshot: { samplesCount: null, photosCount: 6, filedAt: "2026-12-08T18:25:00Z" },
    });
    const html = renderToStaticMarkup(<ShiftReceiptCard metrics={metrics} />);
    expect(html).toContain("Hours");
    expect(html).toContain("4.5 hrs");
    expect(html).toContain("Photos");
    expect(html).toContain("6");
    expect(html).not.toContain("Samples");
  });

  it("renders strictly photo upload + Save photos in RecapForm when photosOnly is true", () => {
    const html = renderToStaticMarkup(
      <RecapForm
        code="KA-FE8ZXR"
        token="tok-123"
        template={{
          id: "1",
          name: "Photos",
          productSamples: false,
          sections: [],
          products: [],
        }}
        photoBuckets={[
          {
            id: "7",
            name: "Photos",
            helper: "Take a photo or choose from your library",
            min: 0,
            accept: "image/*,video/*",
          },
        ]}
        accent="#1c1917"
        brandName=""
        eventDate="2026-12-08T12:00:00Z"
        photosOnly
        onCancel={() => {}}
        onSubmitted={vi.fn(async () => {})}
        onQueued={() => {}}
      />,
    );

    expect(html).toContain("Add photos");
    expect(html).toContain("Save photos");
    expect(html).not.toMatch(/Corporate Card Used/i);
    expect(html).not.toMatch(/Total engagements/i);
    expect(html).not.toMatch(/Dictate/i);
    expect(html).not.toMatch(/Save draft/i);
    expect(html).not.toMatch(/Submit recap/i);
    expect(html.toLowerCase()).not.toContain("kalshi");
  });
});
