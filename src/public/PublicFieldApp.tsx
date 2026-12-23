import { lazy, Suspense, useEffect, useLayoutEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { registerCheckinPwa } from "./registerCheckinPwa";
import CheckinErrorBoundary from "@/components/pages/checkin/CheckinErrorBoundary";
import { endFirstPaintAppearance } from "@/theme/appearance";

/**
 * Field-facing public app — /checkin, /spark-form, /r/:token, /training.
 *
 * Booted from main.tsx instead of App so aisle/LTE phones never download
 * Google GSI, Login, Layout, or the admin route table. These pages talk
 * REST / the public GraphQL client; they do not need Relay or SSO.
 */

const SparkCheckin = lazy(() => import("@/components/pages/checkin/SparkCheckin"));
const SparkRecapPreview = lazy(
  () => import("@/components/pages/checkin/SparkRecapPreview"),
);
const SparkPublicExpressForm = lazy(
  () => import("@/public/form/SparkPublicExpressForm"),
);
const PublicRecap = lazy(() => import("@/public/recaps/PublicRecap"));
const TrainingHub = lazy(() => import("@/public/training/TrainingHub"));
const PublicJobBoard = lazy(() => import("@/public/jobs/PublicJobBoard"));
const PublicClock = lazy(() => import("@/public/clock/PublicClock"));
const PublicPitch = lazy(() => import("@/public/pitch/PublicPitch"));
const PublicCaseDrop = lazy(() => import("@/public/drops/PublicCaseDrop"));
const PublicRescueClaim = lazy(() => import("@/public/rescue/PublicRescueClaim"));
const PublicCampaignReport = lazy(
  () => import("@/public/reports/PublicCampaignReport"),
);
const CampaignUpload = lazy(() => import("@/public/receipts/CampaignUpload"));
const PublicInvoice = lazy(() => import("@/public/billing/PublicInvoice"));
const SparkClientLive = lazy(
  () => import("@/components/pages/staffing/SparkClientLive"),
);
const ProviderMobileSubmitPage = lazy(
  () => import("@/pilot/ProviderMobileSubmitPage"),
);
const WorkspaceSharePublicPage = lazy(
  () => import("@/pilot/WorkspaceSharePublicPage"),
);
const PublicProgram = lazy(() => import("@/public/program/PublicProgram"));
const PublicStoreDossier = lazy(
  () => import("@/public/store/PublicStoreDossier"),
);
const PublicPhotoAlbum = lazy(
  () => import("@/public/photos/PublicPhotoAlbum"),
);

const PublicDeadLink = lazy(() => import("@/public/PublicDeadLink"));

const Fallback = () => (
  <div
    className="min-h-[100dvh] flex items-start justify-center"
    style={{ background: "#faf7f1", color: "#78716c", padding: "48px 20px" }}
  >
    <p className="text-sm">Loading…</p>
  </div>
);

export default function PublicFieldApp() {
  useLayoutEffect(endFirstPaintAppearance, []);
  useEffect(() => {
    registerCheckinPwa();
  }, []);

  return (
    <BrowserRouter>
      {/* A throw in a field page, or a lazy chunk that never downloaded on
          one bar, used to unmount everything: a blank white page mid-recap. */}
      <CheckinErrorBoundary>
      <Suspense fallback={<Fallback />}>
        <Routes>
          <Route path="/checkin/:code" element={<SparkCheckin />} />
          {/* Read-only recap preview from the shift reminder email. No login,
              no identify, no clock — see SparkRecapPreview. */}
          <Route path="/checkin/:code/preview" element={<SparkRecapPreview />} />
          <Route
            path="/provider-submit/:code"
            element={<ProviderMobileSubmitPage />}
          />
          <Route
            path="/workspace-share/:token"
            element={<WorkspaceSharePublicPage />}
          />
          <Route path="/spark-form/:tenantSlug" element={<SparkPublicExpressForm />} />
          <Route path="/r/:token" element={<PublicRecap />} />
          <Route path="/training/:code" element={<TrainingHub />} />
          <Route path="/jobs/release/:releaseToken" element={<PublicJobBoard />} />
          <Route path="/jobs/:token" element={<PublicJobBoard />} />
          <Route path="/clock/:token" element={<PublicClock />} />
          <Route path="/pitch/:token" element={<PublicPitch />} />
          <Route path="/drop/:token" element={<PublicCaseDrop />} />
          <Route path="/rescue/:token" element={<PublicRescueClaim />} />
          <Route path="/report/:token" element={<PublicCampaignReport />} />
          <Route path="/c/:slug" element={<CampaignUpload />} />
          <Route path="/invoice/:token" element={<PublicInvoice />} />
          <Route path="/live/:token" element={<SparkClientLive />} />
          <Route path="/program/:token" element={<PublicProgram />} />
          <Route path="/store-dossier/:token" element={<PublicStoreDossier />} />
          <Route path="/photo-album/:token" element={<PublicPhotoAlbum />} />
          {/* A link cut off before its code matched nothing: a blank dark page. */}
          <Route
            path="*"
            element={
              <PublicDeadLink
                eyebrow="Link"
                title="This link is incomplete"
                message="Part of the address is missing, so we can't tell which page to open."
                nextStep="Open the link again from the original message, or ask the person who sent it for the full link."
              />
            }
          />
        </Routes>
      </Suspense>
      </CheckinErrorBoundary>
    </BrowserRouter>
  );
}
