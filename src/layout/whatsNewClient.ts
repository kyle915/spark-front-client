/**
 * Client-visible "What's new" release notes.
 * Kept separate from staff-only ops notes in `whatsNew.ts` so brand browsers
 * never download internal ops/BA/OCR release notes.
 */
export type WhatsNewEntry = {
  id: string;
  date: string;
  title: string;
  items: string[];
  /** Ignite staff only: hidden in client view (brand users read this panel too). */
  staffOnly?: boolean;
};

export const CLIENT_WHATS_NEW: WhatsNewEntry[] = [
  {
    id: "2026-12-09s13",
    date: "December 9, 2026",
    title: "Brand Visual Studio Upgrades: Before/After Slider, Batch SKU Polish & Buyer Deck Cover Banners",
    items: [
      "Compare any generated SKU studio packshot against the original photo with an interactive Before/After split slider, plus a 1-click Undo button to restore the previous product image anytime.",
      "Clean up your full active product lineup in one click using the new Batch Polish All SKUs runner with live per-SKU progress inside Brand Kit → Visual Studio.",
      "Generate a 16:9 Buyer Proof Pack & Pitch Cover banner featuring your real product lineup — automatically displayed at the top of shared Retail Buyer Pitch Decks.",
    ],
  },
  {
    id: "2026-12-09s10",
    date: "December 9, 2026",
    title: "Brand Kit Visual Studio (SKU Packshots & Ideal Tasting Table Setup) & Public Live Demo",
    items: [
      "Added a new Visual Studio tab inside Brand Kit (plus quick links on every SKU card and the Brand Setup Wizard) — upload a phone photo of any bottle or can to generate a clean transparent studio packshot that immediately upgrades your Brand Kit, SKU Launch Scorecards, Store Dossiers, Buyer QBR Decks, and ambassador training guides.",
      "Generate a brand-specific Ideal Tasting Table Setup visual reference card directly from your active SKUs, target MSRP, and setup notes so field teams replicate your exact table, ice, cup, and product layout on every shift.",
      "Opened the interactive Meadowlark Botanicals live demo workspace directly from the Spark Showcase (Explore Live Demo) so prospective brands and partners can explore Program Reports, Store Profiles, Photo Wall, and Buyer QBR Decks with no sign-in required.",
    ],
  },
  {
    id: "2026-12-09s7",
    date: "December 9, 2026",
    title: "Editorial Empty-State & 404 Illustrations Across Spark",
    items: [
      "Added a cohesive set of lightweight transparent illustrations across Inbox Zero, Approvals, Upcoming & Schedule empty states, Photo Wall & Recaps, Account Map empty lists, and 404 / expired link pages — tuned to look crisp in both Light and Dark mode with zero layout shift.",
    ],
  },
  {
    id: "2026-12-09s6",
    date: "December 9, 2026",
    title: "Split-Pane Inbox Triage & Faster Home and Account Map Loads",
    items: [
      "Upgraded Inbox on desktop into a two-pane triage workspace — filter by All, Unread, or Needs Action in the left queue while reviewing full store details, approving or declining requests, marking items read, and advancing with j / k keys in the right pane without losing your place.",
      "Cut initial page download weight by over a third on Client Home and Account Map so core KPIs, field proof photos, and store maps render immediately while secondary sheets and filters load on demand.",
    ],
  },
  {
    id: "2026-12-09s5",
    date: "December 9, 2026",
    title: "Interactive Spark Product Showcase & Faster Recaps & Mobile Loads",
    items: [
      "Launched a public 4K scroll-driven Spark product showcase at /welcome and /showcase/ walking prospective brands through retail tastings, live shelf proof, and buyer reorder decks with direct workspace launch and walkthrough booking.",
      "Cut initial download weight by roughly a third on Event Recaps and mobile field links, and added database query indexes so large recap histories and event lists load faster.",
    ],
  },
  {
    id: "2026-12-08s4",
    date: "December 8, 2026",
    title: "Faster Reports, Activation Plans & Recap Page Loads",
    items: [
      "Cut initial download weight by more than half across Program Reports, Activation Plans, and Recap detail pages so headline metrics and tables open immediately while maps, charts, calendars, and secondary drawers stream in on demand.",
      "Reduced background downloads on sign-in and sped up large Recap list queries for snappier workspace navigation.",
    ],
  },
  {
    id: "2026-12-08s2",
    date: "December 8, 2026",
    title: "Live Calendar Feeds, Brand Setup Wizard, Portfolio Portal, Slack/Teams Alerts & Light/Dark Polish",
    items: [
      "Subscribe to your live activation schedule in Apple Calendar, Outlook, or Google Calendar using a private .ics / webcal feed directly from Calendar (with territory-aware filtering, 1-click link reset, and per-event Add to Calendar downloads).",
      "Brand admins now get an interactive 4-step Brand Setup Wizard (brand identity, SKUs, shopper FAQs, and team invites) paired with a dismissible progress card on Client Home, plus an upgraded multi-brand Portfolio Portal with unified schedules, store footprints, a cross-brand photo proof wall, billing rollups, CSV export, and printable QBR highlights.",
      "Scope weekly digests and recap emails by state or retailer in Email Preferences, connect Slack or Microsoft Teams channel webhooks with 1-click test cards, schedule recurring weekly or biweekly activation series in one step, and enjoy crisp Light and Dark mode contrast across date pickers, reports, plans, and dashboards.",
    ],
  },
  {
    id: "2026-12-08fm",
    date: "December 8, 2026",
    title: "Cleaner, Higher-Contrast Plans & Scorecard Layout",
    items: [
      "Redesigned the Field Marketing Plans table, monthly Scorecard cards, Calendar view, and Event Recaps list so status badges, recap pills, targets, and row details stay crisp and legible in both Light and Dark mode.",
      "Expanded the Plans table to full width with wider Activity and Event Name columns, aligned row actions onto one clean horizontal line without a floating overlay column, and tucked scorecard calculation rules into per-card info icons and an expandable helper.",
    ],
  },
  {
    id: "2026-12-08op",
    date: "December 8, 2026",
    title: "Faster App Loading, Direct Store Dossier Inquiries, Pipeline Tracking, Restock Requests & Workspace Sharing",
    items: [
      "Faster page loads across Client Home, Store Profiles, Program Reports, and Brand Kit, smoother dark and light theme consistency across popovers and menus, and clearer error recovery across the portal.",
      "Retail buyers can now submit inquiries directly inside Public Store Dossiers (with automatic inbox alerts), and your team can track every buyer inquiry from New through Contacted, Wave Booked, and Won on Client Home and inside Buyer Proof Packs.",
      "Request sample restock shipments in one click directly from Sample Stock with pre-filled case quantities and storage addresses, complete Rebook outcome tracking on Buyer Reports, split shared co-activation visit costs on Demo Costs, accept Workspace Invitations directly in Spark, and mint or revoke Shared Workspace Links from Brand Workspace.",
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
    id: "2026-12-07ph",
    date: "December 7, 2026",
    title: "Photo Gallery & Highlights Layout Fix",
    items: [
      "Fixed Photo Highlights, shelf photo grids, and photo gallery sheets across Program Reports and shareable reports where tall portrait photos stretched neighboring cards and left empty white space beneath captions.",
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
    id: "2026-12-07rh",
    date: "December 7, 2026",
    title: "Recaps Page Loading & Full Recap Link Fix",
    items: [
      "Fixed an issue that prevented the Recaps page from loading smoothly and stopped the Open full recap button inside Recap Quick Peek from opening the full recap page.",
      "Open full recap now opens directly on click and supports Cmd/Ctrl-click to open in a new tab.",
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
    id: "2026-12-07tr2",
    date: "December 7, 2026",
    title: "Brand Kit Tab Readability Fix",
    items: [
      "Fixed light-mode contrast on selected Brand Kit & Training tabs so the active tab label and icon stay clearly legible across light and dark themes.",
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
    id: "2026-12-07ai",
    date: "December 7, 2026",
    title: "Faster, Live-Streaming Ask Spark Answers & Deeper Reasoning",
    items: [
      "Ask Spark now streams answers live as they are written and displays real-time progress while reading your program metrics, store performance, and shopper feedback.",
      "Upgraded Ask Spark and campaign report summaries to a deeper reasoning tier so multi-step store comparisons, conversion trends, and demo wave recommendations are sharper and more reliable.",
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
    id: "2026-12-06p2",
    date: "December 6, 2026",
    title: "Inline Recap Feedback on Approvals & Read-Only Billing & Invoices",
    items: [
      "Approvals (/my-approvals) now shows published recaps awaiting your brand sign-off and lets you Approve or Request Changes / leave a note directly from each row or Quick Peek.",
      "Brand workspaces now include a read-only Billing & Invoices view in the sidebar so your team can review issued invoices, track open and paid balances, copy share links, and download PDFs anytime.",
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
    id: "2026-11-23v",
    date: "November 23, 2026",
    title: "Auto-Drafted Buyer Deck Captions & Clearer Finance Queue Notes",
    items: [
      "Buyer Pitch Decks now draft polished photo captions and a concise sell-story from your best field photos, shopper feedback, and shelf highlights — while keeping all revenue and lift figures anchored to your verified report data.",
      "Exceptions in your Finance Queue now include a ready-to-share summary with key receipt details and suggested next steps for faster resolution.",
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
    id: "2026-11-23h",
    date: "November 23, 2026",
    title: "More Accurate Upcoming & Pending Recap Statuses",
    items: [
      "Future scheduled activations never appear as overdue recaps — your Dashboard and request statuses only highlight completed past events waiting on a recap.",
      "Rescheduling an event immediately updates its status to reflect the new activation date.",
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
    id: "2026-11-18c-1",
    date: "November 18, 2026",
    title: "One-Click Terms & Privacy Review",
    items: [
      "Review and accept Spark's Terms of Service, Acceptable Use Policy, and Privacy Policy in a single click at sign-in, with clear summaries whenever terms are updated.",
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
