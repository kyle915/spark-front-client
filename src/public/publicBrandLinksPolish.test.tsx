import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  SharedPhotoGallerySheet,
  type SharedPhotoGalleryItem,
} from "./SharedPhotoGallerySheet";
import { PitchSlideFilmstrip } from "./pitch/PublicPitch";
import { PublicRecapSignoffDock } from "./recaps/PublicRecap";
import { buildPitchSlidePlan, type PitchPayload } from "./pitch/pitchDeckTypes";
import {
  PublicApproveDock,
  PublicApproveStatusBadge,
} from "./approve/PublicApprove";
import CampaignPhotoHighlights from "@/reports/CampaignPhotoHighlights";

const ROOT = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

const GALLERY_PHOTOS: SharedPhotoGalleryItem[] = [
  {
    id: "p1",
    url: "https://cdn.example.com/shelf-1.jpg",
    title: "HEB #725",
    caption: "4 facings cold box",
    group: "Shelf",
    meta: "Houston, TX",
  },
  {
    id: "p2",
    url: "https://cdn.example.com/shelf-2.jpg",
    title: "HEB #411",
    caption: "Eye-level shelf block",
    group: "Shelf",
    meta: "Austin, TX",
  },
  {
    id: "p3",
    url: "https://cdn.example.com/shelf-3.jpg",
    title: "Sprouts #108",
    caption: "Wide cooler aisle shot",
    group: "Shelf",
    meta: "Dallas, TX",
  },
  {
    id: "p4",
    url: "https://cdn.example.com/endcap-1.jpg",
    title: "HEB #725",
    caption: "Beverage endcap display",
    group: "Endcap",
    meta: "Houston, TX",
  },
  {
    id: "p5",
    url: "https://cdn.example.com/endcap-2.jpg",
    title: "Whole Foods #22",
    caption: "Front-of-store endcap",
    group: "Endcap",
    meta: "Austin, TX",
  },
  {
    id: "p6",
    url: "https://cdn.example.com/table-1.jpg",
    title: "HEB #411",
    caption: "Demo table setup",
    group: "Demo Table",
    meta: "Austin, TX",
  },
  {
    id: "p7",
    url: "https://cdn.example.com/table-2.jpg",
    title: "Sprouts #108",
    caption: "Sample cups ready",
    group: "Demo Table",
    meta: "Dallas, TX",
  },
  {
    id: "p8",
    url: "https://cdn.example.com/table-3.jpg",
    title: "HEB #725",
    caption: "Shopper tasting queue",
    group: "Demo Table",
    meta: "Houston, TX",
  },
  {
    id: "p9",
    url: "https://cdn.example.com/table-4.jpg",
    title: "Whole Foods #22",
    caption: "Ambassador greeting",
    group: "Demo Table",
    meta: "Austin, TX",
  },
];

const PITCH_SAMPLE: PitchPayload = {
  ok: true,
  title: "HEB Line Review Q4",
  brandName: "Liquid Death",
  kpis: { totalVisits: 12, storesActivated: 8, totalSamplesDistributed: 1800, repObservedUnits: 340 },
  topStoreWins: [{ storeLabel: "HEB #725", visits: 3, samplesDistributed: 420, repObservedUnits: 95 }],
  photos: GALLERY_PHOTOS.slice(0, 7).map((p, idx) => ({
    id: p.id,
    url: p.url,
    store: p.title ?? `Store ${idx + 1}`,
    caption: p.caption ?? undefined,
    category: p.group ?? undefined,
  })),
};

describe("Public Shareable Brand Links Polish", () => {
  it("renders SharedPhotoGallerySheet in light-paper studio with 2x2 All photos mosaic, search > 8, ZIP trigger, and left-labeled 2-up/wide sections", () => {
    const closedHtml = renderToStaticMarkup(
      <SharedPhotoGallerySheet
        open={false}
        onClose={() => {}}
        photos={GALLERY_PHOTOS}
      />,
    );
    expect(closedHtml).toBe("");

    const openHtml = renderToStaticMarkup(
      <SharedPhotoGallerySheet
        open={true}
        onClose={() => {}}
        title="Liquid Death · In-store & shelf photos"
        photos={GALLERY_PHOTOS}
        onDownloadZip={() => {}}
        zipLabel="Photos .zip (9)"
      />,
    );
    expect(openHtml).toContain("#f6f6f2");
    expect(openHtml).toContain("#ffffff");
    expect(openHtml).toContain("#e2e4d8");
    expect(openHtml).toContain("#14160f");
    expect(openHtml).toContain("Close");
    expect(openHtml).toContain("Liquid Death · In-store &amp; shelf photos");
    expect(openHtml).toContain("9 photos");
    expect(openHtml).toContain("Photos .zip (9)");
    expect(openHtml).toContain("All photos");
    expect(openHtml).toContain("grid-cols-2 grid-rows-2");
    expect(openHtml).toContain("Search stores or captions");
    expect(openHtml).toContain("Shelf");
    expect(openHtml).toContain("Endcap");
    expect(openHtml).toContain("Demo Table");
    expect(openHtml).toContain("sm:col-span-2");
    expect(openHtml).toContain('aria-label="Open photo 4: Beverage endcap display"');
    expect(openHtml.indexOf('aria-label="Shelf"')).toBeLessThan(
      openHtml.indexOf('aria-label="Endcap"'),
    );
    expect(openHtml.indexOf('aria-label="Endcap"')).toBeLessThan(
      openHtml.indexOf('aria-label="Demo Table"'),
    );

    const smallHtml = renderToStaticMarkup(
      <SharedPhotoGallerySheet
        open={true}
        onClose={() => {}}
        photos={GALLERY_PHOTOS.slice(0, 6)}
      />,
    );
    expect(smallHtml).toContain("6 photos");
    expect(smallHtml).not.toContain("Search stores or captions");
  });

  it("renders Canva-style bottom slide filmstrip and keeps PublicPitch header uncluttered with More menu & readout gallery trigger", () => {
    const slides = buildPitchSlidePlan(PITCH_SAMPLE);
    expect(slides.length).toBeGreaterThanOrEqual(4);

    const filmstripHtml = renderToStaticMarkup(
      <PitchSlideFilmstrip
        slides={slides}
        activeSlide={1}
        onSelect={() => {}}
        accentHex="#2B4C08"
      />,
    );
    expect(filmstripHtml).toContain('aria-label="Slide filmstrip"');
    expect(filmstripHtml).toContain('aria-label="Previous slide"');
    expect(filmstripHtml).toContain('aria-label="Next slide"');
    expect(filmstripHtml).toContain("2px solid #14160f");
    expect(filmstripHtml).toContain(`2 / ${slides.length}`);
    expect(filmstripHtml).toContain("Cover");
    expect(filmstripHtml).toContain("KPIs");

    const pitchSrc = read("src/public/pitch/PublicPitch.tsx");
    expect(pitchSrc).toContain("PitchSlideFilmstrip");
    expect(pitchSrc).toContain("SharedPhotoGallerySheet");
    expect(pitchSrc).toContain("Download .pptx");
    expect(pitchSrc).toContain("PitchFootprintMap");
    expect(pitchSrc).toContain("RecapKpiStrip");
    expect(pitchSrc).toContain("Save PDF");
    expect(pitchSrc).toContain("Copy link");
    expect(pitchSrc).toContain("Copied");
    expect(pitchSrc).toContain("All slides");
    expect(pitchSrc).toContain("Retail Buyer Proof Readout");
    expect(pitchSrc).toContain("Winning SKUs");
    expect(pitchSrc).toContain("+{overflowCount} more");
    expect(pitchSrc).toContain("View all {photos.length}");
    expect(pitchSrc).not.toContain("borderLeft");
    expect(pitchSrc).not.toContain('aria-label="Slide navigation"');
    expect(pitchSrc).not.toContain("Slide {idx + 1} / {slides.length}");
    // View mode switcher lives inside the More (...) menu rather than crowding the header
    expect(pitchSrc).not.toContain('aria-label="Deck view mode"');
    const deckMenuIdx = pitchSrc.indexOf('aria-label="Deck actions"');
    const mainIdx = pitchSrc.indexOf("<main", deckMenuIdx);
    expect(deckMenuIdx).toBeGreaterThan(0);
    expect(mainIdx).toBeGreaterThan(deckMenuIdx);
    const deckMenuSlice = pitchSrc.slice(deckMenuIdx, mainIdx);
    expect(deckMenuSlice).toContain("Readout");
    expect(deckMenuSlice).toContain("Deck");
    expect(deckMenuSlice).toContain("All slides");
  });

  it("wires SharedPhotoGallerySheet into CampaignPhotoHighlights and removes duplicate z-40 headers in PublicRecap & PublicCampaignReport", () => {
    const samplePhotos = Array.from({ length: 8 }, (_, idx) => ({
      url: `https://cdn.example.com/photo-${idx + 1}.jpg`,
      caption: `Activation shot ${idx + 1}`,
    }));
    const highlightsHtml = renderToStaticMarkup(
      <CampaignPhotoHighlights photos={samplePhotos} />,
    );
    expect(highlightsHtml).toContain("Photo highlights · 8");
    expect(highlightsHtml).toContain("+3 more");
    expect(highlightsHtml).toContain("Show all 8 photos");

    const highlightsSrc = read("src/reports/CampaignPhotoHighlights.tsx");
    expect(highlightsSrc).toContain("SharedPhotoGallerySheet");
    expect(highlightsSrc).toContain("setGalleryOpen(true)");

    const recapSrc = read("src/public/recaps/PublicRecap.tsx");
    expect(recapSrc).not.toContain("scrollY > 240");
    expect(recapSrc).not.toContain("fixed top-0 inset-x-0 z-40");
    expect(recapSrc).toContain("xl:top-20");
    expect(recapSrc).toContain("Sign off");
    expect(recapSrc).toContain("<PublicRecapSignoffDock");
    expect(recapSrc).toContain("SharedPhotoGallerySheet");
    expect(recapSrc).toContain("View all {photos.length}");

    const summaryBarIdx = recapSrc.indexOf('aria-label="Recap summary bar"');
    const dockCallIdx = recapSrc.indexOf("<PublicRecapSignoffDock");
    expect(summaryBarIdx).toBeGreaterThan(0);
    expect(dockCallIdx).toBeGreaterThan(summaryBarIdx);
    const summaryBarSlice = recapSrc.slice(summaryBarIdx, dockCallIdx);
    expect(summaryBarSlice).not.toContain("Sign off");

    const recapDockHtml = renderToStaticMarkup(
      <PublicRecapSignoffDock onSignOff={() => {}} />,
    );
    expect(recapDockHtml).toContain('aria-label="Recap review actions"');
    expect(recapDockHtml).toContain("background:#ffffff");
    expect(recapDockHtml).toContain("Sign off");

    const reportSrc = read("src/public/reports/PublicCampaignReport.tsx");
    expect(reportSrc).not.toContain("scrollY > 240");
    expect(reportSrc).not.toContain("fixed top-0 inset-x-0 z-40");
    expect(reportSrc).toContain('aria-label="Report sections"');
    expect(reportSrc).toContain("TenantBrandedRecap");
    expect(reportSrc).toContain("tenantLogoCandidates");
    expect(reportSrc).toContain("skeleton-block");
    expect(reportSrc).toContain('background: "#14160f"');
    expect(reportSrc).toContain('color: "#f6f6f2"');
    expect(reportSrc).not.toContain("Loading report…");
  });

  it("renders PublicApprove status badges, docked floating action bar, inline 2-step approval confirm, and hides Approve when declining", () => {
    expect(
      renderToStaticMarkup(<PublicApproveStatusBadge state="pending" />),
    ).toContain("Pending approval");
    expect(
      renderToStaticMarkup(<PublicApproveStatusBadge state="approved" />),
    ).toContain("Approved");
    expect(
      renderToStaticMarkup(<PublicApproveStatusBadge state="declined" />),
    ).toContain("Declined");

    const defaultDock = renderToStaticMarkup(
      <PublicApproveDock
        showDecline={false}
        confirmingApprove={false}
        submitting={false}
        canSendDecline={false}
        onStartApprove={() => {}}
        onConfirmApprove={() => {}}
        onCancelApprove={() => {}}
        onOpenDecline={() => {}}
        onCancelDecline={() => {}}
        onSendDecline={() => {}}
      />,
    );
    expect(defaultDock).toContain("Approve request");
    expect(defaultDock).toContain("Decline");
    expect(defaultDock).toContain("1px solid #dcddd5");
    expect(defaultDock).not.toContain("Confirm approval");

    const confirmDock = renderToStaticMarkup(
      <PublicApproveDock
        showDecline={false}
        confirmingApprove={true}
        submitting={false}
        canSendDecline={false}
        onStartApprove={() => {}}
        onConfirmApprove={() => {}}
        onCancelApprove={() => {}}
        onOpenDecline={() => {}}
        onCancelDecline={() => {}}
        onSendDecline={() => {}}
      />,
    );
    expect(confirmDock).toContain("Confirm approval");
    expect(confirmDock).toContain("Cancel");
    expect(confirmDock).toContain("notifies the requestor and the Ignite staffing team");

    const declineDock = renderToStaticMarkup(
      <PublicApproveDock
        showDecline={true}
        confirmingApprove={false}
        submitting={false}
        canSendDecline={true}
        onStartApprove={() => {}}
        onConfirmApprove={() => {}}
        onCancelApprove={() => {}}
        onOpenDecline={() => {}}
        onCancelDecline={() => {}}
        onSendDecline={() => {}}
      />,
    );
    expect(declineDock).toContain("Send decline");
    expect(declineDock).toContain("Cancel");
    expect(declineDock).not.toContain("Approve request");
    expect(declineDock).not.toContain("Confirm approval");

    const approveSrc = read("src/public/approve/PublicApprove.tsx");
    expect(approveSrc).toContain("recap-doc-badge");
    expect(approveSrc).toContain("Pending approval");
    expect(approveSrc).not.toContain('label="Request ID"');
    expect(approveSrc).toContain("SparkMark");
    expect(approveSrc).toContain("tenantLogoCandidates");
    expect(approveSrc).toContain("tenantLogoPlate");
    expect(approveSrc).toContain("skeleton-block");
    expect(approveSrc).toContain("google.com/maps/search");
    expect(approveSrc).toContain("Approve request");
    expect(approveSrc).toContain("min-h-dvh");
    expect(approveSrc).toContain("#f6f6f2");
    expect(approveSrc).not.toContain("NEEDS YOUR APPROVAL");
    expect(approveSrc).not.toContain("Loading request…");
    expect(approveSrc).not.toContain("rounded-3xl");
    expect(approveSrc).not.toContain("Georgia");
    expect(approveSrc).not.toContain("#faf7f1");
  });
});
