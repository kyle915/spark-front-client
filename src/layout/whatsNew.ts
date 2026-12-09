/**
 * "What's new" — short, plain release notes shown from the account menu.
 * Newest first. Bump the first entry's `id` when adding one; the unread dot
 * clears once a person opens the list.
 */
export type WhatsNewEntry = {
  id: string;
  date: string;
  title: string;
  items: string[];
  /** Ignite staff only: hidden in client view (brand users read this panel too). */
  staffOnly?: boolean;
};

export const WHATS_NEW: WhatsNewEntry[] = [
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
    id: "2026-12-08ux",
    date: "December 8, 2026",
    title: "Faster Store Profiles & Account Map, Upgraded Store Dossiers, Cleaner Reports & Billing, and Vision & POS Intelligence",
    items: [
      "Streamlined Store Profiles and Account Map so store KPIs and the interactive map open right at the top, with a single More actions menu on Store Profiles, a Search this area filter on Account Map, per-card Pin for Deck buttons in Photo Gallery, and cleaner 2×2 proof cards on Client Home.",
      "Upgraded Public Store Dossiers onto the same editorial paper layout as Buyer Proof Packs — complete with your brand logo, SKU performance breakdown, full photo lightbox, CSV export, and buyer inquiry follow-up — plus mobile swipe gestures, fullscreen Present mode, and expanded Executive Readout visuals on Buyer Proof Packs.",
      "Aligned Program Reports, Buyer Reports, and Budget Pacing to full width with a slimmer sticky filter bar, moved Buyer Digest scheduling into a slide-over drawer, redesigned Billing & Invoices with Open/Overdue/Paid summary cards and search, promoted Sample Stock, Billing, and Brand Kit into your main sidebar, and added Photo Vision Insights (setting lift, crowd size, and SKU visual verification) plus automatic Excel (.xlsx) POS email imports.",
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
    id: "2026-12-08cl",
    date: "December 8, 2026",
    title: "Buyer Inquiries & 1-Click Expansion Waves, Merchandising Lift Decks, Smart Wave Presets, NTB Economics & 72h Stock Alerts",
    items: [
      "Track inbound retail buyer inquiries from shared Buyer Proof Packs and Live Program Links right on Client Home and inside the Buyer Proof Pack drawer — complete with instant inbox alerts and a 1-click Plan Expansion Wave button pre-scoped to that retailer, plus a new Merchandising & Promo Lift slide in both live web decks and downloaded PowerPoint (.pptx) files.",
      "Book smarter demo waves with a 1-click Apply Best Converting Window & Top SKUs preset powered by your brand's highest-converting day/time slots and winning SKUs, paired with a Restock First wave check and a proactive 72-hour pre-shift low-stock alert (with 1-click copyable distributor restock notes) before upcoming demos.",
      "Measure New-to-Brand customer acquisition (% New-to-Brand Shoppers, Cost / New-to-Brand Trier, and top new-customer recruiting retailers and SKUs) across Budget Pacing and Program Reports, inspect interactive Before / After shelf comparison sliders and captured field intelligence on every Store Profile and Store Dossier, rebook high-converting 1-Visit Winners in one click from the Repeat-Visit Curve, and get Units Sold, Conversion %, approved field photos, and reorder leads in the Monday Weekly Executive Summary email.",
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
    id: "2026-12-08mb",
    date: "December 8, 2026",
    title: "Above-the-Fold Home Proof Grid, Dual-Metric Reports, Reorder Leads & Shelf / POS Lift Charts",
    items: [
      "Upgraded Client Home so your headline KPIs and weekly written summary sit together on the left beside an above-the-fold 2×2 recent field photo grid on the right, plus a new Reorder & Promo Leads card with 1-click copyable buyer and distributor follow-up notes.",
      "Streamlined Program Reports with a fused KPI and dual-metric weekly trend chart (overlay Units sold, Conversion %, Activations, or Avg / demo on a second axis), side-by-side tabbed breakdowns (Stores · Retailers · States and SKUs · Trial-to-Sale Funnel), and a unified two-row report header.",
      "Added Shelf Placement & Promo-Tag Conversion Lift (including adjacent shelf neighbors), Price-Point Elasticity tiers, Pre / During / Post-Demo POS Halo Lift curves, and live Buyer Proof Pack open tracking with inbox alerts.",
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
    id: "2026-12-08pd",
    date: "December 8, 2026",
    title: "Richer Program Report Visualizations, Focus Lenses, Cross-Filtering & 1-Click Slide Cards",
    items: [
      "Added four new Program Report visualizations: Retailer Price Dispersion & MSRP strip, Trial-to-Sale Funnel & SKU Performance Quadrant, Store Action Matrix (Scale / Rebook vs. Restock First vs. Fix Placement) with 1-click Buyer Proof Pack launch, and Repeat-Visit Before/After Shelf Facings trend with an interactive photo comparison slider.",
      "Added shareable URL filters, Focus Lenses (All, Overview, Stores & Velocity, Shopper & Shelf, Photos & Proof), live scroll-spy section highlighting, and in-place chain cross-filtering across Program Reports.",
      "Added 1-click Slide Card PNG downloads across Program KPIs, Day × Time Heatmaps, MSRP Price Strips, and SKU Quadrants, dashed average benchmark & peak callouts on velocity charts, faster Command Palette (⌘K) shortcuts, and a tighter above-the-fold Client Home summary.",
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
  {
    id: "2026-12-07wao",
    date: "December 7, 2026",
    title: "Removed Weekly Summary 60-Second Audio Player",
    staffOnly: true,
    items: [
      "Removed the `Listen (60s)` executive TTS player from `WeeklySummaryCard` and deleted the `weeklyBriefAudio` GraphQL mutation from `recaps/weekly_summary.py`.",
    ],
  },
  {
    id: "2026-12-07ph",
    date: "December 7, 2026",
    title: "Photo Gallery & Highlights Layout Fix",
    items: [
      "Fixed Photo Highlights, shelf photo grids, and photo gallery sheets across Program Reports and shareable reports where tall portrait photos stretched neighboring cards and left empty white space beneath captions.",
    ],
  },
  {
    id: "2026-12-07tfo",
    date: "December 7, 2026",
    title: "Track F: Realtime WebRTC Voice Debrief & Pitch Coach, EN/ES Store Prep Audio, Ask Spark Code Interpreter, Website Brand Builder, 512d Semantic Search & Golden Evals",
    staffOnly: true,
    items: [
      "Shipped OpenAI Realtime API WebRTC voice sessions (`POST /api/public/checkin/:code/realtime-token` and `/api/public/training/:code/realtime-token`, `useRealtimeVoice.ts`, CSP `connect-src` updated for `https://api.openai.com`) powering Hands-Free Live Recap Debrief in `VoiceRecapCard` and Live Voice Pitch Coach in `TrainingHub`.",
      "Added OpenAI TTS (`gpt-4o-mini-tts` with `tts-1` fallback, GCS `tts-cache/` caching) for EN/ES 45-second spoken Store Prep Briefs (`POST /api/public/checkin/:code/prep-audio` inside `StorePrepKitCard`, strictly scrubbed of manager/demo-kit references).",
      "Enabled OpenAI Responses `code_interpreter` container execution inside streaming Ask Spark (`iter_responses_chat_with_tools` + `brand_chat/service.py`) with live `Running Python analysis…` SSE status updates and grounded stdout math verification.",
      "Added 1-Click Brand Onboarding Auto-Builder (`draftBrandKitFromWebsite` via Responses `web_search` + SSRF URL validation) in both `ProposeBrandKitSheet` and `SparkNewClient`, rolled out compact 512-dim cached embeddings (`dimensions=512`) across Semantic Photo Library search (`PhotoLibrarySearch`), Semantic BA Talent Match (`SparkTalent`), and Verbatim Quote Clusters (`VoiceIntelligencePanel`), and added the offline/live Golden Eval Suite (`scripts/eval_openai_extractors.py`).",
    ],
  },
  {
    id: "2026-12-07tf",
    date: "December 7, 2026",
    title: "1-Click Website Brand Kit Builder, Smarter Ask Spark Analysis & Semantic Photo/Quote Intelligence",
    items: [
      "Upgraded Ask Spark with live Python calculation support behind the scenes for multi-step lift, pacing, and ROI math grounded directly in your program numbers.",
      "Added 1-click Auto-build from brand website URL in Brand Kit proposals to pre-fill talking points, target MSRP, shopper FAQs, SKUs, and shelf competitors automatically.",
      "Added Semantic AI ranking in the Photo Library and Repeating Shopper Quote Clusters in Voice of the Shopper to surface matching visual moments and recurring feedback themes across stores.",
    ],
  },
  {
    id: "2026-12-07teo",
    date: "December 7, 2026",
    title: "Track E: OpenAI Engine Upgrades — Flex/Batch Tier, 24h Cache, System Health AI Telemetry, Compliance Doc Vision/PDF, Multi-Image QA & Moderation",
    staffOnly: true,
    items: [
      "Added platform-wide rolling 24h AI spend, prompt cache-hit rate, flex-tier share, latency, fallback/error counters, daily spend cap progress, and per-feature/model/brand rollups (`utils/ai_telemetry.py`) surfaced on `/system-health` (`SparkSystemHealth.tsx`).",
      "Enabled 24-hour prompt cache retention (`prompt_cache_retention: '24h'`) with auto-strip retry, explicit `store: false` privacy default across stateless helpers, expanded `service_tier='flex'` across 8 background/cron callers, and added OpenAI Batch API (`/v1/batches`) helpers in `utils/ai_text.py`.",
      "Launched Compliance Document Vision + Native PDF (`input_file`) auto-verification (`documents/ai_verify.py`) across public Training Hub / Check-In credential uploads (instant blur/expired/name-mismatch warnings) and `/people/compliance` (AI verification badges, on-demand `AI Scan`, and pre-filled expiration date override on Verify).",
      "Upgraded Recap QA (`recap_ai.py` + `RecapAiQaCard.tsx`) and multi-page receipts (`read_receipt_images_multi`) with multi-image Responses vision (`generate_multi_vision_json`), added visual shelf placement (`shelfLevel`) and adjacent competitor brands (`adjacentCompetitors`) to Shelf & Voice and Recap Shelf readings, added native PDF vision fallback for scanned Product Knowledge PDFs, and enabled fail-open `omni-moderation-latest` safety screening across photo galleries, check-in uploads, and recap reviews.",
    ],
  },
  {
    id: "2026-12-07te",
    date: "December 7, 2026",
    title: "Richer Shelf Placement & Competitor Insights, Smarter Training PDFs & Automatic Photo Safety",
    items: [
      "Expanded Shelf & Voice store scorecards and shelf photo cards with detected shelf placement (Eye level, Endcap, Cooler, Top/Mid/Bottom shelf) and adjacent competitor brands spotted next to your products.",
      "Upgraded Brand Knowledge document ingestion so image-heavy or scanned PDF sell sheets and flavor guides are read visually and indexed for Ask Spark answers.",
      "Added automatic photo and quote safety screening across photo walls and galleries to keep client-facing recaps clean and presentation-ready.",
    ],
  },
  {
    id: "2026-12-07tdr",
    date: "December 7, 2026",
    title: "Check-In Store Prep Kit Cleanup",
    staffOnly: true,
    items: [
      "Removed the onsite Store Manager 1-tap call block and Assigned Demo Kit 1-tap receipt confirmation (`/api/public/checkin/:code/demo-kit/confirm`) from `StorePrepKitCard` and `store_prep_kit.py`.",
    ],
  },
  {
    id: "2026-12-07tdo",
    date: "December 7, 2026",
    title: "Track D: Field Check-In PWA Upgrades, Bilingual EN/ES Field Flows, External Agency Mobile Parity & Studio Catalog Polish",
    staffOnly: true,
    items: [
      "Upgraded the web Check-In PWA (`SparkCheckin.tsx`) with Screen Wake Lock while live-tallying samples (`useWakeLock.ts` + `LiveShiftCounterCard.tsx`), an Add to Home Screen install banner (`CheckinInstallBanner.tsx`), an interactive Offline Upload Queue inspector/retry drawer (`OfflineQueueDrawer.tsx` wired to `CheckinSyncPill`), and a 1-tap Running Late / Need Backup rescue action (`ShiftStatusActionCard.tsx` → `/api/public/checkin/:code/shift-status` triggering `trigger_noshow_cascade_for_event`).",
      "Added bilingual English / Spanish (`EN | ES`) switching across Check-In, Training Hub, voice recap transcription (`lang`), product Q&A (`lang`), and external agency mobile capture (`fieldLocale.ts` + `FieldLangToggle.tsx`), plus SMS/email fallback in `send_open_shift_alerts` so open-shift alerts reach web/walk-up BAs without mobile push devices.",
      "Brought `/provider-submit/:code` up to mobile field parity with automatic localStorage offline draft recovery, pure-WASM HEIC decode + JPEG compression (`coerceHeicFile` + `prepareImageForUpload`), multi-photo previews, and durable GCS upload persistence in `pilot/views.py`.",
      "Modernized all 6 remaining Catalog pages and tables (`Locations`, `Retailers`, `Distributors`, `EventTypes`, `ProductTypes`, `RequestTypes`) onto Spark Studio v2 (zero `@heroicons/react` or DaisyUI v1 chrome), retired unused `SparkFormBuilder` from sidebar/jobs with a clean redirect, and pruned 14 dead legacy `.tsx` files.",
    ],
  },
  {
    id: "2026-12-07td",
    date: "December 7, 2026",
    title: "Bilingual Field Support, Offline Field Partner Drafts & Refreshed Catalog Pages",
    items: [
      "Added English and Spanish language switching across public field training and mobile recap pages so bilingual teams can prep and report smoothly in the store.",
      "Upgraded external field partner mobile recap links with automatic offline draft saving and automatic photo optimization (including iPhone HEIC photos) so recaps and receipts upload cleanly even on weak store signal.",
      "Unified Locations, Retailers, Distributors, Event Types, Product Types, and Request Types onto the refreshed Spark design.",
    ],
  },
  {
    id: "2026-12-07tco",
    date: "December 7, 2026",
    title: "Track C: Shopper Voice Intelligence, Streaming Admin Ops Ask Spark, Drag-and-Drop Calendar, Bulk Column Mapper, Announcements & Distributor Scoping",
    staffOnly: true,
    items: [
      "Shipped `tenantVoiceIntelligence` (objections, purchase-intent split, competitor mentions, SKU/retailer/market slices, and verbatim quotes) on Shelf & Voice and Reports, wired automated `tenantWeeklyNarration` fallback in `WeeklySummaryCard`, and added 5 weekly `BrandInsight` detectors (`msrp_price_drift`, `market_stock_runway`, `store_fatigue_rebook`, `sku_retailer_mismatch`, `rebate_budget_cap`).",
      "Upgraded Admin Ask Spark (`AskAiButton` & `AskSparkHost`) to live SSE streaming (`/api/brand-chat/stream`) with DB-saved conversation threads, cross-brand Ops mode even with no workspace selected, and 4 Admin Ops tools (unstaffed shifts, SLA breaches >72h, low stock runway, overdue demo kits & expiring BA credentials), plus 4 new client-safe Ask Spark & MCP tools (SKU scorecard, cohort/repeat curves, sample stock runway, consumer rebates).",
      "Added HTML5 drag-and-drop shift rescheduling on Calendar (`rescheduleEvent` + `rescheduleRequest`), a client-side Smart Column Mapper on `/requests/bulk` for arbitrary broker/distributor CSV/Excel files, multi-audience Announcements (`all_bas`, `all_clients`, `all`) surfaced in the topbar notification bell, Buyer Report inline rebook actions & linked request badges, clickable Demo Cost receipt proof links (`evidences` + `linkCostEvidence`), `cohorts` + `inventory` BI CSV/Sheets/Excel datasets (now 8 total), and Distributor-Scoped Read Views (`UserDistributor` assignments on Client Detail + read-only topbar badge).",
    ],
  },
  {
    id: "2026-12-07tc",
    date: "December 7, 2026",
    title: "Shopper Voice Intelligence, Smarter Ask Spark, Drag-and-Drop Schedule, Custom Bulk Uploads & Expanded Data Sync",
    items: [
      "Added Shopper Voice Intelligence on Shelf & Voice and Program Reports with structured shopper objections, purchase-intent breakdowns, competitor mentions, SKU/retailer/market slices, verbatim quotes, and overall sentiment.",
      "Expanded Ask Spark and your AI Connector with live SKU scorecards, repeat-visit cohort curves, sample stock runway, and consumer rebate summaries, plus five new weekly program alerts covering price drift, stock runway, rebook cadence, breakout SKUs, and rebate caps.",
      "Added drag-and-drop rescheduling directly on the Calendar grid, an automatic column mapper on Bulk Upload for custom broker or distributor spreadsheets, in-app workspace announcements in the topbar bell, 1-click rebooking and receipt proof links on Buyer Report and Demo Costs, distributor-scoped read views, and two new tables (Cohorts and Sample Stock) in Google Sheets Sync, Excel Data Packs, and BI CSV feeds (now 8 datasets).",
    ],
  },
  {
    id: "2026-12-07rho",
    date: "December 7, 2026",
    title: "Hotfix: Recaps Page Render Loop & Quick Peek Open Full Recap Navigation",
    staffOnly: true,
    items: [
      "Fixed `Minified React error #185` (maximum update depth exceeded) on Admin `/recaps/list` by memoizing `useActiveTerritoryScope()` in `territoryStore.ts`, stabilizing `visibleRecaps` and `triageBaseRecaps` updates in `SparkRecapsList.tsx`, and stabilizing `useRecapReviewFlags` / `useRecapReviewTriage` empty resets.",
      "Fixed clicking Open full recap inside `RecapQuickPeekSheet` doing nothing across both client and admin views by guarding `/recaps/list` URL query sync effects against off-route writes, computing the destination URL directly from the peeked recap, and rendering Open full recap as a native link that also supports Cmd/Ctrl-click in a new tab.",
    ],
  },
  {
    id: "2026-12-07rh",
    date: "December 7, 2026",
    title: "Recaps Page Loading & Full Recap Link Fix",
    items: [
      "Fixed an issue that prevented the Recaps page from loading smoothly and stopped the Open full recap button inside Recap Quick Peek from opening the full recap page.",
      "Open full recap now opens directly on click and supports Cmd/Ctrl-click to open in a new tab.",
    ],
  },
  {
    id: "2026-12-07tbo",
    date: "December 7, 2026",
    title: "Ops Throughput & Zero-Touch Dispatch: Compliance Queue, AI Recap QA, 1-Tap Rescue, Talent Pools, Slack/Teams Cards, Inventory Runway & Close Sales Assist",
    staffOnly: true,
    items: [
      "Launched the centralized Compliance Review Queue (`/people/compliance` and People → Compliance Queue) with Pending, Expiring ≤30d, and Expired filters, sidebar attention badge, admin credential archive (`deleteAmbassadorDocumentAdmin`), Brand Certification revoke (`revokeBrandCertification`) in Readiness Roster & BA Profile, and multi-channel Email/SMS/Push expiry reminders covering web BAs and Brand Certifications.",
      "Upgraded Recap QA triage with the on-demand AI QA Check card (`recapReviewerSummary` / `summarizeRecap`) in Quick Peek & Recap Review, `D` keyboard send-back with 1-tap BA photo/check-in retake links (`declineCustomRecap`), and a top-level server confidence-gated `Approve Clean (N)` button (`bulkApproveCleanRecaps`).",
      "Shipped 1-tap No-Show Backup Shift Rescue (`/rescue/:token` + atomic `select_for_update` claim endpoint wired directly into cascade SMS/emails and Live Board badges), Named BA Talent Pools (`AmbassadorGroup` CRUD on Search Talent + 1-click invite pool on Job Detail), Internal BA Notes & Post-Shift Reviews, Briefing attachments, and Admin BA Weekly Availability & Blackout Date overrides in `BAProfileModal` (honored by Smart BA Match).",
      "Added native Slack Block Kit and MS Teams Adaptive Card auto-formatting for Outbound Webhooks & Regional Alerts, fixed Case Drop QR delivery auto-decrementing market sample stock, added proactive ≤2-week low-runway & overdue Demo Kit return reminders (daily `inventory-ops-alerts` cron + 1-click Nudge BA + runway/overdue columns on `/inventory`), and surfaced Close CRM Sales Assist links/drafts on Clients & Client Detail plus a cross-tenant Admin Support Queue with email replies on `/help`.",
    ],
  },
  {
    id: "2026-12-07tb",
    date: "December 7, 2026",
    title: "Native Slack & Microsoft Teams Alert Cards, Live Support Ticket History & Automated Stock Tracking",
    items: [
      "Added automatic rich card formatting for Slack and Microsoft Teams webhooks across Outbound Webhooks and Regional Manager Alerts — paste any Slack or Teams webhook URL to receive structured alert cards out of the box.",
      "Added a Your Recent Tickets history section on Help & Support so you can see the live status of requests you have submitted to the Ignite team.",
      "Improved Sample Stock tracking so confirmed case drops automatically deduct from market storage balances and trigger earlier low-runway replenishment alerts.",
    ],
  },
  {
    id: "2026-12-07hfo",
    date: "December 7, 2026",
    title: "Hotfix: Bulk Rebate Mutations, Saved-View Cron Schedule, BI Token Revocation, Agency Isolation & Public Share Hosts",
    staffOnly: true,
    items: [
      "Fixed a 2-arg `_enforce_client_tenant` crash across `bulkApproveCleanReceipts`, `bulkMarkReceiptsPaid`, and `exportReceiptsPayPalMassPayCsv` in `receipts/mutations.py` and required explicit brand or campaign scope so admin bulk actions never span multiple tenants.",
      "Scheduled daily `/internal/cron/send-saved-view-digests` delivery in `.github/workflows/saved-view-digests.yml` and `scripts/sync_cloud_scheduler.py`, expanded `check_cron_health.py` to monitor all active recurring jobs, and fixed tuple/dict unpacking in `pilot/portfolio.py`.",
      "Hardened Data Portability (`recaps/data_portability.py` & `bi_export_views.py`): blocked outside field-agency users (`PROVIDER_ROLES`) from exporting brand-consolidated POS/rebate feeds and full packs, added zero-migration BI feed token revocation (`revokeBiFeedTokens` + `revokePrevious` on rotation via `WorkspaceAuditLog`), and fixed POS state filtering.",
      "Fixed broken frontend links and UI bugs: corrected `ShelfOosRadarCard` `/shelf-voice` route, routed `/store-dossier/:token`, `/photo-album/:token`, and `/program/:token` through lightweight `PublicFieldApp` with `client.igniteproductions.co` share URLs, removed the stray stakeholder pagination button in the Brands grid, made Workspace name/slug read-only on Settings, fixed dead `/select-company` & `/stores/list` links, and updated `/imports` mobile dock highlight.",
    ],
  },
  {
    id: "2026-12-07hf",
    date: "December 7, 2026",
    title: "Revocable BI Feed Links, Faster Shareable Buyer Pages & Navigation Fixes",
    items: [
      "Added instant revocation and atomic rotation for read-only BI CSV feed links on Integrations so you can invalidate previous spreadsheet or dashboard URLs anytime in one click, along with accurate state filtering on POS CSV exports.",
      "Scheduled automatic daily checks for your Saved Report View email digests so weekly and monthly subscriptions deliver reliably on schedule.",
      "Moved shareable Store Dossiers, Curated Photo Albums, and Live Program Summaries onto lightweight public buyer links for faster loading and clean sharing, and fixed the Full Shelf Audit link on Home and Buyer Report plus workspace navigation polish.",
    ],
  },
  {
    id: "2026-12-07cdo",
    date: "December 7, 2026",
    title: "Client Data Portability, Cohort & Repeat Analytics, Store Dossiers, Rebates Dashboard, Sample Stock Runway & PII Hardening",
    staffOnly: true,
    items: [
      "Hardened non-staff PII masking across `inventory/schema.py` (ambassador contact details masked on kit & movement DTOs) and `receipts/types.py` (shopper email/phone/PayPal/IP masked on non-staff `ConsumerReceiptType`), fixed the `/reports/pitch-deck` 404 link on Home, and fixed KPI-to-chart switching for `Units sold` and `Conversion %` on Program Reports.",
      "Added zero-migration GraphQL analytics & portability APIs: `tenantCohortMatrix`, `tenantRepeatVisitCurve`, 7x4 weekday x daypart `heatmap` in `field_efficiency.py` (including legacy recaps), `SAMPLE_NEXT_FOR_CLIENTS` enabled by default with territory scope, OOS exclusion & POS lift boost, 6-tab Google Sheets sync (`saveClientSheetSyncUrl` / `triggerClientSheetSync`), 1-click `.xlsx` Full Brand Data Pack (`exportFullBrandDataPack`), and read-only signed BI CSV feeds (`/api/exports/v1/<dataset>.csv`).",
      "Added client-facing Rebates & Trial dashboard (`/reports/rebates`, anonymized `receiptCampaignAnalytics`), client Sample Stock & Supply Runway (`/sample-stock`, `compute_stock_runway`, `logClientReplenishmentShipment` + brand-admin low-stock email preference), public signed Store Dossiers (`/store-dossier/:token`) and Curated Photo Albums (`/photo-album/:token`), and customizable Buyer Pitch Deck slide configs + 1-click Post-Wave Follow-Up decks.",
    ],
  },
  {
    id: "2026-12-07cd",
    date: "December 7, 2026",
    title: "Cohort & Repeat-Visit Analytics, Live Google Sheets Sync, Rebates Dashboard, Sample Stock Runway & Custom Buyer Decks",
    items: [
      "Added a Retailer Banner & Market Cohort Matrix and Repeat-Visit Lift Curve to Program Reports (comparing Visit #1 through #4+ and optimal rebook cadence), plus a 7x4 Weekday x Daypart Conversion Heatmap and working Units Sold & Conversion % KPI chart switching.",
      "Launched Data Portability & Sync on Integrations: push 6 clean brand-safe tabs directly to your own Google Sheet, download a 1-click Full Brand Data Pack (.xlsx), or generate read-only signed CSV feed links for Google Sheets =IMPORTDATA(), Looker Studio, Power BI, and Tableau.",
      "Added a dedicated Rebates & Verified Trial tab under Reports showing anonymized shopper redemption funnels, verified retail spend, budget burn, top stores and SKUs, and downloadable campaign QR codes — plus a new Sample Stock & Supply Runway view under Workspace to track weeks of supply by market and log inbound replenishment shipments.",
      "Upgraded Store Profiles with brand and chain conversion benchmarks, a visit-chart metric switcher, shelf audit & pricing drift history, live 2-4 week POS halo charts, and 1-click shareable Store Dossier links; upgraded Account Map with banner coverage whitespace bars, health-colored pins, expandable store lists, and CSV export; upgraded Photos with Buyer Deck pinning, shareable curated photo albums, and side-by-side 2-photo comparison; and added slide toggles, reordering, per-slide buyer notes, and 1-click Post-Wave Follow-Up decks to Buyer Proof Packs.",
      "Synced your pinned Territory filter and CSV exports across Shelf & Voice, Retailer POS, Budget Pacing, Demo Costs, Field Sampling, Buyer Report, Photo Wall, Recaps, and Invoices, and completed period-over-period trend charts and Saved Views across all major report tabs.",
    ],
  },
  {
    id: "2026-12-07t2p",
    date: "December 7, 2026",
    title: "Hidden Portfolio Navigation Entry",
    staffOnly: true,
    items: [
      "Removed the Portfolio link from the client and admin sidebar, workspace switcher, and command palette for the time being, redirecting `/portfolio` back to the main dashboard.",
    ],
  },
  {
    id: "2026-12-07t2o",
    date: "December 7, 2026",
    title: "Demo Kit Custody & Sample Inventory, Consumer Rebate Automation, Cloud Tasks Offload & Nav Cleanup",
    staffOnly: true,
    items: [
      "Launched the new Inventory & Kits hub (`/inventory`) with per-market sample stock ledgers, low-stock thresholds, movement audit trails, idempotent auto-decrement when approved recaps report samples used, 24h-throttled low-stock ops alerts, and BA physical demo kit custody tracking with return due dates, email/SMS return notices, and a Smart BA Match `+0.06` 'Holds kit' boost.",
      "Upgraded Consumer Rebates (`/receipts`) with server-side bulk validation of OCR pre-matched receipts, one-click PayPal Mass Pay CSV export, batch Mark Paid with automatic shopper email/SMS lifecycle updates (submitted, approved, rejected with 1-tap re-upload link, and paid), Venmo/PayPal shopper payout selection on `/c/:slug`, and demo-to-rebate ROI attribution on Store Profiles, Campaign Reports, and PDFs.",
      "Completed Cloud Run async reliability offload by migrating the remaining 5 background daemon threads (webhooks, regional alerts, event signals, job notifications, and ambassador onboarding) to durable Cloud Tasks endpoints, expanded Outbound Webhooks to 8 event types with exponential retries (30s → 2m → 10m), auto-pause after 10 failures, endpoint editing, payload inspection, and 1-click delivery replay.",
      "Cleaned up navigation and legacy routes: retired legacy Spark Academy from the primary sidebar, wired live counts into the Job Board stats strip, added Campaign Cost to the Budget & P&L hub, linked Brand Theme and Legal Acceptances from Settings, and cleanly redirected legacy v1 routes.",
    ],
  },
  {
    id: "2026-12-07t2",
    date: "December 7, 2026",
    title: "Automated POS Email Feeds, Budget Caps, Rebate ROI & Enterprise Webhooks",
    items: [
      "Added hands-free POS email forwarding feeds on Retailer POS & Lift: copy your brand's unique feed address to email weekly distributor or retailer CSV/XLSX reports directly into Spark, manage pause/rotate/delete controls, and auto-match unmapped store and product names in one click with AI.",
      "Added per-retailer and per-market budget caps with live progress bars on Budget Pacing, plus one-click AI-polished and downloadable `.txt` dispute packs in the Finance Queue.",
      "Upgraded Consumer Rebates with PayPal or Venmo payout selection, automatic shopper status notifications, and verified rebate redemption and purchase-volume attribution right inside Store Profiles and Campaign Reports.",
      "Expanded Outbound Webhooks to 8 real-time event types with automatic retry protection, endpoint editing, delivery payload inspection, and one-click delivery replay.",
    ],
  },
  {
    id: "2026-12-07tr2o",
    date: "December 7, 2026",
    title: "Light-Mode Contrast Polish on Brand Kit Tabs & Compliance Verify Controls",
    staffOnly: true,
    items: [
      "Switched active Brand Kit & Training tab pills and BA Compliance Vault Verify buttons to `--spark-on-accent` so selected buttons stay crisp white-on-charcoal in light mode and dark-on-light in dark mode.",
    ],
  },
  {
    id: "2026-12-07tr2",
    date: "December 7, 2026",
    title: "Brand Kit Tab Readability Fix",
    items: [
      "Fixed light-mode contrast on selected Brand Kit & Training tabs so the active tab label and icon stay clearly legible across light and dark themes.",
    ],
  },
  {
    id: "2026-12-07tro",
    date: "December 7, 2026",
    title: "Brand Training & Readiness Hub, BA Readiness Quizzes, Certification Badges & Compliance Credential Vault",
    staffOnly: true,
    items: [
      "Upgraded `/training/:code` into a full offline-cached BA Brand Hub combining Brand Kit talking points, target MSRP, active SKUs, searchable Shopper FAQs, training videos/PDFs, pre-shift AI Brand Coach Q&A, an interactive 3–5 question Readiness Check with instant learning explanations and compliance attestation, and direct compliance credential uploads.",
      "Surfaced searchable Shopper FAQs right inside Check-In's Store Prep Kit alongside a non-blocking Brand Readiness & Credential Upload card (offline-safe so weak store signal never blocks clock-in).",
      "Consolidated Brand Kit into a 4-tab studio (`Pitch, SKUs & FAQs`, `Training & Quiz`, `BA Q&A & Gaps`, and `Readiness Roster`) with direct PDF/video/image uploads, AI-generated FAQ/pitch and quiz drafters, a 1-click Unanswered BA Question → Shopper FAQ flywheel, 1-click email/SMS training nudges, and retired legacy mobile Academy copy.",
      "Wired real versioned Brand Certifications and the web Compliance Credential Vault (TABC/TIPS, food handler, IDs with Verify/Reject + expiry badges) across Smart BA Matching, Talent filters, BA Profile modal, Staffing Board, Live Board, Job Board claim gating, and pre-shift email/SMS reminders.",
    ],
  },
  {
    id: "2026-12-07tr",
    date: "December 7, 2026",
    title: "Brand Training Hub, Shopper FAQ Studio & Readiness Tracking",
    items: [
      "Expanded Brand Kit into a unified Brand Training & Readiness Hub where you can upload sell sheets, guides, and videos directly, draft talking points and shopper FAQs with AI, and review real shopper questions asked in the field.",
      "Added a built-in Brand Readiness Quiz builder with one-click AI question drafting and compliance acknowledgments so every brand ambassador working your activations is verified on your flavors, pricing, and key messaging.",
      "Added a Readiness Roster view showing certification readiness across upcoming booked activations, along with a refreshed shareable Brand Hub experience featuring searchable shopper FAQs and an AI product guide.",
    ],
  },
  {
    id: "2026-12-07r3o",
    date: "December 7, 2026",
    title: "Admin Approvals 2-Pane Triage, Walk-Ups & Pending BA Upgrades, BA PWA Offline Sync & Backend Hardening",
    staffOnly: true,
    items: [
      "Upgraded Admin Approvals with the sticky 2-pane Store Triage sidebar (supporting All-Brands view) and switched bulk approve/decline loops in Approvals and Master Tracker to 4-way bounded concurrency.",
      "Added search, brand, and date filters plus clickable event and direct recap links to Walk-Ups, and added search, date filters, load-more pagination, and bounded-concurrency bulk approve/disable to Pending Ambassadors.",
      "Improved BA Check-In ergonomics: one-tap Retake now removes the photo and immediately reopens the matching bucket or field camera without collapsing the slot, the Check-In service worker precaches the manifest and Latin fonts with Background Sync wakeups, and roaming drive start/stop and sampling stops now queue offline in FIFO order.",
      "Offloaded Google Sheets request mirroring and Pillow thumbnail generation onto Cloud Tasks (`/api/tasks/sheets-mirror-request` and `/api/tasks/generate-thumbs`), moved Check-In/Job Board/Timeclock rate limiters onto Postgres-backed multi-instance limits, tightened Tracker co-brand prefetching, fixed public buyer inquiry limiter kwargs, and added a CI GraphQL schema drift gate.",
    ],
  },
  {
    id: "2026-12-07r2o",
    date: "December 7, 2026",
    title: "Check-In Photo Upload Resilience, Field Issues Health Feed & Dynamic Per-SKU Sales",
    staffOnly: true,
    items: [
      "Hardened Check-In photo uploads against Android file-handle disconnects by snapshotting photos into memory, added an automatic server-relay upload fallback whenever direct cloud uploads fail, and ensured every online upload error reports exact diagnostics instead of failing silently.",
      "Added a live Field Check-In Issues feed to System Health with 24h and 72h counts, issue-type filter pills, and direct links to affected activations so ops can spot and help BAs immediately.",
      "Added an opt-in 'Log units sold per sampled product' toggle on recap templates so Check-In automatically shows a per-flavor units-sold grid for sampled products and populates the SKU Scorecard cleanly without double-counting.",
    ],
  },
  {
    id: "2026-12-07r2",
    date: "December 7, 2026",
    title: "Synced Territory Reporting, Buyer Deck Downloads & Upgraded Ask Spark",
    items: [
      "Your pinned territory and selected date range now stay in sync across Program Report charts, Product Breakdown, Field Efficiency, and the Shelf Out-of-Stock Radar on Home.",
      "Shared Buyer Pitch Packs and Live Program Summaries now offer one-click CSV data downloads and a direct buyer next-step card so retail buyers can request sample cases, expansion doors, or a buyer call straight from the presentation — plus live deck engagement stats on Home.",
      "Upgraded Ask Spark with an auto-growing multiline composer (Shift+Enter for new lines), a past-threads switcher to revisit earlier conversations, a clear hourly-limit notice, and clickable store, product, and recap links directly inside answers.",
      "Fixed the 'Open full SKU scorecard' link in Program Performance so it opens the SKU Scorecard cleanly.",
    ],
  },
  {
    id: "2026-12-07skuo",
    date: "December 7, 2026",
    title: "Expanded Per-SKU Sold Parsing, Catalog Matching & 200-SKU Scorecard Limit",
    staffOnly: true,
    items: [
      "Upgraded SKU scorecard per-SKU sales extraction to recognize real recap template shapes (Units/Cans/Packs/Bottles/Cases sold with colon or dash separators, suffix wording like '<SKU> cans sold', and staff-confirmed metric_mapping sold fields that name a SKU) while matching full names, brand-stripped short names, size-stripped unique names, and unambiguous flavor/potency/pack cues without guessing on catalog collisions.",
      "Raised the SKU scorecard query limit from 50 to 200 across the backend, Program Performance stage, SKU Scorecard page, and hot prefetch variables so large brand catalogs never silently truncate.",
    ],
  },
  {
    id: "2026-12-07sku",
    date: "December 7, 2026",
    title: "Honest Multi-SKU Sales Reconciliation & Full Catalog Product Breakdowns",
    items: [
      "Units sold by product now reconciles directly with your headline Units Sold total by showing a clearly labeled row for multi-SKU demos logged as a combined total, along with a plain note, a quick jump to Samples by Product, and an inline list of all sampled SKUs in the window.",
      "Removed the silent 12-product and 50-product cutoffs across Program Performance and SKU Scorecard views — large catalogs now show an explicit 'Show all' toggle while keeping every percentage share calculated against the full total.",
      "Improved automatic matching of per-product sales across recap formats so more flavors and pack sizes roll up accurately to their catalog items.",
    ],
  },
  {
    id: "2026-12-07aio",
    date: "December 7, 2026",
    title: "OpenAI API Platform Upgrade: Pooled Retries, Reasoning Tier, Flex Batching, Web Search & Hybrid BA Q&A",
    staffOnly: true,
    items: [
      "Upgraded the backend OpenAI client with a connection-pooled HTTP session, exponential backoff retries on transient 429/5xx errors (preventing silent gpt-4o-mini downgrades), explicit vision detail tiers (high for receipts, tally sheets, and shelf audits; low for bulk photo tagging and scoring), service_tier='flex' with automatic auto-tier fallback on cron jobs, and cached/reasoning token telemetry with cache-discounted Ask Spark cost tracking.",
      "Added OPENAI_MODEL_REASONING (gpt-6.2-sol) for Ask Spark, Executive Summaries, and Sales Assist drafts, routed Consumer Receipts OCR through OpenAI structured vision primary with Google Cloud Vision fallback, and applied low reasoning_effort on live Check-In vision and initial tool-dispatch turns.",
      "Shipped Phase 2 OpenAI Responses API upgrades: built-in web_search with cited sources for Sales Assist lead research, live SSE streaming at /api/brand-chat/stream (with automatic GraphQL fallback), and Django-cached hybrid semantic embeddings for paraphrased BA Product Q&A questions.",
    ],
  },
  {
    id: "2026-12-07ai",
    date: "December 7, 2026",
    title: "Faster, Live-Streaming Ask Spark Answers & Deeper Reasoning",
    items: [
      "Ask Spark now streams answers live as they are written and displays real-time progress while reading your program metrics, store performance, and shopper feedback.",
      "Upgraded Ask Spark and campaign report summaries to a deeper reasoning tier so multi-step store comparisons, conversion trends, and demo wave recommendations are sharper and more reliable.",
    ],
  },
  {
    id: "2026-12-06mr",
    date: "December 6, 2026",
    title: "Enforced One Receipt Per Photo Across Check-In & Recap Uploads",
    staffOnly: true,
    items: [
      "Check-In recaps now enforce a hard Submit blocker whenever OCR detects multiple receipts in one photo — no 'Got it' dismiss, the receipt bucket stays expanded with a red highlight on the offending thumbnail (Retake / Replace / Remove), and Submit waits briefly if a receipt scan is still in flight while failing open offline so BAs are never stranded.",
      "Logged-in recap uploads (SparkRecapCreate) now run the same pre-submit receipt scan and multi-receipt blocker with red file highlights and removal prompts.",
      "Raised the backend 'Several receipts in one photo' review flag from low to medium so any offline submission that slips through surfaces prominently in Receipt Checks.",
    ],
  },
  {
    id: "2026-12-06p3",
    date: "December 6, 2026",
    title: "Buyer Showcase Polish, Sharper Exports & Mobile Navigation Clarity",
    items: [
      "Buyer Pitch Packs, Field Program summaries, and Campaign Reports now open with clean layout placeholders while loading, refined framed presentation cards, sharper download buttons, and consistent typography in exported PowerPoint (.pptx) decks.",
      "Improved mobile navigation with full safe-area bottom spacing above the quick bar, active route highlighting across Plans, Inbox, Approvals, and Billing, and live unread badge indicators.",
    ],
  },
  {
    id: "2026-12-06p3o",
    date: "December 6, 2026",
    title: "Phase 3 UI Craft, Icon Unification & Scroll Performance Upgrades",
    staffOnly: true,
    items: [
      "Replaced stray UI emojis across Chat, Broadcasts, Check-In, and Recap creation with consistent vector icons and flattened nested card borders on Event, Request, Replay, and Settings panels.",
      "Removed expensive backdrop-blur layers from scrolling cards, replaced window scroll listeners with passive scroll-container handlers, and added progressive DOM windowing on large Client and Team directories.",
    ],
  },
  {
    id: "2026-12-06p2",
    date: "December 6, 2026",
    title: "Inline Recap Feedback on Approvals & Read-Only Billing & Invoices",
    items: [
      "Approvals (/my-approvals) now shows published recaps awaiting your brand sign-off and lets you Approve or Request Changes / leave a note directly from each row or Quick Peek.",
      "Brand workspaces now include a read-only Billing & Invoices view in the sidebar so your team can review issued invoices, track open and paid balances, copy share links, and download PDFs anytime.",
    ],
  },
  {
    id: "2026-12-06p2o",
    date: "December 6, 2026",
    title: "Field Check-In PWA Hardening, Offline Training Cache & Direct Camera Capture",
    staffOnly: true,
    items: [
      "Upgraded the BA Check-In PWA with crisp 192px/512px/maskable home-screen icons, offline caching for /training/ assets and API guides, 1-tap Maps store links, and top-level clock-out queue flushing.",
      "Added a direct Take photo camera button beside Upload photo in every recap photo bucket, fixed non-duplicate 409 recap handling so queued answers and blobs stay safe, and surfaced an explicit warning banner if any queued photo fails after retries.",
    ],
  },
  {
    id: "2026-12-06p1",
    date: "December 6, 2026",
    title: "Shareable Link Reliability, First-Comment Support & Buyer Pack Fixes",
    items: [
      "Shareable public links for campaign reports, invoices, live event boards, and consumer rebate pages now load reliably on every device without blank screens.",
      "Approved shared recaps now let your team post the first comment directly on the page, keep feedback visible if a sign-off save retries, and enforce high-contrast document labels.",
      "Buyer Proof Packs now scope photo library filters directly to the active brand workspace and preserve in-progress form edits cleanly while open.",
    ],
  },
  {
    id: "2026-12-06p1o",
    date: "December 6, 2026",
    title: "Phase 1 Security Hardening, BA Swipe-to-Confirm Polish & Ops Link Fixes",
    staffOnly: true,
    items: [
      "Hardened tenant and role isolation across user updates, linked sheet and external RMM settings, staffing invite and bulk-assign actions, recap and mobile job queries, dashboard period comparisons, public recap approval gates, and cancelled public approval links.",
      "Upgraded BA Check-In Swipe-to-Confirm with zero-jank ref-driven drag tracking and automatic light/dark contrast clamping across all brand colors.",
      "Fixed Quick-Peek Edit 404 routes on Approvals and Master Tracker, ensured Admin Recap Quick-Peek copies canonical client.igniteproductions.co share links, fixed Torch Re-book bar routing, and resolved the Store Profile non-request StaffView crash.",
    ],
  },
  {
    id: "2026-12-06rs",
    date: "December 6, 2026",
    title: "Stable Event-Date Sorting on Needs Review Recaps (Opt-In Needs Eyes Sort)",
    staffOnly: true,
    items: [
      "Recaps on Needs review and Drafts now strictly preserve event-date order (Newest first / Oldest first) even after background quality triage finishes loading — eliminating cards jumping out of date order a few seconds after page load.",
      "Staff who want flagged recaps floated to the top can now choose Needs Eyes first explicitly from the Sort menu (or filter directly with the Needs Eyes pill).",
    ],
  },
  {
    id: "2026-12-06pr",
    date: "December 6, 2026",
    title: "Program Report Tab Right on Client Home",
    items: [
      "Client Home now includes a Program Report tab right alongside Overview and Performance — switch straight into your full program summary, executive brief, velocity charts, geographic footprint, best field photos, CSV/PDF exports, and Buyer Readout generator without leaving Home.",
      "Deep links to /client-dashboard#program-report open directly on the Program Report view and stay synced when jumping between report sections.",
    ],
  },
  {
    id: "2026-12-06ba",
    date: "December 6, 2026",
    title: "Brand Ambassador Staffing & Field Logistics Fields in Campaign Plans",
    items: [
      "Campaign Plans now include a dedicated Brand Ambassador (BA) & Field Staffing section when creating or editing a plan — toggle whether Ignite Brand Ambassadors are needed, set default BAs per stop, typical shift hours, load-in time, dress code and requirements, gear and event assets, and on-site role scope.",
      "Plan-level BA defaults automatically pre-fill every new Retail, Event Activation, Field Sampling, or staffed Case Drop stop (single stop, bulk store picker, or spreadsheet paste), and you can switch individual field or event stops between Ignite BAs required and client-run (0 BAs) anytime.",
      "Plan detail schedules now display BA headcount, staffing progress, load-in time, and gear right in the roster, with an inline BA details editor to update any stop's staffing, shift window, assets, or team brief in one step.",
    ],
  },
  {
    id: "2026-12-06op",
    date: "December 6, 2026",
    title: "Auto-Surfaced Store Playbook on BA Check-In, Ops Feedback Resolution & Auto-OCR Receipt Triage",
    staffOnly: true,
    items: [
      "Mobile BA Check-In now surfaces an automatic Store Playbook Cheat Sheet above the fold — showing prior visits at that exact physical door, fastest-moving SKUs, average consumers and conversion benchmarks, and PII-scrubbed check-in and setup tips mined from prior approved recaps.",
      "Added inline Client Feedback Resolution in Ops Recap review and unified Inbox & Activity (Needs You, Recent Activity, and Client Feedback streams) so ops can resolve client revision notes cleanly without switching tabs.",
      "Receipts now runs automatic OCR pre-check, qualifying SKU matching, and duplicate detection (exact image hash, re-photographed OCR fingerprint, and same-consumer repeats) on upload so reviewers can clear valid payouts faster.",
    ],
  },
  {
    id: "2026-12-06in",
    date: "December 6, 2026",
    title: "Unified Inbox & Activity Hub, 2-Pane Approvals Desk & Full-Width Workspace Polish",
    items: [
      "Notifications, activity updates, client feedback, and items needing your review now live together in one streamlined Inbox & Activity hub (Needs You, Recent Activity, and Client Feedback) with live unread badge syncing when alerts are cleared.",
      "Approvals (/my-approvals) now opens as a full-width two-pane triage desk — step through pending requests and recaps on the left while inspecting full store history, field photos, conversion stats, and map location on the right without losing your place.",
      "Today, Calendar, Upcoming Events, and campaign hubs now span widescreen monitors cleanly for effortless day-of scanning.",
    ],
  },
  {
    id: "2026-12-06pl",
    date: "December 6, 2026",
    title: "Multi-Channel Campaign Plans Studio, Interactive Templates, 1-Click Buyer Pitch Packs & Case Drop QR Proof",
    items: [
      "Plans is rebuilt into a full-width multi-channel campaign hub for Retail Sampling, Event Activations, Field Sampling, and unstaffed Product Seeding / Case Drops — with clickable starter templates (Retail Demo Wave, Buyer & Office Case Drops, Market Launch, and Full Multi-Channel), one-click date window presets, Account Map state and retailer quick-add pills (accepting full US state names or 2-letter codes), dark-week calendar flags, and three-mode stop entry (store search, bulk Account Map multi-select, or CSV/Excel paste).",
      "Launch a 1-Click Buyer Pitch Pack straight from any Campaign Plan, and use Re-book top stores into next month's wave on top-converting accounts to open a pre-filled campaign plan in one tap.",
      "Track unstaffed Product Seeding / Case Drops end-to-end (Approved → Shipped → Delivered) with inline fulfillment actions and shareable Case Drop QR delivery proof links.",
    ],
  },
  {
    id: "2026-12-06ch",
    date: "December 6, 2026",
    title: "Full-Width Velocity Charts on Home, Cleaner KPI Bands, Saved Views & One-Tap Recap Sign-Off",
    items: [
      "Home now features the full-width interactive Sampling Velocity & Account Mix stage paired with clean fused KPI header bands (retiring tiny sparklines inside KPI tiles) — compare weekly trends against the prior window, switch metrics in one tap, inspect the Engaged → Sampled → Sold shopper funnel, toggle sortable tables, and export CSVs.",
      "Save and share Saved Views & Permalinks on Photos and Account Map so regional managers can jump straight back to curated state, retailer, or tag filters in one click.",
      "Shared recaps and emails now offer a one-tap This is great sign-off alongside a streamlined feedback flow, and copied share cards frame the Spark wordmark cleanly on a light pill.",
    ],
  },
  {
    id: "2026-12-05ux",
    date: "December 5, 2026",
    title: "Interactive Public Link Filmstrips, Unified Report Toolbars & Multi-Token Form Chips",
    items: [
      "Shared links now include bottom slide filmstrips, swipeable photo sheets, and docked approve bars, while Home and Reports & ROI share unified time-horizon toolbars and cleaner editorial typography.",
      "Multi-value fields across campaign plans and requests now use interactive chip inputs with instant paste support, live validation, and smooth slide-over Quick-Peek drawers.",
    ],
  },
  {
    id: "2026-12-05ops",
    date: "December 5, 2026",
    title: "Ops Queue Floating Bulk Pill, Master Tracker Row Menus, Focal BA Shift Timer & Chart QoL",
    staffOnly: true,
    items: [
      "Upgraded Master Tracker, Recaps, and ops queues with a floating multi-select bulk pill, inline filter bar, portaled row overflow menus (preventing scroll-close races), and quiet bulk mode.",
      "Upgraded mobile BA Check-In with a focal shift timer, compact photo buckets, pinned recap progress bar, and GPS attach polish; defaulted Admin Walk-ups to All while keeping Reject available on auto-approved rows.",
      "Added sortable chart tables with CSV export, hover crosshairs, and Campaign P&L QoL upgrades alongside full-width Program Performance charts on Admin Insights.",
    ],
  },
  {
    id: "2026-12-05gpo",
    date: "December 5, 2026",
    title: "Interactive BA Location Permission Walkthrough & Live GPS Verification on Clock & Check-In",
    staffOnly: true,
    items: [
      "When a Brand Ambassador's browser blocks location on Standing Timeclock (/clock/:token) or Shift Check-In (/checkin/:code), Spark still saves their punch immediately and opens a step-by-step Location Permission Guide tailored automatically to Android Chrome, iPhone Safari, iPhone Chrome, or in-app webviews.",
      "Includes a visual address-bar tap diagram, phone OS Settings fallback instructions if Location Services is disabled system-wide, an inline How to allow location button on blocked notices, and a live Test location now button that verifies GPS on the spot and immediately pings active shifts or fills the store address.",
    ],
  },
  {
    id: "2026-12-05ds",
    date: "December 5, 2026",
    title: "Co-Branded Public Reports & Live Views, Above-the-Fold Home Triage & Editorial Photo Bento",
    items: [
      "Shared Campaign Reports (/report/:token), shared Recaps (/r/:token), and Client Live (/client-live/:token) now feature official Brand × Spark header lockups on warm studio paper, instant shimmer loading layouts with zero page jump, and live pulsing indicators on active shifts.",
      "Client Home now surfaces pending approvals, overdue recaps, and unread updates in an immediate action strip right at the top of Overview, with clear section rhythm separating Field Proof & Shelf Health from Pace & Horizon.",
      "Campaign Reports now showcase activation photography in an asymmetric Hero Bento layout with portrait-friendly framing and progressive thumbnail loading, and Photo Wall includes a one-click Reset filters empty state.",
    ],
  },
  {
    id: "2026-12-05dso",
    date: "December 5, 2026",
    title: "Unified Spark v2 Studio Chrome Across Catalogs, Goals, Custom Recaps & Mobile 100dvh Shells",
    staffOnly: true,
    items: [
      "Migrated Custom Recaps, Goals, Create Goals, Event Types, Request Types, Product Types, and Theme Customization off legacy DaisyUI glowing headers and alert bars onto unified SparkPageHeader and studio banner chrome across Dark and Light mode.",
      "Standardized mobile-first shells and split scroll panes — including BA Chat, Training Hub, Public Request Form, Public Approve, Receipt Upload, and the mobile navigation drawer — onto dynamic 100dvh viewports with iOS safe-area inset clearance and tactile press feedback.",
    ],
  },
  {
    id: "2026-12-05lv",
    date: "December 5, 2026",
    title: "Bulk Client Approvals, Shelf OOS Radar & Restock Proof, Shared Report Photos .zip & Live Shift Maps",
    items: [
      "Approve entire waves of pending activation requests and recaps in seconds from Approvals (/my-approvals) with multi-select checkboxes, one-click Select all with photos, 4-way parallel sign-off, and J/K + X + A keyboard triage.",
      "New Shelf OOS Radar on Client Home and Buyer Report surfaces recent out-of-stock and low-shelf doors paired with timestamped BA shelf photos, SKU lists, and one-click Copy restock note / Copy all digests ready to send to retail buyers or distributor reps.",
      "Shared Campaign Reports (/report/:token), Photo Wall, and Photo Gallery now include fast 8-worker Photos .zip downloads, interactive State/Market and venue filtering on shared reports, and live shift maps + status filter pills on Client Live.",
    ],
  },
  {
    id: "2026-12-05lvo",
    date: "December 5, 2026",
    title: "Live Shift Board GPS Map, Status Pills, 1-Click BA Text/Call/DM/Check-In Links & Debounced Photo Wall",
    staffOnly: true,
    items: [
      "Added status filter pills (Late / No-show, Not in yet, On the clock, Done, Upcoming), store/BA/phone search, a collapsible Live Shift Map plotting active BA GPS fixes alongside venue pins, and inline Text, Call, DM, and Copy check-in link actions on On the Clock (/live).",
      "Added BA thread search and an All / Unread filter toggle in Chat (/chat) with deep-link auto-selection from Live Board DM actions.",
      "Upgraded Photo Wall with date-range filtering, 250ms input debouncing, store-and-network caching, and 8-worker STORE .zip downloads across Photo Wall and Photo Gallery.",
    ],
  },
  {
    id: "2026-12-04cb",
    date: "December 4, 2026",
    title: "Multi-Brand Co-Activation Photo Slices, Faster Mobile Receipt Uploads & Brand Accent Readability",
    items: [
      "Multi-brand co-activation recaps now capture and route each sibling brand's dedicated display and shelf photos straight onto that brand's own recap slice — without mixing another brand's photos into your workspace.",
      "Public receipt and rebate upload pages now convert iPhone .HEIC photos to crisp, universal JPEGs on your phone before uploading, showing an immediate preview in every browser and finishing quickly even on one-bar cellular LTE.",
      "Live campaign views, recap PDFs, and client email notifications now automatically safeguard light and dark-theme brand accent colors so KPI figures, cover accent bars, and action buttons always stay high-contrast and easy to read.",
    ],
  },
  {
    id: "2026-12-04cbo",
    date: "December 4, 2026",
    title: "4-Way Parallel Recap Uploader + 1-Click Retry, OKLCH/White Brand Hex Guard & Hook Memoization",
    staffOnly: true,
    items: [
      "Upgraded the portal Recap photo and receipt uploader to bounded 2-worker image prep + 4-worker concurrent signed-URL PUT uploads with a 1-click Retry failed (N) action that resends failed photos without re-selecting from disk.",
      "Added shared backend OKLCH-to-hex conversion and WCAG luminance guards across Campaign Report PDFs, client emails, daily retail rollups, check-in payloads, and Live views, plus safe button/card contrast across Standing Timeclock, Public Job Board, and BA Check-In.",
      "Wired offline IndexedDB co-brand photo slice flushing and memoized derived report arrays across KPI Comparison, Metro Breakdown, Insights, P&L, and Campaign Cost to eliminate unnecessary re-renders.",
    ],
  },
  {
    id: "2026-12-04ex",
    date: "December 4, 2026",
    title: "Editable PowerPoint (.pptx) Recap Decks, Bulk Photo .zip Packs, Cover Shopper Highlights & Styled Excel Exports",
    items: [
      "Download any Client Recap Deck as an editable 16:9 PowerPoint (.pptx) presentation — complete with KPI tiles, Executive Summary & Takeaways, Top Accounts table, Market & Weekly Reach charts, Consumer Quotes, embedded Field Photos, and Next Steps — right alongside Download PDF.",
      "Select multiple recaps in Recaps and click Photos .zip to bundle every field photo across your selection into one organized, deduplicated .zip archive with date-and-venue filenames and fast parallel downloads.",
      "Campaign Report PDF covers now spotlight top Shopper Quotes and Field Highlights right on Page 1, and Excel (.xlsx) recap exports now open with frozen bold headers, native numeric columns for instant SUM/AVERAGE, and an Overview rollup tab.",
    ],
  },
  {
    id: "2026-12-04exo",
    date: "December 4, 2026",
    title: "Client-Safe Excel (.xlsx) Masking, HEIC Expense Receipt Transcoding & Un-Guessable Export URLs",
    staffOnly: true,
    items: [
      "Client-originated Excel (.xlsx) recap exports now enforce Client-Safe hygiene automatically (masking BA surnames to First L., stripping BA earnings, internal retro prompts, corporate card spend, and receipt attachments, and cleaning category prefixes from SKU labels) while eliminating N+1 queries and racy synchronous blob deletions.",
      "Month-end Expense Receipt PDF packets now automatically transcode iPhone .heic receipt uploads, preserve full uncropped thermal receipt strips at crisp print resolution, compress multi-MB photos in parallel across 16 workers, and print an itemized Expense Line Summary on the cover.",
      "Switched photo .zip generation from main-thread DEFLATE to 8-worker concurrent fetches + zero-recompression STORE mode for instant packaging on large photo sets, and fixed white/light brand accents hiding the mobile Check-In Photo Library button on iPhone.",
    ],
  },
  {
    id: "2026-12-04pdf",
    date: "December 4, 2026",
    title: "Redesigned Editorial PDF Exports, Adaptive Cover KPIs, Edge-to-Edge Photo Grids & ~75% Lighter Downloads",
    items: [
      "Campaign Report PDFs now open with a full-page editorial cover featuring brand accent styling, template-adaptive KPI tiles (automatically surfacing Total Engagements, Activations, Avg / Activation, and Markets on conference and event programs instead of zeroed retail tiles), a 3-photo hero strip, and an Activation Summary table.",
      "Recap detail pages now pair each shift's header, summary, and field highlights ahead of the photo contact sheet to eliminate nearly blank trailing pages, normalize Venue and Market headers across multi-shift venues, and label non-sampling activations as Engaged.",
      "Field photos are automatically deduplicated across camera-roll repeats, framed edge-to-edge in 2-column landscape and 3-column portrait grids with clean captions, and compressed ~75% smaller for fast downloads and reliable email delivery across Campaign Reports, single-recap PDFs, Recap Decks, and Monthly Executive Snapshots.",
    ],
  },
  {
    id: "2026-12-04pdfo",
    date: "December 4, 2026",
    title: "Client-Safe PDF Default + Internal Notes Toggle, Single-Pass Parallel Photo Encoding & Zero-N+1 Campaign Prefetches",
    staffOnly: true,
    items: [
      "Campaign Report PDF downloads and emailed reports now default to Client-Safe mode (omitting internal BA retro prompts like 'Anything you'd improve or change?', corporate card flags, and expense receipts, with an admin-only Internal notes toggle in the Recaps bulk bar and Email Report modal).",
      "Eliminated double JPEG re-encoding and 350+ N+1 SQL queries on 50-recap exports via batched CustomRecap select_related/prefetch_related chains, single-query confirmed metric mapping preloads, deduplicated parallel GCS fetches, and WeasyPrint image stream optimization.",
      "Upgraded shared Campaign Report PDFs, 16:9 Client Recap Deck PDFs, and Monthly Executive Snapshot PDFs to parallel GCS blob prefetching and downscaled data-URI embedding.",
    ],
  },
  {
    id: "2026-12-04p2",
    date: "December 4, 2026",
    title: "Single-Trip Account Map Loading, Instant Reports & Store Profiles, Seamless Hub Filtering & Faster Ask Spark",
    items: [
      "Account Map now loads up to 1,000 brand doors in a single trip with cached store-visit indexes and lightweight follow-up pin paging, so full territory maps plot right away.",
      "Program Reports, Insights, Store Performance & Actions, Retailer POS, Demo Costs, Budget Pacing & ROI, and Store History pages now open in milliseconds from live-validated workspace caches that refresh automatically the moment a request, recap, POS file, or cost line changes, while top KPI strips paint immediately as charts stream in with zero layout jump.",
      "Switching date windows, chart metrics, or grouping across every Reports & ROI tab now keeps your header and current figures steady on screen, and multi-turn Ask Spark conversations answer faster with warm GPT-6.1 Terra prompt caching.",
    ],
  },
  {
    id: "2026-12-04p2o",
    date: "December 4, 2026",
    title: "Tree-Shaken Pilot Mutations, Deferred Chart.js Chunk, GPT-6.1 Terra Prompt Cache Routing & Tracker Count Micro-Cache",
    staffOnly: true,
    items: [
      "Split the 41-mutation PilotMutations barrel into single-mutation modules so Buyer Report, Demo Costs, Retailer POS, Finance Queue, Onboarding, Provider Imports, Plans & Billing, and Brand Workspace skip ~120 kB of unrelated mutation ASTs, and isolated Chart.js into a lazy vendor-charts chunk.",
      "Extended stamp-validated cached_tenant_report across build_store_index, accountMapCoverage, tenantKpis, tenantActivationBreakdown, tenantProgramHealth, tenantRequestsRollup, storeProfile, weeklyBuyerStoreReport, brandCostDashboard, retailerPosDashboard, executiveSnapshot, and demoBudgetPacingAndLeaderboard.",
      "Added deterministic prompt_cache_key routing and static-first system prompt ordering on gpt-6.1-terra calls (cutting cached Ask Spark input cost by 95% across tool rounds) plus a 15s mutation-invalidated micro-cache on Master Tracker status chip counts.",
    ],
  },
  {
    id: "2026-12-04pf",
    date: "December 4, 2026",
    title: "Instant SKU Scorecard & Shelf & Voice Loads, Upgraded AI Theme Synthesis, Queue Stepping & Workspace Jump Recents",
    items: [
      "SKU Scorecard and Shelf & Voice now open and filter in under a second with GPT-6.1 Terra shopper-quote and flavor theme synthesis persisted per workspace, batched store lookups, parallel shelf and competitor queries, hover tab preloading, and steady headers that keep your current numbers on screen while switching date windows.",
      "Step straight through Request and Recap Quick-Peek drawers with ↑ / ↓ or J / K (with automatic next-item preloading), save and apply one-click filter views with an active filter count pill, press / to focus search, and copy REQ-#### codes or store addresses on hover.",
      "Press ⌘K to jump straight back to the stores, requests, and recaps you recently opened in your active brand workspace, scroll wide tables beneath pinned frosted headers, browse field photos with smooth zero-flicker loading, and open shared Buyer Proof Pack and recap links faster.",
    ],
  },
  {
    id: "2026-12-04po",
    date: "December 4, 2026",
    title: "Unified GPT-6.1 Terra AI Tier, Leaner Mobile Check-In Shell, Faster Recap Queries & Sticky Ops Tables",
    staffOnly: true,
    items: [
      "Upgraded OPENAI_MODEL_SMALL from gpt-5-mini to gpt-6.1-terra (with low reasoning effort for sub-second JSON theme clustering, shelf/photo reads, Account Map wave search, and recap triage, while Ask Spark and executive summaries retain medium reasoning effort).",
      "Split the signed-in workspace shell and animation runtime out of public routes so ambassador mobile Check-In, shared Buyer Proof Packs, and public request forms skip ~400 kB of signed-in chrome.",
      "Accelerated CustomRecapsList with scalar file-count subqueries and selection-aware prefetches, pushed live BA GPS ping deduplication on Today into PostgreSQL DISTINCT ON, raised bounded Today and Calendar shift windows to 500 events per round-trip, and added sticky frosted headers across Master Tracker, Payroll, Timesheet, and Campaign Cost tables.",
    ],
  },
  {
    id: "2026-12-04bp",
    date: "December 4, 2026",
    title: "1-Click Retail Buyer Proof Pack & Active vs. Archived SKU Catalog",
    items: [
      "Click Generate buyer readout in Reports & ROI or Account Map (pre-filled with your selected retail chain, state, or market) to create a co-branded share link or print-ready PDF scoped to a single retail banner — complete with verified doors sampled, demos completed, units per demo, conversion rate, winning SKUs, top performing doors, real shopper quotes, and approved booth and shelf photos.",
      "Export editable PowerPoint (.pptx) decks with a new Winning SKUs scorecard slide, toggle between Readout, Deck, and All slides on any shared buyer link, and track link views or revoke access in one click.",
      "Switch between Active, Archived, and All SKUs in Products & SKUs and click Archive on discontinued or seasonal products to hide them from new Request and check-in dropdowns while keeping 100% of historical recap and scorecard attribution intact (with one-click Restore anytime).",
    ],
  },
  {
    id: "2026-12-04ux",
    date: "December 4, 2026",
    title: "Collapsible Sidebar Sections, Streamlined Home Header & One-Click Recap Downloads",
    items: [
      "Your daily core views stay pinned open at the top of the sidebar while secondary setup and catalog sections tuck cleanly into collapsible drawers that remember your preference and expand automatically on active pages.",
      "Home consolidates your workspace title, territory scope, brand view switch, and Overview / Performance tabs into one clean header bar, tucks away the welcome banner automatically once your live program is underway, and expands dashboards, schedules, recaps, photos, and reports across widescreen monitors.",
      "Click any request row to inspect live staffing progress, jump straight to Store History or its linked recap, and download single-recap PDFs or .zip photo bundles in one click right from Recap Quick-Peek.",
    ],
  },
  {
    id: "2026-12-04op",
    date: "December 4, 2026",
    title: "Inline Quick-Peek Staffing, Cross-Brand Client Directory, Lighter Check-In & Receipt Re-Checks",
    staffOnly: true,
    items: [
      "Master Tracker Request Quick-Peek sheets now surface assigned BA profile links alongside inline Invite BA (i) and Post to board (b) shortcuts, while Jobs, Talent, Team, Payroll, Wingspan, Products, Bulk Upload, AI Connector, System Health, Academy, Recap Templates, and Form Builder share unified headers and widescreen studio layouts.",
      "Clients adds a cross-brand stakeholder directory with last-login timestamps, multi-brand access badges, pending invite tracking, and inline teammate invitations.",
      "Trimmed the mobile Check-In bundle by 33% while preserving custom Products Sampled pill labels and stripping archived SKUs, added one-click receipt re-checks (ignoring store loyalty savings lines and deduplicating SHA-256 photos), and hardened Cloud Run database connection handling under burst concurrency.",
    ],
  },
  {
    id: "2026-12-03sc",
    date: "December 3, 2026",
    title: "Cleaner SKU Scorecard Hygiene, Instant SKU Search & Faster Cached Reports",
    items: [
      "SKU Scorecard, Program Reports, and Home now automatically exclude retired placeholder SKUs, format all-caps product names cleanly, clean generic retailer labels, surface unattributed units sold, add instant SKU search, and fit the full All SKUs table cleanly without clipping right-edge feedback themes.",
      "Indexed KPI lookups and sub-second versioned report caching make Program Reports, SKU Scorecard, and Home open and filter dramatically faster while refreshing immediately whenever recaps or store locations update.",
    ],
  },
  {
    id: "2026-12-02rc",
    date: "December 2, 2026",
    title: "Slimmer Recaps Toolbar, Bulk PDF & Photo ZIP Exports, Steady Layouts & Team Invites",
    items: [
      "My Recaps now features a slimmer single-row sticky toolbar with a floating Filters popover, adds Download PDF and Photo ZIP actions to the multi-select bar, removes duplicate hero photos from Quick-Peek filmstrips, and clears workspace-specific filters smoothly when switching brands.",
      "Reserved filter-bar heights, stable scrollbar gutters, smoother webfont loading, and leaner initial page bundles eliminate layout jumps across Home, My Recaps, and Reports.",
      "Invite brand teammates from Team with 7-day onboarding links, customize role-tailored notifications under Email Preferences, and reach events@igniteproductions.co directly from streamlined Help & Support cards.",
    ],
  },
  {
    id: "2026-11-29mp",
    date: "November 29, 2026",
    title: "Redesigned Account Map Store Cards, Hover-Synced List, Mobile Map Sheet & Unified + New Request Search",
    items: [
      "Click any Account Map pin to open a native Spark store card with full-bleed Street View imagery, live open status, tabular Visits / Sampled / Conversion metrics, one-click Store Profile and Schedule Visit buttons, and [ / ] keyboard pin stepping.",
      "Hovering any store in the Account Map list now highlights and pulses its pin on the map (and vice versa), while mobile adds a clean Map / List switch and a swipeable bottom store sheet.",
      "Click Venue inside + New Request to search your entire Account Map directory — including recap-discovered stores, uploaded account rosters, and repeat venues — with inline coverage badges, last-demo dates, and one-click address, coordinate, timezone, and distributor auto-fill.",
    ],
  },
  {
    id: "2026-11-29cp",
    date: "November 29, 2026",
    title: "Client Portal Email Links, Stronger Weekly Summaries, Account Map Auto-Sync & Read-Only Door Notes",
    items: [
      "Workspace invites, one-click sign-in links, password resets, activation status emails, RMM approval links, and tagged note alerts sent to brand team members now open directly on client.igniteproductions.co.",
      "Weekly summaries now include full state and comment counts with self-correcting fact-checks and guaranteed grounded summaries, ensuring every brand with approved recaps gets its weekly update without blanks.",
      "Account Map store discovery now sweeps automatically every two hours in bounded batches so newly filed recaps and historical stores stay placed across every brand.",
      "Store Profiles in the client portal now show clean read-only Door & check-in notes only when instructions are on file, keeping operational editing locked to Ignite staff.",
    ],
  },
  {
    id: "2026-11-29ws",
    date: "November 29, 2026",
    title: "Press Escape Anywhere, Full Recap Dates, Auto-Refreshing Weekly Summaries & Account Map Store Profiles",
    items: [
      "Press Esc anywhere to close the top-most menu, filter panel, picker, drawer, or modal step by step — even when your cursor is inside a search or filter box — without losing edits while saving, and click outside menus or date pickers to dismiss them cleanly.",
      "Recap cards now show the full event date alongside store, retailer, and state details without clipping long store names, and display dates on the exact local calendar day.",
      "Weekly summaries now catch up automatically when a finished week's first recaps are approved after Monday morning, and refresh automatically as additional recaps for that week are approved — while locking any summary your team manually edited or emailed.",
      "Every pin on Account Map opens its Store Profile drawer and dedicated store page directly — even stores added without prior request rows — while pins needing coordinates repair and refresh automatically.",
    ],
  },
  {
    id: "2026-11-29eo",
    date: "November 29, 2026",
    title: "Consistent Escape Handling Across Admin Trackers, Staffing & Ops Modals",
    staffOnly: true,
    items: [
      "Extended LIFO Escape and outside-click dismissal across Master Tracker menus and quick-edit overlays, Staffing Board pickers, Job, Plan, Goal, Receipt, Billing, Team, Knowledge Base, and Weekly Summary dialogs — each guarding in-flight saves so active mutations cannot be dismissed mid-request.",
    ],
  },
  {
    id: "2026-11-29ce",
    date: "November 29, 2026",
    title: "Program Pacing, Happening Today Live View, My Territory & Streamlined Client Home",
    items: [
      "Track your active program commitment right on Home with the new Program Pacing Bar — see completed, scheduled, and remaining demos at a glance, spot 85%+ milestone progress, and click Book remaining to open Account Map pre-loaded with recommended doors.",
      "On active event days, a live Happening Today banner on Home shows how many demos are on the floor or starting soon across states — click it to inspect a live store map, floor status updates, and incoming field photos.",
      "Regional managers can pin states and key retail chains under My Territory in the top bar and toggle between My Territory and All National in one click across Home, Approvals, Schedule, Photos, and Account Map.",
      "A persistent + New Request button stays pinned at the top of the client sidebar, while unused multi-agency tools stay tucked away and Dashboard tabs streamline around Overview and Performance.",
    ],
  },
  {
    id: "2026-11-29bk",
    date: "November 29, 2026",
    title: "Brand Kit Hub, Flavor SKU Scorecard & One-Click Co-Branded Cards",
    items: [
      "Open Brand Kit from the sidebar to review your live active SKUs, target MSRP, field talking points, shopper FAQs, and ambassador prep guides in one hub — and click Propose update to submit pricing or messaging updates for review.",
      "Compare flavors and SKUs side by side on SKU Scorecard under Reports & ROI, including units per demo, conversion rate, first-time buyers, top retailers, grouped shopper taste and price feedback, and CSV export.",
      "Click Copy card on your Program Snapshot, Weekly Summary, Store Profiles, or standout field photos to copy a crisp co-branded PNG card straight to your clipboard (or save it as a PNG) for Slack, Keynote, and buyer decks.",
    ],
  },
  {
    id: "2026-11-29ui",
    date: "November 29, 2026",
    title: "Interactive Chart Scrubbing, Google Maps, Faster ⌘K Actions & Refined Card Surfaces",
    items: [
      "Hover or scrub across weekly trend charts to preview each week's exact totals and period-over-period change right in the headline readout, snapping back smoothly when your pointer leaves.",
      "Today and store location maps now run on Google Maps for consistent zooming, pin inspection, and cleaner map performance across devices.",
      "Command Palette (⌘K / Ctrl K) adds instant action verbs to jump to pending approvals, export request CSVs, ask Spark a typed question, copy public request links, or switch brands and open a target page in one step.",
      "Leaner data requests, faster edge-cached WebP photo thumbnails, subtle machined depth across cards in light and dark mode, and cleaner sign-out redirects keep every session fast and reliable.",
    ],
  },
  {
    id: "2026-11-29op",
    date: "November 29, 2026",
    title: "Master Tracker Keyboard Nav & Quick-Edit, Brand Kit Sign-Off, Security & Infra Hardening",
    staffOnly: true,
    items: [
      "On Master Tracker, press j / k (or Arrow keys) to focus rows, Space or Enter to open Quick Peek, and x to select rows — or open the inline quick-edit popover to update date, time window, and status with instant feedback.",
      "On Brand Kit, Ignite admins see a Pending Ignite review queue with side-by-side proposal diffs and one-click Approve & publish or Decline controls that update the live Store Prep Kit.",
      "Security hardening across spark-api and Firebase Hosting adds GraphQL schema guardrails across all four schemas, per-IP rate limiting (with a high-burst tier for BA walk-up photo uploads), 15MB upload caps with direct GCS PDF support, strict CSP and Permissions-Policy headers (preserving camera, microphone, and GPS for check-in), and MultiFernet token encryption rotation.",
      "Infrastructure & performance updates ship Automatic Persisted Queries across client and server, WebP thumbnail generation with edge CDN caching, multi-stage Docker builds, scoped immutable asset caching, and automated Cloud Scheduler syncing for internal cron jobs.",
    ],
  },
  {
    id: "2026-11-28am",
    date: "November 28, 2026",
    title: "Account Map Co-Pilot: Storefront Previews, Route Optimization & Unpitched Doors",
    items: [
      "Ask your Account Map in plain English — like 'unvisited WI & MN liquor stores' or 'FL stores not visited in 45 days with OOS leads' — to filter states, coverage, overdue doors, and store signals or pre-select a demo wave in one step.",
      "Click any store pin to preview its verified Google Street View storefront, live open status, today's hours, Google rating, closed-store alerts, and a 2-sentence AI Store Brief built from your filed recaps.",
      "Select 2 or more stores and click Optimize route to sequence your market blitz with driving miles, minutes, and numbered road stops — or toggle Unpitched nearby to discover net-new retail doors within 8 miles and add them straight to your account list.",
      "Uploading a distributor CSV automatically expands abbreviated store names, separates combined street/city/state/ZIP columns, extracts retail chain banners, and removes duplicates — while US state coordinate verification keeps every pin accurately placed.",
    ],
  },
  {
    id: "2026-11-28pf",
    date: "November 28, 2026",
    title: "Faster Page Loads, Instant Tab Switching & Smoother Transitions",
    items: [
      "Dashboards, maps, photo walls, and reports open dramatically faster thanks to a lighter initial app load, direct thumbnail delivery, and instant hover preloading across navigation tabs.",
      "Switching back to a recently viewed dashboard, schedule, or report reuses fresh cached results immediately while refreshing quietly in the background, paired with smooth cross-fade page transitions.",
      "Longer shopper quotes and recap notes now stack cleanly for effortless reading on both desktop and mobile screens.",
    ],
  },
  {
    id: "2026-11-28fc",
    date: "November 28, 2026",
    title: "Admin Ops Cockpit, Live Check-In Sync Pill & Shift Completion Receipt",
    staffOnly: true,
    items: [
      "Home's Ops Cockpit adds inline triage actions on Today's attention, live on-the-clock sync on the Clock Summary card, a 7-day staffing strip, and slide-over Event Quick-Peek sheets right from the dashboard and Calendar.",
      "Field check-in links now display a live connection and upload sync pill while BAs work, and end with a clean Shift Receipt card summarizing clock-in/out times, logged hours, and submitted recap confirmation.",
      "Inbox adds unread, brand, and status triage filters so staffing leads can clear ambassador threads faster, and recap-approval notifications run asynchronously via Cloud Tasks for instant approval clicks.",
    ],
  },
  {
    id: "2026-11-28cd",
    date: "November 28, 2026",
    title: "30d / 90d / YTD Program Snapshot, Present Mode & Photo Deck Builder",
    items: [
      "Switch your Dashboard Program Snapshot between Last 30 Days, Last 90 Days, and Year-to-Date with exact prior-period numbers, sales and conversion KPIs, and an archive stepper to browse past weekly summaries.",
      "Turn on Present Mode from your Dashboard, Reports, or shared recaps for a clean, distraction-free full-screen view tailored for leadership reviews and retail buyer meetings.",
      "Select standout shots in the Photo Gallery using the floating deck dock to assemble a Buyer Pitch Deck right as you browse, and preview recap photos instantly inside the Quick-Peek filmstrip.",
      "Click any event on your Calendar to open its Quick-Peek summary with schedule details, store history, and recap links without leaving your week or month view.",
    ],
  },
  {
    id: "2026-11-28af",
    date: "November 28, 2026",
    title: "Active Filter Chips, Ask Spark Data Grounding & Shared Report ROI Bars",
    items: [
      "Active filters across your requests, recaps, and reports appear as removable chips with a one-click Clear all action so you can always see what is narrowing your view.",
      "Ask Spark now displays a live data-grounding bar showing the exact date window and approved recap scope behind each answer.",
      "Shared campaign report and recap links highlight headline ROI and conversion bars up top for fast executive and buyer scanning.",
    ],
  },
  {
    id: "2026-11-27hk",
    date: "November 27, 2026",
    title: "Admin Help Knowledge Base, OpenAI Embeddings & Chat AI Assist",
    staffOnly: true,
    items: [
      "Inside /chat, Ignite admins can click Draft AI to draft BA replies from shift context, brand product knowledge, and Spark Help docs (always editable before sending), and click Teach Spark on any admin reply to distill a PII-scrubbed product FAQ into Spark Knowledge.",
      "Open Help Knowledge from the /chat header (/help-knowledge) to review Knowledge Gaps, publish/edit audience-scoped product articles, sync OpenAI embeddings (text-embedding-3-small), and test Client vs. Admin visibility side by side (internal Ignite financials and processes are strictly blocked).",
    ],
  },
  {
    id: "2026-11-27er",
    date: "November 27, 2026",
    title: "Monthly Executive Snapshot, Regional Shelf Alerts & Ask Spark Follow-Ups",
    items: [
      "Turn on the 1st-of-the-month Executive Snapshot in Program Reports to send stakeholders a clean monthly email and PDF brief with headline KPIs vs. prior month, top 5 converting doors, shelf compliance and pricing callouts, top 3 shopper themes, and 4 best field photos — or download and send anytime.",
      "Set up Regional Manager Alerts in Shelf & Voice to receive instant email or webhook notifications whenever stores in your states or retail chains log an out-of-stock, MSRP price drift, or missing price tag.",
      "Ask Spark now suggests contextual next-step follow-up prompts right under each reply so you can drill deeper, compare against last month, or draft a wave in one click.",
    ],
  },
  {
    id: "2026-11-27ah",
    date: "November 27, 2026",
    title: "Floating Ask Spark Pop-Up Everywhere",
    items: [
      "Ask Spark now floats cleanly in the bottom-right corner on every screen (or press ⌘J anytime) so you can keep viewing your dashboard, reports, or map while chatting — with a one-click expand toggle and page-aware starter prompts.",
      "Explore store performance, conversion, POS lift, shopper voice, and draft demo waves from any page, and click Not helpful? under any reply to share feedback with your Ignite team.",
    ],
  },
  {
    id: "2026-11-27sg",
    date: "November 27, 2026",
    title: "Interactive Spark Setup Guide",
    items: [
      "Open Setup Guide in the Workspace sidebar for step-by-step walkthroughs of Shelf & Voice, Buyer QBR Decks, automated Friday digests, outbound webhooks, and connecting Claude or ChatGPT — with live readiness progress.",
    ],
  },
  {
    id: "2026-11-27sb",
    date: "November 27, 2026",
    title: "Admin-only Sample Brand Sandbox preview",
    staffOnly: true,
    items: [
      "Ignite admins can preview the read-only Sample Brand Sandbox (/sandbox — linked from Settings and Setup Guide) powered by fictional brand Meadowlark Botanicals and made-up retailer, store, and competitor data ahead of a future public launch.",
    ],
  },
  {
    id: "2026-11-27sv",
    date: "November 27, 2026",
    title: "Saved Report Views, Friday Digests & Automated Webhooks",
    items: [
      "Save custom regional or retailer filter views (like 'Texas Whole Foods · Last 90 Days') on Buyer Report and Shelf & Voice, switch back in one click, and schedule automated Friday email digests with CSV attachments — or click Send now anytime.",
      "Connect Spark to Zapier, HubSpot, Klaviyo, or Airtable from AI Connector with secure webhooks for approved recaps, new requests, and out-of-stock alerts — complete with one-click test pings and delivery history.",
    ],
  },
  {
    id: "2026-11-27sh",
    date: "November 27, 2026",
    title: "Shelf Compliance, Pricing & Competitor Insights",
    items: [
      "Open Shelf & Voice under Reports & ROI to monitor on-shelf availability, price-tag compliance, and average facings. Enter your Target MSRP to spot price drift, missing tags, and out-of-stock stores — and click any store for full visit details.",
      "Compare Before & After shelf photos across repeat visits, browse audited aisle shots full-screen, and track rising competitor mentions, field promo alerts, and buyer-ready shopper quotes by market.",
    ],
  },
  {
    id: "2026-11-27qb",
    date: "November 27, 2026",
    title: "One-Click Buyer QBR Decks & PowerPoint Export",
    items: [
      "Generate co-branded Buyer QBR and Line-Review decks straight from Buyer Report or Photo Wall — featuring your national footprint map, 4-week POS lift, shelf compliance, shopper feedback themes, and pinned field photos.",
      "Share a live buyer link (with optional passcode and cost toggle) or export an editable 16:9 PowerPoint (.pptx) deck for PowerPoint, Keynote, and Google Slides.",
    ],
  },
  {
    id: "2026-11-27pr",
    date: "November 27, 2026",
    title: "Richer Program Reports, CSV Exports & Anywhere Ask Spark",
    items: [
      "Program Reports now includes period-over-period comparisons, metric switchers, expandable data tables, a sampling-to-sale funnel, and one-click CSV and executive brief exports.",
      "Open Ask Spark from any screen via Jump (⌘K), the mobile bar, or a store profile with tailored starter prompts, and review recaps faster using the slide-over Quick-Peek panel.",
    ],
  },
  {
    id: "2026-11-27pl",
    date: "November 27, 2026",
    title: "Refreshed Light Theme, Full-Screen Photos & Smoother Brand Switching",
    items: [
      "Shared request forms, email approval cards, and event share links now share Spark's clean, bright studio theme.",
      "Browse field photos full-screen in the Photo Gallery, view a cleaner light map on Schedule, and switch smoothly between brand workspaces across Reports & ROI, Retailer POS, Budget Pacing, and Demo Costs.",
    ],
  },
  {
    id: "2026-11-26st",
    date: "November 26, 2026",
    title: "Refreshed Spark Workspace & Recent Field Proof",
    items: [
      "Your Spark workspace now has a cleaner, calmer layout with a slimmer header bar and crisp, easy-to-scan KPI numbers across every dashboard and report.",
      "Your Dashboard now includes a Recent Field Proof strip highlighting your latest approved setup and sampling photos with store and date captions.",
    ],
  },
  {
    id: "2026-11-26ux",
    date: "November 26, 2026",
    title: "Streamlined Navigation, Collapsible Sidebar & Quick-Peek",
    items: [
      "Schedule, Photos, and Reports & ROI are organized into focused hubs with top sub-tabs, and you can collapse the desktop sidebar anytime with the [ key for extra viewing room.",
      "Click any row in My Requests or Approvals to open a slide-over Quick-Peek summary — view details, open store profiles, or jump to the full page without losing your place.",
      "Your Dashboard brings Weekly Velocity, Top Stores, By State, and SKU Mix into one clean tabbed view right beside your recommended Next Moves.",
    ],
  },
  {
    id: "2026-11-26oh",
    date: "November 26, 2026",
    title: "One-handed demo table controls on Field Check-In",
    staffOnly: true,
    items: [
      "Walk-up check-in recaps now show a live top completion bar (with a one-tap Jump to next link) so BAs can see exactly what's left before packing up.",
      "Photo buckets and quick photo slots (+ Setup, + Sampling Action, + Receipt) turn crisp green as shots finish uploading.",
      "Sample, SKU, and engagement count fields add +1, +5, and +10 quick-tap stepper pills for fast one-handed entry at the demo table.",
    ],
  },
  {
    id: "2026-11-26nl",
    date: "November 26, 2026",
    title: "Schedule in Plain English & Account Map Store Signals",
    items: [
      "Type a single sentence on Create Request — such as 'Every Fri & Sat in June from 12pm to 4pm at our top 5 Austin HEBs' — to match stores from your Account Map and preview a full multi-visit schedule ready to submit in one click.",
      "Approved recaps automatically highlight actionable Store Signals from field notes, including out-of-stock risks, buyer reorder leads, store manager contacts, and competitor promotions.",
      "Account Map adds an Out-of-Stock & Reorder Leads filter and a Store Signals panel with one-click partner follow-up email drafts, wave selection, and quick demo scheduling.",
    ],
  },
  {
    id: "2026-11-26wp",
    date: "November 26, 2026",
    title: "Plan Your Next Demo Wave in Ask Spark",
    items: [
      "Ask Spark can now draft an upcoming multi-store demo wave based on your conversion rates, sales volume, and overdue accounts — automatically skipping stores that already have a visit scheduled.",
      "Click Create wave right inside Ask Spark to open Account Map pre-loaded with those stores, recommended days, and peak hours — nothing submits until you review and confirm.",
      "Your weekly sampling chart now scales cleanly when a large event week spikes above regular retail weeks, keeping store-by-store trends easy to read.",
    ],
  },
  {
    id: "2026-11-26sc",
    date: "November 26, 2026",
    title: "Real-time setup & shelf photo coaching on Check-In",
    staffOnly: true,
    items: [
      "Walk-up check-in now coaches Table Setup, Event Setup / Footprint, and Display photos in addition to Shelf and Cooler shots — flagging blurry or dark captures, missing product on the setup, or labels turned away while the BA is still on site.",
      "Photo advisories now highlight warnings clearly under each thumbnail with one-tap Retake (camera), Replace (library), and Keep buttons, without ever blocking recap submission.",
    ],
  },
  {
    id: "2026-11-26ha",
    date: "November 26, 2026",
    title: "Interactive Charts, 1-Click Wave Planning & Rebook from Any Recap",
    items: [
      "Click any store bar to open its Store Profile, click any state bar to open your Account Map filtered to that state, and switch to Typical weeks scale whenever a big event week would flatten normal retail trends.",
      "Worth a Look and Where to Go Next now include direct Plan wave and Schedule demo buttons, and Account Map adds an Overdue 60+ days filter with one-click wave booking.",
      "Every recap detail page now includes Rebook store (pre-filled with venue, address, and store number) and Ask Spark, while Photo Wall lets you pin standout shots right from the corner of each photo.",
    ],
  },
  {
    id: "2026-11-26qa",
    date: "November 26, 2026",
    title: "Approvals Upcoming vs. Past-due triage, Recap QA checks, and workspace summaries",
    staffOnly: true,
    items: [
      "Approvals decodes full REQ numbers (REQ-1481 instead of base64 suffixes), splits Pending into All, Upcoming, and Past-due tabs, and adds a one-click Decline all past-due flow.",
      "Recap Quality now deducts points when audience sub-counts (such as willing + not willing) exceed total consumers sampled, and Photo buckets counts photos stored in matching template image fields.",
      "Client Summaries defaults to the active workspace (with All brands one click away), Staffing Board pins the venue column while scrolling and shows readable BA names (Dana B.), and Light-mode route loading skeletons no longer flash dark.",
    ],
  },
  {
    id: "2026-11-26ops",
    date: "November 26, 2026",
    title: "Field upload bar, Staffing Board scope, and DST-accurate imports",
    staffOnly: true,
    items: [
      "Field check-in recaps now pin a live status bar at the top when offline, uploading photos, or retrying failed uploads, with a one-tap Retry button.",
      "Staffing Board filters by client on the server when a workspace is picked, so busy multi-client weeks don't cut off shifts past the row cap.",
      "Bulk request spreadsheet imports convert venue wall-clock times using daylight-saving-aware time zones instead of a fixed offset.",
      "P&L and Field Sampling warnings now use high-contrast text in light mode, and Edit Event shows missing-field validation as an error.",
    ],
  },
  {
    id: "2026-11-26cal",
    date: "November 26, 2026",
    title: "Calendar Day, Week & Month Views + Click-to-Schedule",
    items: [
      "Switch smoothly between Day, Week, and Month views on Schedule, with easy scrolling on phones and full-day coverage for early-morning or evening events.",
      "Click any open time slot or Schedule demo to open a new request pre-filled with that date and time.",
    ],
  },
  {
    id: "2026-11-26req",
    date: "November 26, 2026",
    title: "Repeat Weekly Demos & Faster Request Editing",
    items: [
      "Use + Repeat weekly ×3 on Create Request to schedule three weekly visits at the same store in a single click.",
      "Address autocomplete carries exact store locations straight into new and edited requests, keeping local event times accurate year-round.",
    ],
  },
  {
    id: "2026-11-26up",
    date: "November 26, 2026",
    title: "Reschedule Upcoming Demos & Catch Missing Details Early",
    items: [
      "Upcoming demos that still need approval or a street address are clearly highlighted so details are easy to catch before event day.",
      "Scheduled upcoming events now include a Change date button right in the list and update immediately as soon as you save.",
    ],
  },
  {
    id: "2026-11-26app",
    date: "November 26, 2026",
    title: "Faster Approvals Filtering & Account Map Loading",
    items: [
      "Filter your Approvals queue by With photos or No photos and search by store, market, or program to review larger queues faster.",
      "Large store lists on your Account Map now load dramatically faster so you can explore coverage without waiting.",
    ],
  },
  {
    id: "2026-11-25mr",
    date: "November 25, 2026",
    title: "One receipt per photo",
    staffOnly: true,
    items: [
      "The check-in receipt upload now tells BAs to take one photo per receipt. If a photo still shows two or more receipts, they see a warning to photograph each one separately before they submit.",
      "Receipt checks flags any photo that holds several receipts (Several receipts in one photo), since only one of them is read. The receipt reader also no longer mistakes a store's savings total for the receipt total.",
    ],
  },
  {
    id: "2026-11-24tc",
    date: "November 24, 2026",
    title: "Talent search finds every BA",
    staffOnly: true,
    items: [
      "The search box on Talent now searches the whole roster, not just the BAs already on screen. Type a name, an email, or a phone number in any format. The roster loads 50 at a time, with Load more at the bottom.",
    ],
  },
  {
    id: "2026-11-24dw",
    date: "November 24, 2026",
    title: "Pick the Recaps date window from the chip",
    staffOnly: true,
    items: [
      "Click the 30 days chip on Recaps to switch to 60 days, 90 days, or All time. A recap waiting for review that is older than 30 days is one click away.",
    ],
  },
  {
    id: "2026-11-24sb",
    date: "November 24, 2026",
    title: "Staffing Board opens on your workspace",
    staffOnly: true,
    items: [
      "The Staffing Board's client picker starts on the workspace you're in, marked (this workspace). Pick All clients to see every brand's week, and switching workspaces moves the board with you.",
    ],
  },
  {
    id: "2026-11-24rc",
    date: "November 24, 2026",
    title: "Recaps catch answers that disagree before they go in",
    staffOnly: true,
    items: [
      "When a BA taps Submit on a check-in link, Spark now looks for answers that cannot both be right: a total sold of 0 next to lines that sold, sales with 0 people sampled, more first-time or brand-aware people than were sampled, more swag given out than was on hand, an end count that is not start minus given, spend that does not match the receipts, a clock that runs well past or short of the shift, and a number far above what this program usually reports.",
      "Each note sits under the field it is about, marked Likely error or Check this, with Fix and This is correct. Nothing blocks the recap: the BA can always confirm and submit.",
      "Reviewers see what the BA was asked under Review checks, in an Asked at submit block, so they can see at a glance that the BA confirmed 15 upgrades and 0 tins sold. The Needs review queue marks those recaps BA confirmed or BA check.",
    ],
  },
  {
    id: "2026-11-24am",
    date: "November 24, 2026",
    title: "Cleaner Store Names, Market Filters & Last Demo History on Account Map",
    items: [
      "Stores and retail chains on your Account Map now group cleanly by retailer name without extra visit dates cluttering the menu.",
      "Narrow your map by city and state with the Market filter, and see each store's most recent completed demo right on its card and list row.",
    ],
  },
  {
    id: "2026-11-24ui",
    date: "November 24, 2026",
    title: "Cleaner Layouts on Mobile & Smaller Screens",
    items: [
      "Your sidebar groups My Requests, Approvals, Plans, and Bulk Upload cleanly while keeping My Recaps and Photos in their own section.",
      "Mobile screens wrap cleanly into easy-to-scan cards without sideways scrolling, and page transitions feel smooth with no layout flicker.",
      "Search, status, filters, and sorting now sit together in one clean bar across your request and recap lists.",
    ],
  },
  {
    id: "2026-11-24ta",
    date: "November 24, 2026",
    title: "Talent shows phone and market for walk-ups",
    staffOnly: true,
    items: [
      "BAs who joined through a walk-up check-in link show their phone number and where they last worked (market and brand) instead of the internal checkin address. Search by phone in any format.",
      "Field sampling report: the samples headline is the sum of the SKU rows below it. When a week has no per-SKU counts it says which number it used instead.",
      "P&L and the photo wall print each event date once, in one format, and drop the date that walk-in event names repeat.",
      "Client view on Home counts recaps the way the brand does, approved only, so the preview shows the brand's numbers.",
    ],
  },
  {
    id: "2026-11-24tb",
    date: "November 24, 2026",
    title: "Consistent Dashboard Totals & Cleaner Field Photos",
    items: [
      "Your headline Consumers Sampled total matches your weekly chart for the exact same dates, counting approved recaps on the day each activation ran.",
      "Where engagements are only tracked on select events, they are clearly labeled Engagements Logged so your metrics stay easy to interpret.",
      "Dashboard photos load smoothly with clean placeholders, long shopper quotes expand cleanly with Show more, and your Timeline lists Upcoming, Today, Recapped, and Recap Pending events newest first.",
    ],
  },
  {
    id: "2026-11-24b",
    date: "November 24, 2026",
    title: "Click Any KPI to See How It's Calculated",
    items: [
      "Click any Program KPI tile to see exactly which approved recaps and fields add up to the headline figure.",
      "Recaps awaiting approval appear clearly as '+3 pending approval', and metrics not tracked for a program display 'Not tracked' instead of 0.",
    ],
  },
  {
    id: "2026-11-24a",
    date: "November 24, 2026",
    title: "Recap templates check their numbers before going live",
    staffOnly: true,
    items: [
      "Saving or creating a recap template now warns when a standard number (units sold, consumers sampled, and so on) has no field, or when a count like “How many shoppers took the upgrade?” would not be added to anything. Choose Save anyway, or Save and review mapping to jump to the mapping card.",
      "In a KPI tile's explanation, staff get a Fix mapping link straight to that form's mapping card.",
    ],
  },
  {
    id: "2026-11-23af",
    date: "November 23, 2026",
    title: "The queue is the page",
    staffOnly: true,
    items: [
      "Recaps has one search, and the number is labeled Engagements. Scan is one line: who, activation, date, status, and engagements. Cards, dates, export, map, select, pin, and jump are under More. The Recaps breadcrumb no longer repeats, and Scoring Clean clears once triage finishes.",
      "Master Tracker opens on Pending. Scheduled is the request count and matches All, not the rows in view. Sheet and export sit in one menu, and the file says how many rows it actually holds. All-time consumers, first-time, and products purchased stay on Insights.",
      "Account map opens on the map, coverage, and the store list. Each suggestion is one line. Retailers that differ only by capital letters are one chain, and a date is not a retailer. Select all stays off until the list is filtered. The account roster sits on one line next to the coverage chips.",
      "Walk-ups keeps this brand's standing code pinned, with a brand or code search. Photo buckets stay closed until you open the row. Codes are not reminted. Clock links stay the third tab.",
      "An empty Today keeps the sentence and links the recap, missing-recap, and approval queues, without the zero tiles. The Master Tracker count is quiet text, not an orange badge. A dot on your avatar means What's New is unseen.",
    ],
  },
  {
    id: "2026-11-23ae",
    date: "November 23, 2026",
    title: "Famus recaps end with a store sign-off",
    staffOnly: true,
    items: [
      "On a Famus recap, the form now ends with a store sign-off. The clerk types a first name and one last initial, then signs with a finger or a mouse.",
      "That name and signature stay on the recap. Staff and the client both see them when the recap is opened.",
    ],
  },
  {
    id: "2026-11-23ad",
    date: "November 23, 2026",
    title: "Check-in boxes say what to type",
    staffOnly: true,
    items: [
      "On a walk-up check-in link, every box under Who's working and Where are you working now has a label you can read before you tap it: first name, last name, mobile phone, email, and the store, venue, or market. The hint inside the box is dark text on white, so an empty box no longer hides what it's asking for.",
    ],
  },
  {
    id: "2026-11-23ac",
    date: "November 23, 2026",
    title: "Smarter Date Awareness in Ask Spark",
    items: [
      "Ask Spark understands relative questions like 'last month', 'this month', and 'which stores should we visit next month' using your current program year and exact Dashboard numbers.",
      "Every reply stays grounded exclusively in your brand's data and links directly to the Spark pages behind the numbers.",
    ],
  },
  {
    id: "2026-11-23b",
    date: "November 23, 2026",
    title: "Executive Brief at the Top of Program Reports",
    items: [
      "Your Program Report opens with a concise executive brief summarizing what worked across your selected date range, built from approved recaps.",
      "Shopper themes, competitor mentions, shelf highlights, and standout field photos sit right up top above the full performance charts.",
    ],
  },
  {
    id: "2026-11-23ab",
    date: "November 23, 2026",
    title: "Clearer Conversion Metrics & Top Store Highlights in Reports",
    items: [
      "Your Program Report KPI bar includes retail and on-premise Conversion Rate (units sold divided by consumers sampled) right alongside Purchase Intent.",
      "Monthly highlights spotlight your top-performing store's approved recaps, units sold, full shopper quotes, and best field photos — one clean shot per store and date.",
      "Samples handed out and competitor brand mentions are labeled clearly and consistently across every chart and table.",
    ],
  },
  {
    id: "2026-11-23x",
    date: "November 23, 2026",
    title: "The work sits above the controls",
    staffOnly: true,
    items: [
      "Recaps has one search. The number is labeled Engagements. Cards, dates, export, map, select, pin, and jump are under More.",
      "Master Tracker keeps the request count. All-time consumers, first-time, and products purchased stay on Insights. Export says how many rows are actually in the file.",
      "Account map opens on the map, coverage, and store list. Each suggestion is one line. Select all stays off until the stores are filtered.",
      "Walk-ups pins this brand's standing code and adds a brand or code search. Photo buckets stay closed until you open the row. Codes are not reminted.",
      "An empty Today links the recap, missing-recap, and approval queues. The Master Tracker count is quiet text, not a queue badge.",
    ],
  },
  {
    id: "2026-11-23aa",
    date: "November 23, 2026",
    title: "Standing Check-In Studio on Walk-ups",
    staffOnly: true,
    items: [
      "On Walk-ups → Standing codes, staff can edit programs, photo buckets, BA PDF/link materials, and location mode (store address vs market picker) without a setup workflow ticket.",
      "The live standing check-in code stays immutable once issued — Studio never remints or rotates it. Issue a code only when the brand has none yet.",
      "All standing codes across brands still list under the studio for copy/QR, including client-team twin links.",
    ],
  },
  {
    id: "2026-11-23z",
    date: "November 23, 2026",
    title: "Why a recap Needs Eyes, and confirm CSV guesses",
    staffOnly: true,
    items: [
      "On Needs review, each Needs Eyes recap now has one short line saying why. Clean rows stay quiet, and the Clean / Needs Eyes rules are unchanged. The line never approves or rejects a recap.",
      "Provider CSV import shows its column guesses and why. A header Spark only suggests stays off until you check it. Commit still waits for you.",
      "When a row matches more than one store, Spark lists those stores and why it will not pick one. Nothing is linked until you choose.",
    ],
  },
  {
    id: "2026-11-23y",
    date: "November 23, 2026",
    title: "One-click Send on Client summaries",
    staffOnly: true,
    items: [
      "On Client summaries, use Send to email a branded weekly or monthly write-up to brand recipients (prefills recap contacts + client users) instead of a blank mailto.",
      "Spark records who sent it and when, so you can see Sent on the row and Send again if needed.",
    ],
  },
  {
    id: "2026-11-23v",
    date: "November 23, 2026",
    title: "Auto-Drafted Buyer Deck Captions & Clearer Finance Queue Notes",
    items: [
      "Buyer Pitch Decks now draft polished photo captions and a concise sell-story from your best field photos, shopper feedback, and shelf highlights — while keeping all revenue and lift figures anchored to your verified report data.",
      "Exceptions in your Finance Queue now include a ready-to-share summary with key receipt details and suggested next steps for faster resolution.",
    ],
  },
  {
    id: "2026-11-23o",
    date: "November 23, 2026",
    title: "1-click attach walk-up recaps on Missing Recaps",
    staffOnly: true,
    items: [
      "On Missing Recaps, when a BA already filed a walk-up that uniquely matches a Tracker RECAP DUE row (same day and place), Spark shows a Walk-up match chip with Attach walk-up recap.",
      "Attach all safe matches links every high-confidence orphan in one tap — the same rules as the nightly link job, so ghost DUE rows clear without CLI.",
      "Walk-up filings still auto-link on submit when the match is unique; the Missing Recaps chips cover historical orphans that stayed unlinked.",
    ],
  },
  {
    id: "2026-11-23n",
    date: "November 23, 2026",
    title: "Nudge all overdue missing recaps in one click",
    staffOnly: true,
    items: [
      "On Missing Recaps, Nudge all overdue (24h+) pushes every BA on shifts overdue a day or more — same push as the per-row Nudge button, skipping anyone nudged in the last 12 hours.",
      "Each BA row shows when they were last nudged (cron or admin) so weekend clear-outs don't double-ping.",
    ],
  },
  {
    id: "2026-11-23w",
    date: "November 23, 2026",
    title: "Wider, Easier-to-Scan Recap Layout",
    items: [
      "Recap pages and shared recap links arrange Shift Overview, Brand Results, Shopper Feedback, and Follow-Up in a clean two-column layout right beside your field photos.",
    ],
  },
  {
    id: "2026-11-23t",
    date: "November 23, 2026",
    title: "Email Links Open Directly into the Right Brand",
    items: [
      "Links in Spark notifications and digest emails open straight into the matching brand workspace automatically — ideal when your team manages multiple brands.",
      "Improved light-mode text contrast across headers and Ask Spark panels for effortless reading.",
    ],
  },
  {
    id: "2026-11-23k",
    date: "November 23, 2026",
    title: "Headline Recap Metrics Front and Center",
    items: [
      "Engagements, Units Sold, Conversion, and Photos sit right beneath the recap title on desktop and mobile so key results are visible the moment you open a recap or shared link.",
    ],
  },
  {
    id: "2026-11-23q",
    date: "November 23, 2026",
    title: "Ask Spark Covers Shelf Compliance, Demo Costs, POS & Competitors",
    items: [
      "Ask Spark — along with your Claude and ChatGPT AI Connector — now answers questions about on-shelf compliance, demo cost rollups, retailer POS velocity and ROI, and competitor mentions from field recaps.",
      "Every figure matches your Spark reports directly, with workspace permissions keeping sensitive cost and POS data private to your brand team.",
    ],
  },
  {
    id: "2026-11-23d",
    date: "November 23, 2026",
    title: "Today's attention: denser queue + shared Discard",
    staffOnly: true,
    items: [
      "Today's attention on Home is now a compact tabbed queue — one-line rows with priority, primary action, and less vertical scroll so you can clear receipt checks, missing recaps, and unstaffed shifts faster.",
      "Use arrow keys / j k to move, Enter to open, and d to Discard. Discard (and Discard visible) clears that notice for every Ignite admin — not a private hide — so it stays gone on refresh for the whole team.",
    ],
  },
  {
    id: "2026-11-23g",
    date: "November 23, 2026",
    title: "Staff tools stay behind Admin view (including billing)",
    staffOnly: true,
    items: [
      "Brand clients can no longer open Ignite-only pages by typing the URL — Billing, Missing Recaps, Users, Chat, catalogs and the rest of the internal queue now show an admin-view notice instead of the screen.",
      "The Admin / Client toggle stays limited to Ignite staff and exact Spark Admin roles; Brand Admin accounts remain in client chrome and cannot flip the toggle by editing storage.",
    ],
  },
  {
    id: "2026-11-23h",
    date: "November 23, 2026",
    title: "More Accurate Upcoming & Pending Recap Statuses",
    items: [
      "Future scheduled activations never appear as overdue recaps — your Dashboard and request statuses only highlight completed past events waiting on a recap.",
      "Rescheduling an event immediately updates its status to reflect the new activation date.",
    ],
  },
  {
    id: "2026-11-23f",
    date: "November 23, 2026",
    title: "Finance queue: Unmatched cost / receipt filter",
    staffOnly: true,
    items: [
      "On Finance Queue, pick Unmatched cost / receipt in the exception filter — it matches API type unmatched_transaction and still includes legacy unmatched_cost rows.",
      "Link visit on those rows works the same as before once the filter finds them.",
    ],
  },
  {
    id: "2026-11-23m",
    date: "November 23, 2026",
    title: "Map this store: suggested match without the typing jank",
    staffOnly: true,
    items: [
      "Opening Map this store on an unmatched recap now suggests a store from the typed address (Places + OpenAI) with Confirm when confidence is high — you still confirm before it sticks.",
      "Searching while mapping no longer remounts the card on every keystroke, so focus and typing stay stable.",
    ],
  },
  {
    id: "2026-11-23e",
    date: "November 23, 2026",
    title: "Clean vs Needs Eyes photo triage on Needs review",
    staffOnly: true,
    items: [
      "On Needs review, staff can filter All / Clean / Needs Eyes so photo-ready recaps sort first and exceptions get eyes.",
      "Approve all Clean only lights up after triage finishes — pending or missing labels never count as Clean. Brand clients never see the pill or counts.",
    ],
  },
  {
    id: "2026-11-23s",
    date: "November 23, 2026",
    title: "AI aisle coach and Store Prep Kit on BA shift cards",
    staffOnly: true,
    items: [
      "When a BA uploads a shelf-bucket photo on check-in, Spark can nudge clearer aisle framing before they submit (non-blocking; works offline without blocking the shift).",
      "A Store Prep Kit card on check-in and booked job-board shifts pulls logistics, last shelf notes, SKUs, BA materials and stock-risk so ambassadors walk in prepared.",
    ],
  },
  {
    id: "2026-11-23a",
    date: "November 23, 2026",
    title: "Today's attention is staff-only (cleaner admin strip)",
    staffOnly: true,
    items: [
      "Brand clients no longer see Today's attention on the dashboard — ops queues stay Ignite-side.",
      "For staff, the strip groups by bucket with counts, a View all link, and compact action buttons.",
    ],
  },
  {
    id: "2026-11-23p",
    date: "November 23, 2026",
    title: "Live Photo Wall & Shareable Buyer Pitch Decks",
    items: [
      "Browse your in-store photos on the Photo Wall by retailer, market, and SKU, then pin standout shots straight into a Buyer Pitch Deck.",
      "Create a branded, shareable buyer link from Buyer Report — with optional passcode protection, expiration date, and cost visibility — ready for retail buyers to view with no login required.",
    ],
  },
  {
    id: "2026-11-23r",
    date: "November 23, 2026",
    title: "Automated Retailer POS Feeds & Monday Buyer Digests",
    items: [
      "Connect automated retailer POS feeds using built-in portal presets and review incoming drops alongside your import history on Retailer POS.",
      "Opt into a weekly Monday buyer digest right from Buyer Report with dedicated recipient controls.",
    ],
  },
  {
    id: "2026-11-23c",
    date: "November 23, 2026",
    title: "Cleaner Overlapping Events on Schedule Calendar",
    items: [
      "When multiple demos run during the same hour on your weekly Calendar view, event cards sit neatly side by side so times, stores, and markets stay easy to read.",
    ],
  },
  {
    id: "2026-11-23u",
    date: "November 23, 2026",
    title: "Onboarding marketing UTMs land in Close",
    staffOnly: true,
    items: [
      "Self-serve onboarding now captures utm_source, campaign and content from the signup link (held for 30 minutes) and sends them with the lead into Close, so Ignite can see which pricing/marketing path converted.",
    ],
  },
  {
    id: "2026-11-22w",
    date: "November 22, 2026",
    title: "Multi-Store Wave Booking & Slide-Over Store Profiles",
    items: [
      "Select multiple stores right on your Account Map to schedule a multi-store demo wave in one step — pick your event type, dates, start and end times, SKUs, and notes without exporting a spreadsheet.",
      "Click any store in My Requests, My Recaps, Approvals, or Reports to open its visit history, totals, products, and photos in a slide-over Store Profile without losing your current filters.",
      "Save persistent store notes — like parking tips, demo table setup, and manager check-in instructions — so details stay on hand for every future visit.",
    ],
  },
  {
    id: "2026-11-22j",
    date: "November 22, 2026",
    title: "Instant Workspace Switching & Faster Jump Search (⌘K)",
    items: [
      "If you manage multiple brands, switch workspaces instantly without losing your place on maps, schedules, lists, or reports.",
      "Press ⌘K (or Ctrl K) anywhere in Spark to search across pages, stores, requests, events, and recaps — or jump straight into starting a new request.",
      "Faster loading across dashboards, approvals, and reports with smoother background session handling while you work.",
    ],
  },
  {
    id: "2026-11-22r",
    date: "November 22, 2026",
    title: "Receipt spend auto-fill, pre-submit checks and Camera Roll",
    staffOnly: true,
    items: [
      "Uploading a receipt photo during a check-in recap now reads the receipt spend automatically and offers one-tap auto-fill beneath the spend box to accept or ignore.",
      "Before submit, the check-in recap warns the BA when a receipt shows the wrong store, the wrong date or a duplicate receipt already submitted on another recap.",
      "Shift and tally-sheet photo fields on mobile check-in now support uploading from Camera Roll as well as live camera capture.",
    ],
  },
  {
    id: "2026-11-22c",
    date: "November 22, 2026",
    title: "Live shift tap counter, offline clock and job board self-serve",
    staffOnly: true,
    items: [
      "While clocked in on a check-in link, BAs have an offline SKU sample and unit tap counter plus a shopper quote scratchpad that auto-fill the recap form at shift end.",
      "Standalone time-clock links (/clock/:token) now queue punches offline in back-of-store dead zones and send the original punch time once signal returns.",
      "Booked shifts on the job board (/jobs/:token) include .ics download and Google Calendar links with the shift's check-in and prep details.",
      "BAs can release a shift themselves on /jobs/:token more than 36 hours before start time with a reason, reopening the slot and notifying staffing; inside 36 hours, Spark directs them straight to staffing.",
    ],
  },
  {
    id: "2026-11-21s",
    date: "November 21, 2026",
    title: "BAs can fix a wrong store after clocking in",
    staffOnly: true,
    items: [
      "Once a BA has clocked in on a walk-up link, the check-in page shows the store and address the shift is logged at, with a “Wrong store? Fix it” link until their recap is filed. Time-sheet brands see “Wrong location? Fix it” with the address only.",
      "Tapping it uses the phone's location: “You're at 123 Main St. Is this where you're working?” The store name is filled in when Spark already knows a store there. The BA can search the brand's stores or type an address instead, including when location is off.",
      "If the chosen address is more than 1 km from the phone, the BA has to tap “I'm sure” before the shift moves, and the Walk-ups card says they did. The clock-in time, hours and mileage stay as they were.",
      "A store Spark has never seen is added to the brand's retailers once (never twice). The Walk-ups card shows “Store changed by BA from … to … at …”, and “New store created by the BA, not yet reviewed” with a link to rename or merge it.",
      "Only walk-in shifts the BA's own check-in started that nobody else is on can be moved. Scheduled events and shared shifts tell the BA to message their lead. If another walk-up is already open at the corrected store that day, the two are not merged.",
    ],
  },
  {
    id: "2026-11-21g",
    date: "November 21, 2026",
    title: "Easier to check in at a second location",
    items: [
      "After clocking out, the \"Check-in for another gig\" button now sits right under the time clock instead of at the bottom of the page, so BAs moving to a new store can find it.",
      "The \"Clocking in for a new shift? Tap here\" link is now dark text on every brand, so it no longer disappears on light brand colours.",
    ],
    staffOnly: true,
  },
  {
    id: "2026-11-21p",
    date: "November 21, 2026",
    title: "BAs can preview the recap before they clock in",
    staffOnly: true,
    items: [
      "The walk-up check-in page has a “Preview the recap” button. On a link with more than one program it appears once the BA picks their event type; on a single-program link it is there from the start. It opens every recap question in order (with the answer choices), which ones are required, and the photos to take. Nothing can be typed, and opening it doesn't check the BA in or start a shift.",
      "The preview starts with a “Before your shift” checklist built from the form: the numbers to keep count of, the answers to be ready for, and each photo section with how many to take.",
      "Shift confirmation and reminder emails now have a “Preview your recap” button that opens the same preview with no login, for that shift's program. The check-in link stays in the email, worded for the day of the shift.",
      "Once opened, the preview works with no signal on that phone. Time-sheet-only brands have no recap, so they don't get the button or the email link.",
    ],
  },
  {
    id: "2026-11-20p",
    date: "November 20, 2026",
    title: "BAs can fix a wrong program on the check-in page",
    staffOnly: true,
    items: [
      "On a walk-up link with more than one program, the check-in page now shows the BA's program with a “Wrong program? Change it” link until their recap is filed. They pick the right program, confirm, and get that program's recap form. Their clock-in, hours and location stay as they were.",
      "Answers that exist on both forms carry over, and photos are kept. A photo whose section isn't on the new form moves to Other photos. Switching to Retail Sampling asks for the store name if the shift doesn't have one.",
      "The BA can only switch a walk-in shift their own check-in started that nobody else is on. Scheduled events and shifts other BAs have joined tell them to message their lead instead.",
      "The Walk-ups card shows “Program changed by BA from … to … at …” when a BA switched.",
    ],
  },
  {
    id: "2026-11-20o",
    date: "November 20, 2026",
    title: "Walk-up recaps survive a bad connection",
    staffOnly: true,
    items: [
      "If a BA's phone loses signal while they submit a recap, the check-in page now keeps it on the phone and says so: “Saved on your phone — we'll send your recap when you have signal.” It retries on its own and has a Send now button. A blank or error page no longer makes it look like their answers are gone.",
      "If the page itself breaks, the BA sees “Your recap is saved on this phone” with Try again instead of a white screen, and staff get a note in the check-in issues log.",
      "A recap that is sent twice because the first answer never reached the phone is filed once.",
      "Walk-up links now require a full 10-digit cell number. If someone types a number that doesn't match but their name matches a BA who has worked the brand, the link asks “Is this you?” and shows the last two digits, so a typo doesn't create a second account.",
      "When a BA has to check in again on the same phone, the recap form offers to restore the answers and photos they had already entered.",
    ],
  },
  {
    id: "2026-11-20r",
    date: "November 20, 2026",
    title: "Receipt checks for staff",
    staffOnly: true,
    items: [
      "Spark now reads each receipt photo on a recap: store and store number, ticket, time, every line, fees, tax and total. It checks that the lines add up.",
      "A custom recap shows a Receipts panel (staff only) with what was read, the spend it adds up to, and any flags to look at.",
      "Flags cover the same receipt on two recaps, a receipt from a different store than the event, a clock-in of a few minutes on a recap that reports sales or consumers, a recap filed a week or more late by staff, and duplicate photos. Resolve each one with a short note.",
      "The new Receipt checks page (Recaps → Receipt checks) totals receipt spend for a brand and date range, each receipt counted once and split into brand product, other items, fees and tax, lists flagged recaps, and exports a CSV with one row per receipt for billing.",
      "Brand users never see flags or this page.",
    ],
  },
  {
    id: "2026-11-18c-1",
    date: "November 18, 2026",
    title: "One-Click Terms & Privacy Review",
    items: [
      "Review and accept Spark's Terms of Service, Acceptable Use Policy, and Privacy Policy in a single click at sign-in, with clear summaries whenever terms are updated.",
    ],
  },
  {
    id: "2026-11-19t",
    date: "November 19, 2026",
    title: "Time-sheet-only check-in links",
    staffOnly: true,
    items: [
      "A client's check-in link can now be a plain time clock. Workers enter their name and mobile number, Spark fills in their location from the phone, and they clock in and clock out. There's no recap step.",
      "If a worker turns location off, they type the address instead. These are event locations, so the link never asks for a store name.",
      "Nothing chases a recap for these shifts: no recap texts, and they never appear on Missing Recaps.",
      "The Timesheet page now shows each worker's phone, and a new Time sheet (per shift) download lists name, phone, date, location, clock in, clock out and hours for every confirmed shift.",
    ],
  },
  {
    id: "2026-11-19a",
    date: "November 19, 2026",
    title: "Walk-up links check the shift is today",
    staffOnly: true,
    items: [
      "When a BA's check-in would start a new walk-in event, the walk-up link now asks “Is your shift today?” first. If they tap No, it tells them to open the link when their shift starts, and nothing is created or clocked.",
      "Joining an event that's already on the tracker, filing a past-day recap and recap-only links don't ask.",
      "Short walk-in shifts, clocked in and out within 20 minutes, no longer get the “your recap isn't in yet” texts. Booked shifts still do.",
    ],
  },
  {
    id: "2026-11-18s",
    date: "November 18, 2026",
    title: "More Accurate Store Attribution on Your Dashboard",
    items: [
      "Field recaps match cleanly to the store and state where each retail demo ran, keeping your store-level and regional totals accurate across every dashboard and report.",
    ],
  },
  {
    id: "2026-11-18v",
    date: "November 18, 2026",
    title: "Festivals & Events Displayed by Venue Name",
    items: [
      "Your store performance charts list festivals and special events under their venue name — clearly labeled as venues so they stay distinct from retail stores.",
    ],
  },
  {
    id: "2026-11-18b-2",
    date: "November 18, 2026",
    title: "Sign In with Google for AI Connectors",
    items: [
      "Choose Continue with Google when connecting Claude, ChatGPT, or other AI apps to Spark for fast, secure workspace setup.",
    ],
  },
  {
    id: "2026-11-18c",
    date: "November 18, 2026",
    title: "Smart Search for Your Field Photos",
    items: [
      "Search your Photos library in plain English — like 'best crowd photos at Kroger in Texas' — and refine results with one-tap filters for shopper engagement, table setups, shelf displays, or signage.",
      "Hide blurry or dark shots in one click. Every photo shown comes exclusively from your brand's approved recaps.",
    ],
  },
  {
    id: "2026-11-17i",
    date: "November 17, 2026",
    title: "Launch a client: the new brand's products on the cloned form",
    staffOnly: true,
    items: [
      "When you launch a client from another brand's recap form, Products Sampled and any other product picker now list the new client's catalog, never the donor brand's products.",
      "The preview shows exactly which products each picker will offer and every label swap, including swaps inside answer choices. Choices like \"Full can\" are left alone.",
      "Launching without a catalog leaves those pickers empty and says so, instead of keeping the donor's products.",
    ],
  },
  {
    id: "2026-11-18b-1-2",
    date: "November 18, 2026",
    title: "Say your recap, and the form fills in",
    staffOnly: true,
    items: [
      "On the check-in recap, tap Record and talk through the shift. Spark fills in the whole form from what you said: counts, dropdowns, products, yes or no questions and notes.",
      "Recording now works on iPhone Safari too.",
      "Only empty boxes are filled. If you already typed an answer, it stays, and you can tap Replace to use what you said instead. Boxes filled by voice are marked so you can check them before you submit.",
      "Spark never guesses: anything you didn't mention stays blank. Recordings are turned into text and not kept.",
    ],
  },
  {
    id: "2026-11-18b-1-1",
    date: "November 18, 2026",
    title: "Hours check before payroll",
    staffOnly: true,
    items: [
      "Staff: the Payroll timesheet now checks each shift before you approve hours, and says how many need a look, such as \"7 of 212 shifts need a look\".",
      "It flags shifts worked past their booking, punches far from the store, shifts that overlap, recaps filed before the clock-out, auto-closed or hand-edited punches, and mileage above what GPS tracked. Each flag shows the facts and a suggested next step.",
      "Nothing is rejected for you. Mark a flag OK, reviewed and it stops asking unless the punches change. Turn on Needs a look to see only those BAs.",
    ],
  },
  {
    id: "2026-11-18r",
    date: "November 18, 2026",
    title: "Automatic Store Recommendations on Your Dashboard",
    items: [
      "Your Where to Go Next recommendations now update automatically as soon as recaps are approved, surfacing high-potential stores faster.",
    ],
  },
  {
    id: "2026-11-18i",
    date: "November 18, 2026",
    title: "Local Time Zone Accuracy in Insights",
    items: [
      "Last 7, 30, and 90-day date ranges in Insights align cleanly with your local time zone at every hour of the day.",
    ],
  },
  {
    id: "2026-11-17e-1",
    date: "November 17, 2026",
    title: "Complete List Loading & Clearer Status Messages",
    items: [
      "Long lists across your Dashboard, Schedule, My Requests, Approvals, Alerts, Reports, and Account Map load in full without truncation.",
      "Clear, friendly retry messages appear if you run several large exports back to back.",
    ],
  },
  {
    id: "2026-11-18b-1",
    date: "November 18, 2026",
    title: "Conversational Ask Spark on Your Dashboard",
    items: [
      "Chat with Ask Spark directly from your Dashboard to explore top-converting stores, upcoming priorities, and shopper feedback themes.",
      "Every answer draws strictly from your brand's verified Spark data with clickable source links, and stays read-only so you can explore freely.",
    ],
  },
  {
    id: "2026-11-18b",
    date: "November 18, 2026",
    title: "Product answers from brand documents and websites",
    staffOnly: true,
    items: [
      "Ambassadors: product questions on the check-in page are now also answered from the brand's uploaded documents and its own website, and each answer says where it came from, such as a product page or a sell sheet.",
      "Staff: on the BA product notes card under Walk-ups, Standing codes, add the brand's website, see every page and document Spark read, refresh them now, or exclude one. Your notes win when they disagree with the website.",
    ],
  },
  {
    id: "2026-11-18a-1",
    date: "November 18, 2026",
    title: "Actionable Store Recommendations & Weekly Alerts",
    items: [
      "Your Dashboard highlights Where to Go Next — surfacing top-converting stores worth revisiting alongside stores that need shelf or stock attention.",
      "Weekly Alerts give you concise heads-ups on stock gaps and notable shifts in store conversion, powered by your approved recaps.",
    ],
  },
  {
    id: "2026-11-17g-1",
    date: "November 17, 2026",
    title: "Shareable Campaign Recap Decks (PDF)",
    items: [
      "Download polished end-of-program recap decks right from your Program Report — complete with headline metrics, market coverage, shopper quotes, standout field photos, and recommended next steps.",
      "Visits with no product on hand are noted separately so your demo totals always match your Dashboard.",
    ],
  },
  {
    id: "2026-11-17h",
    date: "November 17, 2026",
    title: "Clearer Terms, Privacy Policy & Data Summary",
    items: [
      "Spark's updated Terms of Service, Privacy Policy, Acceptable Use Policy, and Brand Data Processing Summary are clearly organized and linked together for quick reference.",
    ],
  },
  {
    id: "2026-11-17g",
    date: "November 17, 2026",
    title: "Connect Spark to Claude or ChatGPT",
    items: [
      "Ask Claude or ChatGPT questions about your field program — including results, recaps, store performance, upcoming events, and pending approvals — using your Spark login via AI Connector in the sidebar.",
      "Connections are read-only, scoped strictly to your brand's data, protect ambassador privacy, and can be disconnected anytime.",
    ],
  },
  {
    id: "2026-11-17f-1",
    date: "November 17, 2026",
    title: "Month-by-Month Shopper Feedback Trends",
    items: [
      "Track how shopper themes and competitor mentions evolve over the last six months in Insights, showing whether each topic is rising, steady, or cooling alongside real shopper quotes.",
    ],
  },
  {
    id: "2026-11-18a",
    date: "November 18, 2026",
    title: "Product questions on the check-in page",
    staffOnly: true,
    items: [
      "Ambassadors: once you've checked in, ask a product question such as \"How much caffeine is in this?\" and get a short answer taken only from the brand's own notes. If the notes don't cover it, it says so — check with your lead.",
      "Staff: write each brand's BA product notes and see what ambassadors have been asking under Walk-ups, Standing codes.",
    ],
  },
  {
    id: "2026-11-17f",
    date: "November 17, 2026",
    title: "Clearer Geographic Performance Map",
    items: [
      "Your Geographic Performance map highlights active states with richer shading, on-map totals, and a ranked breakdown of each state's share.",
      "Regional programs automatically zoom into your active footprint, with a one-click option to view the full national map.",
    ],
  },
  {
    id: "2026-11-17e",
    date: "November 17, 2026",
    title: "Cleaner 7-Day Upcoming Schedule",
    items: [
      "Schedule presents your next 7 days in a clean day-by-day list showing start time, store, and address — highlighting only the events that still need attention.",
    ],
  },
  {
    id: "2026-11-17d",
    date: "November 17, 2026",
    title: "Spend needs a receipt photo",
    staffOnly: true,
    items: [
      "Ambassadors: if you enter product spend on a recap, add a photo of the receipt to the receipt group before you submit. The form tells you right away if it's missing.",
      "Staff editing a recap can still enter spend without a receipt.",
    ],
  },
  {
    id: "2026-11-17c",
    date: "November 17, 2026",
    title: "Self-Serve Event Rescheduling",
    items: [
      "Need a different day or time? Open any upcoming event and choose Change date — your Ignite team is notified immediately to confirm coverage.",
    ],
  },
  {
    id: "2026-11-17b",
    date: "November 17, 2026",
    title: "Smoother Multi-Brand Workspace Switching",
    items: [
      "If your account covers multiple brands, My Requests, Insights, Ask Spark, and event pages stay cleanly synced to whichever brand you have selected.",
    ],
  },
  {
    id: "2026-11-17",
    date: "November 17, 2026",
    title: "Unified Reporting Totals Across Spark",
    items: [
      "Your Dashboard, Campaign Report, shared links, and PDF exports all align on the same approved recap totals, keeping samples handed out cleanly separate from units sold.",
    ],
  },
  {
    id: "2026-11-16",
    date: "November 16, 2026",
    title: "Accurate Local Store Dates & Complete Schedules",
    items: [
      "Today, Schedule, and Calendar display every event on the local store date, no matter which time zone you're viewing from.",
      "Calendar and Upcoming views load your entire schedule in full with accurate daylight-saving event times.",
    ],
  },
  {
    id: "2026-11-15",
    date: "November 15, 2026",
    title: "Store Profiles, Shopper Themes, On-Shelf Summary & Plain-English Search",
    items: [
      "Dedicated Store Profiles: open any store from your Account Map, Reports, or recaps to view every visit, approved totals, products, shopper quotes, and field photos in one place.",
      "On-Shelf Summary & Shopper Insights: track on-shelf availability, price-tag visibility, shopper feedback themes, competitor mentions, and state-by-state top sellers across your Dashboard and Reports.",
      "Monthly Highlights & Worth a Look: spot your top-converting store of the month alongside automatic callouts for standout trends and regional activity.",
      "Plain-English Search & Chart Q&A: search recaps and requests naturally (like 'Texas Kroger events in October') or click Ask about this chart on any sampling graph.",
      "Smarter Maps & Faster Sign-In: sign in with Google, view clustered pins by store on your Account Map, and explore live daily events on the Today map.",
      "Best Photos First & Team Account Lists: Photos and Program Reports surface your strongest field shots first, charts track completed weeks cleanly, and uploaded account lists are shared across your entire team.",
    ],
  },
  {
    id: "2026-11-11",
    date: "November 11, 2026",
    title: "Light Mode, Custom Email Preferences & Activity History",
    items: [
      "Spark opens in crisp light mode by default — switch between Light and Dark anytime under Appearance in your account menu.",
      "Customize your Email Preferences to choose exactly which request updates, recap alerts, and digests you receive.",
      "Every request and event shows a clear activity history, and Program Reports include field photos, an activation map, and optional monthly email subscriptions.",
    ],
  },
  {
    id: "2026-11-10",
    date: "November 10, 2026",
    title: "Bulk Recap Approvals, Custom Report Ranges & Mobile Polish",
    items: [
      "Sign off on multiple recaps at once right from Approvals, and pick 30 days, 90 days, 6 months, year-to-date, or custom dates across Reports & ROI.",
      "Cleaner mobile navigation, clearer page titles, and larger, higher-contrast typography throughout Spark.",
    ],
  },
];

/** Legacy shared key — migrated once per audience when the tip id still matches. */
const LEGACY_KEY = "@spark.whatsNew.seen";

export function whatsNewSeenKey(isClient: boolean): string {
  return isClient ? "@spark.whatsNew.seen.client" : "@spark.whatsNew.seen.staff";
}

/** The entries this viewer may see: staff-only notes stay out of client view. */
export function whatsNewFor(isClient: boolean): WhatsNewEntry[] {
  return isClient ? WHATS_NEW.filter((e) => !e.staffOnly) : WHATS_NEW;
}

function readSeenId(isClient: boolean): string | null {
  const keyed = window.localStorage.getItem(whatsNewSeenKey(isClient));
  if (keyed != null) return keyed;
  // Pre-split key: only honor it for this feed when it matches this feed's tip,
  // so a client-mode mark does not clear a newer staff-only tip (and vice versa).
  const legacy = window.localStorage.getItem(LEGACY_KEY);
  const tip = whatsNewFor(isClient)[0]?.id;
  return legacy != null && tip != null && legacy === tip ? legacy : null;
}

export function hasUnseenWhatsNew(isClient = false): boolean {
  try {
    return readSeenId(isClient) !== whatsNewFor(isClient)[0]?.id;
  } catch {
    return false;
  }
}

export function markWhatsNewSeen(isClient = false): void {
  try {
    const latest = whatsNewFor(isClient)[0];
    if (!latest) return;
    window.localStorage.setItem(whatsNewSeenKey(isClient), latest.id);
  } catch {
    /* storage unavailable */
  }
}

/** Shortcuts that work today, grouped by where they apply. */
export const SHORTCUTS: { scope: string; keys: [string, string][] }[] = [
  {
    scope: "Anywhere",
    keys: [
      ["⌘K / Ctrl K", "Jump to recent workspace items, pages, stores, requests, or recaps"],
      ["⌘J / Ctrl J", "Open or close Ask Spark"],
      ["/", "Focus search on Requests or Recaps"],
      ["Esc", "Close a menu, drawer, or dialog"],
    ],
  },
  {
    scope: "Quick-Peek & Recaps",
    keys: [
      ["j / k or ↓ / ↑", "Step to next / previous item in Quick-Peek"],
      ["n", "Review next recap"],
      ["Enter", "Open the full request or recap"],
      ["?", "Recaps key help"],
    ],
  },
];

/** Shared inbox for the account-menu "Send feedback" mailto. */
export const FEEDBACK_RECIPIENTS = ["events@igniteproductions.co"];

/**
 * mailto: link for product feedback, pre-filled with the page the person was
 * on so a report is actionable without a back-and-forth.
 */
export function feedbackMailto(opts: {
  pageTitle: string;
  pageUrl: string;
  clientName?: string;
}): string {
  const subject = `Spark feedback — ${opts.pageTitle || "Spark"}`;
  const body = [
    "What happened, or what would make this better?",
    "",
    "",
    "—",
    `Page: ${opts.pageTitle}`,
    `Link: ${opts.pageUrl}`,
    opts.clientName ? `Client: ${opts.clientName}` : "",
  ]
    .filter((line, i) => i < 4 || line)
    .join("\n");
  return `mailto:${FEEDBACK_RECIPIENTS.join(",")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
