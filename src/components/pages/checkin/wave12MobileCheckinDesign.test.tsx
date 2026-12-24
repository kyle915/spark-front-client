import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import CheckinStepBar from "./CheckinStepBar";
import { card, photoRemove, wrap } from "./checkinStyles";
import IdentifyStep from "./IdentifyStep";
import { clearPastRecapIntent, FORGOT_PAST_RECAP_CTA, writePastRecapIntent } from "./leftoverCheckin";
import { RecapCompletionBar } from "./RecapCompleteness";
import RecapForm from "./RecapForm";
import { PhotoBucketZone } from "./RecapPhotoStep";
import { ShiftReceiptCard } from "./ShiftReceiptCard";
import { buildShiftReceiptMetrics } from "./checkinReceiptAndSync";
import type { Photo, Template } from "./checkinTypes";

const ROOT = resolve(__dirname, "../../../..");
const readRepo = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

function makePhoto(id: string, overrides: Partial<Photo> = {}): Photo {
  return {
    id,
    file: new File(["img"], `${id}.jpg`, { type: "image/jpeg" }),
    blobName: `blob/${id}.jpg`,
    previewUrl: `blob:preview-${id}`,
    state: "done",
    category: "b-sampling",
    ...overrides,
  };
}

const multiSectionTemplate: Template = {
  id: "tpl-w12",
  name: "Retail Sampling Recap",
  productSamples: true,
  products: [
    { id: "p-1", name: "Original", category: "Core", imageUrl: null },
    { id: "p-2", name: "Lime", category: "Core", imageUrl: null },
  ],
  sections: [
    {
      id: "sec-1",
      name: "Counts",
      fields: [
        {
          id: "f-sampled",
          name: "Consumers sampled",
          required: true,
          type: "number",
          options: [],
        },
      ],
    },
    {
      id: "sec-2",
      name: "Feedback",
      fields: [
        {
          id: "f-notes",
          name: "Account notes",
          required: true,
          type: "longtext",
          options: [],
        },
      ],
    },
  ],
};

afterEach(() => {
  clearPastRecapIntent("W12-TEST");
});

describe("Wave 12 — Mobile BA Check-In & Recap Form Design Polish", () => {
  it("renders high-contrast CheckinStepBar with safeButtonAccent, WCAG checkInk, 14px bottom spacing, and mobile stacked CSS", () => {
    const limeHtml = renderToStaticMarkup(
      <CheckinStepBar
        accent="#C4D82E"
        steps={[
          { key: "info", label: "Your info", state: "done" },
          { key: "in", label: "Check in", state: "current" },
          { key: "recap", label: "Recap", state: "todo" },
          { key: "out", label: "Check out", state: "todo" },
        ]}
      />,
    );
    expect(limeHtml).toContain("margin-bottom:14px");
    expect(limeHtml).toContain('class="spark-step-track"');
    expect(limeHtml).toContain('class="spark-step-track-label"');
    // Completed checkmark on bright lime uses dark ink (#0a0d09), never white-on-lime
    expect(limeHtml).toContain("background:#C4D82E");
    expect(limeHtml).toContain("color:#0a0d09");

    const whiteHtml = renderToStaticMarkup(
      <CheckinStepBar
        accent="#ffffff"
        steps={[
          { key: "info", label: "Your info", state: "done" },
          { key: "in", label: "Check in", state: "current" },
        ]}
      />,
    );
    // White brand accent clamps to dark ink (#171a1c) with white check ink (#ffffff)
    expect(whiteHtml).toContain("background:#171a1c");
    expect(whiteHtml).toContain("color:#ffffff");

    const polishCss = readRepo("src/components/pages/checkin/checkinPolish.css");
    expect(polishCss).toContain("@media (max-width: 520px)");
    expect(polishCss).toContain(".spark-step-track-item");
    expect(polishCss).toContain("flex-direction: column");
    expect(polishCss).toContain("white-space: normal");
    expect(polishCss).toContain("overflow: visible");
    expect(polishCss).toContain("input:-webkit-autofill");
    expect(polishCss).toContain("0 0 0 1000px #ffffff inset");
    expect(polishCss).toContain("input:focus-visible");
    expect(polishCss).toContain(".spark-checkin select");
    expect(polishCss).toContain('input[type="date"]');
    expect(polishCss).toContain('input[type="time"]');

    const checkinSrc = readRepo("src/components/pages/checkin/SparkCheckin.tsx");
    expect(checkinSrc).toContain('import "./checkinPolish.css"');
    expect(checkinSrc).toContain("accent={safeButtonAccent(accent)}");
  });

  it("polishes IdentifyStep CTA hierarchy, spacing, past-recap empty date framing, and check-in surface tokens", () => {
    expect(wrap.fontFamily).toContain("var(--font-body");
    expect(wrap.padding).toBe("max(16px, env(safe-area-inset-top)) 16px 48px");
    // A flat white card with a line around it
    expect(card.borderRadius).toBe("var(--spark-radius-card)");
    expect(card.boxShadow).toBeUndefined();

    const receiptHtml = renderToStaticMarkup(
      <ShiftReceiptCard
        metrics={buildShiftReceiptMetrics({
          workedHoursValue: 4,
          clockInAt: "2026-12-11T14:00:00Z",
          clockOutAt: "2026-12-11T18:00:00Z",
          snapshot: { samplesCount: 50, photosCount: 3, filedAt: "2026-12-11T18:05:00Z" },
        })}
      />,
    );
    expect(receiptHtml).toContain("border-radius:var(--spark-radius-control)");

    const identifyHtml = renderToStaticMarkup(
      <IdentifyStep
        code="W12-TEST"
        accent="#1c1917"
        storeKey="k-w12"
        onDone={() => {}}
        needsEventDetails
      />,
    );
    // Primary submit CTA is full-width with 16px top margin; secondary past-recap CTA is softened
    expect(identifyHtml).toMatch(/<button[^>]*width:100%;margin-top:16px[^>]*>Start check-in<\/button>/);
    expect(identifyHtml).toMatch(
      new RegExp(
        `<button[^>]*min-height:48px[^>]*background:#f8f9f9;color:#434a4e;font-size:14px;font-weight:600[^>]*>${FORGOT_PAST_RECAP_CTA.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</button>`,
      ),
    );
    expect(identifyHtml).toContain("margin:6px 0 0");
    expect(identifyHtml).not.toContain("margin:-2px 0 0");
    expect(identifyHtml).toMatch(/margin-top:8px[^>]*>[\s\S]*Use my current location/);

    // Past-recap empty date input renders clear helper framing for iOS Safari
    writePastRecapIntent("W12-TEST");
    const pastHtml = renderToStaticMarkup(
      <IdentifyStep
        code="W12-TEST"
        accent="#1c1917"
        storeKey="k-w12"
        onDone={() => {}}
        needsEventDetails
      />,
    );
    expect(pastHtml).toContain('data-testid="past-recap-date-prompt"');
    expect(pastHtml).toContain('data-empty="true"');
    expect(pastHtml).toContain('data-placeholder="Tap to pick shift date"');
  });

  it("unifies RecapForm sticky header without nested RecapCompletionBar and collapses quick-fill tools into a 1-row strip", () => {
    const html = renderToStaticMarkup(
      <RecapForm
        code="W12-TEST"
        token="tok-w12"
        template={multiSectionTemplate}
        photoBuckets={[
          {
            id: "b-sampling",
            name: "Consumer Sampling Pictures",
            helper: "Clear shots of consumers holding the product",
            min: 2,
          },
        ]}
        accent="#C4D82E"
        brandName="Spark Demo"
        eventDate="2026-12-11"
        onCancel={vi.fn()}
        onSubmitted={vi.fn(async () => {})}
        onQueued={vi.fn()}
      />,
    );

    // Unified sticky top bar has Back, single X/Y pill, 3px progress track, and section jump bar — no duplicate RecapCompletionBar
    expect(html).toContain('data-testid="recap-sticky-top"');
    expect(html).toContain('data-testid="recap-required-progress"');
    expect(html).toContain('data-testid="recap-progress-track"');
    expect(html).toContain("height:3px");
    expect(html).toContain('data-testid="recap-section-jump-bar"');
    expect(html).not.toContain('data-testid="recap-completion-bar"');
    expect(html).not.toContain("of 4 ready");

    // Quick-fill tools are collapsed by default into a compact 1-row strip
    expect(html).toContain('data-testid="recap-quick-fill-bar"');
    expect(html).toContain('data-testid="quick-fill-voice-toggle"');
    expect(html).toContain('data-testid="quick-fill-tally-toggle"');
    expect(html).toContain("Voice recap");
    expect(html).toContain("Scan tally sheet");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("Say what happened");
    expect(html).not.toContain("Fill from photo");

    // Standalone RecapCompletionBar still exports cleanly and supports sticky={false}
    const inlineBar = renderToStaticMarkup(
      <RecapCompletionBar totalCheckpoints={4} items={[]} sticky={false} />,
    );
    expect(inlineBar).toContain('data-testid="recap-completion-bar"');
    expect(inlineBar).not.toContain("position:sticky");

    // VoiceRecapCard is free of UI mic emoji
    expect(readRepo("src/components/pages/checkin/VoiceRecapCard.tsx")).not.toContain("🎙️");
  });

  it("renders breathable PhotoBucketZone with 26px remove pill, compact corner status pill, mobile CSS classes, and full-width hoisted warnings", () => {
    expect(photoRemove.top).toBe(6);
    expect(photoRemove.right).toBe(6);
    expect(photoRemove.width).toBe(26);
    expect(photoRemove.height).toBe(26);

    const html = renderToStaticMarkup(
      <PhotoBucketZone
        bucket={{
          id: "b-sampling",
          name: "Consumer Sampling Pictures",
          helper: "Show product clearly in hand",
          min: 2,
        }}
        photos={[
          makePhoto("p-ok"),
          makePhoto("p-bad", {
            check: { kind: "warn", message: "Photo looks dark", dismissed: false },
          }),
        ]}
        onAdd={() => {}}
        onRemove={() => {}}
        onKeep={() => {}}
        accent="#C4D82E"
        blockedPhotoIds={new Set(["p-bad"])}
      />,
    );

    // Responsive mobile bucket header & grid classes are wired
    expect(html).toContain('class="spark-checkin-photo-bucket-head"');
    expect(html).toContain('class="spark-checkin-photo-bucket-actions"');
    expect(html).toContain('class="spark-checkin-photo-grid"');
    expect(html).toContain('class="spark-checkin-photo-remove"');

    // Compact corner pill names the state and leaves the photo visible
    expect(html).toContain('data-testid="photo-status-pill"');
    expect(html).toContain(">Saved</span>");

    // Warning cards are hoisted full-width AFTER photo-thumbnail-grid (not trapped inside a grid cell)
    const gridIdx = html.indexOf('data-testid="photo-thumbnail-grid"');
    const warningIdx = html.indexOf('data-testid="photo-warning-stack"');
    const retakeIdx = html.indexOf("Retake 1 receipt");
    const blurryIdx = html.indexOf("Photo looks dark");
    expect(gridIdx).toBeGreaterThan(-1);
    expect(warningIdx).toBeGreaterThan(gridIdx);
    expect(retakeIdx).toBeGreaterThan(warningIdx);
    expect(blurryIdx).toBeGreaterThan(warningIdx);

    const polishCss = readRepo("src/components/pages/checkin/checkinPolish.css");
    expect(polishCss).toContain("@media (max-width: 480px)");
    expect(polishCss).toContain(".spark-checkin-photo-bucket-head");
    expect(polishCss).toContain(".spark-checkin-photo-bucket-actions");
    expect(polishCss).toContain(".spark-checkin-photo-grid");
    expect(polishCss).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
    expect(polishCss).toContain(".spark-checkin-photo-remove::after");
  });
});
