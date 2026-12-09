export type SparkIllustrationKind =
  | "inbox-zero"
  | "calendar"
  | "photos"
  | "map"
  | "dead-link";

export type SparkIllustrationSize = "sm" | "md" | "lg";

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
};
