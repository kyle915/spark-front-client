import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import { RankedBarList } from "@/components/charts/RankedBarList";
import {
  buildRebookWaveHref,
  buildTopStoresPlanHref,
  computeNextMonthWindow,
  pickTopStoresForWave,
} from "@/components/charts/rebookTopStores";
import { RebookTopStoresBar } from "@/components/charts/RebookTopStoresBar";
import { matchWaveTargetStores } from "@/components/pages/map/aiWaveParams";
import {
  parseNewPlanPrefillParams,
  stripNewPlanPrefillParams,
} from "@/plans/planFormTypes";
import { RecapClientSignoff } from "@/recap/RecapClientSignoff";
import { CaseDropCardView } from "@/public/drops/PublicCaseDrop";
import { caseDropPublicUrl, isPublicFieldPath } from "@/utils/publicHosts";
import { stripTrackingNote } from "@/plans/planChannels";

describe("1-Click Retailer Buyer Pitch Pack helpers & row action slot", () => {
  it("extracts clean retailer chain banners from store row labels", () => {
    expect(extractRetailerBannerName("Whole Foods Market #104")).toBe(
      "Whole Foods Market",
    );
    expect(extractRetailerBannerName("H-E-B — South Congress")).toBe("H-E-B");
    expect(extractRetailerBannerName("Total Wine & More (Austin)")).toBe(
      "Total Wine & More",
    );
    expect(extractRetailerBannerName("Sprouts Store #412")).toBe("Sprouts");
    expect(extractRetailerBannerName("—")).toBe("");
  });

  it("opens and closes useBuyerPackStore cleanly", () => {
    useBuyerPackStore.getState().closeBuyerPack();
    expect(useBuyerPackStore.getState().target).toBeNull();
    useBuyerPackStore.getState().openBuyerPack({
      retailer: "H-E-B",
      autoGenerate: true,
    });
    expect(useBuyerPackStore.getState().target).toEqual({
      retailer: "H-E-B",
      autoGenerate: true,
    });
    useBuyerPackStore.getState().closeBuyerPack();
    expect(useBuyerPackStore.getState().target).toBeNull();
  });

  it("renders optional row actions on RankedBarList without breaking primary rows", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RankedBarList
          mode="absolute"
          rows={[
            { key: "r1", label: "Whole Foods Market", value: 420 },
            { key: "r2", label: "Other", value: 50, quiet: true },
          ]}
          renderRowAction={(row) => (
            <button type="button">Build Buyer Pack · {row.label}</button>
          )}
        />
      </MemoryRouter>,
    );
    expect(html).toContain("Build Buyer Pack · Whole Foods Market");
    expect(html).not.toContain("Build Buyer Pack · Other");
  });
});

describe("Turn Top Stores into Next Month's Wave (Analytics -> Action)", () => {
  it("computes next month window, ranks real retail stores, and builds wave + plan URLs", () => {
    const win = computeNextMonthWindow(new Date(2026, 11, 6)); // Dec 6, 2026
    expect(win.startDate).toBe("2027-01-01");
    expect(win.endDate).toBe("2027-01-31");
    expect(win.monthLabel).toBe("January 2027");

    const top = pickTopStoresForWave([
      { label: "No store on the event", sampled: 999, kind: "missing" },
      { label: "ACL Festival", sampled: 800, venue: true },
      { label: "H-E-B #402", sold: 40, unitsPerHour: 10 },
      { label: "Whole Foods — Lamar", sold: 65, unitsPerHour: 16.5 },
      { label: "Sprouts #110", sold: 25, unitsPerHour: 6.2 },
    ]);
    expect(top).toEqual([
      "Whole Foods — Lamar",
      "H-E-B #402",
      "Sprouts #110",
    ]);

    const waveHref = buildRebookWaveHref(top, win);
    expect(waveHref).toContain("/account-map?");
    expect(waveHref).toContain("wave=1");
    expect(waveHref).toContain("waveStart=2027-01-01");
    expect(waveHref).toContain("waveEnd=2027-01-31");

    const planHref = buildTopStoresPlanHref({ storeNames: top, window: win });
    const parsed = parseNewPlanPrefillParams(
      new URLSearchParams(planHref.split("?")[1] ?? ""),
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.name).toBe("January 2027 Top Stores Wave");
    expect(parsed?.startDate).toBe("2027-01-01");
    expect(parsed?.endDate).toBe("2027-01-31");
    expect(parsed?.targetCount).toBe(3);
    expect(parsed?.focusRetailers).toEqual(["Whole Foods", "H-E-B", "Sprouts"]);

    const stripped = stripNewPlanPrefillParams(
      new URLSearchParams(`${planHref.split("?")[1]}&keep=1`),
    );
    expect(stripped.get("newPlan")).toBeNull();
    expect(stripped.get("keep")).toBe("1");
  });

  it("matches top stores fuzzily on Account Map wave handoff and renders RebookTopStoresBar", () => {
    const matched = matchWaveTargetStores(
      { storeKeys: [], storeNames: ["Whole Foods — Lamar", "H-E-B #402"] },
      [
        {
          key: "s1",
          name: "Whole Foods Lamar",
          address: "525 N Lamar Blvd",
          market: "Austin, TX",
          state: "TX",
          position: null,
        },
        {
          key: "s2",
          name: "HEB #402",
          address: "2400 S Congress",
          market: "Austin, TX",
          state: "TX",
          position: null,
        },
      ],
    );
    expect(matched.map((s) => s.key)).toContain("s1");

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RebookTopStoresBar
          storeNames={["Whole Foods — Lamar", "H-E-B #402"]}
          noun="top-converting stores"
        />
      </MemoryRouter>,
    );
    expect(html).toContain("Re-book top stores");
    expect(html).toContain("Draft campaign plan");
    expect(html).toContain("Whole Foods — Lamar");
  });
});

describe("Recap feedback resolution reply & Case Drop QR proof", () => {
  it("renders Resolved status reply for clients and Ops quick-resolve controls in admin view", () => {
    const clientHtml = renderToStaticMarkup(
      <RecapClientSignoff
        approved
        existingStatus="has_feedback"
        existingComment="Please coach BA on cooler placement."
        existingAt="2026-12-06T18:00:00Z"
        resolutionNote="Coached BA & updated store kit"
        resolvedBy="Kyle Ops"
        resolvedAt="2026-12-06T19:00:00Z"
        onSubmit={() => {}}
      />,
    );
    expect(clientHtml).toContain("recap-feedback-resolution-reply");
    expect(clientHtml).toContain("Resolved · Coached BA &amp; updated store kit");
    expect(clientHtml).toContain("by Kyle Ops");

    const opsOpenHtml = renderToStaticMarkup(
      <RecapClientSignoff
        readOnly
        canResolve
        existingStatus="has_feedback"
        existingComment="Missing cold box photo"
        onResolve={() => {}}
        onSubmit={() => {}}
      />,
    );
    expect(opsOpenHtml).toContain("recap-ops-resolve-box");
    expect(opsOpenHtml).toContain("Resolve feedback");
    expect(opsOpenHtml).toContain("Coached BA &amp; updated store kit");
  });

  it("routes /drop/:token to PublicFieldApp, strips DeliveryProof JSON, and renders CaseDropCardView", () => {
    expect(isPublicFieldPath("/drop/abc123")).toBe(true);
    expect(caseDropPublicUrl("tok_42")).toContain("/drop/tok_42");
    expect(
      stripTrackingNote(
        'Front desk drop\n[Tracking: UPS 1Z999]\n[DeliveryProof: {"confirmedAt":"2026-12-06"}]',
      ),
    ).toBe("Front desk drop");

    const html = renderToStaticMarkup(
      <CaseDropCardView
        info={{
          brandName: "Liquid Death",
          venueName: "Equinox Venice",
          address: "1001 Abbot Kinney Blvd",
          city: "Venice",
          stateCode: "CA",
          casesCommitted: 4,
          productNames: ["Mango Chainsaw 12oz"],
          onsitePoc: "Jamie",
          scheduledDate: "2026-12-07",
          statusSlug: "scheduled",
          alreadyConfirmed: false,
          tracking: {
            raw: "UPS 1Z999AA10123456784",
            carrier: "UPS",
            trackingNumber: "1Z999AA10123456784",
            trackingUrl: "https://www.ups.com/track?tracknum=1Z999AA10123456784",
          },
          deliveryProof: null,
        }}
        recipientName=""
        note=""
        photoPreviewUrl={null}
        busy={false}
        error={null}
        onRecipientChange={() => {}}
        onNoteChange={() => {}}
        onPickPhoto={() => {}}
        onConfirm={() => {}}
      />,
    );
    expect(html).toContain("public-case-drop-card");
    expect(html).toContain("Equinox Venice");
    expect(html).toContain("Confirm Box Received");
    expect(html).toContain("UPS tracking");
    expect(html).toContain("No account or login needed");
  });
});
