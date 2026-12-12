import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BuyerNextStepCard } from "@/public/pitch/BuyerNextStepCard";
import { ProgramProofTriptych } from "@/public/program/PublicProgram";
import { StoreProofTriptych } from "@/public/store/PublicStoreDossier";
import { PublicPhotoAlbumHeroSpread } from "@/public/photos/PublicPhotoAlbum";
import { CaseDropCardView } from "@/public/drops/PublicCaseDrop";
import { ExpressConfirmationChannelSpot } from "@/public/form/SparkPublicExpressForm";
import { BaVerifiedCredentialCard } from "@/public/training/TrainingHub";
import { trainingHubTheme } from "@/public/training/trainingHubTheme";
import {
  PLAN_CHANNELS,
  PLAN_CHANNEL_ORDER,
  channelIllustrationForActivationType,
  channelIllustrationForKey,
} from "@/plans/planChannels";

const ROOT = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Wave 15 Item #9 — Public Parity, Channel Miniatures, BA Credential & Empty States", () => {
  it("1. flattens legacy double-bezel wrappers on PublicProgram, PublicStoreDossier, and BuyerNextStepCard", () => {
    for (const rel of [
      "src/public/program/PublicProgram.tsx",
      "src/public/store/PublicStoreDossier.tsx",
      "src/public/pitch/BuyerNextStepCard.tsx",
    ]) {
      const src = read(rel);
      expect(src, `${rel} should drop rounded-[1.5rem] p-1.5 double bezel`).not.toContain(
        "rounded-[1.5rem] p-1.5",
      );
      expect(src, `${rel} should drop rounded-[1.125rem] inner bezel`).not.toContain(
        "rounded-[1.125rem]",
      );
      expect(src, `${rel} should use clean rounded-2xl hairline editorial cards`).toContain(
        "rounded-2xl p-5 sm:p-6",
      );
    }

    const buyerCardHtml = renderToStaticMarkup(
      <BuyerNextStepCard
        kind="program"
        token="tok_program_123"
        brandName="Meadowlark Botanicals"
      />,
    );
    expect(buyerCardHtml).toContain("rounded-2xl p-5 sm:p-6");
    expect(buyerCardHtml).not.toContain("rounded-[1.5rem]");
    expect(buyerCardHtml).toContain("Ready to sample Meadowlark Botanicals or expand doors?");
  });

  it("2. renders editorial hero photo spreads on PublicPhotoAlbum and 3-photo proof triptychs on PublicStoreDossier & PublicProgram", () => {
    expect(
      renderToStaticMarkup(
        <PublicPhotoAlbumHeroSpread photos={[]} onOpen={() => {}} />,
      ),
    ).toBe("");

    const makePhoto = (overrides: {
      id: string;
      url: string;
      store: string;
      market?: string;
      category?: string;
      caption?: string;
      eventDate?: string;
      retailer?: string;
      state?: string;
    }) => ({
      retailer: "",
      market: "",
      state: "",
      category: "",
      caption: "",
      eventDate: "",
      ...overrides,
    });

    const onePhotoHtml = renderToStaticMarkup(
      <PublicPhotoAlbumHeroSpread
        photos={[
          makePhoto({
            id: "p1",
            url: "https://cdn.example.com/1.jpg",
            store: "Whole Foods Lamar",
            market: "Austin, TX",
            category: "Endcap",
            caption: "Chilled front endcap",
            eventDate: "2026-12-01",
          }),
        ]}
        onOpen={() => {}}
      />,
    );
    expect(onePhotoHtml).toContain('data-testid="public-photo-album-hero-spread"');
    expect(onePhotoHtml).toContain("aspect-[16/10]");
    expect(onePhotoHtml).toContain("Whole Foods Lamar");

    const twoPhotoHtml = renderToStaticMarkup(
      <PublicPhotoAlbumHeroSpread
        photos={[
          makePhoto({ id: "p1", url: "https://cdn.example.com/1.jpg", store: "Whole Foods Lamar" }),
          makePhoto({ id: "p2", url: "https://cdn.example.com/2.jpg", store: "H-E-B Mueller" }),
        ]}
        onOpen={() => {}}
      />,
    );
    expect(twoPhotoHtml).toContain("md:grid-cols-2");
    expect(twoPhotoHtml).toContain("H-E-B Mueller");

    const spreadHtml = renderToStaticMarkup(
      <PublicPhotoAlbumHeroSpread
        photos={[
          makePhoto({ id: "p1", url: "https://cdn.example.com/1.jpg", store: "Whole Foods Lamar" }),
          makePhoto({ id: "p2", url: "https://cdn.example.com/2.jpg", store: "H-E-B Mueller" }),
          makePhoto({ id: "p3", url: "https://cdn.example.com/3.jpg", store: "Sprouts South" }),
          makePhoto({ id: "p4", url: "https://cdn.example.com/4.jpg", store: "Central Market" }),
        ]}
        onOpen={() => {}}
      />,
    );
    expect(spreadHtml).toContain("md:grid-cols-3");
    expect(spreadHtml).toContain("md:col-span-2");
    expect(spreadHtml).toContain("Whole Foods Lamar");
    expect(spreadHtml).toContain("H-E-B Mueller");
    expect(spreadHtml).toContain("Sprouts South");
    expect(spreadHtml).not.toContain("Central Market");

    const albumSrc = read("src/public/photos/PublicPhotoAlbum.tsx");
    expect(albumSrc).toContain("<PublicPhotoAlbumHeroSpread");
    expect(albumSrc).toContain("visiblePhotos.slice(3)");
    expect(albumSrc).toContain("setLightboxIdx(idx)");

    // Store dossier proof triptych
    expect(
      renderToStaticMarkup(
        <StoreProofTriptych
          photos={[]}
          totalCount={0}
          storeName="H-E-B Mueller"
          onInspect={() => {}}
        />,
      ),
    ).toBe("");

    const storeTriptychHtml = renderToStaticMarkup(
      <StoreProofTriptych
        photos={[
          { url: "https://cdn.example.com/s1.jpg", category: "Shelf", eventDate: "2026-12-01" },
          { url: "https://cdn.example.com/s2.jpg", category: "Sampling Table", eventDate: "2026-12-02" },
          { url: "https://cdn.example.com/s3.jpg", category: "Endcap", eventDate: "2026-12-03" },
        ]}
        totalCount={5}
        storeName="H-E-B Mueller"
        onInspect={() => {}}
      />,
    );
    expect(storeTriptychHtml).toContain('data-testid="store-dossier-proof-triptych"');
    expect(storeTriptychHtml).toContain("sm:grid-cols-3");
    expect(storeTriptychHtml).toContain("aspect-[16/10]");
    expect(storeTriptychHtml).toContain("editorial-photo-frame");
    expect(storeTriptychHtml).toContain("H-E-B Mueller");

    // Program proof triptych
    expect(
      renderToStaticMarkup(
        <ProgramProofTriptych photos={[]} totalCount={0} onInspect={() => {}} />,
      ),
    ).toBe("");

    const programTriptychHtml = renderToStaticMarkup(
      <ProgramProofTriptych
        photos={[
          { url: "https://cdn.example.com/a1.jpg", caption: "Austin TX — Demo Table" },
          { url: "https://cdn.example.com/a2.jpg", caption: "Dallas TX — Cold Box" },
          { url: "https://cdn.example.com/a3.jpg", caption: "Houston TX — Endcap" },
        ]}
        totalCount={12}
        onInspect={() => {}}
      />,
    );
    expect(programTriptychHtml).toContain('data-testid="program-proof-triptych"');
    expect(programTriptychHtml).toContain("sm:grid-cols-3");
    expect(programTriptychHtml).toContain("editorial-photo-frame");
    expect(programTriptychHtml).toContain("12 photos");
  });

  it("3. wires PublicDeadLink and skeleton-block on PublicCaseDrop and PublicApprove", () => {
    const dropSrc = read("src/public/drops/PublicCaseDrop.tsx");
    expect(dropSrc).toContain("PublicDeadLink");
    expect(dropSrc).toContain("<PublicDeadLink");
    expect(dropSrc).toContain("skeleton-block");
    expect(dropSrc).not.toContain("Loading delivery card…");
    expect(dropSrc).toContain('kind="channel-field"');

    const dropHtml = renderToStaticMarkup(
      <CaseDropCardView
        info={{
          brandName: "Torch THC",
          venueName: "Equinox Austin",
          address: "100 Congress Ave",
          city: "Austin",
          stateCode: "TX",
          casesCommitted: 3,
          productNames: ["Berry Seltzer 5mg"],
          onsitePoc: "Morgan",
          scheduledDate: "2026-12-12",
          statusSlug: "scheduled",
          alreadyConfirmed: false,
          tracking: null,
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
    expect(dropHtml).toContain('data-spark-illustration="channel-field"');
    expect(dropHtml).toContain("/illustrations/channel-field.webp");

    const approveSrc = read("src/public/approve/PublicApprove.tsx");
    expect(approveSrc).toContain("PublicDeadLink");
    expect(approveSrc).toContain("<PublicDeadLink");
    expect(approveSrc).toContain("skeleton-block");
  });

  it("4. maps all 4 activation channel miniatures cleanly across planChannels, PlansList, PlanDetail, FieldMarketing, and SparkPublicExpressForm", () => {
    expect(PLAN_CHANNEL_ORDER).toEqual([
      "retail",
      "event_activation",
      "field_sampling",
      "product_seeding",
    ]);
    expect(channelIllustrationForKey("retail")).toBe("channel-retail");
    expect(channelIllustrationForKey("event_activation")).toBe("channel-event");
    expect(channelIllustrationForKey("field_sampling")).toBe("channel-field");
    expect(channelIllustrationForKey("product_seeding")).toBe("channel-seeding");
    for (const key of PLAN_CHANNEL_ORDER) {
      expect(PLAN_CHANNELS[key].illustration).toBe(channelIllustrationForKey(key));
    }

    expect(channelIllustrationForActivationType("In-Store Tasting")).toBe("channel-retail");
    expect(channelIllustrationForActivationType("Festival / On-Premise")).toBe("channel-event");
    expect(channelIllustrationForActivationType("Trade Show Booth")).toBe("channel-event");
    expect(channelIllustrationForActivationType("Field Marketing Merchandising")).toBe("channel-field");
    expect(channelIllustrationForActivationType("Street Team Guerilla")).toBe("channel-field");
    expect(channelIllustrationForActivationType("Influencer Gifting & Seeding")).toBe("channel-seeding");
    expect(channelIllustrationForActivationType("Wholesale Case Drop")).toBe("channel-seeding");
    expect(channelIllustrationForActivationType(null, null)).toBe("channel-retail");

    // Express form confirmation miniature rendering + fallback
    expect(
      renderToStaticMarkup(
        <ExpressConfirmationChannelSpot requestTypeName="Retail Sampling" />,
      ),
    ).toContain('data-spark-illustration="channel-retail"');
    expect(
      renderToStaticMarkup(
        <ExpressConfirmationChannelSpot requestTypeName="Event Activation" />,
      ),
    ).toContain('data-spark-illustration="channel-event"');
    expect(
      renderToStaticMarkup(
        <ExpressConfirmationChannelSpot requestTypeName="Field Sampling" />,
      ),
    ).toContain('data-spark-illustration="channel-field"');
    expect(
      renderToStaticMarkup(
        <ExpressConfirmationChannelSpot requestTypeName="Product Seeding" />,
      ),
    ).toContain('data-spark-illustration="channel-seeding"');
    expect(
      renderToStaticMarkup(
        <ExpressConfirmationChannelSpot requestTypeName="" />,
      ),
    ).toContain('data-spark-illustration="channel-retail"');

    const plansListSrc = read("src/plans/PlansList.tsx");
    expect(plansListSrc).toContain("SparkIllustration");
    expect(plansListSrc).toContain('data-testid="plans-channel-overview"');
    expect(plansListSrc).toContain("meta.illustration");

    const planDetailSrc = read("src/plans/PlanDetail.tsx");
    expect(planDetailSrc).toContain("SparkIllustration");
    expect(planDetailSrc).toContain("PLAN_CHANNELS[primaryChannel].illustration");
    expect(planDetailSrc).toContain("SparkEmptyState");

    const fieldSrc = read("src/field/FieldMarketing.tsx");
    expect(fieldSrc).toContain("SparkIllustration");
    expect(fieldSrc).toContain("SparkEmptyState");
    expect(fieldSrc).toContain('"channel-field"');
    expect(fieldSrc).toContain('"channel-event"');
    expect(fieldSrc).toContain('"channel-seeding"');

    const expressSrc = read("src/public/form/SparkPublicExpressForm.tsx");
    expect(expressSrc).toContain("SparkIllustration");
    expect(expressSrc).toContain("ExpressConfirmationChannelSpot");
  });

  it("5. renders screenshot-ready BA Verified Credential Card with ba-certified seal and skeleton-block on TrainingHub", () => {
    const lightTheme = trainingHubTheme("Torch THC");
    const lightHtml = renderToStaticMarkup(
      <BaVerifiedCredentialCard
        ambassadorName="Jordan Rivera"
        brandName="Torch THC"
        moduleTitle="Retail Sampling & Compliance Hub"
        quizVersion={3}
        certifiedAt="2026-12-12T15:30:00Z"
        expiresAt="2027-06-12T00:00:00Z"
        scoreCorrect={5}
        scoreTotal={5}
        scorePct={100}
        credentialId="a1b2c3d4-9999-4000-8000-000000000001"
        theme={lightTheme}
      />,
    );
    expect(lightHtml).toContain('data-testid="ba-verified-credential-card"');
    expect(lightHtml).toContain('data-spark-illustration="ba-certified"');
    expect(lightHtml).toContain("/illustrations/ba-certified-seal.webp");
    expect(lightHtml).toContain("Verified Brand Ambassador");
    expect(lightHtml).toContain("Jordan Rivera");
    expect(lightHtml).toContain("Torch THC");
    expect(lightHtml).toContain("Retail Sampling &amp; Compliance Hub");
    expect(lightHtml).toContain("5/5");
    expect(lightHtml).toContain("(100%)");
    expect(lightHtml).toContain("ID · A1B2C3D4");

    const darkTheme = trainingHubTheme("Liquid Death");
    const darkHtml = renderToStaticMarkup(
      <BaVerifiedCredentialCard
        ambassadorName="Sam Taylor"
        brandName="Liquid Death"
        moduleTitle="Field Brand Readiness"
        quizVersion={2}
        theme={darkTheme}
      />,
    );
    expect(darkHtml).toContain('data-spark-illustration="ba-certified"');
    expect(darkHtml).toContain("Sam Taylor");
    expect(darkHtml).toContain("Certified · v2");

    const trainingSrc = read("src/public/training/TrainingHub.tsx");
    expect(trainingSrc).toContain("skeleton-block");
    expect(trainingSrc).toContain("<BaVerifiedCredentialCard");
    expect(trainingSrc).not.toContain(">Loading…<");
  });

  it("6. upgrades SparkAcademy and SparkAcademyManage with academy illustration, semantic buttons, and pill-group tabs", () => {
    const academySrc = read("src/components/pages/academy/SparkAcademy.tsx");
    expect(academySrc).toContain('illustration="academy"');
    expect(academySrc).toContain('className="pill-group flex-wrap"');
    expect(academySrc).toContain("pill-btn");
    expect(academySrc).toContain("<button\n      type=\"button\"\n      onClick={onOpen}");
    expect(academySrc).not.toContain('<div className="spark-card hov p-5 cursor-pointer" onClick={onOpen}>');

    const manageSrc = read("src/components/pages/academy/SparkAcademyManage.tsx");
    expect(manageSrc).toContain('illustration="academy"');
    expect(manageSrc).toContain('className="pill-group"');
    expect(manageSrc).toContain("pill-btn");
  });

  it("7. upgrades remaining bare empty states in SparkCalendar, SparkInventory, and SparkPhotoGallery", () => {
    const calSrc = read("src/components/pages/calendar/SparkCalendar.tsx");
    expect(calSrc).toContain("SparkEmptyState");
    expect(calSrc).toContain('illustration="calendar"');

    const invSrc = read("src/components/pages/inventory/SparkInventory.tsx");
    const invEmptyMatches = invSrc.match(/<SparkEmptyState\b[\s\S]*?\/>/g) ?? [];
    expect(invEmptyMatches.length).toBeGreaterThanOrEqual(8);
    for (const block of invEmptyMatches) {
      expect(block, "Every SparkEmptyState in SparkInventory must pass illustration=\"inventory\"").toContain(
        'illustration="inventory"',
      );
    }

    const photosSrc = read("src/components/pages/photos/SparkPhotoGallery.tsx");
    expect(photosSrc).toContain("SparkEmptyState");
    expect(photosSrc).toContain('illustration="photos"');
    expect(photosSrc).not.toContain("Choose a client to see its photos.\n          </p>");
  });
});
