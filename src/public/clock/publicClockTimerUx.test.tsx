import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  ClockedIn,
  GpsNotice,
  PublicClockShell,
  type Session,
} from "./PublicClock";
import { ShiftElapsedBadge } from "@/components/pages/checkin/SparkCheckin";
import { PhotoBucketZone } from "@/components/pages/checkin/RecapPhotoStep";
import { RecapCompletionBar } from "@/components/pages/checkin/RecapCompleteness";
import { photoRemove } from "@/components/pages/checkin/checkinStyles";
import LiveShiftCounterCard from "@/components/pages/checkin/LiveShiftCounterCard";
import { writeLiveShiftCounter } from "@/components/pages/checkin/liveShiftCounter";
import type { Photo, Template } from "@/components/pages/checkin/checkinTypes";
import type { StorageLike } from "@/components/pages/checkin/offlineClock";

const ROOT = resolve(__dirname, "../../..");
const readRepo = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

function memStorage(): StorageLike {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => {
      m.set(k, v);
    },
    removeItem: (k) => {
      m.delete(k);
    },
  };
}

const SAMPLE_SESSION: Session = {
  id: "sess-42",
  firstName: "Dana",
  lastName: "Reyes",
  email: "dana@example.com",
  market: "Phoenix",
  address: "123 Camelback Rd, Phoenix, AZ",
  timezone: "America/Phoenix",
  clockInAt: "2026-12-05T16:00:00.000Z",
  clockInGps: "ok",
  clockOutAt: null,
  clockOutGps: null,
  durationMinutes: null,
};

function makePhoto(id: string, overrides: Partial<Photo> = {}): Photo {
  return {
    id,
    file: new File(["img"], `${id}.jpg`, { type: "image/jpeg" }),
    blobName: `blob/${id}.jpg`,
    previewUrl: `blob:preview-${id}`,
    state: "done",
    category: "b-setup",
    ...overrides,
  };
}

function makeSkuTemplate(count: number): Template {
  return {
    id: `tpl-${count}`,
    name: `Demo (${count} SKUs)`,
    productSamples: true,
    products: Array.from({ length: count }, (_, idx) => ({
      id: `sku-${idx + 1}`,
      name: `Flavor ${idx + 1}`,
      category: "Core Line",
      imageUrl: null,
    })),
    sections: [],
  };
}

describe("PublicClock focal shift timer, GPS verified chip & safe check-out", () => {
  it("folds link label into a quiet header subtitle instead of stacking uppercase eyebrows", () => {
    const html = renderToStaticMarkup(
      <PublicClockShell brand={null} label="Generic clock — template">
        <div>Body</div>
      </PublicClockShell>,
    );
    expect(html).toContain('data-spark-mode="light"');
    expect(html).toContain('data-testid="public-clock-subtitle"');
    expect(html).toContain("Generic clock — template");
    expect(html).not.toContain("GENERIC CLOCK — TEMPLATE");
  });

  it("renders centered oversized tabular elapsed timer, ON THE CLOCK pill, hairline metadata rows, and GPS verified chip", () => {
    const nowMs = Date.parse("2026-12-05T17:23:45.000Z"); // 01:23:45 after clockInAt
    const html = renderToStaticMarkup(
      <ClockedIn
        session={SAMPLE_SESSION}
        accent="#C4D82E"
        busy={null}
        error={null}
        gps="ok"
        nowMs={nowMs}
        onClockOut={() => {}}
        onOpenLocationGuide={() => {}}
      />,
    );

    expect(html).toContain('data-testid="public-clock-elapsed-timer"');
    expect(html).toContain("01:23:45");
    expect(html).toContain("font-variant-numeric:tabular-nums");
    expect(html).toContain("var(--font-display");
    expect(html).toContain('data-testid="public-clock-status-pill"');
    expect(html).toContain("Checked in");
    expect(html).toContain("Dana, you&#x27;re checked in");
    expect(html).toContain("Since");
    expect(html).toContain("Where");
    expect(html).toContain("Market");
    expect(html).toContain("border-top:1px solid rgba(23, 26, 28, 0.08)");
    expect(html).toContain('data-testid="public-clock-gps-verified"');
    expect(html).toContain("GPS verified");
  });

  it("guards Check out behind SparkCheckin's SwipeToConfirm slide track", () => {
    const idleHtml = renderToStaticMarkup(
      <ClockedIn
        session={SAMPLE_SESSION}
        accent="#C4D82E"
        busy={null}
        error={null}
        gps="ok"
        nowMs={Date.parse("2026-12-05T16:15:00.000Z")}
        onClockOut={() => {}}
        onOpenLocationGuide={() => {}}
      />,
    );
    expect(idleHtml).toContain('data-testid="public-clock-out-swipe"');
    expect(idleHtml).toContain("spark-swipe-track");
    expect(idleHtml).toContain('aria-label="Check out"');
    expect(idleHtml).toContain("Slide to check out");

    const busyHtml = renderToStaticMarkup(
      <ClockedIn
        session={SAMPLE_SESSION}
        accent="#C4D82E"
        busy="Checking out…"
        error={null}
        gps="ok"
        nowMs={Date.parse("2026-12-05T16:15:00.000Z")}
        onClockOut={() => {}}
        onOpenLocationGuide={() => {}}
      />,
    );
    expect(busyHtml).toContain("Checking out…");
    expect(busyHtml).toContain('aria-disabled="true"');
  });

  it("shows GPS verified when status is ok without attachedMessage, preserves attachedMessage verbatim, and raises denied CTAs to 44px", () => {
    const okDefault = renderToStaticMarkup(<GpsNotice status="ok" />);
    expect(okDefault).toContain("GPS verified");
    expect(okDefault).toContain("var(--spark-ok-ink");
    expect(okDefault).toContain("var(--spark-ok-bg");

    const okAttached = renderToStaticMarkup(
      <GpsNotice status="ok" attachedMessage="Verified GPS attached to this shift." />,
    );
    expect(okAttached).toContain("Verified GPS attached to this shift.");

    const deniedHtml = renderToStaticMarkup(
      <GpsNotice status="denied" onAttachGps={() => {}} onOpenGuide={() => {}} />,
    );
    expect(deniedHtml).toContain("Attach GPS to this shift");
    expect(deniedHtml).toContain("How to allow location →");
    const buttons = [...deniedHtml.matchAll(/<button\b[^>]*>/g)].map((m) => m[0]);
    expect(buttons).toHaveLength(2);
    for (const btn of buttons) {
      expect(btn).toContain("min-height:44px");
    }
  });
});

describe("SparkCheckin live elapsed shift timer hero lockup", () => {
  it("renders tabular elapsed duration in badge & hero variants and wires hero lockup in CheckedInFlow Time clock card", () => {
    const badgeHtml = renderToStaticMarkup(
      <ShiftElapsedBadge
        clockInAt="2026-12-05T15:00:00.000Z"
        nowMs={Date.parse("2026-12-05T17:05:09.000Z")}
      />,
    );
    expect(badgeHtml).toContain('data-testid="checkin-elapsed-timer"');
    expect(badgeHtml).toContain("02:05:09");
    expect(badgeHtml).toContain("font-variant-numeric:tabular-nums");

    const heroHtml = renderToStaticMarkup(
      <ShiftElapsedBadge
        clockInAt="2026-12-05T15:00:00.000Z"
        nowMs={Date.parse("2026-12-05T17:05:09.000Z")}
        variant="hero"
      />,
    );
    expect(heroHtml).toContain('data-testid="checkin-elapsed-timer"');
    expect(heroHtml).toContain("02:05:09");
    expect(heroHtml).toContain("clamp(40px, 11vw, 52px)");
    expect(heroHtml).toContain('data-testid="checkin-hero-status-pill"');
    expect(heroHtml).toContain("Checked in");

    const checkinSrc = readRepo("src/components/pages/checkin/SparkCheckin.tsx");
    expect(checkinSrc).toContain("<ShiftElapsedBadge");
    expect(checkinSrc).toContain('variant="hero"');
  });
});

describe("RecapPhotoStep, RecapCompleteness, RecapForm & LiveShiftCounterCard upgrades", () => {
  it("removes duplicate PHOTO_CAP counter in PhotoBucketZone, uses inset photoRemove, 3-col thumbnail grid, and 44px Retake/Replace/Keep targets", () => {
    expect(photoRemove.top).toBe(6);
    expect(photoRemove.right).toBe(6);

    const bucketHtml = renderToStaticMarkup(
      <PhotoBucketZone
        bucket={{ id: "b-setup", name: "Setup", min: 2, helper: "Wide shot of table" }}
        photos={[
          makePhoto("p1", {
            check: { kind: "warn", message: "Photo looks blurry", dismissed: false },
          }),
        ]}
        onAdd={() => {}}
        onRemove={() => {}}
        onKeep={() => {}}
        accent="#C4D82E"
      />,
    );

    expect(bucketHtml).toContain("1 of 2 suggested");
    expect(bucketHtml).not.toContain("1/100");
    expect(bucketHtml).toContain("+ Upload photo");
    expect(bucketHtml).toContain('aria-label="+ Setup"');
    expect(bucketHtml).not.toContain("(Library)");
    expect(bucketHtml).not.toContain("(Camera)");
    expect(bucketHtml).toContain('data-testid="photo-thumbnail-grid"');
    expect(bucketHtml).toContain("grid-template-columns:repeat(3, minmax(0, 1fr))");
    expect(bucketHtml).toContain("Retake");
    expect(bucketHtml).toContain("Replace");
    expect(bucketHtml).toContain("Keep");

    // Verify Retake, Replace, and Keep buttons each carry min-height:44px
    const actionBtns = [...bucketHtml.matchAll(/<button\b[^>]*>(?:Retake|Replace|Keep)<\/button>/g)].map(
      (m) => m[0],
    );
    expect(actionBtns).toHaveLength(3);
    for (const btn of actionBtns) {
      expect(btn).toContain("min-height:44px");
    }
  });

  it("collapses satisfied multi-bucket PhotoBucketZone behind View or edit photos (N) toggle", () => {
    const collapsedHtml = renderToStaticMarkup(
      <PhotoBucketZone
        bucket={{ id: "b-setup", name: "Setup", min: 2, helper: "" }}
        photos={[makePhoto("p1"), makePhoto("p2")]}
        onAdd={() => {}}
        onRemove={() => {}}
        accent="#C4D82E"
        collapsible={true}
      />,
    );
    expect(collapsedHtml).toContain("View or edit photos (2)");
    expect(collapsedHtml).toContain('aria-expanded="false"');
    expect(collapsedHtml).not.toContain('data-testid="photo-thumbnail-grid"');

    // Unmet bucket stays expanded even when collapsible is enabled
    const unmetHtml = renderToStaticMarkup(
      <PhotoBucketZone
        bucket={{ id: "b-setup", name: "Setup", min: 2, helper: "" }}
        photos={[makePhoto("p1")]}
        onAdd={() => {}}
        onRemove={() => {}}
        accent="#C4D82E"
        collapsible={true}
      />,
    );
    expect(unmetHtml).not.toContain("View or edit photos");
    expect(unmetHtml).toContain('data-testid="photo-thumbnail-grid"');
  });

  it("pins RecapCompletionBar at top with 4px track, tabular X of Y ready summary, and Next needed jump trigger", () => {
    const html = renderToStaticMarkup(
      <RecapCompletionBar
        totalCheckpoints={4}
        items={[
          {
            id: "corpo-card",
            kind: "corpo-card",
            label: "Say whether a corporate card was used",
            target: "corpo-card",
          },
        ]}
      />,
    );
    expect(html).toContain("position:sticky");
    expect(html).toContain("top:0");
    expect(html).toContain("z-index:20");
    expect(html).toContain("height:4px");
    expect(html).toContain("font-variant-numeric:tabular-nums");
    expect(html).toContain("3 of 4 ready");
    expect(html).toContain("Next needed");

    const recapFormSrc = readRepo("src/components/pages/checkin/RecapForm.tsx");
    expect(recapFormSrc).toContain("Save draft");
    expect(recapFormSrc).toContain("Submit recap");
    expect(recapFormSrc).toContain("collapsible={buckets.length > 1}");
    expect(recapFormSrc).toContain('gridTemplateColumns: "1fr 1fr"');
  });

  it("smart-collapses LiveShiftCounterCard only when >4 SKUs and idle, removes maxHeight:340 scroll trap, and keeps 44px SKU steppers", () => {
    const emptyStorage = memStorage();

    // 1) 4 SKUs, no activity -> stays expanded
    const fourSkuHtml = renderToStaticMarkup(
      <LiveShiftCounterCard
        code="TH-4"
        token="tok-1234567890abcdef"
        template={makeSkuTemplate(4)}
        accent="#C4D82E"
        storage={emptyStorage}
      />,
    );
    expect(fourSkuHtml).toContain('aria-expanded="true"');
    expect(fourSkuHtml).toContain("Flavor 1");

    // 2) 5 SKUs, no activity -> defaults to collapsed
    const fiveSkuIdleHtml = renderToStaticMarkup(
      <LiveShiftCounterCard
        code="TH-5"
        token="tok-1234567890abcdef"
        template={makeSkuTemplate(5)}
        accent="#C4D82E"
        storage={emptyStorage}
      />,
    );
    expect(fiveSkuIdleHtml).toContain('aria-expanded="false"');
    expect(fiveSkuIdleHtml).toContain("Expand");
    expect(fiveSkuIdleHtml).not.toContain("Flavor 1");

    // 3) 10 SKUs WITH saved activity -> stays expanded, NO maxHeight:340 inner scrollbox, 44x44 steppers
    const activeStorage = memStorage();
    writeLiveShiftCounter(
      "TH-10",
      "tok-1234567890abcdef",
      {
        consumersSampled: 3,
        skus: { "sku-1": { samples: 4, sold: 1 } },
        quotes: [],
      },
      activeStorage,
    );
    const tenSkuActiveHtml = renderToStaticMarkup(
      <LiveShiftCounterCard
        code="TH-10"
        token="tok-1234567890abcdef"
        template={makeSkuTemplate(10)}
        accent="#C4D82E"
        storage={activeStorage}
      />,
    );
    expect(tenSkuActiveHtml).toContain('aria-expanded="true"');
    expect(tenSkuActiveHtml).toContain("Flavor 1");
    expect(tenSkuActiveHtml).not.toContain("max-height:340px");
    expect(tenSkuActiveHtml).not.toContain("min-width:40px");
    expect(tenSkuActiveHtml).toContain('data-testid="sku-samples-row-sku-1"');
    expect(tenSkuActiveHtml).toContain('data-testid="sku-sold-row-sku-1"');
    expect(tenSkuActiveHtml).not.toContain("repeat(2, minmax(0, 1fr))");

    const skuButtons = [
      ...tenSkuActiveHtml.matchAll(
        /<button\b[^>]*aria-label="(?:Increase|Decrease) (?:samples|sold) for Flavor 1"[^>]*>/g,
      ),
    ].map((m) => m[0]);
    expect(skuButtons).toHaveLength(4);
    for (const btn of skuButtons) {
      expect(btn).toContain("min-width:44px");
      expect(btn).toContain("min-height:44px");
    }
  });
});
