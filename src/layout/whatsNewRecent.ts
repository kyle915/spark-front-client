import {
  RECENT_CLIENT_WHATS_NEW,
  type WhatsNewEntry,
} from "./whatsNewClientRecent";

export type { WhatsNewEntry } from "./whatsNewClientRecent";
export { RECENT_CLIENT_WHATS_NEW } from "./whatsNewClientRecent";

/**
 * Recent staff-only "What's new" entries. Loaded first when Ignite staff open
 * "What's new"; older history stays in `whatsNewStaffArchive.ts` until expanded.
 */
export const RECENT_STAFF_WHATS_NEW: WhatsNewEntry[] = [
  {
    id: "2026-12-10s34o",
    date: "December 10, 2026",
    title: "Universal HEIC Vision & PDF Fix, Off-Thread AI/PDF Resolvers, Territory Comment Insights & Full Operational Triage Upgrades",
    staffOnly: true,
    items: [
      "Hardened `spark-api` (`recaps/pdf.py`, `utils/ai_text.py`, `ambassadors/checkin_receipt_ocr.py`) so every `.heic`/`.heif` image transcodes to JPEG with normalized MIME types across all 8 OpenAI vision and PDF pipelines; offloaded heavy WeasyPrint, comment-insight, and brand-insight resolvers onto `fresh_db_connection` + `thread_sensitive=False` (with SQLite/atomic-block fallback), tightened live `embed_texts` batch/timeout caps (`[:32]` / `4.0–4.5s`), and added optional `states`/`chains` territory arguments to `tenantCompetitorMentions` and `tenantProductRegions`.",
      "Upgraded `SparkUpcomingEvents.tsx`, `SparkApprovals.tsx`, `SparkClientApprovals.tsx`, and `SparkInbox.tsx` / `InboxActivityStreams.tsx`: eliminated the redundant 3rd approvals query, added zero-extra-query schedule staffing readiness + sortable table + briefs, live Approvals tab counts + Bulk Decline + `RecapPhotoImg`, and territory-scoped Inbox with `/` search, Soonest Event sort, Bulk Decline, Triage Brief, and Feedback CSV export.",
      "Upgraded `SparkBilling.tsx`, `PlansAndBillingPage.tsx`, `SparkReceipts.tsx`, and `PublicPitch.tsx` (plus `BuyerProofPackSheet.tsx`, `SparkClientRecapDraft.tsx`, and `SparkAccountMap.tsx`): added sortable `aria-sort` tables + sticky `<tfoot>` totals + briefs + CSV BOM/Tax/Days Overdue + `SparkConfirm` destructive gates + `store-or-network` caching across pilot workspaces, live Rebate Receipts budget sync (`onQueueChanged`) + Table ledger view + `.HEIC` `RecapPhotoImg` previews, sortable Buyer Pitch tables + top-bar Deck/Readout switch + executive brief + complete CSV, and eliminated the `accountMapIntelApi` mixed dynamic/static Vite chunk warning.",
    ],
  },
  {
    id: "2026-12-10s33o",
    date: "December 10, 2026",
    title: "OpenAI Pipeline & Streaming Optimization, Backend SQL/POS Acceleration, Relay Query Consolidation & Lazy Code-Splitting",
    staffOnly: true,
    items: [
      "Upgraded `spark-api` OpenAI pipeline (`utils/ai_text.py`, `utils/ai_telemetry.py`, `brand_chat/service.py`): switched small `gpt-6.1-terra` structured JSON jobs to `reasoning_effort=\"none\"` with natural output caps, dropped `service_tier=\"flex\"` from 7 interactive UI callsites, fixed cross-tenant static prompt-cache prefixes (`spark:chat:v2:{role}`) and default-off `code_interpreter` ($0.03/session billing telemetry), added a 36-char streaming PII holdback buffer, downscaled vision/HEIC moderation & OCR uploads, collapsed `hours_check` and `triage_why` N+1 AI loops into batched JSON calls, cached `photo_check` by SHA-256, added a 20s Django-cache spend-cap memo, and unblocked Hypercorn with `thread_sensitive=False`.",
      "Fixed backend data accuracy & query speed: added `sales_import__is_active_version=True` and cached `roi_pacing` / `tenant_recap_field_totals` / `tenant_insights` / `tenant_kpi_comparison` / `tenant_market_performance` / `tenant_ba_leaderboard`, eliminated O(N) POS CSV lookups with `_PosStoreLookup`, removed cartesian join fan-out in `recap_dashboard`, added `archived_at__isnull=True` + custom recap engagements to BA leaderboards, wired zero-JOIN `kpi_field_map_for_templates` into `tenant_overview.py`, and exposed optional `states`/`chains` territory arguments on 4 GraphQL resolvers.",
      "Shipped `spark-front-client` Wave 7: consolidated `ClientProgramSnapshotQuery` and `ProgramPerformanceStageQuery`, fixed the `SparkReports.tsx` double-division percentage delta bug, upgraded `BuyerReportPage.tsx`, `RetailerPosPage.tsx`, `SkuScorecardPage.tsx`, `PlanDetail.tsx`, and `MasterTracker.tsx` (8-way batch approvals + lazy roster loaders), added GFM hairline tables + streaming Stop + lazy `AiChartView` in Ask Spark, migrated the final 2 `<InfoWindow>` maps (`LocationMap.tsx`, `TodayEventsMap.tsx`), rolled out `RecapPhotoImg` on `RecapCard` + client `.zip` download, swept WCAG contrast/anti-AI tells, and added real `React.lazy()` splitting across Request, Event, Talent, People, Clients, Client Detail, and Plans.",
    ],
  },
  {
    id: "2026-12-10s32o",
    date: "December 10, 2026",
    title: "Shared MapOverlayAnchor Across All 6 Maps, Complete RecapPhotoImg Rollout, Field Plan Inline Editors, Store Briefs & Ops/Finance Triage",
    staffOnly: true,
    items: [
      "Extracted `src/shared/map/MapOverlayAnchor.tsx` (`MapOverlayAnchor` + `SparkMapPopoverShell`) and replaced stock Google `<InfoWindow>` bubbles across `TodayMapView.tsx`, `ClientLiveMapView.tsx`, `LiveShiftMapPanel.tsx`, `CampaignActivationMap.tsx`, `ShiftReplayPanel.tsx`, and `PlanCalendarAndMap.tsx` with memoized `points`/polylines and contextual Store details / Open event / Inspect stop / Directions actions; finished rolling out `RecapPhotoImg` across `SparkStoreProfile.tsx`, `PublicStoreDossier.tsx`, `PublicProgram.tsx`, `ApprovalStoreTriagePane.tsx`, and `RequestQuickPeekSheet.tsx` plus graceful initials fallbacks on broken BA headshots.",
      "Upgraded `FieldMarketing.tsx` (`fieldMarketingBriefHelpers.ts`) with clickable `aria-sort` columns, inline `Forecast`/`Log` row editors (`Enter` save / `Esc` close), quiet `⋯` row overflow menus, sharper status contrast, and a responsive 13-column sticky Filtered Totals `<tfoot>`; upgraded `SparkStoreProfile.tsx` & `StoreSheet.tsx` with Copy Store Brief (field signals + shopper quotes), SKU-scoped Buyer Deck launch, and Visit History filter pills.",
      "Added `staffingPayrollHelpers.ts` powering 4 quick-filter pills (`All`, `Unstaffed`, `Next 72h gaps`, `Fully staffed`), expanded brand/BA search, and Copy Open Shifts Brief on `SparkStaffingBoard.tsx`, plus lazy `SparkOverlay`, BA search, triage pills, sortable columns, sticky `<tfoot>`, and Copy Closeout Brief on `SparkPayroll.tsx`; added sortable runway/totals tables on `ClientSampleStockPage.tsx` & `SparkInventory.tsx`, and search, sorting, KPI strip, CSV export, and Spend & Reconciliation Briefs on `DemoCostsPage.tsx` & `FinanceQueuePage.tsx`.",
    ],
  },
  {
    id: "2026-12-10s31o",
    date: "December 10, 2026",
    title: "Fix Account Map Store-Click Freeze, 60Hz Pin-Hover Flicker & Store Profile Waterfall",
    staffOnly: true,
    items: [
      "Eliminated the 100% CPU browser freeze on Account Map store click/hover after camera motion by removing the `MutationObserver` viewport watcher from `SparkAccountMap.tsx`, replacing it with native Google Maps `dragstart`/`zoom_changed`/`idle` tracking (`MapViewportIdleTracker` in `AccountMapView.tsx`) deduplicated via `areMapViewportBoundsEqual`, and memoizing `SvgMarker.tsx`.",
      "Fixed 60Hz pin-hover flicker and swallowed clicks by marking decorative hovered/selected halo `<SvgMarker>` overlays `clickable={false}` so they never intercept hit-testing from `SparkGoogleClusters`, and kept `MapOverlayAnchor` synchronized during smooth `panTo` via `bounds_changed` and `idle` listeners.",
      "Eliminated store-rail re-render jank (`memo(StoreRow)`, module-level `EMPTY_PROSPECTS`, primitive prospect anchor deps), surfaced off-window selected pins at the top of large rails, made unmapped rows and `StoreSignalsCard` store names clickable, skipped the redundant `ResolveStoreKeyQuery` waterfall in `StoreSheet.tsx` when a valid `storeKey` is already known, and unified the top map pills and single-row rail sort controls.",
    ],
  },
  {
    id: "2026-12-10s30o",
    date: "December 10, 2026",
    title: "Master Tracker Filtered Summary Strip, Recap Due Slice & 1-Click Staffing & Dispatch Brief",
    staffOnly: true,
    items: [
      "Added a zero-extra-network-request filtered-slice summary strip (`trackerDispatchBrief.ts` + `MasterTracker.tsx`) showing live slice scope, booked vs. pending counts, unstaffed shifts within the next 72 hours (excluding drop-only seeding tactics), and overdue recaps.",
      "Added a `Recap` filter popover (`Recap due`, `Recap submitted`, `No recap owed yet`) wired into `TrackerSavedViews.tsx`, plus interactive 1-click `unstaffed ≤72h` and `overdue recaps` filter pills directly inside the hairline summary bar.",
      "Added 1-click `Copy Dispatch Brief` (in both the summary strip and the Actions menu) that copies a paste-ready ops/RMM thread brief covering pipeline totals, next-72h unstaffed priority shifts with RMM tags, open shift swaps, awaiting-approval requests, and overdue recaps.",
    ],
  },
  {
    id: "2026-12-10s29o",
    date: "December 10, 2026",
    title: "Pre-Approval Out-of-Template SKU & Sales-Math Checks, Quick-Peek Inline Cleanup, Full-App Photo Fallback & Shelf/Map Upgrades",
    staffOnly: true,
    items: [
      "Added deterministic `out_of_template_skus` and `sales_exceed_sampled` review checks in `spark-api` (`recaps/recap_review_checks.py` and `recaps/flag_explanation.py`, zero migrations), surfaced `Unlisted SKU` and `Sold > Sampled` badges in `reviewCheckDisplay.ts`, added an admin-only `Unlisted SKUs` audit chip in `SparkRecapsList.tsx` (scanning approved recaps too), and embedded a lazy `RecapQuickFixPanel.tsx` inside `RecapQuickPeekSheet.tsx` for 1-click unlisted-SKU removal and inline count fixes before `⇧A` (`Approve & next`).",
      "Rolled out `RecapPhotoImg` (pure-WASM `libheif-js` HEIC fallback, `#`/space URL normalization, eager top tiles, and Retry recovery) across `SparkPhotoGallery.tsx`, `PhotoLibrarySearch.tsx`, `PhotoWallPage.tsx`, `PublicPhotoAlbum.tsx`, `BeforeAfterPhotoSlider.tsx`, and `ShelfVoicePage.tsx`.",
      "Upgraded `ShelfVoicePage.tsx` (`shelfVoiceHelpers.ts`) with 8 clickable `aria-sort` columns, a sticky `Program Shelf Benchmark` `<tfoot>`, an interactive Before/After `Scrub Slider` / `Side-by-Side` toggle, `Copy Merchandising Brief`, and 1-click `Package into Buyer Deck`; upgraded `SparkAccountMap.tsx` (`storeMapPolish.ts`) with store-rail sort pills (`Most Overdue`, `Needs Attention`, `Recent Demo`, `A–Z`), `Copy Territory Coverage Brief`, contextual Buyer Deck launch, and enriched CSV exports.",
    ],
  },
  {
    id: "2026-12-10s28o",
    date: "December 10, 2026",
    title: "Removable Out-of-Template Selections in Edit Recap & Multi-Brand Line Scoping on Check-In",
    staffOnly: true,
    items: [
      "Updated `RecapCustomView.tsx` so editing any multiselect or single-select field (such as `Products Sampled`) surfaces stored values outside the template's current option list with individual click-to-unmark `×` pills and a 1-click `Remove unlisted` button (also clearing matching `CustomRecapProductSample` rows), and scoped `ProductSamplesEditor` to `layout.productsSampledProductTypes` while surfacing out-of-template quantities with a 1-click clear action.",
      "Hardened `spark-api` (`ambassadors/checkin_web.py` and `tenants/management/commands/onboard_mab_products.py`) so BA check-in `serialize_template`, `_event_products`, submit `allowed_product_ids`, and MAB catalog sync all enforce `layout.productsSampledProductTypes` (preventing Cayman Jack / White Claw / Mike's SKUs from leaking onto Long Drink Retail Sampling check-ins while keeping On-Premise & Event Activation full-catalog).",
      "Updated `liveShiftCounter.ts`, `RecapForm.tsx`, `SparkRecapCreate.tsx`, and `productsSampledQty.ts` to scope live shift counter SKUs and create-recap pills to the template's allowed product types, keep unlisted selections visible to deselect, and prevent cross-brand flavor-name collisions in `sampleOptionSelected`.",
    ],
  },
  {
    id: "2026-12-10s27o",
    date: "December 10, 2026",
    title: "Universal ChartBlock Distribution Stats & PNG Export, Rebate ROAS Brief & Sortable Multi-Brand Velocity Compare",
    staffOnly: true,
    items: [
      "Extended `src/lib/sparkChart.ts` and `src/components/charts/ChartBlock.tsx` with `computeChartDistributionStats` (Mean, Median, Peak, and additive Top-3 concentration %), `formatDistributionStatValue`, a `chart-distribution-strip` in Table and Fullscreen modes, and `exportChartCanvasPng` (surface-composited PNG export triggered via `chart-save-png-btn` with `MutationObserver` lazy-canvas detection).",
      "Extended `src/components/pages/reports/clientRebatesHelpers.ts` and `ClientRebatesPage.tsx` with `computeRebateReturnMetrics` (Verified Retail Return `X.X×` headline KPI + effective Cost per Verified Buyer), `rebateRowReturnMultiple` columns on Top Redeeming Stores & SKUs (+ CSV), and 1-click `Copy Rebate & Trial ROI Brief` (`formatRebateTrialRoiBrief`).",
      "Extended `src/components/brandGroup/portfolioHelpers.ts` and `BrandCompare.tsx` with `enrichPortfolioBrandRows` (`Sampled / Demo`, `Units / Demo`, portfolio-share micro-bars), `computePortfolioVelocityBaseline` + `tfoot` Portfolio Total & Baseline row, `sortPortfolioBrandRows` (10 columns) & `sortPortfolioStoreRows` (7 columns, nulls sink last), and 1-click `Copy Portfolio QBR Brief` (`formatPortfolioQbrBrief`).",
    ],
  },
  {
    id: "2026-12-10s26o",
    date: "December 10, 2026",
    title: "Unified TerritoryScopeOverride Cross-Filtering, Actionable SKU Bars, ROI Efficiency Leaderboard & Cohort Benchmark Footer",
    staffOnly: true,
    items: [
      "Added `TerritoryScopeOverrideContext` in `src/store/territoryStore.ts` so `SparkReports.tsx` state and retailer cross-filters propagate through `useActiveTerritoryScope()` to every child chart and panel (`useConsumerBreakdown`, `ConsumersSummary`, `ConsumersPerWeek`, `ConsumersByStore`, `ConsumersByRetailer`, `ConsumersByState`, `SamplesByProduct`, `SalesConversionVelocityPanel`, `RepeatVisitBody`, `FeedbackThemes`, `OnShelfSummary`). Wired `ConsumersByState` and Cohort Matrix market rows to cross-filter in place (keeping `Map ↗` links) and wired `SamplesByProduct` + `ProgramInsightsPanels.tsx` SKU cards to `/reports/sku-scorecard?sku=...` (read via `useSearchParams` in `SkuScorecardPage.tsx`) and 1-click `Build SKU Buyer Pack` (`skuFocus`).",
      "Extended `src/pilot/roiPacingHelpers.ts` and `RoiPacingPage.tsx` with Projected Month-End Variance (`computeMonthEndVarianceReadout`), Efficiency Index vs. Workspace Avg badges and bars (`computeWorkspaceEfficiencyBaseline` / `computeRowEfficiencyIndex`), instant search and 9-column `aria-sort` headers (`sortAndFilterRoiLeaderboard`), `Copy ROI & Reallocation Brief` (`formatRoiReallocationBrief`), an `Efficiency vs Avg` CSV column, and per-row `Build Buyer Deck` triggers on top-efficiency banners, SKUs, and markets.",
      "Added `src/components/pages/reports/cohortAndRepeatHelpers.ts` and upgraded `CohortAndRepeatSection.tsx` with 11-column sorting (nulls sink last), inline banner/market search, a sticky weighted `Program Benchmark & Totals` `<tfoot>`, clickable `1-Visit Winner` pills opening `useStoreSheetStore`, formula-safe `Export Repeat Curve CSV`, and `Copy Cohort & Cadence Brief`.",
    ],
  },
  {
    id: "2026-12-10s25o",
    date: "December 10, 2026",
    title: "Full-Catalog SKU Conversion Attribution, Choice-Field SKU Discovery & Window Retailer Rollup",
    staffOnly: true,
    items: [
      "Updated `recaps/sku_scorecard.py` (`tenant_sku_scorecard_v2`) to discover sampled SKUs from `Products Sampled`, `Cases Dropped by SKU`, `What flavors were available to taste?`, and catalog product-choice fields (excluding out-of-stock pickers) alongside `CustomRecapProductSample` / `ProductSamples`, plus extra container sold-field patterns (`bottles`/`cases`/`units`).",
      "Fixed per-SKU `conversionPct` (current window, weekly trend, per-retailer, and prior-period delta) to weight multi-SKU combined-total demos by each SKU's sample share (`_float_conversion_pct`, never `>100%`) while keeping strict direct `unitsSold` and `unattributedUnitsSold` unsplit, and added a window-level `TenantSkuScorecard.retailers` rollup across all approved recaps.",
      "Updated `TenantSkuScorecardQuery.ts`, `programPerformanceHelpers.ts`, `ProgramPerformanceStage.tsx`, and `SkuScorecardPage.tsx` so `Conversion %` renders all active SKUs (including combined-total multi-SKU demos), blocks `>100%` shelf-can fallbacks, displays sample-share methodology copy, and powers `Top Retailers` from `scorecard.retailers`.",
    ],
  },
  {
    id: "2026-12-10s24o",
    date: "December 10, 2026",
    title: "Self-Healing HEIC Thumbnails, Special-Character GCS Keys & Unified RecapPhotoImg Fallback",
    staffOnly: true,
    items: [
      "Updated `utils/thumb_views.py` and `utils/media_views.py` to detect missing `.jpg` siblings backed by `.heic`/`.HEIC`/`.heif`/`.HEIF` originals in GCS and convert + materialize `w400`/`w800` WebP thumbnails on demand (even with Cloud Tasks enabled), plus EXIF orientation preservation in `convert_heic_bytes_to_jpg` and thumb/HEIC pre-warming in `co_activation.py` and `connecteam.py`.",
      "Fixed `utils/gcs.py:extract_blob_name_from_url` (`urllib.parse.unquote`) and `utils/private_media.py:_raw_public_url` (`quote` for spaces/`#`) alongside frontend `normalizeRecapMediaUrl` so filenames containing `#` or spaces never truncate or 404.",
      "Added `RecapPhotoImg.tsx` (`useRecapPhotoSrc`, cached pure-WASM `libheif-js` HEIC fallback, eager loading for the first 12 tiles, tinted loading skeletons, and clickable Retry) and wired it across `RecapCustomView`, `SparkRecapView`, `PublicRecap`, `RecapQuickPeekSheet`, `RecapBestPhotosPanel`, `RecapReceiptsPanel`, `RecapShelfPanel`, `PhotoLightbox`/`ImagePreviewModal`, and `downloadRecapPhotosZip`.",
    ],
  },
  {
    id: "2026-12-10s23o",
    date: "December 10, 2026",
    title: "Field Plans Filters & RMM Brief, Billing AP Exports, Report Briefs, Missing Recaps Triage, Admin Inventory Parity & Deferred Maps",
    staffOnly: true,
    items: [
      "Added instant search, 5 quick-filter pills (`All`, `Draft / Unbooked`, `Booked`, `Needs Results`, `Missing Address`), `formatRmmFieldPlanBrief` (`Copy RMM Brief`), and lazy sub-panels (`FieldMarketingCalendar`, `FieldMarketingPlanForm`, `JobBoardPanel`, `PlanResultsSheet`, `SparkConfirm`) to `FieldMarketing.tsx`.",
      "Added `billingApHelpers.ts` (AP remittance summaries, payment follow-up copy, formula-safe single-invoice line-item CSVs) and paper loading skeletons across `PublicInvoice.tsx` and `SparkBilling.tsx`; added `campaignReportBriefHelpers.ts`, interactive market pills, Copy Brief, and Activations CSV across `PublicProgram.tsx`, `PublicCampaignReport.tsx`, and `CampaignReportAdminView.tsx`.",
      "Added search, 5 overdue tier pills (`72h+ Critical`, `24h+ Overdue`, `Unassigned BA`, `Walk-up Match`), per-BA `Copy chase note`, and lazy `DismissedRecapsList`/`ImportConnecteamButton` to `SparkRecapsMissing.tsx`; brought Weeks-of-Supply runway progress bars, `Copy 3PL Restock Brief`, 5 Demo Kit custody filter pills, `Copy Overdue Chase List`, per-tab CSV exports, and lazy `RequestRestockSheet`/`SparkConfirm` to `SparkInventory.tsx`; and deferred the 134 kB `vendor-geo` Google Maps chunk behind `CampaignActivationMap.tsx` and lazy `LiveShiftMapPanel` across `CampaignReportView.tsx`, `SparkClientLive.tsx`, and `SparkLiveBoard.tsx`.",
    ],
  },
  {
    id: "2026-12-10s22o",
    date: "December 10, 2026",
    title: "Approvals Split-Pane Triage, Store Dossier Briefs, Buyer Report Filters, Home Cold-Boot Diet & Deferred Charts/QR",
    staffOnly: true,
    items: [
      "Added `mode=\"docked\"` (`request-docked-inspector`) to `RequestQuickPeekSheet.tsx` and wired Split-Pane inspection toggles across `SparkApprovals.tsx` and `SparkClientApprovals.tsx` (completing 4/4 review queue parity alongside Receipts, Recaps, and Walk-Ups), while lazy-loading `RecapQuickPeekSheet` on client approvals.",
      "Added `formatStoreDossierBrief` + 1-click Copy Link / Copy Store Brief and `.editorial-serif italic` pull-quotes on `PublicStoreDossier.tsx`; added inline search, status filter pills (`All`, `Has Recommendation`, `Needs Decision`, `POS Matched`), `formatBuyerReportActionBrief`, and 1-click Package into Buyer Deck on `BuyerReportPage.tsx`.",
      "Split `BrandViewSwitch.tsx` out of the 1,480-line `BrandCompare.tsx` so `DashboardEvent.tsx` and `SparkClientDashboard.tsx` lazy-load Portfolio Compare on demand; lazy-loaded `SparkOverlay`/`SparkConfirm`/`InviteBAModal` on `SparkBilling.tsx` and `SparkStaffingBoard.tsx`; finished deferring `react-chartjs-2` (`CohortAndRepeatSection`, `ConsumerCharts`, `FeedbackThemes`, `TenantKpiCharts`) and `qrcode.react` (`ClientRebatesPage`, `SparkReceipts`); and replaced the final rainbow pastel / `shadow-xl` shells (`PerformanceInsights`, `DashboardRetail`, `MarketInsightsList`, `CreateUser`, `EventCard`, `RequestCard`) with hairline `.spark-card` ledgers.",
    ],
  },
  {
    id: "2026-12-10s21o",
    date: "December 10, 2026",
    title: "Pitch Shelf-Concept Customizer, StoreSheet Quick Actions, Walk-Up Split Triage, POS/SKU Deck Handoffs & Deferred Chart.js",
    staffOnly: true,
    items: [
      "Added `shelf-concept` to `CUSTOMIZABLE_SLIDES` in `BuyerProofPackSheet.tsx` with live `fetchBrandKitStudioStatus` thumbnail/Visual Studio shortcut, extended `BuyerPackTarget` (`buyerPackStore.ts` + `Layout.tsx`) with `skuFocus?: string[]`, and added `formatSkuLineReviewBrief` + 1-click Copy Line-Review Brief and Build Buyer Deck for Selected SKUs on `SkuScorecardPage.tsx`.",
      "Wired `onResolvedStoreMeta` from `SparkStoreProfile.tsx` into `StoreSheet.tsx` for universal 1-click Copy Dossier and Book Repeat Demo header actions; added `formatPosVelocityBrief` / `derivePrimaryPosRetailer` and Copy POS Velocity Brief + Package into Buyer Deck on `RetailerPosPage.tsx`.",
      "Built `WalkupQuickInspectPane.tsx` docked Split-Pane inspector with `j`/`k`/`c`/`r`/`Escape` keyboard triage shortcuts and lazy-loaded `SparkConfirm` in `SparkWalkups.tsx`; completed Wave 3 editorial/anti-AI parity across `WorkspaceSharePublicPage.tsx` (`RecapDocument` + `PublicDeadLink`), `FormWizard.tsx`, `ProductSelector.tsx`, and `IndependentContractorAgreement.tsx`; and deferred `vendor-charts` (`171 kB`) off first paint via `LazyBarCanvas.tsx` / `LazyLineCanvas.tsx` across `SparkStoreProfile`, `ClientRebatesPage`, `ShelfVoicePage`, `RetailerPosPage`, and `RoiPacingPage`.",
    ],
  },
  {
    id: "2026-12-10s20o",
    date: "December 10, 2026",
    title: "Studio Dispatch Ledger Redesign for 72h Pre-Shift Guardrail & Wave Schedule Callouts",
    staffOnly: true,
    items: [
      "Rebuilt `LowStockGuardrailBanner.tsx` (used across Client Home, `/today`, `DashboardEvent`, and `/live-board`) onto a neutral hairline `.spark-card` 4-column dispatch ledger with normalized door titles (`formatLowStockDoorLabel`), human dates (`formatShiftDayShort` / `formatShortAuditDate`), concise structured shelf-gap signals (`summarizeLowStockSignal`), clickable `StoreSheet` drill-in, collapse/show-all disclosure, and zero peach-washed cards-inside-cards.",
      "Replaced the twin pastel green/amber callout boxes in `WaveScheduleSheet.tsx` with clean hairline studio surfaces and quiet status dots.",
    ],
  },
  {
    id: "2026-12-10s19o",
    date: "December 10, 2026",
    title: "Pitch Shelf-Concept Pipeline, Docked Split-Pane Recap Triage, Wave 2 Hairline Cleanup & Route Chunk Diet",
    staffOnly: true,
    items: [
      "Wired `extract_shelf_concept_from_tenant` into `spark-api` `brand_insights/pitch_decks.py` (`_tenant_brand_snapshot` + `_sanitize_public_deck_payload`) and added conditional `shelf-concept` slides across `PublicPitch.tsx`, `PitchSlideFilmstrip`, `buyerDeckPptx.ts`, and `sandboxHelpers.ts` (zero migrations).",
      "Fixed the live `/api/public/photo-album/:token` payload shape in `PublicPhotoAlbum.tsx` (supporting nested `brand.name`/`brand.logoUrl`/`note` alongside legacy keys), upgraded `/photo-album/:token`, `/program/:token`, and `/invoice/:token` with editorial serif/photo-frame parity, and wired 1-click `Share Album` on `PhotoWallPage.tsx`.",
      "Added docked Split-Pane Quick Inspect (`mode=\"docked\"`) to `RecapQuickPeekSheet.tsx` and `/recaps/list` (`SparkRecapsList.tsx`), Distributor Shelf Fix Pack exports on `ShelfVoicePage.tsx`, Supply Runway bars + 3PL Restock Brief on `ClientSampleStockPage.tsx`, Wave 2 hairline cleanup (`AiInsightCard`, `AiInsightsSection`, `QuarterSummaryCards`, `VerticalPerformanceInsights`, `ExecutiveInsightsStrip`), and lazy-loaded secondary modals/sheets in `PlanDetail`, `SparkInbox`, `SparkApprovals`, and `RecapCustomView`.",
    ],
  },
  {
    id: "2026-12-10s18o",
    date: "December 10, 2026",
    title: "Anti-AI Design System Pass: Self-Hosted Geist & Newsreader, Zero Sparkles Sweep, Hairline Ledgers & Lookbook Leave-Behinds",
    staffOnly: true,
    items: [
      "Self-hosted Geist (UI body, tables, forms) and Newsreader (normal + italic editorial serif) WOFF2 fonts in `public/fonts/` alongside Space Grotesk display/KPI numerals, and added `.editorial-serif`, `.editorial-photo-frame`, and warm `#f8f7f2` `.recap-doc` print masthead rules across `/r/:token`, `/pitch/:token`, `/report/:token`, and `/store-dossier/:token`.",
      "Completed a full 23-file `<Sparkles />` icon sweep across production code (outside `src/auth/*`) using `strokeWidth={1.65}` domain icons, renamed `AI-Powered Insights` to `Customer Feedback Synthesis`, and fused nested card boxes into hairline ledgers in `CrossTenantOpsTriageStrip.tsx`, `SparkReceipts.tsx`, `SandboxBrandPage.tsx`, and `ClientRebatesPage.tsx`.",
      "Upgraded `BrandKitStudioPanel.tsx` with `{ label, value }` art-direction presets, `STUDIO_MAT_BG` + Alpha grid toggle, and lookbook figure plates; consolidated Client Home's OOS, reorder lead, and buyer deck strips into `ClientFieldSignalsLedger.tsx`; and added `computeRebateFunnelBenchmarks` + inline store/SKU search to `ClientRebatesPage.tsx`.",
    ],
  },
  {
    id: "2026-12-09s17o",
    date: "December 9, 2026",
    title: "Cross-Tenant Morning Ops Triage, Split-Pane Receipt Inspector, 1-Request Rebate Claims & Bundle Splitting",
    staffOnly: true,
    items: [
      "Added Ignite-admin `GET /api/admin/ops-triage` (5 batched GROUP BY queries across active tenants) and `CrossTenantOpsTriageStrip.tsx` on Dashboard and Inbox for 1-click zero-reload workspace switching directly into overdue approvals, recaps needing review, walk-ups, and receipts, plus a keyboard-driven Split Triage inspector (`j`/`k`/`a`/`r`/`p`/`o`/`z` and 1×/2× photo zoom) in `SparkReceipts.tsx`.",
      "Upgraded `/c/:slug` (`CampaignUpload.tsx` + `receipts/views.py`) with inline `brandLogoUrl`/`brandVars` 1-request loading, cached `POST /api/public/campaigns/<slug>/precheck` auto-fill, stateless HMAC `claimToken` status tracking (`GET /api/public/campaigns/<slug>/claim/<token>`), and client-side 1200×1600 300-DPI table-tent PNG rendering (`rebateTableTent.ts`).",
      "Added `buildRepeatDemoHref` across shared/authenticated recaps and Client Home outreach cards, 4 new `⌘K` Jump actions, `t=0` preloading for all 19 `PublicFieldApp` routes (`publicFieldPreload.ts`), 11 split Relay `PilotQueries*Query.ts` modules eliminating the monolithic `PilotQueries` chunk, and `LazyAiMarkdown.tsx`.",
    ],
  },
  {
    id: "2026-12-09s16o",
    date: "December 9, 2026",
    title: "Editorial 1200×630 Open Graph Preview Cards & Authentic Vector Favicon / Apple Touch Icon",
    staffOnly: true,
    items: [
      "Generated and composited 1200×630 Open Graph and Twitter large-image social preview cards (`public/og-spark.jpg` and `public/og-showcase.jpg`) and wired full `og:*` and `twitter:*` metadata across `index.html` (preserving the pinned inline-script CSP SHA-256) and `public/showcase/index.html`.",
      "Extracted the authentic calligraphic Spark `S` glyph into pure-vector `public/favicon.svg` and 180×180 opaque `public/apple-touch-icon.png`, fixing the missing `/favicon.svg` reference on `/showcase/` and commented-out icon tag in `index.html`.",
    ],
  },
  {
    id: "2026-12-09s15o",
    date: "December 9, 2026",
    title: "Illustration Pack Wave 2 (<20 kB Transparent WebPs) & Complete /sandbox Meadowlark Studio Pack",
    staffOnly: true,
    items: [
      "Generated and chroma-cut 5 Wave 2 transparent 4:3 WebP spot illustrations (<20 kB each under `public/illustrations/`): `empty-inventory.webp`, `empty-billing.webp`, `empty-talent.webp`, `empty-reports-pos.webp`, and `empty-brand-setup.webp`, wired across `ClientSampleStockPage`, `SparkInventory`, `SparkBilling`, `SparkTalent`, `TalentPoolsSection`, `RetailerPosPage`, `SkuScorecardPage`, `ClientRebatesPage`, `BuyerReportPage`, `BrandOnboardingWizard`, and `BrandOnboardingProgressCard`.",
      "Pre-generated the complete Meadowlark Botanicals Visual Studio pack under `public/sandbox-media/` (3 transparent 640×640 RGBA SKU PNG cutouts + casual raw phone before photo, 4:3 Ideal Tasting Table Setup, 16:9 Buyer Pitch Cover, and 16:9 chilled Cold-Box Concept), exposed `studioPack` on `GET /api/public/sandbox-brand` (`pilot/sandbox.py`), wired the new interactive `Visual Studio` tab with Before/After slider and 1-click `.zip` pack export into `SandboxBrandPage.tsx`, and embedded the 16:9 Pitch Cover into `/sandbox` Buyer QBR `.pptx` Slide 1 exports.",
    ],
  },
  {
    id: "2026-12-09s14o",
    date: "December 9, 2026",
    title: "Shelf Concept Studio API, .pptx Slide 1 Cover Embedding, Visual Pack .zip, Offline Check-In Photo Cache & Shell Bundle Trim",
    staffOnly: true,
    items: [
      "Added zero-migration Visual Studio Tool #4 (`POST /api/brand-kit/studio/shelf-concept` + `shelfConceptImageUrl`/`shelfConceptNote`/`shelfConceptFormat` on `/api/brand-kit/studio/status`, stored in `TenantCommentInsight(kind='studio_shelf_concept')`) and wired a lazy `jszip` Brand Visual Pack exporter (`brandVisualPackZip.ts`) across `BrandKitStudioPanel` and `BrandKitPage`.",
      "Embedded `brand.pitchCoverImageUrl` into OOXML Slide 1 (`buyerDeckPptx.ts` `CoverHeroBanner`) and Deck-mode Slide 1 + mini-slide filmstrip previews (`PublicPitch.tsx`), and added offline media pre-caching (`spark-checkin-media-v1` + `SPARK_CHECKIN_PRECACHE_MEDIA`) in `public/checkin/sw.js` and `StorePrepKitCard.tsx` so BA Ideal Table Setup photos zoom offline in dead-zone basements.",
      "Trimmed the persistent `Layout` shell and `whatsNew` changelog chunks by lazy-loading `TenantPicker` in `SparkSidebar.tsx`, splitting `NotificationBellPopover.tsx` out of `NotificationBell.tsx`, and splitting recent vs. archived changelog chunks (`whatsNewClientRecent.ts` / `whatsNewRecent.ts`) with on-demand history expansion in `TopbarInfoModal.tsx`.",
    ],
  },
  {
    id: "2026-12-09s13o",
    date: "December 9, 2026",
    title: "Check-In Ideal Setup Blueprint, Admin 24h/7d/30d AI Spend, Cloud Run Mirror + xdist CI & Workflow Cleanup",
    staffOnly: true,
    items: [
      "Piped `idealSetupImageUrl` and `idealSetupNote` through `recaps/store_prep_kit.py` into mobile BA Check-In (`StorePrepKitCard.tsx`) with a tap-to-zoom full-screen blueprint modal (automatically skipped on minimal clock-in links).",
      "Added zero-migration SKU packshot undo/revert (`POST /api/brand-kit/studio/sku-packshot/revert`), 16:9 Buyer Pitch Cover generation (`POST /api/brand-kit/studio/pitch-cover` stored in `TenantCommentInsight` and rendered on `PublicPitch.tsx`), and the Ignite-admin-only `GET /api/admin/ai-telemetry?hours=24|168|720` endpoint backing the new Settings AI Spend card (`AdminAiSpendCard.tsx`) and 24h/7d/30d selector on `/system-health`.",
      "Eliminated Docker Hub rate-limit deploy flakes by switching `Dockerfile` to `mirror.gcr.io/library/python:3.13-slim` + pinned `ghcr.io/astral-sh/uv:0.12.5` with a single-retry guard in `deploy-cloud-run.yml`, enabled `pytest-xdist` (`-n 2 --dist loadscope`) + `tenants_role` PK sequence sync in `conftest.py`, and archived 137 legacy `.disabled` and one-off workflows out of `.github/workflows/` into `docs/retired_workflows/`.",
    ],
  },
  {
    id: "2026-12-09s12o",
    date: "December 9, 2026",
    title: "Upgraded Brand Kit Visual Studio to OpenAI GPT-Image-2.6 Sunburst",
    staffOnly: true,
    items: [
      "Upgraded `OPENAI_IMAGE_MODEL` in `spark-api` (`tenants/brand_kit_studio.py`, `config/settings.py`, `utils/ai_telemetry.py`) to OpenAI's flagship `gpt-image-2.6-sunburst` with an automatic fallback cascade (`gpt-image-2.6-flare` → `gpt-image-1.5` → `gpt-image-1`) and token-metered spend telemetry (`$8 / 1M` input, `$30 / 1M` output) for sharper packaging typography and multi-SKU fidelity.",
    ],
  },
  {
    id: "2026-12-09s11o",
    date: "December 9, 2026",
    title: "Brand Kit Visual Studio Powered Directly by Spark's OpenAI Account (gpt-image-1.5)",
    staffOnly: true,
    items: [
      "Switched `/api/brand-kit/studio/*` (`tenants/brand_kit_studio.py`) to OpenAI's native Images REST API (`gpt-image-1.5` with automatic `gpt-image-1` fallback, native `background=\"transparent\"` PNG cutouts, and multi-image `image[]` SKU referencing on `/v1/images/edits`) so 1-click SKU Studio Packshots and Ideal Tasting Table Setup cards run live immediately on Spark's existing `OPENAI_API_KEY` and shared daily AI spend cap with zero extra provider setup.",
    ],
  },
  {
    id: "2026-12-09s10o",
    date: "December 9, 2026",
    title: "Public /sandbox Demo Route, Live Nano Banana Brand Kit Studio APIs & Playwright Workbench E2E Suite",
    staffOnly: true,
    items: [
      "Opened `GET /api/public/sandbox-brand` (zero DB queries, IP rate-limited, 5-minute public CDN caching) and `/sandbox` (`isPublic: true`) with Explore Live Demo CTAs on `/showcase/`, leaving `src/auth/*` untouched.",
      "Shipped zero-migration Gemini Nano Banana (`gemini-nano-banana-2.1` via Interactions API `/v1/interactions`, gated behind `GEMINI_API_KEY`, tenant JWT auth, hourly per-tenant rate limits, and Spark's shared daily AI spend cap) endpoints at `/api/brand-kit/studio/*` for 1-click transparent 640×640 SKU packshots (`Product.image`) and multimodal 4:3 Ideal Tasting Table Setup cards (`Tenant.checkin_resources` → `/brand-kit`, `/checkin/:code`, and `/training/:code`).",
      "Added `e2e/ops-workbenches-and-showcase.spec.ts` locking in Playwright WCAG AA contrast, mobile fit, and interactive checks across `/calendar` (By BA + Coverage rail), `/talent` (Table/Cards + compliance pills + Bulk Actions), `/inbox` (split-pane triage + mobile slide-over), `/brand-kit?tab=studio`, `/showcase/` → `/sandbox` (all 8 `/sandbox-media/*.jpg` photos), and transparent `/illustrations/*.webp` assets in Light & Dark mode.",
    ],
  },
  {
    id: "2026-12-09s9o",
    date: "December 9, 2026",
    title: "Zero Open Dependabot Security Alerts Across Both Spark Repositories",
    staffOnly: true,
    items: [
      "Upgraded the final 9 vulnerable transitive Python dependencies in `spark-api` `uv.lock` (`anyio 4.14.2/4.16.0`, `sqlparse 0.6.1`, `protobuf 6.33.6`, `httplib2 0.32.1`, `requests 2.34.2`, `h2 4.4.1`, `idna 3.21`, `pygments 2.21.0`, `pytest 9.2.0`) and synced `uv.lock` onto `main`, bringing both `spark-api` (down from 204) and `spark-front-client` to 0 open Dependabot alerts.",
    ],
  },
  {
    id: "2026-12-09s8o",
    date: "December 9, 2026",
    title: "Photorealistic Meadowlark Botanicals Retail Field-Proof Suite for /sandbox",
    staffOnly: true,
    items: [
      "Replaced the placeholder inline SVGs in `/sandbox` (`pilot/sandbox.py`) with 8 consistent, Nano Banana-generated `Meadowlark Botanicals` retail audit photographs served from `/sandbox-media/*.jpg` — including two camera-locked Before/After restock shelf pairs (`3 → 6 facings` at Greenway Barton Creek and `2 + OOS gap → 4 facings` at Sunbelt #218 Oakridge), an OOS gap + missing tag audit, a missing shelf-tag co-op audit, an endcap display, and a live tasting table + cooler shot.",
      "Added same-origin `/sandbox-media/**` CDN caching across `admin` and `client` Firebase Hosting targets so PhotoLightbox, Before/After sliders, and 16:9 Buyer QBR `.pptx` exports embed the real JPEG retail proof seamlessly.",
    ],
  },
  {
    id: "2026-12-09s6o",
    date: "December 9, 2026",
    title: "Calendar By-BA Staffing Grid & Coverage Rail, Selectable Talent Table & Bulk Nudges, Strawberry Cleanup & Route Splits",
    staffOnly: true,
    items: [
      "Added an admin-only By BA weekly staffing grid on /calendar (backed by `calendarStaffingWeek`) with a pinned Open shifts lane, weekly hours, estimated labor totals, compliance readiness badges, and daily labor rollups, paired with a collapsible right-hand Coverage rail showing live shifts, open rescue/cover requests with 1-click Assign BA, and upcoming US retail holidays.",
      "Upgraded /talent with a Table / Cards view toggle, segment tabs (All, Ready to Book, Missing Compliance, Brand Certified, In College), batched live compliance readiness columns (`ambassadorsReadiness`) and inferred US timezones, plus a floating bulk bar for Add to Talent Pool, Send Readiness Nudge (`sendBulkReadinessNudge`), and CSV export.",
      "Eliminated Strawberry 0.345 deprecation warnings across guardrail extensions and `cssVariables` scalar mapping, synced upgraded `pyproject.toml` and `uv.lock` onto `spark-api` `main` to clear Dependabot alerts, and lazy-split `SparkAccountMap` (111 kB → 70 kB), `SparkClientDashboard` (108 kB → 67 kB), and `MasterTracker` (108 kB → 67 kB).",
    ],
  },
  {
    id: "2026-12-09s5o",
    date: "December 9, 2026",
    title: "Pre-Shift BA Readiness Nudges, Suppressed-Email Admin Panel, Composite DB Indexes, Dependabot Sweep & Mobile Check-In Split",
    staffOnly: true,
    items: [
      "Extended `send_document_expiry_reminders` with a batched 72-hour pre-shift BA readiness pass (`documents/readiness.py`) that catches booked ambassadors missing an ICA, Wingspan/W-9 setup, or required brand/state certs, and added compact readiness pills (`Missing ICA`, `No Wingspan`, `Cert needed`) on `SparkLiveBoard` and `SmartBaMatchList`.",
      "Added admin-only `suppressedEmails`, `unsuppressEmail`, and `emailDeliveryConfigHealth` GraphQL APIs paired with a new Email Delivery & Suppressed Addresses card (webhook/secret status pills + 1-click Unsuppress) on `/system-health`.",
      "Added additive composite PostgreSQL indexes on `Recap`, `CustomRecap`, and `AmbassadorEvent`, upgraded 18 vulnerable Python dependencies (`Django 5.2.20`, `Pillow 13`, `PyJWT 2.15`, `WeasyPrint 70`, `cryptography 51`, `strawberry-graphql 0.345`, `pypdf 7.3`, `urllib3 2.8`, `brotli`, `certifi`, `oauthlib`), and lazy-split `SparkCheckin` (137 kB → 89 kB) and `SparkRecapsList` (118 kB → 83 kB) while keeping offline check-in pre-warming intact.",
    ],
  },
  {
    id: "2026-12-08s4o",
    date: "December 8, 2026",
    title: "Lazy Route Splitting, Recap DataLoader Batching, Resend Bounce Auto-Suppression & Playwright CI",
    staffOnly: true,
    items: [
      "Lazy-split `SparkReports` (292 kB → 72 kB), `PlanDetail` (140 kB → 78 kB), and `RecapCustomView` (125 kB → 92 kB) — deferring `d3-geo`/`us-atlas`, Google Maps, `qrcode.react`, `DayPicker`, and heavy drawers — and trimmed oversized non-home chunks from idle login prefetch (`AppRoutes.tsx`).",
      "Added request-scoped Strawberry DataLoader batching for `_retailer_proposal_for_admin` and `_metric_edits_for_admin` plus `_prefetched_objects_cache` reuse on `CustomRecap.custom_field` in `recaps/types.py` (zero DB migrations), and added Svix-verified `POST /api/webhooks/resend` bounce/complaint auto-suppression wired into `utils/mailer.py`.",
      "Wired all 5 Playwright E2E specs into frontend `.github/workflows/ci.yml`, added 41 unit tests across `billing`, `insights`, `pnl`, and `upcoming`, and tightened backend Ruff CI checks to enforce `E7,E9,F402,F403,F541,F601,F63,F7,F811,F82,B006,B011,B015,B018` with zero violations.",
    ],
  },
  {
    id: "2026-12-08s3o",
    date: "December 8, 2026",
    title: "Cross-Tenant BA Conflict Guards, Clock-In GPS Geofencing, Bulk Date-Shift Reschedule & Light/Dark Polish",
    staffOnly: true,
    items: [
      "Added cross-tenant BA double-booking and same-day drive-time turnaround conflict checks across Smart BA Matching (`staffing/conflicts.py`), `inviteAmbassadorToShift` (with explicit double-book override confirmation), and self-serve Job Board bookings, plus 1-click `.ics` downloads on confirmed Job Board shifts.",
      "Added clock-in GPS geofence verification (`>0.5 mi` confirmation prompt on web check-in and mobile clock-in) with live-computed `Out of range (X.X mi)` badges across Live Board, Timesheets, Payroll, and Recap Quick Peek.",
      "Added multi-event `Shift dates` bulk rescheduling (`bulkRescheduleEvents` — shift by ±N days or move to a target date with one consolidated notice) on Master Tracker, weekly/biweekly recurring series creation (`createRecurringRequestSeries`), wider Walk-ups / Clock Links layout, modernized `DataTableRelay` styling across Users/Events/Goals/Catalogs, and full Light/Dark contrast fixes across `FormDatePicker`, `TodayAttentionStrip`, `ImportConnecteamPdfModal`, `ProgramInsightsPanels`, `PlanDetail`, and `BAProfileModal`.",
    ],
  },
  {
    id: "2026-12-08opo",
    date: "December 8, 2026",
    title: "Security & Cost Hardening, Full Payroll/Margin Close-Out, Multi-Brand Job Boards & Cold-Boot Speed",
    staffOnly: true,
    items: [
      "Closed 4 cross-tenant/role leaks (`record_public_buyer_inquiry` role filter, `multiBrandPortfolio` BA/agency block + bulk N+1 fix, BA scoping on `Distributor`/`Retailer`/`RequestType`/`ProductType`/`Product` queries + public email redaction, and `eventDashboard` `Goal` IDOR + per-user `goalsProgress` cache isolation), wired `POS_INBOUND_EMAIL_SECRET` fail-closed auth, hardened `public_provider_submission_view` & webhook HTML escaping/atomic counters, and fixed hardcoded `year = 2026` dashboard quarters.",
      "Enforced `is_daily_spend_cap_exceeded()` centrally in `utils/ai_text.py`, added tight rate limits + 10-minute PDF caching on public receipt/PDF endpoints, switched 7 batch OpenAI callers to `service_tier='flex'`, fixed `recap_quality.py` transient-error cache poisoning & race, set Cloud Run `--timeout=900`, registered `send-overdue-invoice-reminders`, `generate-faq-proposals`, `check-pilot-lifecycle`, `refresh-product-knowledge` (`action=refresh_all`), and `sales-assist` renewals in Cloud Scheduler + `check_cron_health`, added Postgres `pg_try_advisory_lock` on long AI/billing crons, and backed `pilot/lifecycle.py` dedupe in `WorkspaceAuditLog`.",
      "Fixed 24h Shift Confirmations (SMS/email 1-tap `/api/public/confirm-shift/<token>`), `evaluate_noshow_cascades` `confirmation_requested_at` guard, and `PublicRescueClaimView` (`AmbassadorJob` rate, `EventConfirmation`, and no-show unapproval); wired all 15 `PayrollTimesheet` close-out fields + Wingspan CSV/auto-reconciliation into `/timesheet`, live Gross Margin into `/pnl` & `/campaign-cost`, agency-wide Unbilled Revenue Rollup into `/billing`, cross-brand Ops Clean Queue on `/approvals`, `mergeRetailers`, `RecapReceiptsPanel` in Quick Peek, multi-brand + retail `/jobs/:token` (pay rates, backup waitlist, `?ref=` referrals), and `Mark Ready & Notify Client` on recap decks.",
      "Scoped `report_cache` & `sidebar_counts_cache` by mutated `tenant_id`, fixed dead `tenants/dashboard/signals.py` keys, converted `brand_chat_stream` and cached `thumb_views` to async ASGI + cache-backed media rate limits, stopped mid-request JWT DB disconnects, batched `hours_check` & `submit_checkin_recap`, cut ~500+ KB from frontend cold boot/detail bundles (removing `framer-motion`/`react-color`, splitting `whatsNewClient.ts` out of staff notes, parallelizing serial Relay waterfalls), added native iOS HEIC decode before the 1.46 MB WASM fallback, pre-warmed offline check-in chunks, revoked `RecapForm` blob URLs, and fixed root `<ErrorBoundary>` + Tailwind dark-mode sync.",
    ],
  },
  {
    id: "2026-12-08uxo",
    date: "December 8, 2026",
    title: "Ops AI Copilot Rescue, POS Auto-De-Inflation, Billing/Payroll Engine & Mobbin UX Polish",
    staffOnly: true,
    items: [
      "Fixed all 4 Admin Ops AI tools (`admin_ops_tools.py` `deleted_at` FieldErrors), `brand_chat/service.py` tenant/source/recap link bugs, `get_rebates_summary` (`amount`/`ocr_amount`), daily ops digest `CustomRecap` blindspot, weekly digest cancelled-event exclusions, cache invalidation (`AuditLogEntry` + high-churn ignores + 5s stamp memo), saved-view filter forwarding, Cloud Scheduler sync parity, and DB-mirrored AI spend caps.",
      "Added `.xlsx` POS email ingestion (`openpyxl`) with automatic high-confidence AI alias resolution, automatic OCR `CrewPurchaseAdjustment` staging from brand receipt line items, 1-click `generateDraftInvoiceFromEvents` + PDF invoice emails + overdue AR reminders, two-way staffing/brand-kit handoff alerts, 6 new webhook events with Slack/Teams CTA buttons, GPS `far_override` `hours_check` rules, web check-in referral completion, expanded payroll close-out, `AmbassadorRating` + photo quality scoring in Smart BA Matching, and `BaProductQuestion` FAQ + pilot lifecycle crons.",
      "Eliminated the 60s `SparkLiveBoard` Suspense flash, cleared mobile floating bulk bars above `SparkMobileDock`, gated `SparkInventory` deletes behind `SparkConfirm`, fixed `SparkApprovals` filter dead-ends and `ClientFieldProofStrip` `recapShareOrigin()`, lifted Clock In above the fold on `SparkCheckin`, unified `/today` and `/live-board` triage controls, and added `VisionTelemetry` (`RecapPhotoTag` setting/crowd/SKU verification) plus `get_voice_intelligence` and `get_activation_plan_pacing` MCP tools.",
    ],
  },
  {
    id: "2026-12-08wdo",
    date: "December 8, 2026",
    title: "Weekly Brand Intelligence Detector Payload Hardening",
    staffOnly: true,
    items: [
      "Fixed `KeyError: 'bucket'` in `brand_insights.weekly_detectors.detect_store_fatigue_rebook` by indexing `build_repeat_visit_curve.by_visit_ordinal` rows on their canonical `key` field (with `bucket` fallback) and cleaning trailing punctuation on `recommended_cadence`.",
      "Hardened `detect_msrp_price_drift` to parse string `median_price` / `latest_price` values and `store_name` labels from `build_shelf_voice_hub`, and updated `detect_sku_retailer_mismatch` to read `SkuRetailerPerformance.retailer_name` so weekly cron runs resolve real store and banner names cleanly.",
    ],
  },
  {
    id: "2026-12-08clo",
    date: "December 8, 2026",
    title: "Closed-Loop Buyer Inquiry Audit Logs, 72h OOS Pre-Shift Guardrail, NTB Economics & Digest Durable Media",
    staffOnly: true,
    items: [
      "Persisted public `/pitch/:token` and `/program/:token` buyer inquiries in `WorkspaceAuditLog(category='buyer_inquiry')` with instant `PushNotification(kind='buyer_inquiry')` fanout, `buyerInquiries(tenantId)` + `inquiryCount` GraphQL fields, canonical `pitchPublicUrl` links on `SharedDeckEngagementStrip`, and `openSheet=1` wave auto-open on `SparkAccountMap`.",
      "Added `merchandisingLift` (cooler/endcap multiplier, promo-tag lift, price tiers, and repeat-visit before/after shelf pairs) to `/pitch/:token` and OOXML `.pptx` exports (`buyerDeckPptx.ts`), smart heatmap shift + quadrant SKU presets and restock guardrails in `WaveScheduleSheet`, and `upcomingLowStockShifts` / `ClientLiveSummary.lowStockAlerts` 72-hour pre-shift OOS checks.",
      "Upgraded Monday `ExecutiveSummaryMailer` with `units_sold`, `conversion_pct`, durable private-media photo thumbnails (`media_url(..., durable=True)`), reorder/stockout leads, and `client.igniteproductions.co` client deep links; added NTB CAC fields across `demoBudgetPacingAndLeaderboard` & `TrialToSaleFunnel`, `shelfBeforeAfter` + `fieldSignals` on `storeProfile` & `/store-dossier/:token`, and `oneVisitWinners` + `sweetSpotCallout` on `tenantRepeatVisitCurve`.",
    ],
  },
  {
    id: "2026-12-08upo",
    date: "December 8, 2026",
    title: "Unbranded Clock + Photos-Only Standing Check-In Mode (`photosOnly`)",
    staffOnly: true,
    items: [
      "Added `is_unbranded_photos_only_checkin` and `strip_for_photos_only` in `ambassadors/checkin_web.py` (plus preview, SMS, and shift-history scrubbing) so unbranded standing check-in links strip all brand names, colors, logos, and recap questions from public responses.",
      "Updated `setup_kalshi_checkin` to configure a 0-field `Shift Photos` template and neutral `Photos` bucket on `KA-FE8ZXR` while safely archiving any legacy recap template with historical submissions onto a non-default event type.",
      "Streamlined `SparkCheckin`, `TimesheetIdentify`, `RecapForm`, `checkinSteps`, and `ShiftReceiptCard` for `photosOnly` links so field staff see only neutral Spark chrome, clock in/out controls, and photo upload.",
    ],
  },
  {
    id: "2026-12-08mbo",
    date: "December 8, 2026",
    title: "Top-Bar Clean Recap Fast-Triage Pills, Shelf Telemetry Lift Builders & Throttled Deck Open Alerts",
    staffOnly: true,
    items: [
      "Surfaced 1-click `Clean to approve (N)` and `Needs Eyes (N)` triage filter pills directly beside `Approve Clean (N)` in the Recaps top bar so ops can review or batch-approve zero-flag recaps without opening `+ More`.",
      "Added `shelfPlacementLift`, `priceElasticity`, `posHaloCurve`, and Monday-aligned `weeklyUnits` builders on `tenantProgramDashboardInsights`, plus `chain` and non-paperwork shelf `photoUrl` enrichment on `accountMapStoreSignals`.",
      "Wired 4-hour throttled brand-only `PushNotification` (`buyer_deck_opened`) alerts in `record_pitch_deck_view` whenever a shared Buyer Proof Pack is opened.",
    ],
  },
  {
    id: "2026-12-08pdo",
    date: "December 8, 2026",
    title: "Logged-In Multi-Receipt Gate Parity, Check-In Sticky Section Bar & Pinned Recap Presets",
    staffOnly: true,
    items: [
      "Extended server-side multi-receipt enforcement parity (`_assert_ba_recap_no_multiple_receipts`) to logged-in `createCustomRecap` / `updateCustomRecap` and forwarded `blobName` on `readReceiptPhoto`.",
      "Upgraded mobile check-in (`RecapForm` & `RecapPhotoStep`) with a compact sticky section jump bar (`Details · Samples · Photos` + live `N left ↓` / `Ready ✓` pill) and a prominent 1-tap `Retake 1 receipt` button on blocked receipt tiles.",
      "Surfaced pinned filter view chips and `+ Pin view` directly beside the Recaps filter bar (fixing tenant-switch refresh and adding a 1-click `Needs review · 14d` starter preset for staff).",
    ],
  },
  {
    id: "2026-12-08mr",
    date: "December 8, 2026",
    title: "Tightened One-Receipt-Per-Photo Enforcement (Server Gate, Draft Persistence & OCR Fallback)",
    staffOnly: true,
    items: [
      "Hardened walk-up check-in so multi-receipt photos can no longer slip past the one-receipt-per-photo gate via fast submits, page reloads, or OCR fallbacks.",
      "Raised the client submit OCR wait to 9s (matching the 8s backend deadline), persisted `multipleReceiptsCount` flags in localStorage + server `WalkupRecapDraft` so iOS tab discards and refreshes keep the red blocker badge, and forwarded `blobName` on `/receipt-read`.",
      "Added a corroborated GCP Cloud Vision dual-receipt heuristic fallback (`estimate_ocr_receipt_count`), a 24-hour server verdict cache keyed by both `blobName` and `sha256`, and a server-side `RecapMultipleReceipts` 400 gate on `POST /api/public/checkin/<code>/recap` with fast low-detail checks for uncached receipt blobs.",
    ],
  },
];

export const RECENT_WHATS_NEW_ORDER: readonly string[] = [
  "2026-12-10s34o",
  "2026-12-10s34",
  "2026-12-10s33o",
  "2026-12-10s33",
  "2026-12-10s32o",
  "2026-12-10s32",
  "2026-12-10s31o",
  "2026-12-10s31",
  "2026-12-10s30o",
  "2026-12-10s30",
  "2026-12-10s29o",
  "2026-12-10s29",
  "2026-12-10s28o",
  "2026-12-10s27o",
  "2026-12-10s27",
  "2026-12-10s26o",
  "2026-12-10s26",
  "2026-12-10s25o",
  "2026-12-10s25",
  "2026-12-10s24o",
  "2026-12-10s24",
  "2026-12-10s23o",
  "2026-12-10s23",
  "2026-12-10s22o",
  "2026-12-10s22",
  "2026-12-10s21o",
  "2026-12-10s21",
  "2026-12-10s20o",
  "2026-12-10s20",
  "2026-12-10s19o",
  "2026-12-10s19",
  "2026-12-10s18o",
  "2026-12-10s18",
  "2026-12-09s17o",
  "2026-12-09s17",
  "2026-12-09s16o",
  "2026-12-09s16",
  "2026-12-09s15o",
  "2026-12-09s15",
  "2026-12-09s14o",
  "2026-12-09s14",
  "2026-12-09s13o",
  "2026-12-09s13",
  "2026-12-09s12o",
  "2026-12-09s11o",
  "2026-12-09s10o",
  "2026-12-09s10",
  "2026-12-09s9o",
  "2026-12-09s8o",
  "2026-12-09s7",
  "2026-12-09s6o",
  "2026-12-09s6",
  "2026-12-09s5o",
  "2026-12-09s5",
  "2026-12-08s4o",
  "2026-12-08s4",
  "2026-12-08s3o",
  "2026-12-08s2",
  "2026-12-08fm",
  "2026-12-08opo",
  "2026-12-08op",
  "2026-12-08uxo",
  "2026-12-08ux",
  "2026-12-08wdo",
  "2026-12-08clo",
  "2026-12-08cl",
  "2026-12-08upo",
  "2026-12-08mbo",
  "2026-12-08mb",
  "2026-12-08pdo",
  "2026-12-08pd",
  "2026-12-08mr",
];

const RECENT_BY_ID = new Map<string, WhatsNewEntry>(
  [...RECENT_STAFF_WHATS_NEW, ...RECENT_CLIENT_WHATS_NEW].map((entry) => [
    entry.id,
    entry,
  ]),
);

export const RECENT_WHATS_NEW: WhatsNewEntry[] = RECENT_WHATS_NEW_ORDER.map(
  (id) => RECENT_BY_ID.get(id),
).filter((entry): entry is WhatsNewEntry => entry !== undefined);

export function recentWhatsNewFor(isClient: boolean): WhatsNewEntry[] {
  return isClient ? RECENT_CLIENT_WHATS_NEW : RECENT_WHATS_NEW;
}
