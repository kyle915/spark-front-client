import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const PUBLIC_DIR = path.join(REPO_ROOT, "public");

function readJpegDimensions(buf: Buffer): { width: number; height: number } {
  expect(buf[0]).toBe(0xff);
  expect(buf[1]).toBe(0xd8);
  expect(buf[2]).toBe(0xff);

  let offset = 2;
  while (offset + 4 < buf.length) {
    while (offset < buf.length && buf[offset] !== 0xff) offset += 1;
    while (offset < buf.length && buf[offset] === 0xff) offset += 1;
    if (offset >= buf.length) break;

    const marker = buf[offset]!;
    offset += 1;

    // Standalone markers without length field
    if (
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd9)
    ) {
      continue;
    }

    const segmentLen = buf.readUInt16BE(offset);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = buf.readUInt16BE(offset + 3);
      const width = buf.readUInt16BE(offset + 5);
      return { width, height };
    }
    offset += segmentLen;
  }

  throw new Error("Could not locate JPEG SOF dimensions marker");
}

describe("Open Graph social preview cards, favicon.svg, and apple-touch-icon.png", () => {
  it("ships a lightweight pure-vector public/favicon.svg (64x64 viewBox)", () => {
    const filePath = path.join(PUBLIC_DIR, "favicon.svg");
    expect(existsSync(filePath)).toBe(true);
    const size = statSync(filePath).size;
    expect(size).toBeGreaterThan(200);
    expect(size).toBeLessThan(10_240);

    const svg = readFileSync(filePath, "utf8");
    expect(svg).toContain("<svg");
    expect(svg).toContain('viewBox="0 0 64 64"');
    expect(svg).toContain("<path");
    expect(svg).toContain("#0A0B0D");
    expect(svg).toContain("#EF5A2A");
    expect(svg).not.toMatch(/<image\b/i);
    expect(svg).not.toMatch(/data:image\//i);
  });

  it("ships a valid 180x180 PNG public/apple-touch-icon.png", () => {
    const filePath = path.join(PUBLIC_DIR, "apple-touch-icon.png");
    expect(existsSync(filePath)).toBe(true);
    const buf = readFileSync(filePath);
    expect(buf.length).toBeGreaterThan(1_024);
    expect(buf.length).toBeLessThan(30_720);

    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    expect(buf.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    expect(buf.readUInt32BE(16)).toBe(180);
    expect(buf.readUInt32BE(20)).toBe(180);
  });

  it("ships exact 1200x630 editorial JPEG social cards for Spark and Showcase", () => {
    for (const filename of ["og-spark.jpg", "og-showcase.jpg"] as const) {
      const filePath = path.join(PUBLIC_DIR, filename);
      expect(existsSync(filePath), `${filename} missing`).toBe(true);
      const buf = readFileSync(filePath);
      expect(buf.length, `${filename} too small`).toBeGreaterThan(20_480);
      expect(buf.length, `${filename} too large`).toBeLessThan(256_000);

      const dims = readJpegDimensions(buf);
      expect(dims, `${filename} dimensions`).toEqual({ width: 1200, height: 630 });
    }
  });

  it("wires favicon, apple-touch-icon, Open Graph, and Twitter Card tags cleanly in index.html", () => {
    const html = readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");

    expect(html).not.toContain("/vite.svg");
    expect(html.toLowerCase()).not.toContain("kalshi");
    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />');
    expect(html).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
    );
    expect(html).toContain('property="og:type" content="website"');
    expect(html).toContain('property="og:site_name" content="Spark by Ignite"');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain('property="og:url" content="https://client.igniteproductions.co/"');
    expect(html).toContain(
      'property="og:image" content="https://client.igniteproductions.co/og-spark.jpg"',
    );
    expect(html).toContain(
      'property="og:image:secure_url" content="https://client.igniteproductions.co/og-spark.jpg"',
    );
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');
    expect(html).toContain('property="og:image:alt"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('name="twitter:title"');
    expect(html).toContain('name="twitter:description"');
    expect(html).toContain(
      'name="twitter:image" content="https://client.igniteproductions.co/og-spark.jpg"',
    );
    expect(html).toContain('name="twitter:image:alt"');
  });

  it("wires favicon, apple-touch-icon, Open Graph, and Twitter Card tags cleanly in public/showcase/index.html", () => {
    const html = readFileSync(path.join(PUBLIC_DIR, "showcase", "index.html"), "utf8");

    expect(html).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />');
    expect(html).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
    );
    expect(html).toContain('property="og:type" content="website"');
    expect(html).toContain('property="og:site_name" content="Spark by Ignite"');
    expect(html).toContain('property="og:title"');
    expect(html).toContain('property="og:description"');
    expect(html).toContain(
      'property="og:url" content="https://client.igniteproductions.co/showcase/"',
    );
    expect(html).toContain(
      'property="og:image" content="https://client.igniteproductions.co/og-showcase.jpg"',
    );
    expect(html).toContain(
      'property="og:image:secure_url" content="https://client.igniteproductions.co/og-showcase.jpg"',
    );
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');
    expect(html).toContain('property="og:image:alt"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('name="twitter:title"');
    expect(html).toContain('name="twitter:description"');
    expect(html).toContain(
      'name="twitter:image" content="https://client.igniteproductions.co/og-showcase.jpg"',
    );
    expect(html).toContain('name="twitter:image:alt"');
  });
});
