import { CLIENT_WHATS_NEW, type WhatsNewEntry } from "./whatsNewClient";
export type { WhatsNewEntry } from "./whatsNewClient";
export { CLIENT_WHATS_NEW } from "./whatsNewClient";

/**
 * Staff-only "What's new" entries. Combined with `CLIENT_WHATS_NEW` in exact
 * chronological order to build `WHATS_NEW`, while `TopbarInfoModal` only loads
 * `whatsNewClient.ts` for brand users.
 */
const STAFF_WHATS_NEW: WhatsNewEntry[] = [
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
    id: "2026-12-07tr2o",
    date: "December 7, 2026",
    title: "Light-Mode Contrast Polish on Brand Kit Tabs & Compliance Verify Controls",
    staffOnly: true,
    items: [
      "Switched active Brand Kit & Training tab pills and BA Compliance Vault Verify buttons to `--spark-on-accent` so selected buttons stay crisp white-on-charcoal in light mode and dark-on-light in dark mode.",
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
    id: "2026-11-29eo",
    date: "November 29, 2026",
    title: "Consistent Escape Handling Across Admin Trackers, Staffing & Ops Modals",
    staffOnly: true,
    items: [
      "Extended LIFO Escape and outside-click dismissal across Master Tracker menus and quick-edit overlays, Staffing Board pickers, Job, Plan, Goal, Receipt, Billing, Team, Knowledge Base, and Weekly Summary dialogs — each guarding in-flight saves so active mutations cannot be dismissed mid-request.",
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
    id: "2026-11-27sb",
    date: "November 27, 2026",
    title: "Admin-only Sample Brand Sandbox preview",
    staffOnly: true,
    items: [
      "Ignite admins can preview the read-only Sample Brand Sandbox (/sandbox — linked from Settings and Setup Guide) powered by fictional brand Meadowlark Botanicals and made-up retailer, store, and competitor data ahead of a future public launch.",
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
    id: "2026-11-23u",
    date: "November 23, 2026",
    title: "Onboarding marketing UTMs land in Close",
    staffOnly: true,
    items: [
      "Self-serve onboarding now captures utm_source, campaign and content from the signup link (held for 30 minutes) and sends them with the lead into Close, so Ignite can see which pricing/marketing path converted.",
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
    staffOnly: true,
    items: [
      "After clocking out, the \"Check-in for another gig\" button now sits right under the time clock instead of at the bottom of the page, so BAs moving to a new store can find it.",
      "The \"Clocking in for a new shift? Tap here\" link is now dark text on every brand, so it no longer disappears on light brand colours.",
    ],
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
    id: "2026-11-17d",
    date: "November 17, 2026",
    title: "Spend needs a receipt photo",
    staffOnly: true,
    items: [
      "Ambassadors: if you enter product spend on a recap, add a photo of the receipt to the receipt group before you submit. The form tells you right away if it's missing.",
      "Staff editing a recap can still enter spend without a receipt.",
    ],
  },
];

const WHATS_NEW_ORDER: readonly string[] = [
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
  "2026-12-07wao",
  "2026-12-07ph",
  "2026-12-07tfo",
  "2026-12-07tf",
  "2026-12-07teo",
  "2026-12-07te",
  "2026-12-07tdr",
  "2026-12-07tdo",
  "2026-12-07td",
  "2026-12-07tco",
  "2026-12-07tc",
  "2026-12-07rho",
  "2026-12-07rh",
  "2026-12-07tbo",
  "2026-12-07tb",
  "2026-12-07hfo",
  "2026-12-07hf",
  "2026-12-07cdo",
  "2026-12-07cd",
  "2026-12-07t2p",
  "2026-12-07t2o",
  "2026-12-07t2",
  "2026-12-07tr2o",
  "2026-12-07tr2",
  "2026-12-07tro",
  "2026-12-07tr",
  "2026-12-07r3o",
  "2026-12-07r2o",
  "2026-12-07r2",
  "2026-12-07skuo",
  "2026-12-07sku",
  "2026-12-07aio",
  "2026-12-07ai",
  "2026-12-06mr",
  "2026-12-06p3",
  "2026-12-06p3o",
  "2026-12-06p2",
  "2026-12-06p2o",
  "2026-12-06p1",
  "2026-12-06p1o",
  "2026-12-06rs",
  "2026-12-06pr",
  "2026-12-06ba",
  "2026-12-06op",
  "2026-12-06in",
  "2026-12-06pl",
  "2026-12-06ch",
  "2026-12-05ux",
  "2026-12-05ops",
  "2026-12-05gpo",
  "2026-12-05ds",
  "2026-12-05dso",
  "2026-12-05lv",
  "2026-12-05lvo",
  "2026-12-04cb",
  "2026-12-04cbo",
  "2026-12-04ex",
  "2026-12-04exo",
  "2026-12-04pdf",
  "2026-12-04pdfo",
  "2026-12-04p2",
  "2026-12-04p2o",
  "2026-12-04pf",
  "2026-12-04po",
  "2026-12-04bp",
  "2026-12-04ux",
  "2026-12-04op",
  "2026-12-03sc",
  "2026-12-02rc",
  "2026-11-29mp",
  "2026-11-29cp",
  "2026-11-29ws",
  "2026-11-29eo",
  "2026-11-29ce",
  "2026-11-29bk",
  "2026-11-29ui",
  "2026-11-29op",
  "2026-11-28am",
  "2026-11-28pf",
  "2026-11-28fc",
  "2026-11-28cd",
  "2026-11-28af",
  "2026-11-27hk",
  "2026-11-27er",
  "2026-11-27ah",
  "2026-11-27sg",
  "2026-11-27sb",
  "2026-11-27sv",
  "2026-11-27sh",
  "2026-11-27qb",
  "2026-11-27pr",
  "2026-11-27pl",
  "2026-11-26st",
  "2026-11-26ux",
  "2026-11-26oh",
  "2026-11-26nl",
  "2026-11-26wp",
  "2026-11-26sc",
  "2026-11-26ha",
  "2026-11-26qa",
  "2026-11-26ops",
  "2026-11-26cal",
  "2026-11-26req",
  "2026-11-26up",
  "2026-11-26app",
  "2026-11-25mr",
  "2026-11-24tc",
  "2026-11-24dw",
  "2026-11-24sb",
  "2026-11-24rc",
  "2026-11-24am",
  "2026-11-24ui",
  "2026-11-24ta",
  "2026-11-24tb",
  "2026-11-24b",
  "2026-11-24a",
  "2026-11-23af",
  "2026-11-23ae",
  "2026-11-23ad",
  "2026-11-23ac",
  "2026-11-23b",
  "2026-11-23ab",
  "2026-11-23x",
  "2026-11-23aa",
  "2026-11-23z",
  "2026-11-23y",
  "2026-11-23v",
  "2026-11-23o",
  "2026-11-23n",
  "2026-11-23w",
  "2026-11-23t",
  "2026-11-23k",
  "2026-11-23q",
  "2026-11-23d",
  "2026-11-23g",
  "2026-11-23h",
  "2026-11-23f",
  "2026-11-23m",
  "2026-11-23e",
  "2026-11-23s",
  "2026-11-23a",
  "2026-11-23p",
  "2026-11-23r",
  "2026-11-23c",
  "2026-11-23u",
  "2026-11-22w",
  "2026-11-22j",
  "2026-11-22r",
  "2026-11-22c",
  "2026-11-21s",
  "2026-11-21g",
  "2026-11-21p",
  "2026-11-20p",
  "2026-11-20o",
  "2026-11-20r",
  "2026-11-18c-1",
  "2026-11-19t",
  "2026-11-19a",
  "2026-11-18s",
  "2026-11-18v",
  "2026-11-18b-2",
  "2026-11-18c",
  "2026-11-17i",
  "2026-11-18b-1-2",
  "2026-11-18b-1-1",
  "2026-11-18r",
  "2026-11-18i",
  "2026-11-17e-1",
  "2026-11-18b-1",
  "2026-11-18b",
  "2026-11-18a-1",
  "2026-11-17g-1",
  "2026-11-17h",
  "2026-11-17g",
  "2026-11-17f-1",
  "2026-11-18a",
  "2026-11-17f",
  "2026-11-17e",
  "2026-11-17d",
  "2026-11-17c",
  "2026-11-17b",
  "2026-11-17",
  "2026-11-16",
  "2026-11-15",
  "2026-11-11",
  "2026-11-10"
];

const BY_ID = new Map<string, WhatsNewEntry>(
  [...STAFF_WHATS_NEW, ...CLIENT_WHATS_NEW].map((entry) => [entry.id, entry]),
);

export const WHATS_NEW: WhatsNewEntry[] = WHATS_NEW_ORDER.map((id) => BY_ID.get(id)).filter(
  (entry): entry is WhatsNewEntry => entry !== undefined,
);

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
