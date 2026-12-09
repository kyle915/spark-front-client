/**
 * Native 16:9 PowerPoint (.pptx) exporter for Client Recap Decks.
 *
 * Emits a standards-compliant OOXML widescreen presentation (13.333" x 7.5")
 * using `jszip` that opens cleanly in Microsoft PowerPoint, Apple Keynote, and
 * Google Slides with editable text boxes, native tables, vector bar/column
 * charts, and embedded field photos.
 */

import type JSZip from "jszip";

export interface ClientRecapDeckPhotoInput {
  url: string;
  caption?: string | null;
  category?: string | null;
  store?: string | null;
  state?: string | null;
  eventDate?: string | null;
}

export interface ClientRecapDeckPptxData {
  title: string;
  tenantName: string;
  period: string;
  summary: string;
  takeaways: readonly string[];
  deckNumbers: ReadonlyArray<{ label: string; value: number }>;
  noProductNote?: string | null;
  weeks: ReadonlyArray<{ label: string; value: number }>;
  stores: ReadonlyArray<{ label: string; value: number }>;
  states: ReadonlyArray<{ label: string; value: number }>;
  quotes: readonly string[];
  photos: ReadonlyArray<ClientRecapDeckPhotoInput>;
  nextSteps: readonly string[];
  accentHex?: string | null;
}

const SLIDE_W = 12_192_000; // 13.333 in in EMU (1 in = 914,400 EMU)
const SLIDE_H = 6_858_000; // 7.5 in in EMU
const IN = 914_400;

const GROUND_HEX = "F6F6F2";
const CARD_HEX = "FFFFFF";
const BORDER_HEX = "DCDDD5";
const INK_HEX = "14160F";
const MUTED_HEX = "5C6154";
const SOFT_BG_HEX = "F1F2EC";
const DEFAULT_ACCENT_HEX = "2B4C08";

type EmbeddedImage = {
  rId: string;
  target: string;
  ext: "png" | "jpeg";
  data: Uint8Array;
};

type SlideBuildContext = {
  mediaCounter: number;
  mediaFiles: Array<{ path: string; ext: "png" | "jpeg"; data: Uint8Array }>;
  accentHex: string;
};

function emu(inches: number): number {
  return Math.round(inches * IN);
}

function xmlEsc(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function clip(raw: unknown, max: number): string {
  const s = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trimEnd()}…`;
}

function normalizeHex(raw: string | null | undefined): string {
  const cleaned = (raw ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  return DEFAULT_ACCENT_HEX;
}

export function buildClientRecapPptxFilename(opts: {
  tenantName?: string | null;
  title?: string | null;
  period?: string | null;
}): string {
  const slug = (s: string | null | undefined, max = 36) =>
    (s ?? "")
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, max)
      .replace(/-+$/g, "");
  const parts = [
    slug(opts.tenantName, 28),
    slug(opts.title, 40) || slug(opts.period, 24) || "recap-deck",
  ].filter(Boolean);
  return `${parts.join("-").toLowerCase() || "client-recap-deck"}.pptx`;
}

function rectShape(opts: {
  id: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  border?: string;
  borderPt?: number;
  rounded?: boolean;
}): string {
  const prst = opts.rounded ? "roundRect" : "rect";
  const avLst = opts.rounded
    ? `<a:avLst><a:gd name="adj" fmla="val 6500"/></a:avLst>`
    : "<a:avLst/>";
  const fillXml = opts.fill
    ? `<a:solidFill><a:srgbClr val="${opts.fill}"/></a:solidFill>`
    : "<a:noFill/>";
  const lnXml = opts.border
    ? `<a:ln w="${Math.round((opts.borderPt ?? 0.75) * 12700)}"><a:solidFill><a:srgbClr val="${opts.border}"/></a:solidFill></a:ln>`
    : "<a:ln><a:noFill/></a:ln>";
  return `<p:sp>
  <p:nvSpPr><p:cNvPr id="${opts.id}" name="${xmlEsc(opts.name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
  <p:spPr>
    <a:xfrm><a:off x="${emu(opts.x)}" y="${emu(opts.y)}"/><a:ext cx="${emu(opts.w)}" cy="${emu(opts.h)}"/></a:xfrm>
    <a:prstGeom prst="${prst}">${avLst}</a:prstGeom>
    ${fillXml}
    ${lnXml}
  </p:spPr>
  <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody>
</p:sp>`;
}

function textBox(opts: {
  id: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  align?: "l" | "ctr" | "r";
  valign?: "t" | "ctr" | "b";
}): string {
  const sz = Math.round((opts.fontSize ?? 12) * 100);
  const color = opts.color ?? INK_HEX;
  const align = opts.align ?? "l";
  const anchor = opts.valign ?? "t";
  const lines = String(opts.text ?? "").split("\n");
  const paragraphs = lines
    .map(
      (line) => `<a:p>
      <a:pPr algn="${align}"/>
      <a:r>
        <a:rPr lang="en-US" sz="${sz}" b="${opts.bold ? 1 : 0}" i="${opts.italic ? 1 : 0}" dirty="0">
          <a:solidFill><a:srgbClr val="${color}"/></a:solidFill>
          <a:latin typeface="Space Grotesk"/>
        </a:rPr>
        <a:t>${xmlEsc(line)}</a:t>
      </a:r>
    </a:p>`,
    )
    .join("");
  return `<p:sp>
  <p:nvSpPr><p:cNvPr id="${opts.id}" name="${xmlEsc(opts.name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr>
    <a:xfrm><a:off x="${emu(opts.x)}" y="${emu(opts.y)}"/><a:ext cx="${emu(opts.w)}" cy="${emu(opts.h)}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
    <a:noFill/>
    <a:ln><a:noFill/></a:ln>
  </p:spPr>
  <p:txBody>
    <a:bodyPr wrap="square" lIns="36000" tIns="18000" rIns="36000" bIns="18000" anchor="${anchor}"/>
    <a:lstStyle/>
    ${paragraphs}
  </p:txBody>
</p:sp>`;
}

function picShape(opts: {
  id: number;
  name: string;
  rId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}): string {
  return `<p:pic>
  <p:nvPicPr>
    <p:cNvPr id="${opts.id}" name="${xmlEsc(opts.name)}"/>
    <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
    <p:nvPr/>
  </p:nvPicPr>
  <p:blipFill>
    <a:blip r:embed="${opts.rId}"/>
    <a:stretch><a:fillRect/></a:stretch>
  </p:blipFill>
  <p:spPr>
    <a:xfrm><a:off x="${emu(opts.x)}" y="${emu(opts.y)}"/><a:ext cx="${emu(opts.w)}" cy="${emu(opts.h)}"/></a:xfrm>
    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
  </p:spPr>
</p:pic>`;
}

function tableShape(opts: {
  id: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  colWidths: number[];
  headers: string[];
  rows: string[][];
  alignRightCols?: Set<number>;
}): string {
  const rowH = Math.min(
    emu(0.42),
    Math.max(emu(0.28), Math.floor(emu(opts.h) / Math.max(2, opts.rows.length + 1))),
  );
  const gridCols = opts.colWidths.map((cw) => `<a:gridCol w="${emu(cw)}"/>`).join("");

  const renderCell = (
    text: string,
    isHeader: boolean,
    alignRight: boolean,
    rowIdx: number,
  ) => {
    const fill = isHeader
      ? SOFT_BG_HEX
      : rowIdx % 2 === 1
        ? "FAFAF7"
        : CARD_HEX;
    const fg = isHeader ? MUTED_HEX : INK_HEX;
    const sz = isHeader ? 900 : 1000;
    return `<a:tc>
      <a:txBody>
        <a:bodyPr lIns="64000" rIns="64000" tIns="36000" bIns="36000" anchor="ctr"/>
        <a:lstStyle/>
        <a:p>
          <a:pPr algn="${alignRight ? "r" : "l"}"/>
          <a:r>
            <a:rPr lang="en-US" sz="${sz}" b="${isHeader ? 1 : 0}" dirty="0">
              <a:solidFill><a:srgbClr val="${fg}"/></a:solidFill>
              <a:latin typeface="Space Grotesk"/>
            </a:rPr>
            <a:t>${xmlEsc(text)}</a:t>
          </a:r>
        </a:p>
      </a:txBody>
      <a:tcPr marL="64000" marR="64000" marT="36000" marB="36000" anchor="ctr">
        <a:lnL w="0"><a:noFill/></a:lnL>
        <a:lnR w="0"><a:noFill/></a:lnR>
        <a:lnT w="6350"><a:solidFill><a:srgbClr val="${BORDER_HEX}"/></a:solidFill></a:lnT>
        <a:lnB w="6350"><a:solidFill><a:srgbClr val="${BORDER_HEX}"/></a:solidFill></a:lnB>
        <a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>
      </a:tcPr>
    </a:tc>`;
  };

  const headerTr = `<a:tr h="${emu(0.34)}">${opts.headers
    .map((h, ci) => renderCell(h, true, Boolean(opts.alignRightCols?.has(ci)), 0))
    .join("")}</a:tr>`;
  const bodyTrs = opts.rows
    .map(
      (r, ri) =>
        `<a:tr h="${rowH}">${r
          .map((cell, ci) =>
            renderCell(cell, false, Boolean(opts.alignRightCols?.has(ci)), ri),
          )
          .join("")}</a:tr>`,
    )
    .join("");

  return `<p:graphicFrame>
  <p:nvGraphicFramePr>
    <p:cNvPr id="${opts.id}" name="${xmlEsc(opts.name)}"/>
    <p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr>
    <p:nvPr/>
  </p:nvGraphicFramePr>
  <p:xfrm><a:off x="${emu(opts.x)}" y="${emu(opts.y)}"/><a:ext cx="${emu(opts.w)}" cy="${emu(opts.h)}"/></p:xfrm>
  <a:graphic>
    <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table">
      <a:tbl>
        <a:tblPr firstRow="1" bandRow="1"/>
        <a:tblGrid>${gridCols}</a:tblGrid>
        ${headerTr}
        ${bodyTrs}
      </a:tbl>
    </a:graphicData>
  </a:graphic>
</p:graphicFrame>`;
}

function slideEnvelope(shapesXml: string, bgHex = GROUND_HEX): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bgHex}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      ${shapesXml}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

function slideRelsXml(images: EmbeddedImage[]): string {
  const picRels = images
    .map(
      (img) =>
        `<Relationship Id="${img.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${img.target}"/>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  ${picRels}
</Relationships>`;
}

function registerMedia(
  ctx: SlideBuildContext,
  slideImages: EmbeddedImage[],
  data: Uint8Array,
  ext: "png" | "jpeg",
): string {
  ctx.mediaCounter += 1;
  const filename = `image${ctx.mediaCounter}.${ext}`;
  const rId = `rId${slideImages.length + 2}`;
  ctx.mediaFiles.push({ path: `ppt/media/${filename}`, ext, data });
  slideImages.push({ rId, target: `../media/${filename}`, ext, data });
  return rId;
}

function chromeHeaderFooter(opts: {
  nextId: () => number;
  eyebrow: string;
  title: string;
  subtitle?: string;
  tenantName: string;
  period: string;
  slideNum: number;
  totalSlides: number;
  accentHex: string;
}): string {
  const parts: string[] = [
    rectShape({
      id: opts.nextId(),
      name: "TopAccent",
      x: 0,
      y: 0,
      w: 13.333,
      h: 0.08,
      fill: opts.accentHex,
    }),
    textBox({
      id: opts.nextId(),
      name: "Eyebrow",
      x: 0.65,
      y: 0.34,
      w: 9.5,
      h: 0.28,
      text: opts.eyebrow.toUpperCase(),
      fontSize: 9.5,
      bold: true,
      color: MUTED_HEX,
    }),
    textBox({
      id: opts.nextId(),
      name: "Title",
      x: 0.65,
      y: 0.62,
      w: 11.8,
      h: 0.52,
      text: opts.title,
      fontSize: 23,
      bold: true,
      color: INK_HEX,
    }),
  ];
  if (opts.subtitle) {
    parts.push(
      textBox({
        id: opts.nextId(),
        name: "Subtitle",
        x: 0.65,
        y: 1.13,
        w: 11.8,
        h: 0.3,
        text: opts.subtitle,
        fontSize: 11,
        color: MUTED_HEX,
      }),
    );
  }
  parts.push(
    rectShape({
      id: opts.nextId(),
      name: "FooterRule",
      x: 0.65,
      y: 6.95,
      w: 12.033,
      h: 0.012,
      fill: BORDER_HEX,
    }),
    textBox({
      id: opts.nextId(),
      name: "FooterLeft",
      x: 0.65,
      y: 7.03,
      w: 9.2,
      h: 0.3,
      text: `${opts.tenantName || "Program"} · ${opts.period || "Campaign Recap"} · Prepared by Ignite Productions`,
      fontSize: 9,
      color: MUTED_HEX,
    }),
    textBox({
      id: opts.nextId(),
      name: "FooterRight",
      x: 10.5,
      y: 7.03,
      w: 2.18,
      h: 0.3,
      text: `${opts.slideNum} / ${opts.totalSlides}`,
      fontSize: 9,
      bold: true,
      color: MUTED_HEX,
      align: "r",
    }),
  );
  return parts.join("\n");
}

async function fetchImageForSlide(
  url: string,
): Promise<{ data: Uint8Array; ext: "png" | "jpeg" } | null> {
  if (typeof fetch === "undefined" || !url) return null;
  try {
    const controller = new AbortController();
    const timer =
      typeof window !== "undefined"
        ? window.setTimeout(() => controller.abort(), 7000)
        : null;
    try {
      const res = await fetch(url, { mode: "cors", signal: controller.signal });
      if (!res.ok) return null;
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.length < 12) return null;
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        return { data: buf, ext: "png" };
      }
      if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return { data: buf, ext: "jpeg" };
      }
      if (typeof document !== "undefined" && typeof createImageBitmap !== "undefined") {
        const bmp = await createImageBitmap(new Blob([buf]));
        const canvas = document.createElement("canvas");
        canvas.width = Math.min(1200, bmp.width);
        canvas.height = Math.round((canvas.width / bmp.width) * bmp.height);
        const ctx2d = canvas.getContext("2d");
        if (ctx2d) {
          ctx2d.drawImage(bmp, 0, 0, canvas.width, canvas.height);
          const jpgBlob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/jpeg", 0.85),
          );
          if (jpgBlob) {
            return {
              data: new Uint8Array(await jpgBlob.arrayBuffer()),
              ext: "jpeg",
            };
          }
        }
      }
      return null;
    } finally {
      if (timer != null && typeof window !== "undefined") {
        window.clearTimeout(timer);
      }
    }
  } catch {
    return null;
  }
}

function photoLocationLine(p: ClientRecapDeckPhotoInput): string {
  const place = [p.store, p.state].filter(Boolean).join(", ");
  return [place, p.eventDate].filter(Boolean).join(" · ");
}

type PlannedSlide =
  | { kind: "cover" }
  | { kind: "summary" }
  | { kind: "footprint" }
  | { kind: "weekly" }
  | { kind: "quotes" }
  | { kind: "photos"; photos: ClientRecapDeckPhotoInput[]; pageIdx: number; pageTotal: number }
  | { kind: "nextSteps" };

export function planClientRecapSlides(data: ClientRecapDeckPptxData): PlannedSlide[] {
  const slides: PlannedSlide[] = [{ kind: "cover" }, { kind: "summary" }];
  if (data.stores.length > 0 || data.states.length > 0) {
    slides.push({ kind: "footprint" });
  }
  if (data.weeks.length >= 2) {
    slides.push({ kind: "weekly" });
  }
  const cleanQuotes = data.quotes.map((q) => q.trim()).filter(Boolean);
  if (cleanQuotes.length > 0) {
    slides.push({ kind: "quotes" });
  }
  const galleryPhotos = data.photos.filter((p) => Boolean(p?.url)).slice(0, 8);
  if (galleryPhotos.length > 0) {
    const chunks: ClientRecapDeckPhotoInput[][] = [];
    for (let i = 0; i < galleryPhotos.length; i += 4) {
      chunks.push(galleryPhotos.slice(i, i + 4));
    }
    chunks.forEach((chunk, idx) => {
      slides.push({
        kind: "photos",
        photos: chunk,
        pageIdx: idx + 1,
        pageTotal: chunks.length,
      });
    });
  }
  const steps = data.nextSteps.map((s) => s.trim()).filter(Boolean);
  if (steps.length > 0) {
    slides.push({ kind: "nextSteps" });
  }
  return slides;
}

export async function buildClientRecapDeckPptxZip(
  data: ClientRecapDeckPptxData,
  options: { fetchPhotos?: boolean } = {},
): Promise<{ zip: JSZip; slideCount: number }> {
  const plan = planClientRecapSlides(data);
  const accentHex = normalizeHex(data.accentHex);
  const ctx: SlideBuildContext = {
    mediaCounter: 0,
    mediaFiles: [],
    accentHex,
  };
  const shouldFetchPhotos = options.fetchPhotos ?? true;

  // Prefetch all unique photo URLs concurrently once.
  const fetchedByUrl = new Map<string, { data: Uint8Array; ext: "png" | "jpeg" }>();
  if (shouldFetchPhotos && data.photos.length > 0) {
    const uniqueUrls = Array.from(
      new Set(data.photos.map((p) => p.url).filter(Boolean).slice(0, 9)),
    );
    await Promise.all(
      uniqueUrls.map(async (url) => {
        const media = await fetchImageForSlide(url);
        if (media) fetchedByUrl.set(url, media);
      }),
    );
  }

  const tenantName = data.tenantName?.trim() || "Brand";
  const deckTitle = data.title?.trim() || `${tenantName} Recap Deck`;
  const period = data.period?.trim() || "";
  const totalSlides = plan.length;

  const builtSlides: Array<{ xml: string; images: EmbeddedImage[] }> = plan.map(
    (spec, slideIdx) => {
      let idSeq = 2;
      const nextId = () => idSeq++;
      const slideImages: EmbeddedImage[] = [];
      const slideNum = slideIdx + 1;
      const parts: string[] = [];

      if (spec.kind === "cover") {
        parts.push(
          rectShape({
            id: nextId(),
            name: "CoverAccent",
            x: 0,
            y: 0,
            w: 13.333,
            h: 0.1,
            fill: accentHex,
          }),
          textBox({
            id: nextId(),
            name: "CoverEyebrow",
            x: 0.75,
            y: 0.65,
            w: 6.8,
            h: 0.3,
            text: `${tenantName.toUpperCase()} · CAMPAIGN RECAP`,
            fontSize: 10.5,
            bold: true,
            color: MUTED_HEX,
          }),
          textBox({
            id: nextId(),
            name: "CoverTitle",
            x: 0.75,
            y: 1.05,
            w: data.photos[0] ? 6.8 : 11.4,
            h: 1.85,
            text: clip(deckTitle, 110),
            fontSize: 34,
            bold: true,
            color: INK_HEX,
          }),
          textBox({
            id: nextId(),
            name: "CoverPeriod",
            x: 0.75,
            y: 2.95,
            w: 6.8,
            h: 0.4,
            text: period,
            fontSize: 14,
            color: MUTED_HEX,
          }),
          rectShape({
            id: nextId(),
            name: "CoverRule",
            x: 0.75,
            y: 3.48,
            w: 0.9,
            h: 0.05,
            fill: accentHex,
          }),
        );

        const heroPhoto = data.photos[0];
        const heroMedia = heroPhoto ? fetchedByUrl.get(heroPhoto.url) : undefined;
        if (heroPhoto && heroMedia) {
          const rId = registerMedia(ctx, slideImages, heroMedia.data, heroMedia.ext);
          parts.push(
            rectShape({
              id: nextId(),
              name: "HeroCard",
              x: 7.85,
              y: 0.65,
              w: 4.75,
              h: 3.95,
              fill: CARD_HEX,
              border: BORDER_HEX,
              rounded: true,
            }),
            picShape({
              id: nextId(),
              name: "HeroPhoto",
              rId,
              x: 7.97,
              y: 0.77,
              w: 4.51,
              h: 3.32,
            }),
            textBox({
              id: nextId(),
              name: "HeroCaption",
              x: 7.97,
              y: 4.14,
              w: 4.51,
              h: 0.36,
              text: clip(
                photoLocationLine(heroPhoto) || heroPhoto.caption || "Field activation",
                64,
              ),
              fontSize: 9.5,
              color: MUTED_HEX,
            }),
          );
        }

        // Cover KPI tiles along the bottom
        const kpis = data.deckNumbers.slice(0, 4);
        if (kpis.length > 0) {
          const gap = 0.24;
          const totalW = 11.83;
          const cardW = (totalW - gap * (kpis.length - 1)) / kpis.length;
          kpis.forEach((kpi, idx) => {
            const x = 0.75 + idx * (cardW + gap);
            parts.push(
              rectShape({
                id: nextId(),
                name: `CoverKpiCard${idx}`,
                x,
                y: 4.95,
                w: cardW,
                h: 1.45,
                fill: CARD_HEX,
                border: BORDER_HEX,
                rounded: true,
              }),
              rectShape({
                id: nextId(),
                name: `CoverKpiTop${idx}`,
                x,
                y: 4.95,
                w: cardW,
                h: 0.05,
                fill: accentHex,
              }),
              textBox({
                id: nextId(),
                name: `CoverKpiLabel${idx}`,
                x: x + 0.18,
                y: 5.14,
                w: cardW - 0.36,
                h: 0.3,
                text: kpi.label.toUpperCase(),
                fontSize: 9,
                bold: true,
                color: MUTED_HEX,
              }),
              textBox({
                id: nextId(),
                name: `CoverKpiVal${idx}`,
                x: x + 0.18,
                y: 5.48,
                w: cardW - 0.36,
                h: 0.72,
                text: kpi.value.toLocaleString("en-US"),
                fontSize: 28,
                bold: true,
                color: INK_HEX,
              }),
            );
          });
        }

        parts.push(
          textBox({
            id: nextId(),
            name: "CoverFooter",
            x: 0.75,
            y: 6.85,
            w: 11.8,
            h: 0.32,
            text: "Prepared by Ignite Productions · Spark Field Reporting",
            fontSize: 9.5,
            color: MUTED_HEX,
          }),
        );
      } else if (spec.kind === "summary") {
        parts.push(
          chromeHeaderFooter({
            nextId,
            eyebrow: "Executive Summary",
            title: "Program Results & Key Takeaways",
            subtitle: data.noProductNote ? clip(data.noProductNote, 130) : undefined,
            tenantName,
            period,
            slideNum,
            totalSlides,
            accentHex,
          }),
        );

        const bodyY = data.noProductNote ? 1.58 : 1.38;
        const bodyH = 5.18 - (bodyY - 1.38);

        // Left: Narrative Summary + KPI mini-strip
        parts.push(
          rectShape({
            id: nextId(),
            name: "SummaryCard",
            x: 0.65,
            y: bodyY,
            w: 5.85,
            h: bodyH,
            fill: CARD_HEX,
            border: BORDER_HEX,
            rounded: true,
          }),
          textBox({
            id: nextId(),
            name: "SummaryHeading",
            x: 0.9,
            y: bodyY + 0.22,
            w: 5.35,
            h: 0.3,
            text: "SUMMARY",
            fontSize: 9.5,
            bold: true,
            color: MUTED_HEX,
          }),
          textBox({
            id: nextId(),
            name: "SummaryBody",
            x: 0.9,
            y: bodyY + 0.58,
            w: 5.35,
            h: bodyH - 0.8,
            text: clip(
              data.summary || "Program summary captured from approved field recaps.",
              850,
            ),
            fontSize: 12.5,
            color: INK_HEX,
          }),
        );

        // Right: Key Takeaways
        const cleanTakeaways = data.takeaways
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 6);
        parts.push(
          rectShape({
            id: nextId(),
            name: "TakeawaysCard",
            x: 6.72,
            y: bodyY,
            w: 5.96,
            h: bodyH,
            fill: CARD_HEX,
            border: BORDER_HEX,
            rounded: true,
          }),
          textBox({
            id: nextId(),
            name: "TakeawaysHeading",
            x: 6.97,
            y: bodyY + 0.22,
            w: 5.46,
            h: 0.3,
            text: "KEY TAKEAWAYS",
            fontSize: 9.5,
            bold: true,
            color: MUTED_HEX,
          }),
        );

        if (cleanTakeaways.length === 0) {
          parts.push(
            textBox({
              id: nextId(),
              name: "NoTakeaways",
              x: 6.97,
              y: bodyY + 0.65,
              w: 5.46,
              h: 0.5,
              text: "Add key takeaways in Spark or directly in PowerPoint.",
              fontSize: 11.5,
              color: MUTED_HEX,
            }),
          );
        } else {
          const slotH = Math.min(0.76, (bodyH - 0.72) / cleanTakeaways.length);
          cleanTakeaways.forEach((line, idx) => {
            const ry = bodyY + 0.6 + idx * slotH;
            parts.push(
              rectShape({
                id: nextId(),
                name: `TakeawayBullet${idx}`,
                x: 6.98,
                y: ry + 0.08,
                w: 0.28,
                h: 0.28,
                fill: SOFT_BG_HEX,
                rounded: true,
              }),
              textBox({
                id: nextId(),
                name: `TakeawayNum${idx}`,
                x: 6.98,
                y: ry + 0.08,
                w: 0.28,
                h: 0.28,
                text: String(idx + 1),
                fontSize: 9,
                bold: true,
                color: accentHex,
                align: "ctr",
                valign: "ctr",
              }),
              textBox({
                id: nextId(),
                name: `TakeawayText${idx}`,
                x: 7.36,
                y: ry + 0.02,
                w: 5.08,
                h: slotH - 0.06,
                text: clip(line, 180),
                fontSize: 11.5,
                color: INK_HEX,
              }),
            );
          });
        }
      } else if (spec.kind === "footprint") {
        parts.push(
          chromeHeaderFooter({
            nextId,
            eyebrow: "Program Footprint",
            title: "Where the Program Ran",
            subtitle: "Top performing retail accounts and state-by-state reach",
            tenantName,
            period,
            slideNum,
            totalSlides,
            accentHex,
          }),
        );

        const topStores = data.stores.slice(0, 8);
        const topStates = data.states.slice(0, 8);

        if (topStores.length > 0) {
          const storeX = 0.65;
          const storeW = topStates.length > 0 ? 6.45 : 12.03;
          parts.push(
            textBox({
              id: nextId(),
              name: "StoresHdr",
              x: storeX,
              y: 1.56,
              w: storeW,
              h: 0.28,
              text: "TOP ACCOUNTS",
              fontSize: 9.5,
              bold: true,
              color: MUTED_HEX,
            }),
            tableShape({
              id: nextId(),
              name: "StoresTable",
              x: storeX,
              y: 1.88,
              w: storeW,
              h: 4.75,
              colWidths: [storeW * 0.72, storeW * 0.28],
              headers: ["Account", "Consumers Reached"],
              rows: topStores.map((s) => [
                clip(s.label, 46),
                s.value.toLocaleString("en-US"),
              ]),
              alignRightCols: new Set([1]),
            }),
          );
        }

        if (topStates.length > 0) {
          const stX = topStores.length > 0 ? 7.35 : 0.65;
          const stW = topStores.length > 0 ? 5.33 : 12.03;
          const maxStateVal = Math.max(1, ...topStates.map((s) => s.value));
          parts.push(
            rectShape({
              id: nextId(),
              name: "StatesCard",
              x: stX,
              y: 1.88,
              w: stW,
              h: 4.75,
              fill: CARD_HEX,
              border: BORDER_HEX,
              rounded: true,
            }),
            textBox({
              id: nextId(),
              name: "StatesHdr",
              x: stX,
              y: 1.56,
              w: stW,
              h: 0.28,
              text: "BY MARKET / STATE",
              fontSize: 9.5,
              bold: true,
              color: MUTED_HEX,
            }),
          );

          const rowStep = Math.min(0.54, 4.3 / topStates.length);
          const barMaxW = stW - 2.35;
          topStates.forEach((st, idx) => {
            const ry = 2.12 + idx * rowStep;
            const barW = Math.max(0.08, (st.value / maxStateVal) * barMaxW);
            parts.push(
              textBox({
                id: nextId(),
                name: `StateLbl${idx}`,
                x: stX + 0.2,
                y: ry,
                w: 1.15,
                h: 0.32,
                text: clip(st.label, 14),
                fontSize: 10.5,
                bold: true,
                color: INK_HEX,
                valign: "ctr",
              }),
              rectShape({
                id: nextId(),
                name: `StateBarTrack${idx}`,
                x: stX + 1.38,
                y: ry + 0.07,
                w: barMaxW,
                h: 0.18,
                fill: SOFT_BG_HEX,
                rounded: true,
              }),
              rectShape({
                id: nextId(),
                name: `StateBarFill${idx}`,
                x: stX + 1.38,
                y: ry + 0.07,
                w: barW,
                h: 0.18,
                fill: accentHex,
                rounded: true,
              }),
              textBox({
                id: nextId(),
                name: `StateVal${idx}`,
                x: stX + 1.44 + barMaxW,
                y: ry,
                w: 0.78,
                h: 0.32,
                text: st.value.toLocaleString("en-US"),
                fontSize: 10,
                bold: true,
                color: INK_HEX,
                align: "r",
                valign: "ctr",
              }),
            );
          });
        }
      } else if (spec.kind === "weekly") {
        const weeks = data.weeks.slice(0, 12);
        const maxWeek = Math.max(1, ...weeks.map((w) => w.value));
        const avgWeek = Math.round(
          weeks.reduce((acc, w) => acc + w.value, 0) / Math.max(1, weeks.length),
        );
        parts.push(
          chromeHeaderFooter({
            nextId,
            eyebrow: "Program Cadence",
            title: "Weekly Consumer Reach",
            subtitle: `${weeks.length} active weeks · ${avgWeek.toLocaleString("en-US")} average per week`,
            tenantName,
            period,
            slideNum,
            totalSlides,
            accentHex,
          }),
          rectShape({
            id: nextId(),
            name: "WeeklyCard",
            x: 0.65,
            y: 1.62,
            w: 12.03,
            h: 5.05,
            fill: CARD_HEX,
            border: BORDER_HEX,
            rounded: true,
          }),
          rectShape({
            id: nextId(),
            name: "WeeklyBaseline",
            x: 1.05,
            y: 5.85,
            w: 11.23,
            h: 0.015,
            fill: BORDER_HEX,
          }),
        );

        const plotX = 1.15;
        const plotW = 11.03;
        const plotBottom = 5.85;
        const maxBarH = 3.55;
        const stepW = plotW / weeks.length;
        const colW = Math.min(0.68, stepW * 0.58);

        weeks.forEach((wk, idx) => {
          const cx = plotX + idx * stepW + stepW / 2;
          const h = Math.max(0.08, (wk.value / maxWeek) * maxBarH);
          const bx = cx - colW / 2;
          const by = plotBottom - h;
          const isPeak = wk.value === maxWeek && maxWeek > 0;
          parts.push(
            rectShape({
              id: nextId(),
              name: `WeekCol${idx}`,
              x: bx,
              y: by,
              w: colW,
              h,
              fill: isPeak ? accentHex : "8A927E",
              rounded: true,
            }),
            textBox({
              id: nextId(),
              name: `WeekVal${idx}`,
              x: cx - stepW / 2,
              y: by - 0.3,
              w: stepW,
              h: 0.26,
              text: wk.value.toLocaleString("en-US"),
              fontSize: 9.5,
              bold: true,
              color: INK_HEX,
              align: "ctr",
            }),
            textBox({
              id: nextId(),
              name: `WeekLbl${idx}`,
              x: cx - stepW / 2,
              y: plotBottom + 0.08,
              w: stepW,
              h: 0.36,
              text: clip(wk.label, 12),
              fontSize: 8.5,
              color: MUTED_HEX,
              align: "ctr",
            }),
          );
        });
      } else if (spec.kind === "quotes") {
        const quotes = data.quotes
          .map((q) => q.trim())
          .filter(Boolean)
          .slice(0, 6);
        parts.push(
          chromeHeaderFooter({
            nextId,
            eyebrow: "Shopper Sentiment",
            title: "What Consumers Said",
            subtitle: "Direct shopper reactions captured from approved field recaps",
            tenantName,
            period,
            slideNum,
            totalSlides,
            accentHex,
          }),
        );

        const cols = 2;
        const rows = Math.max(1, Math.ceil(quotes.length / cols));
        const gapX = 0.28;
        const gapY = 0.22;
        const cardW = (12.03 - gapX) / cols;
        const cardH = Math.min(1.52, (4.95 - gapY * (rows - 1)) / rows);

        quotes.forEach((quoteText, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const x = 0.65 + col * (cardW + gapX);
          const y = 1.62 + row * (cardH + gapY);
          const cleaned = quoteText.replace(/^["“”']+|["“”']+$/g, "").trim();
          parts.push(
            rectShape({
              id: nextId(),
              name: `QuoteCard${idx}`,
              x,
              y,
              w: cardW,
              h: cardH,
              fill: CARD_HEX,
              border: BORDER_HEX,
              rounded: true,
            }),
            rectShape({
              id: nextId(),
              name: `QuoteAccent${idx}`,
              x,
              y,
              w: 0.06,
              h: cardH,
              fill: accentHex,
            }),
            textBox({
              id: nextId(),
              name: `QuoteBody${idx}`,
              x: x + 0.22,
              y: y + 0.14,
              w: cardW - 0.38,
              h: cardH - 0.28,
              text: `“${clip(cleaned, 210)}”`,
              fontSize: 11.5,
              italic: true,
              color: INK_HEX,
              valign: "ctr",
            }),
          );
        });
      } else if (spec.kind === "photos") {
        const pageSuffix =
          spec.pageTotal > 1 ? ` (${spec.pageIdx} of ${spec.pageTotal})` : "";
        parts.push(
          chromeHeaderFooter({
            nextId,
            eyebrow: "Field Execution",
            title: `In the Field${pageSuffix}`,
            tenantName,
            period,
            slideNum,
            totalSlides,
            accentHex,
          }),
        );

        const cols = 2;
        const gapX = 0.3;
        const gapY = 0.24;
        const cardW = (12.03 - gapX) / cols;
        const cardH = 2.42;

        spec.photos.forEach((p, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const x = 0.65 + col * (cardW + gapX);
          const y = 1.48 + row * (cardH + gapY);
          parts.push(
            rectShape({
              id: nextId(),
              name: `PhotoCard${idx}`,
              x,
              y,
              w: cardW,
              h: cardH,
              fill: CARD_HEX,
              border: BORDER_HEX,
              rounded: true,
            }),
          );

          const media = fetchedByUrl.get(p.url);
          if (media) {
            const rId = registerMedia(ctx, slideImages, media.data, media.ext);
            parts.push(
              picShape({
                id: nextId(),
                name: `PhotoImg${idx}`,
                rId,
                x: x + 0.1,
                y: y + 0.1,
                w: cardW - 0.2,
                h: 1.82,
              }),
            );
          } else {
            parts.push(
              rectShape({
                id: nextId(),
                name: `PhotoFallback${idx}`,
                x: x + 0.1,
                y: y + 0.1,
                w: cardW - 0.2,
                h: 1.82,
                fill: SOFT_BG_HEX,
              }),
              textBox({
                id: nextId(),
                name: `PhotoFallbackTxt${idx}`,
                x: x + 0.2,
                y: y + 0.85,
                w: cardW - 0.4,
                h: 0.35,
                text: "Field activation photo",
                fontSize: 10,
                color: MUTED_HEX,
                align: "ctr",
              }),
            );
          }

          const titleLine = clip(
            p.store || p.caption || p.category || "Field Activation",
            52,
          );
          const metaLine = clip(
            [p.state, p.eventDate, p.category].filter(Boolean).join(" · "),
            64,
          );
          parts.push(
            textBox({
              id: nextId(),
              name: `PhotoTitle${idx}`,
              x: x + 0.12,
              y: y + 1.96,
              w: cardW - 0.24,
              h: 0.22,
              text: titleLine,
              fontSize: 9.5,
              bold: true,
              color: INK_HEX,
            }),
            textBox({
              id: nextId(),
              name: `PhotoMeta${idx}`,
              x: x + 0.12,
              y: y + 2.16,
              w: cardW - 0.24,
              h: 0.2,
              text: metaLine,
              fontSize: 8.5,
              color: MUTED_HEX,
            }),
          );
        });
      } else if (spec.kind === "nextSteps") {
        const steps = data.nextSteps
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 6);
        parts.push(
          chromeHeaderFooter({
            nextId,
            eyebrow: "Recommendations",
            title: "Next Steps",
            subtitle: "Recommended actions for the upcoming activation window",
            tenantName,
            period,
            slideNum,
            totalSlides,
            accentHex,
          }),
        );

        const gapY = 0.18;
        const rowH = Math.min(0.76, (4.95 - gapY * Math.max(0, steps.length - 1)) / Math.max(1, steps.length));
        steps.forEach((step, idx) => {
          const y = 1.62 + idx * (rowH + gapY);
          parts.push(
            rectShape({
              id: nextId(),
              name: `StepCard${idx}`,
              x: 0.65,
              y,
              w: 12.03,
              h: rowH,
              fill: CARD_HEX,
              border: BORDER_HEX,
              rounded: true,
            }),
            rectShape({
              id: nextId(),
              name: `StepBadge${idx}`,
              x: 0.85,
              y: y + (rowH - 0.42) / 2,
              w: 0.48,
              h: 0.42,
              fill: accentHex,
              rounded: true,
            }),
            textBox({
              id: nextId(),
              name: `StepBadgeNum${idx}`,
              x: 0.85,
              y: y + (rowH - 0.42) / 2,
              w: 0.48,
              h: 0.42,
              text: String(idx + 1).padStart(2, "0"),
              fontSize: 10.5,
              bold: true,
              color: "FFFFFF",
              align: "ctr",
              valign: "ctr",
            }),
            textBox({
              id: nextId(),
              name: `StepText${idx}`,
              x: 1.5,
              y: y + 0.08,
              w: 10.95,
              h: rowH - 0.16,
              text: clip(step, 220),
              fontSize: 12,
              color: INK_HEX,
              valign: "ctr",
            }),
          );
        });
      }

      return { xml: slideEnvelope(parts.join("\n")), images: slideImages };
    },
  );

  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();

  const slideOverrides = builtSlides
    .map(
      (_, i) =>
        `  <Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join("\n");

  const hasPng = ctx.mediaFiles.some((m) => m.ext === "png");
  const hasJpeg = ctx.mediaFiles.some((m) => m.ext === "jpeg");

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasPng ? '<Default Extension="png" ContentType="image/png"/>' : ""}
  ${hasJpeg ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ""}
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
${slideOverrides}
</Types>`,
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`,
  );

  const nowIso = new Date().toISOString();
  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${xmlEsc(deckTitle)}</dc:title>
  <dc:creator>${xmlEsc(tenantName)} via Spark</dc:creator>
  <dcterms:created xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${nowIso}</dcterms:modified>
</cp:coreProperties>`,
  );

  zip.file(
    "docProps/app.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
  <Application>Spark by Ignite</Application>
  <Slides>${builtSlides.length}</Slides>
</Properties>`,
  );

  const sldIdLst = builtSlides
    .map((_, i) => `    <p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`)
    .join("\n");

  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>
${sldIdLst}
  </p:sldIdLst>
  <p:sldSz cx="${SLIDE_W}" cy="${SLIDE_H}"/>
  <p:notesSz cx="${SLIDE_H}" cy="${SLIDE_W}"/>
</p:presentation>`,
  );

  const slideRels = builtSlides
    .map(
      (_, i) =>
        `  <Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    )
    .join("\n");

  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
${slideRels}
</Relationships>`,
  );

  zip.file(
    "ppt/slideMasters/slideMaster1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`,
  );

  zip.file(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
  );

  zip.file(
    "ppt/slideLayouts/slideLayout1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`,
  );

  zip.file(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
  );

  zip.file(
    "ppt/theme/theme1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Spark Editorial">
  <a:themeElements>
    <a:clrScheme name="Spark">
      <a:dk1><a:srgbClr val="14160F"/></a:dk1>
      <a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="5C6154"/></a:dk2>
      <a:lt2><a:srgbClr val="F6F6F2"/></a:lt2>
      <a:accent1><a:srgbClr val="${accentHex}"/></a:accent1>
      <a:accent2><a:srgbClr val="2B4C08"/></a:accent2>
      <a:accent3><a:srgbClr val="A8340F"/></a:accent3>
      <a:accent4><a:srgbClr val="5C6154"/></a:accent4>
      <a:accent5><a:srgbClr val="DCDDD5"/></a:accent5>
      <a:accent6><a:srgbClr val="14160F"/></a:accent6>
      <a:hlink><a:srgbClr val="2B4C08"/></a:hlink>
      <a:folHlink><a:srgbClr val="5C6154"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Spark">
      <a:majorFont><a:latin typeface="Space Grotesk"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Space Grotesk"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Spark">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`,
  );

  builtSlides.forEach((slide, i) => {
    const num = i + 1;
    zip.file(`ppt/slides/slide${num}.xml`, slide.xml);
    zip.file(`ppt/slides/_rels/slide${num}.xml.rels`, slideRelsXml(slide.images));
  });

  for (const media of ctx.mediaFiles) {
    zip.file(media.path, media.data);
  }

  return { zip, slideCount: builtSlides.length };
}

export async function downloadClientRecapDeckPptx(
  data: ClientRecapDeckPptxData,
): Promise<number> {
  const { zip, slideCount } = await buildClientRecapDeckPptxZip(data, {
    fetchPhotos: true,
  });
  const blob = await zip.generateAsync({
    type: "blob",
    mimeType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = buildClientRecapPptxFilename({
    tenantName: data.tenantName,
    title: data.title,
    period: data.period,
  });
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return slideCount;
}
