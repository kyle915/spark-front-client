/**
 * Concurrent `t=0` chunk preloader for every route mounted inside
 * `PublicFieldApp.tsx`. Called from `src/main.tsx` alongside the dynamic
 * `import("./public/PublicFieldApp")` so mobile/LTE visitors never suffer a
 * 2-step JS waterfall (`PublicFieldApp` -> leaf route chunk).
 */

export type PublicFieldRouteKey =
  | "checkin-preview"
  | "checkin"
  | "provider-submit"
  | "workspace-share"
  | "spark-form"
  | "public-recap"
  | "training-hub"
  | "public-jobs"
  | "public-clock"
  | "public-pitch"
  | "public-drop"
  | "public-rescue"
  | "public-report"
  | "campaign-upload"
  | "public-invoice"
  | "client-live"
  | "public-program"
  | "public-store-dossier"
  | "public-photo-album";

export function matchPublicFieldRouteKey(
  pathname: string,
): PublicFieldRouteKey | null {
  const path = (pathname || "").replace(/\/+$/, "") || "/";
  if (/^\/checkin\/[^/]+\/preview$/i.test(path)) return "checkin-preview";
  if (/^\/checkin\/[^/]+$/i.test(path)) return "checkin";
  if (/^\/provider-submit\/[^/]+$/i.test(path)) return "provider-submit";
  if (/^\/workspace-share\/[^/]+$/i.test(path)) return "workspace-share";
  if (/^\/spark-form\/[^/]+$/i.test(path)) return "spark-form";
  if (/^\/r\/[^/]+$/i.test(path)) return "public-recap";
  if (/^\/training\/[^/]+$/i.test(path)) return "training-hub";
  if (/^\/jobs\/(?:release\/)?[^/]+$/i.test(path)) return "public-jobs";
  if (/^\/clock\/[^/]+$/i.test(path)) return "public-clock";
  if (/^\/pitch\/[^/]+$/i.test(path)) return "public-pitch";
  if (/^\/drop\/[^/]+$/i.test(path)) return "public-drop";
  if (/^\/rescue\/[^/]+$/i.test(path)) return "public-rescue";
  if (/^\/report\/[^/]+$/i.test(path)) return "public-report";
  if (/^\/c\/[^/]+$/i.test(path)) return "campaign-upload";
  if (/^\/invoice\/[^/]+$/i.test(path)) return "public-invoice";
  if (/^\/live\/[^/]+$/i.test(path)) return "client-live";
  if (/^\/program\/[^/]+$/i.test(path)) return "public-program";
  if (/^\/store-dossier\/[^/]+$/i.test(path)) return "public-store-dossier";
  if (/^\/photo-album\/[^/]+$/i.test(path)) return "public-photo-album";
  return null;
}

const PRELOADERS: Record<PublicFieldRouteKey, () => Promise<unknown>> = {
  "checkin-preview": () =>
    import("@/components/pages/checkin/SparkRecapPreview"),
  checkin: () => import("@/components/pages/checkin/SparkCheckin"),
  "provider-submit": () => import("@/pilot/ProviderMobileSubmitPage"),
  "workspace-share": () => import("@/pilot/WorkspaceSharePublicPage"),
  "spark-form": () => import("@/public/form/SparkPublicExpressForm"),
  "public-recap": () => import("@/public/recaps/PublicRecap"),
  "training-hub": () => import("@/public/training/TrainingHub"),
  "public-jobs": () => import("@/public/jobs/PublicJobBoard"),
  "public-clock": () => import("@/public/clock/PublicClock"),
  "public-pitch": () => import("@/public/pitch/PublicPitch"),
  "public-drop": () => import("@/public/drops/PublicCaseDrop"),
  "public-rescue": () => import("@/public/rescue/PublicRescueClaim"),
  "public-report": () => import("@/public/reports/PublicCampaignReport"),
  "campaign-upload": () => import("@/public/receipts/CampaignUpload"),
  "public-invoice": () => import("@/public/billing/PublicInvoice"),
  "client-live": () => import("@/components/pages/staffing/SparkClientLive"),
  "public-program": () => import("@/public/program/PublicProgram"),
  "public-store-dossier": () => import("@/public/store/PublicStoreDossier"),
  "public-photo-album": () => import("@/public/photos/PublicPhotoAlbum"),
};

export function preloadPublicFieldRouteChunk(
  pathname: string,
): Promise<unknown> | null {
  const key = matchPublicFieldRouteKey(pathname);
  if (!key) return null;
  return PRELOADERS[key]().catch(() => undefined);
}
