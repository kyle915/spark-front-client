import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { tf, writeFieldLang } from "@/components/pages/checkin/fieldLocale";
import {
  PhotoBucketZone,
  PhotoFramingGuideCard,
  classifyPhotoExampleKind,
} from "@/components/pages/checkin/RecapPhotoStep";
import { GpsNotice } from "@/public/clock/PublicClock";
import { buildTrainingHubDeepLink } from "@/public/jobs/PublicJobBoard";
import { resolveInitialTrainingTab } from "@/public/training/TrainingHub";
import { PublicShareHeader } from "./PublicShareHeader";

const ROOT = resolve(__dirname, "../../..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("Track D — P1.3 Field Check-In & Public Polish", () => {
  it("translates RecapCompletionBar, PhotoBucketZone, RecapCompletenessChecklist, and RecapForm headings in ES while passing EN verbatim", () => {
    const pairs: Array<[string, string]> = [
      ["Recap completion progress", "Progreso del reporte"],
      ["Next needed", "Siguiente pendiente"],
      ["Upload photos", "Subir fotos"],
      ["+ Upload photo", "+ Subir foto"],
      ["Take photo", "Tomar foto"],
      ["Mandatory", "Obligatoria"],
      ["Before you submit", "Antes de enviar"],
      ["Store", "Tienda"],
      ["Products sampled", "Productos degustados"],
      ["See example", "Ver ejemplo"],
      ["Hide example", "Ocultar ejemplo"],
      ["Save draft", "Guardar borrador"],
      ["Submit recap", "Enviar reporte"],
    ];
    for (const [en, es] of pairs) {
      expect(tf("en", en)).toBe(en);
      expect(tf("es", en)).toBe(es);
    }
  });

  it("classifies bucket names and renders inline SVG photo-framing guide cards with zero external stock URLs", () => {
    expect(classifyPhotoExampleKind("Table Set Up")).toBe("setup");
    expect(classifyPhotoExampleKind("Before & After Shelf / Stock")).toBe("shelf");
    expect(classifyPhotoExampleKind("Product Spend")).toBe("receipt");
    expect(classifyPhotoExampleKind("Expense Receipts")).toBe("receipt");
    expect(classifyPhotoExampleKind("Consumer Sampling Pictures")).toBe("sampling");

    for (const kind of ["setup", "shelf", "receipt", "sampling"] as const) {
      const html = renderToStaticMarkup(<PhotoFramingGuideCard kind={kind} lang="en" />);
      expect(html).toContain('data-testid="photo-example-guide"');
      expect(html).toContain(`data-example-kind="${kind}"`);
      expect(html).toContain("<svg");
      expect(html).not.toContain("http://");
      expect(html).not.toContain("https://");
    }

    const esReceipt = renderToStaticMarkup(<PhotoFramingGuideCard kind="receipt" lang="es" />);
    expect(esReceipt).toContain("Recibo legible");

    const bucketHtml = renderToStaticMarkup(
      <PhotoBucketZone
        bucket={{ id: "b-setup", name: "Table Set Up", min: 2, helper: "" }}
        photos={[]}
        onAdd={() => {}}
        onRemove={() => {}}
        accent="#1c1917"
      />,
    );
    expect(bucketHtml).toContain('data-testid="photo-example-toggle"');
    expect(bucketHtml).toContain("See example");
    expect(bucketHtml).toContain("multiple");

    // Reset locale defensively in case a browser-like environment persists state
    writeFieldLang("en");
  });

  it("renders inline iOS/Safari and Chrome Location recovery steps on PERMISSION_DENIED in PublicClock", () => {
    const deniedHtml = renderToStaticMarkup(<GpsNotice status="denied" />);
    expect(deniedHtml).toContain('data-testid="public-clock-location-recovery-steps"');
    expect(deniedHtml).toContain("Settings → Safari → Location");
    expect(deniedHtml).toContain("lock / tune icon");

    const okHtml = renderToStaticMarkup(<GpsNotice status="ok" />);
    expect(okHtml).not.toContain("public-clock-location-recovery-steps");
  });

  it("deep-links required_claim Brand Hub links to readiness + returnTo=jobs and honors initial tab in TrainingHub", () => {
    expect(
      buildTrainingHubDeepLink("https://client.igniteproductions.co/training/TH-2HRV3D", "required_claim"),
    ).toBe("https://client.igniteproductions.co/training/TH-2HRV3D?tab=readiness&returnTo=jobs");
    expect(
      buildTrainingHubDeepLink("/training/TH-2HRV3D", "required_claim"),
    ).toBe("/training/TH-2HRV3D?tab=readiness&returnTo=jobs");
    expect(
      buildTrainingHubDeepLink("/training/TH-2HRV3D", "optional"),
    ).toBe("/training/TH-2HRV3D");

    expect(resolveInitialTrainingTab("readiness")).toEqual({ tab: "check", section: "quiz" });
    expect(resolveInitialTrainingTab("quiz")).toEqual({ tab: "check", section: "quiz" });
    expect(resolveInitialTrainingTab("faqs")).toEqual({ tab: "faqs", section: "faqs" });
    expect(resolveInitialTrainingTab("resources")).toEqual({ tab: "guide", section: "resources" });
    expect(resolveInitialTrainingTab(null)).toEqual({ tab: "guide", section: "guide" });

    const jobBoardSrc = read("src/public/jobs/PublicJobBoard.tsx");
    expect(jobBoardSrc).toContain("visibilitychange");
    expect(jobBoardSrc).toContain("Continue ↓");

    const trainingSrc = read("src/public/training/TrainingHub.tsx");
    expect(trainingSrc).toContain('data-testid="training-hub-return-jobs-btn"');
    expect(trainingSrc).toContain("Return to open shifts");
  });

  it("persists SparkPublicExpressForm drafts in sessionStorage with section progress, collapsible optionals, and 24h 30-min picker preserved", () => {
    const formSrc = read("src/public/form/SparkPublicExpressForm.tsx");
    expect(formSrc).toContain("sessionStorage");
    expect(formSrc).toContain('data-testid="express-session-draft-banner"');
    expect(formSrc).toContain('data-testid="express-section-progress"');
    expect(formSrc).toContain('data-testid="express-optional-section-toggle"');
    expect(formSrc).toContain("SharedTimeSlotSelect");
    expect(formSrc).toContain("clearSessionDraft(slug)");
  });
});

describe("Track D — P2.1 PublicShareHeader & Onboarding Sandbox Link", () => {
  it("renders standalone and embedded PublicShareHeader with Copy link, Print / Save PDF, and print:hidden", () => {
    const standalone = renderToStaticMarkup(
      <PublicShareHeader
        brandName="Torch THC"
        title="Q4 Field Recap"
        subtitle="Dec 2026"
        status="Approved"
      />,
    );
    expect(standalone).toContain("<header");
    expect(standalone).toContain("print:hidden");
    expect(standalone).toContain("Q4 Field Recap");
    expect(standalone).toContain("Dec 2026");
    expect(standalone).toContain("Approved");
    expect(standalone).toContain("Copy link");
    expect(standalone).toContain("Print / Save PDF");

    const embedded = renderToStaticMarkup(<PublicShareHeader embedded />);
    expect(embedded).not.toContain("<header");
    expect(embedded).toContain("print:hidden");
    expect(embedded).toContain("Copy link");
    expect(embedded).toContain("Print / Save PDF");
  });

  it("adopts PublicShareHeader across all 7 public share deliverables and adds /sandbox link on /onboarding", () => {
    const deliverables = [
      "src/public/recaps/PublicRecap.tsx",
      "src/public/reports/PublicCampaignReport.tsx",
      "src/public/program/PublicProgram.tsx",
      "src/public/billing/PublicInvoice.tsx",
      "src/public/pitch/PublicPitch.tsx",
      "src/public/photos/PublicPhotoAlbum.tsx",
      "src/pilot/WorkspaceSharePublicPage.tsx",
    ];
    for (const rel of deliverables) {
      const src = read(rel);
      expect(src, `${rel} should import PublicShareHeader`).toContain("PublicShareHeader");
    }

    const onboardingSrc = read("src/pilot/SelfServeOnboardingPage.tsx");
    expect(onboardingSrc).toContain('to="/sandbox"');
    expect(onboardingSrc).toContain("Preview live sample workspace →");
  });
});
