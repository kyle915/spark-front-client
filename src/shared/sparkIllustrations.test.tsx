import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { SparkIllustration } from "./SparkIllustration";
import {
  SPARK_ILLUSTRATIONS,
  SPARK_STUDIO_SPECIMENS,
  type SparkIllustrationKind,
  type SparkStudioSpecimenKind,
} from "./sparkIllustrationRegistry";
import { SparkEmptyState } from "./SparkEmptyState";
import SparkNotFound from "@/layout/SparkNotFound";
import PublicDeadLink from "@/public/PublicDeadLink";

const ROOT = path.resolve(__dirname, "../..");

describe("Spark transparent editorial illustration pack", () => {
  const kinds = Object.keys(SPARK_ILLUSTRATIONS) as SparkIllustrationKind[];

  it("ships all 19 lightweight transparent WebP spot assets under public/illustrations/ (Waves 2 & 3 strictly <20 kB) plus 2 studio specimen plates", () => {
    const strict20kb = new Set<SparkIllustrationKind>([
      "inventory",
      "billing",
      "talent",
      "reports-pos",
      "brand-setup",
      "receipts",
      "rebate-reward",
      "pitch-folio",
      "ba-certified",
      "academy",
      "channel-retail",
      "channel-event",
      "channel-field",
      "channel-seeding",
    ]);
    expect(kinds).toEqual([
      "inbox-zero",
      "calendar",
      "photos",
      "map",
      "dead-link",
      "inventory",
      "billing",
      "talent",
      "reports-pos",
      "brand-setup",
      "receipts",
      "rebate-reward",
      "pitch-folio",
      "ba-certified",
      "academy",
      "channel-retail",
      "channel-event",
      "channel-field",
      "channel-seeding",
    ]);

    for (const kind of kinds) {
      const spec = SPARK_ILLUSTRATIONS[kind];
      const absPath = path.join(ROOT, "public", spec.src.replace(/^\//, ""));
      const stat = statSync(absPath);
      const maxBytes = strict20kb.has(kind) ? 20 * 1024 : 25 * 1024;
      expect(
        stat.size,
        `${spec.src} should stay under ${maxBytes / 1024} kB`,
      ).toBeLessThan(maxBytes);
      expect(stat.size, `${spec.src} should be non-empty`).toBeGreaterThan(
        1024,
      );

      const header = readFileSync(absPath).subarray(0, 12);
      expect(header.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(header.subarray(8, 12).toString("ascii")).toBe("WEBP");
    }

    const specimenKinds = Object.keys(
      SPARK_STUDIO_SPECIMENS,
    ) as SparkStudioSpecimenKind[];
    expect(specimenKinds).toEqual(["tasting-table", "shelf-concept"]);
    for (const kind of specimenKinds) {
      const spec = SPARK_STUDIO_SPECIMENS[kind];
      const absPath = path.join(ROOT, "public", spec.src.replace(/^\//, ""));
      const stat = statSync(absPath);
      expect(stat.size, `${spec.src} should stay under 80 kB`).toBeLessThan(
        80 * 1024,
      );
      expect(stat.size, `${spec.src} should be non-empty`).toBeGreaterThan(
        4096,
      );
      const header = readFileSync(absPath).subarray(0, 12);
      expect(header.subarray(0, 4).toString("ascii")).toBe("RIFF");
      expect(header.subarray(8, 12).toString("ascii")).toBe("WEBP");
    }
  });

  it("renders decorative 4:3 lazy images with explicit dimensions to prevent CLS", () => {
    const html = renderToStaticMarkup(
      <SparkIllustration kind="inbox-zero" size="md" />,
    );
    expect(html).toContain('src="/illustrations/empty-inbox-zero.webp"');
    expect(html).toContain('alt=""');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('width="176"');
    expect(html).toContain('height="132"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('decoding="async"');
    expect(html).toContain('data-spark-illustration="inbox-zero"');
  });

  it("renders illustrations in SparkEmptyState while keeping done checkmark backwards-compatible", () => {
    const withIllus = renderToStaticMarkup(
      <SparkEmptyState
        done
        illustration="inbox-zero"
        title="Inbox zero."
        body="All clear."
      />,
    );
    expect(withIllus).toContain('data-spark-illustration="inbox-zero"');
    expect(withIllus).not.toContain("spark-done-mark");

    const doneFallback = renderToStaticMarkup(
      <SparkEmptyState done title="Done." />,
    );
    expect(doneFallback).toContain("spark-done-mark");
    expect(doneFallback).not.toContain("data-spark-illustration");

    const suppressed = renderToStaticMarkup(
      <SparkEmptyState done illustration="none" title="Quiet." />,
    );
    expect(suppressed).not.toContain("data-spark-illustration");
    expect(suppressed).toContain("spark-done-mark");
  });

  it("renders the dead-link illustration on SparkNotFound (404) and PublicDeadLink", () => {
    const notFoundHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={["/does-not-exist"]}>
        <SparkNotFound />
      </MemoryRouter>,
    );
    expect(notFoundHtml).toContain('data-spark-illustration="dead-link"');
    expect(notFoundHtml).toContain("/illustrations/empty-dead-link.webp");

    const deadLinkHtml = renderToStaticMarkup(
      <PublicDeadLink
        eyebrow="LINK EXPIRED"
        title="This link is no longer active."
        message="Ask your contact for a fresh one."
      />,
    );
    expect(deadLinkHtml).toContain('data-spark-illustration="dead-link"');
    expect(deadLinkHtml).toContain("/illustrations/empty-dead-link.webp");
  });

  it("configures CDN caching for /illustrations/** on both admin and client hosting targets", () => {
    const firebaseJson = JSON.parse(
      readFileSync(path.join(ROOT, "firebase.json"), "utf8"),
    ) as {
      hosting: Array<{
        target: string;
        headers?: Array<{
          source: string;
          headers: Array<{ key: string; value: string }>;
        }>;
      }>;
    };

    for (const target of ["admin", "client"]) {
      const site = firebaseJson.hosting.find((h) => h.target === target);
      const rule = site?.headers?.find(
        (h) => h.source === "/illustrations/**",
      );
      expect(rule, `${target} should cache /illustrations/**`).toBeTruthy();
      expect(rule?.headers[0]?.value).toContain("max-age=604800");
      const brandsRule = site?.headers?.find(
        (h) => h.source === "/brands/**",
      );
      expect(brandsRule, `${target} should cache /brands/**`).toBeTruthy();
      expect(brandsRule?.headers[0]?.value).toContain("max-age=604800");
    }
  });
});
