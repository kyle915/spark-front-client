export type SparkIllustrationKind =
  | "inbox-zero"
  | "calendar"
  | "photos"
  | "map"
  | "dead-link"
  | "inventory"
  | "billing"
  | "talent"
  | "reports-pos"
  | "brand-setup"
  | "receipts"
  | "rebate-reward"
  | "pitch-folio"
  | "ba-certified"
  | "academy"
  | "channel-retail"
  | "channel-event"
  | "channel-field"
  | "channel-seeding";

export type SparkIllustrationSize = "xs" | "sm" | "md" | "lg";

export interface SparkIllustrationSpec {
  readonly src: string;
  readonly intrinsicWidth: number;
  readonly intrinsicHeight: number;
}

export const SPARK_ILLUSTRATIONS: Readonly<
  Record<SparkIllustrationKind, SparkIllustrationSpec>
> = {
  "inbox-zero": {
    src: "/illustrations/empty-inbox-zero.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  calendar: {
    src: "/illustrations/empty-calendar.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  photos: {
    src: "/illustrations/empty-photos.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  map: {
    src: "/illustrations/empty-map.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  "dead-link": {
    src: "/illustrations/empty-dead-link.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  inventory: {
    src: "/illustrations/empty-inventory.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  billing: {
    src: "/illustrations/empty-billing.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  talent: {
    src: "/illustrations/empty-talent.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  "reports-pos": {
    src: "/illustrations/empty-reports-pos.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  "brand-setup": {
    src: "/illustrations/empty-brand-setup.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  receipts: {
    src: "/illustrations/receipt-scan.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  "rebate-reward": {
    src: "/illustrations/rebate-reward.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  "pitch-folio": {
    src: "/illustrations/pitch-passcode-folio.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  "ba-certified": {
    src: "/illustrations/ba-certified-seal.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  academy: {
    src: "/illustrations/empty-academy.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  "channel-retail": {
    src: "/illustrations/channel-retail.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  "channel-event": {
    src: "/illustrations/channel-event.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  "channel-field": {
    src: "/illustrations/channel-field.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
  "channel-seeding": {
    src: "/illustrations/channel-seeding.webp",
    intrinsicWidth: 400,
    intrinsicHeight: 300,
  },
};

export type SparkStudioSpecimenKind = "tasting-table" | "shelf-concept";

export const SPARK_STUDIO_SPECIMENS: Readonly<
  Record<SparkStudioSpecimenKind, SparkIllustrationSpec>
> = {
  "tasting-table": {
    src: "/illustrations/studio-specimen-tasting-table.webp",
    intrinsicWidth: 800,
    intrinsicHeight: 600,
  },
  "shelf-concept": {
    src: "/illustrations/studio-specimen-shelf-concept.webp",
    intrinsicWidth: 960,
    intrinsicHeight: 540,
  },
};
