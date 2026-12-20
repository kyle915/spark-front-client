/**
 * Recent client-visible "What's new" release notes (latest releases).
 * Loaded first when a brand user opens "What's new"; older history stays in
 * whatsNewClientArchive.ts until the user expands earlier notes.
 */
export type WhatsNewEntry = {
  id: string;
  date: string;
  title: string;
  items: string[];
  /** Ignite staff only: hidden in client view (brand users read this panel too). */
  staffOnly?: boolean;
};

export const RECENT_CLIENT_WHATS_NEW: WhatsNewEntry[] = [
  {
    id: "2026-12-20s95",
    date: "December 20, 2026",
    title: "Faster Executive Snapshots, Pay-Online Ready Invoices & Easier Reading",
    items: [
      "Executive dashboard presets & snapshots — Switch quickly between MTD, QTD, YTD, and Full Program views on your dashboard, then share a filtered executive snapshot link in one click.",
      "Smoother invoices, shared links & cohort views — Open invoices now support online checkout when enabled, shared workspace links sync reliably from the server with clear status labels, and retailer reports highlight stores awaiting baseline data.",
      "Faster loading & clearer small labels — Replaced duplicate date-picker code, trimmed unused styles, reduced redundant data refreshes, and raised the smallest remaining captions and badges across Spark for comfortable reading.",
    ],
  },
  {
    id: "2026-12-20s94",
    date: "December 20, 2026",
    title: "Accurate Dates, Safer Shared Comments & Accessible Leave-Behinds",
    items: [
      "Accurate calendar dates on shared links — Shared invoices, recaps, and approval lists now display exact event and due dates without shifting a day early in US time zones.",
      "Safer comment & copy feedback — Shared recap comments keep your draft intact if sending fails, copy buttons only confirm when copying succeeds, and multiple copy buttons reset cleanly on their own.",
      "Stronger contrast & keyboard navigation — Improved readability and focus outlines across buyer action cards, photo galleries, pitch decks, maps, and request forms, and replaced broken brand logo boxes with clean initials.",
    ],
  },
  {
    id: "2026-12-20s93",
    date: "December 20, 2026",
    title: "Cleaner Dashboards, Readable Calendars & Clearer Recap Totals",
    items: [
      "Clearer recap totals & photo previews — Recap cards now show accurate engagement counts for dry demos, avoid duplicate status badges, display blurred previews on extra photo tiles, and explain channel recap counts beside event totals on Reports.",
      "Easier-to-read calendars & navigation — Busy calendar days now stack shifts vertically with a quick view popover for extra shifts, Schedules keep navigation headings consistent, and the mobile navigation bar shows exact recap counts.",
      "Calmer error screens & better contrast — Friendly error messages keep technical details tucked away, broken brand logos fall back cleanly to crisp initials, and dark mode contrast is clearer on switches, shortcuts, and photo badges.",
    ],
  },
  {
    id: "2026-12-20s90",
    date: "December 20, 2026",
    title: "More Legible Labels & Smoother Decimal Entry Across Billing and Recaps",
    items: [
      "Easier-to-read labels across Spark — Raised the smallest badges and captions on recaps, receipts, calendars, brand comparison tables, and request forms to a clearer, more legible size.",
      "Smoother decimal entry on international keyboards — Numeric fields across billing, receipts, recap numbers, and search filters now accept comma decimals cleanly alongside standard periods.",
    ],
  },
  {
    id: "2026-12-19s86",
    date: "December 19, 2026",
    title: "Clearer Mobile Readability, Unified AI Chat Styling & Smoother Loading",
    items: [
      "More legible mobile labels — Raised tiny text across Training Hub and field prep screens so captions, headers, and status notes read comfortably on phones.",
      "Cohesive Ask Spark & shared recaps — Aligned Ask Spark popovers, brand chat panels, shared recap frames, and report alert cards to the same quiet rounded hierarchy and sentence-case labels.",
      "Smoother loading & transitions — Replaced the remaining pulsing skeleton boxes across custom recaps, plans, pitch decks, and forms with directional shimmers and tightened hover transitions.",
      "Sharper alignment & button contrast — Locked KPI figures like Conversion % onto the same horizontal row as animated counters, removed stray mobile dividers above Home KPIs, and fixed button text contrast on the floating shared recap sign-off bar.",
    ],
  },
  {
    id: "2026-12-19s85",
    date: "December 19, 2026",
    title: "Quieter Typography, Calmer Loading & Cleaner Shared Reports",
    items: [
      "Calmer report & pitch styling — Replaced loud all-caps labels and nested rounded boxes across shared buyer decks, store dossiers, plans, and onboarding pages with quieter sentence-case headings, consistent corner radii, and simple divider lines.",
      "Smoother loading & clearer empty states — Replaced pulsing loading boxes on Reports and KPI cards with subtle directional shimmers, and switched filtered empty views on Recaps and Field Marketing to concise two-line messages with clear reset buttons.",
      "Crisper copy & fewer competing pills — Shortened page subtitles, trimmed unnecessary punctuation, and switched routine status labels to quiet dots so real exceptions stand out immediately.",
    ],
  },
  {
    id: "2026-12-19s84",
    date: "December 19, 2026",
    title: "More Reliable Account Actions & Automatic Session Refresh",
    items: [
      "Smoother session continuity — Goal lists, team removals, notifications, and request cancel or delete actions now share one reliable connection path that refreshes expired sessions automatically and keeps workspace context attached.",
    ],
  },
  {
    id: "2026-12-18s83",
    date: "December 18, 2026",
    title: "AI Tool Usage Insights, On-Demand Finance Refresh & More Reliable Tracker Actions",
    items: [
      "Per-tool AI usage breakdown — Your AI Connector page now shows 30-day call totals, error rates, and average response times for each connected tool so teams can track usage clearly.",
      "On-demand finance queue refresh — Finance review queues now include a one-click Refresh queue button to re-evaluate open exceptions immediately after updates.",
      "Smoother Request Tracker approvals — Approving single or pending requests in the tracker now keeps row statuses synced consistently across the page without stale views.",
    ],
  },
  {
    id: "2026-12-18s82",
    date: "December 18, 2026",
    title: "Smoother Mobile Navigation, Faster Request & Recap Reviews & Cleaner Shared Reports",
    items: [
      "Full approval & decline parity — Brand users can now decline pending requests directly from the request detail page using the same quick reason picks as My Approvals, and the Request Tracker only shows brand-relevant actions.",
      "Unified shared reports & quick handoffs — Shared recaps, campaign reports, program decks, invoices, pitches, and photo albums now share a clean Copy link and Print or Save PDF header, and recommended actions and low-stock views open prefilled request forms.",
      "Sharper mobile header & live badges — Mobile views now show the active page title, a one-tap brand switcher, and live recap badge counts on the bottom dock, while fixed workspace invite and report links remove broken redirects.",
      "Direct Brand Hub, audit trail & client recap review — Brand Kit now links straight to your live Training Hub, Workspace shows a searchable activity feed, and approved-report settings and download buttons are easier to reach from recap galleries.",
    ],
  },
  {
    id: "2026-12-18s81",
    date: "December 18, 2026",
    title: "Clearer Preview Labels Across Dashboards & Smoother Mobile Demo Views",
    items: [
      "Preview data labels across more views — Sample weekly summaries, recommendations, and campaign plans now carry the same quiet Preview data badge so review items are always easy to distinguish from live results.",
      "Smoother mobile demo height — Fixed viewport height behavior on the interactive demo page so mobile browsers no longer shift layout as address bars collapse.",
      "Clearer Field Marketing access messages — Removed outdated single-brand wording from access and login error messages.",
    ],
  },
  {
    id: "2026-12-18s80",
    date: "December 18, 2026",
    title: "Faster Cached Brand Logos Across Every Page",
    items: [
      "Instant repeat logo loads — Bundled brand marks now cache directly at the edge so logos appear immediately as you switch views and open shared reports.",
    ],
  },
  {
    id: "2026-12-18s79",
    date: "December 18, 2026",
    title: "More Reliable Brand Logos, Cleaner Exports & Clear Preview Badges",
    items: [
      "First-party brand logos — Brand logos across workspaces, pickers, and documents now load directly from Spark instead of third-party sites so icons stay fast and reliable.",
      "Brand-scoped Field Marketing exports — Downloading a Field Marketing schedule now names the file after your brand instead of a generic placeholder.",
      "Clear preview data labels — Sample events created during workspace reviews now display a quiet Preview data badge so they are easy to tell apart from live activations.",
    ],
  },
  {
    id: "2026-12-18s78",
    date: "December 18, 2026",
    title: "Field Marketing Switch on Home & Expanded Program Tracking",
    items: [
      "Direct Field Marketing view on Home — Switching between Retail sampling and Field marketing at the top of Home now loads your monthly field marketing scorecard, regional filters, and attached event recaps right away.",
      "Cleaner regional team labels — Brands using regional field teams now see clean market tabs and summaries without blank contact placeholders.",
    ],
  },
  {
    id: "2026-12-17s77",
    date: "December 17, 2026",
    title: "Stronger Account Security, Smoother Sessions & Safer Exports",
    items: [
      "Smarter session stability — Brief connection hiccups no longer sign you out unexpectedly, while resetting a password or deactivating a team member ends old sessions immediately.",
      "Safer links & spreadsheet exports — External tracking links, shared documents, and spreadsheet downloads now include extra safety checks, and shared report and invite links keep private URLs out of browser referrers.",
      "One-tap saved info controls — Public event booking forms now clear remembered contact details automatically after two weeks and include a quick Clear saved info option for shared devices.",
    ],
  },
  {
    id: "2026-12-14s72",
    date: "December 14, 2026",
    title:
      "One-Click Chart Briefs, Mobile Product & Shelf Cards, Quick Date & Shift Presets & Faster Report Loads",
    items: [
      "Performance chart briefs & exports — Switched channel and breakdown views on the main performance stage to smooth sliding tabs, and added one-click Copy Brief and CSV download actions right in the chart header.",
      "Mobile Product, Shelf & Rebate cards — SKU Scorecard, Shelf & Voice, Rebates & Trial, and Field Sampling now switch cleanly to stacked mobile cards on phones, alongside campaign status tabs and a Copy Field Brief summary.",
      "Faster date, time & address pickers — Added Today, Tomorrow, and +7d date chips, one-click common demo time presets, full keyboard address navigation, and crisp light and dark contrast across shared form pickers.",
      "Instant Plan briefs & report preloading — Added one-click Copy Plan Brief and mobile list cards on Plans, while hovering Rebates, Field Sampling, and People links now preloads data quietly before you click.",
    ],
  },
  {
    id: "2026-12-14s71",
    date: "December 14, 2026",
    title:
      "Mobile Store & POS Cards, Batch Curated Photo Wall Pinning, Cleaner Forms & Faster Tab Switching",
    items: [
      "Mobile Store & POS analytics — Buyer Report, Retailer POS, and Workspace & Agencies now switch cleanly to stacked mobile cards on phones and tablets with smooth sliding filter tabs.",
      "Batch photo curation & wall links — Curated Photo Wall now adds multi-select pinning for buyer decks, batch ZIP downloads, sliding date tabs, and one-click shareable filtered links.",
      "Consistent forms & directory tables — Shared text fields, toggle switches, table headers, status chips, and pagination controls have been refreshed across Spark for clearer readability.",
      "Faster report navigation — Hovering between Buyer Report, Retailer POS, Demo Costs, and Curated Photo Wall now preloads the next tab quietly while heavier sheets stay unloaded until opened.",
    ],
  },
  {
    id: "2026-12-14s70",
    date: "December 14, 2026",
    title:
      "Faster Ask Spark Answers, Mobile Budget & Cost Cards, Smarter Help Tickets & Snappier Page Loads",
    items: [
      "Faster Ask Spark answers — Multi-metric comparisons and store planning questions now gather your underlying program figures in parallel so detailed answers arrive noticeably sooner.",
      "Budget pacing & demo costs on mobile — Budget Pacing, Demo Costs, and Finance views now switch cleanly to stacked mobile cards on phones and tablets with smooth sliding filter tabs.",
      "Context-aware Help & Support — Opening a support request now lets you pick a category tab, search recent tickets, and optionally include your current workspace and page details so our team can help faster.",
      "Snappier charts & sample stock — Performance charts, Sample Stock, and financial views now load lighter on first open and warm up faster as you hover between navigation tabs.",
    ],
  },
  {
    id: "2026-12-14s69",
    date: "December 14, 2026",
    title:
      "Full-Screen Present Mode, Saved Recap & Photo Filter Links, Faster Jump Search & Calendar Approvals",
    items: [
      "Present mode for live reviews — Added a one-click Present mode on Home and Reports that hides navigation clutter for screen-sharing and keeps a compact period switcher and summary copy bar within reach.",
      "Saved Recap & Photo views — Pin your favorite filtered views on My Recaps and Photos and copy a shareable filtered link in one click so teammates land on the exact same market, retailer, or channel slice.",
      "Smarter Jump command bar — Opening Jump now offers quick scope tabs for Pages, Stores, Recaps, and Requests alongside instant theme, presentation, and link shortcuts.",
      "Email approvals & portfolio triage — Request approval links now include one-click calendar downloads and quick decline notes, Shared Visit links lock to branded light paper, and multi-brand Portfolios add mobile cards and a Needs Attention filter.",
    ],
  },
  {
    id: "2026-12-14s68",
    date: "December 14, 2026",
    title:
      "Instant Notification Bell, Tabbed Email & Channel Preferences, Live Brand Contrast Preview & Editorial Policy Pages",
    items: [
      "Notification bell — Reopening your notification bell now shows recent updates right away while refreshing quietly in the background, with zero loading flash between opens.",
      "Email & channel preferences — Organized Email Preferences into focused tabs for Email Alerts, Digest Territory, and Team Channels with smoother toggle switches and cleaner Slack or Teams test actions.",
      "Home & data exports — Recommended Actions now holds its space cleanly as Home loads, Deeper Performance Breakdown expands smoothly, and Brand Data Pack exports let you switch date windows in one click.",
      "Brand theme & legal pages — Added live paper-contrast previews when picking brand accent colors, refreshed Workspace Invitations, and redesigned Terms, Privacy, and Data Processing pages in an easy-to-read layout with a sticky contents rail.",
    ],
  },
  {
    id: "2026-12-13s67",
    date: "December 13, 2026",
    title: "Seamless Buyer Inquiries on Shared Links, Branded Reports & Photo Albums, Accurate Weekly Drill-Downs & Crisp Mobile Forms",
    items: [
      "Shared Recap and Campaign Report links now route buyer follow-up inquiries cleanly with brand logos, light-paper brand accents, and clear booking prefill copy; Pitch Decks, Photo Albums, and Invoices now stay locked to crisp light paper with smoother mobile slide jumping, passcode visibility and cooldown recovery, full 48-photo album support, and cleaner PDF prints.",
      "Shared Program pages now filter photography accurately when you click a market pill, and Store Dossiers now highlight door-level consumer rebate redemptions alongside compact mobile Export menus.",
      "Weekly activation charts on Reports now drill down cleanly into the exact selected week on your tracker, Client Approvals counts match your sign-off queue right away inside a wider right-hand Home drawer, Ask Spark evidence links jump directly to your Home Performance and Recommended Actions sections, and sub-report metric tips stay framed cleanly on mobile.",
      "External activation request forms now keep Submit interactive with instant mobile ZIP-code guidance and scroll-to-field prompts, completed brands no longer see a persistent Workspace Setup bar, and photo comparisons close cleanly with Escape.",
    ],
  },
  {
    id: "2026-12-13s66",
    date: "December 13, 2026",
    title: "Calmer Dark Mode, Crisp Light-Paper Buyer Links, Cleaner Home & Account Map Waves, Smarter Ask Spark Threads & Mobile Ergonomics",
    items: [
      "Refreshed dark mode with calm emerald status indicators (retiring legacy neon highlights), locked every shared buyer campaign report, recap, store dossier, and program link onto crisp light paper even when previewed from dark mode, and matched cold-boot skeletons to the real workspace layout with zero mobile header seams.",
      "Simplified Client Home with cleaner 2-column mobile field photo grids and labeled Pin/Share actions, tidier Recommended Actions rows without duplicate headers or nested tabs, smarter empty-state onboarding for new programs, and crisper KPI header tiles free of tiny inline sparkline clutter.",
      "Upgraded Ask Spark with grounded source links and 1-click follow-up chips on individual recap and event views, instant Retry and Edit prompt recovery, 1-click Copy thread, and cleaner thread history syncing across conversations.",
      "Enhanced Account Map with a persistent rail Wave Builder, searchable filter dropdowns, touch-visible scheduling, and cluster breakdowns; upgraded Store drawers with Copy Store Brief, CSV export, and Buyer Pack actions; made Chart.js tooltips flip cleanly below top bars with honest percentage summary stats; added Buyer Next-Step cards and brand accents to shared campaign reports and recaps; and added unsaved-changes guards across Request editing and Recap Deck drafts.",
    ],
  },
  {
    id: "2026-12-13s65",
    date: "December 13, 2026",
    title: "Instant Program Reports & Approvals, Actionable Ask Spark Follow-Up Chips, Synced Store Triage & Unified Sliding Report Filters",
    items: [
      "Program Reports and Approvals now hydrate in a single combined request behind layout-matched skeletons—cutting pop-in across standalone Reports, the embedded Home Program Report tab, and My Approvals while adding desktop keyboard triage hints (J/K, Space, A, D).",
      "Ask Spark now connects directly to your recommended next actions and surfaces compact 1-click inline action pills (+ Wave, Store profile, Build Buyer Pack, and Draft RMM email) right beneath answers citing stores, restock alerts, or buyer opportunities.",
      "Store Profiles and Account Map store drawers now stay synced with your Home Recommended Actions triage—letting you schedule a repeat wave, draft a regional manager email, or mark a door Done / Snooze 7d from whichever store view you have open.",
      "Sliding studio filter tabs and clean bottom hairline meters now unify Shelf & Voice, SKU Scorecard, shared date pickers, Store Profiles, and refreshed Field Marketing planning forms across light and dark mode.",
    ],
  },
  {
    id: "2026-12-13s64",
    date: "December 13, 2026",
    title: "Faster Single-Load Dashboards, Unified Recommended Actions Workbench, Cleaner Financial Report Tables & Print-Ready Buyer Leave-Behinds",
    items: [
      "Home dashboards now load performance charts, weekly takeaways, field photography, pacing, and upcoming activations together in one combined request—cutting initial page pop-in and making switching back to Home feel instant.",
      "Recommended Next Actions combines your store rebook opportunities, program alerts, out-of-stock flags, reorder leads, and shared buyer deck activity into one filterable workbench with 1-click Wave booking, RMM email drafts, and Done / Snooze 7-day triage.",
      "Happening Today automatically refreshes live weekend activations every 60 seconds while your tab is open, and Buyer Report, Demo Costs, Retailer POS, ROI Pacing, Rebates, and Inventory tables now use clean hairline meters under right-aligned figures.",
      "Shared campaign reports, buyer pitch decks, store dossiers, and invoices now format cleanly for browser Print / Save PDF with hidden action toolbars and intact KPI and photo bands.",
    ],
  },
  {
    id: "2026-12-13s63",
    date: "December 13, 2026",
    title: "Faster Client Home Above the Fold, Sharper KPI & Ask Spark Formatting, Cleaner Billing/Plans/Sample Stock Tables & Polished Shared Recaps",
    items: [
      "Client Home now brings your primary performance chart and setup checklist cleanly above the fold on laptops, keeps the mobile Channel Lens smoothly scrollable without clipping labels, prevents width jumps while field photos load, and loads faster on initial visit with fewer background requests.",
      "Headline KPI strips now wrap eligibility disclaimers cleanly across two lines instead of clipping mid-word, align borders evenly across mobile and tablet grids, and pair with calmer store recommendations (keeping Rebook and Schedule demo upfront with secondary options tucked into a compact menu).",
      "Ask Spark renders formatted answers immediately with zero raw markdown flicker and a single crisp focus frame around the message composer; Billing now displays the Brand & Account / Billing & Invoices breadcrumb, unobstructed search typing, clean right-aligned currency columns, and sentence-case View invoice controls.",
      "Inbox, Approvals, Sample Stock, and Activation Plans fix wrapped Approve buttons, clipped store map cards, awkward mid-date table wraps, and unguarded plan progress ratios—while shared buyer recaps replace raw feedback keys with clear headings and clean up store preview drawers and short reference codes.",
    ],
  },
  {
    id: "2026-12-13s62",
    date: "December 13, 2026",
    title: "Separate Views for Field Events vs. In-Store & On-Premise Samplings Across Performance, Recaps, Account Map & Ask Spark",
    items: [
      "Program Performance now automatically surfaces a Channel Lens (All, In-Store & On-Premise, and Field Events, plus In-Store vs. On-Premise sub-filters) whenever your program spans multiple channels—so high-volume festivals never skew per-store grocery averages or door rankings.",
      "Viewing All channels adds a clickable 2-lane Channel Comparison Strip directly beneath your headline totals comparing In-Store & On-Premise (sampled, units sold, conversion %, doors hit, and tab spend) side-by-side against Field Events (sampled, people engaged, samples per hour, average per event, and events run).",
      "Switching to Field Events replaces blank register-sale tiles with reach and throughput metrics (People engaged, Samples / hr, Avg / event, and Top Venues & Metros), while Recap cards and Quick-Peek adapt their metric strip and channel badge automatically to In-Store, On-Premise, or Field Event activations.",
      "Account Map adds a Store doors / On-Premise / Event venues filter and keeps retail Buyer Proof Packs and Buyer Reports focused strictly on retail and on-premise doors; Weekly Summaries and Ask Spark now also report Store/On-Premise and Field Event scorecards side-by-side.",
    ],
  },
  {
    id: "2026-12-13s61",
    date: "December 13, 2026",
    title: "Clean-Tech Workspace Shell, Smarter Jump ⌘K Command Deck, 2-Column Request Workspace, Instant Approvals with Undo & Synced Ask Spark",
    items: [
      "Aligned the sidebar and top bar onto one flush hairline seam with sentence-case breadcrumbs, a unified Jump ⌘K / Ask Spark ⌘J split command pill, a calmer territory scope toggle, and consistent slide-over Store, Recap, and Event drawers with pinned action footers.",
      "Jump ⌘K upgrades to a flat command deck where typing a natural-language question hands off to Ask Spark in one Enter press, alongside Saved Views and instant Light/Dark, reporting-window (30d/90d/180d/YTD), and Territory commands.",
      "Request detail pages now open in a clean 2-column layout with a 5-step Activation Lifecycle tracker (Requested → Approved → Staffed → Shift Complete → Recap Approved), hoisted field recaps on completed activations, 1-click .ics / Google Calendar export, and faster page loads.",
      "Approvals support instant keyboard triage (J/K/A/D/F) with 6-second Undo toasts and quick-reason chips; Schedule & Upcoming gain interactive readiness filters, inline Quick-Peek, and .ics calendar downloads; active brands see a 1-line setup progress pill; Ask Spark stays synced to your active date window with 1-click Copy for Slack; and Multi-Brand Portfolio adds Copy Executive Brief and 1-click drill-downs.",
    ],
  },
  {
    id: "2026-12-13s60",
    date: "December 13, 2026",
    title: "Studio-Grade Visual Polish Across Account Map, Editorial Recaps & Photo Wall, Sharper Charts, Cleaner Forms & Mobile Ergonomics",
    items: [
      "Unified Spark's typography, corner scale, and calm color hierarchy across every workspace screen—replacing routine warning highlights on selections and normal period changes so orange stands out strictly when something needs your attention.",
      "Account Map now displays twice as many stores at a glance in a cleaner right-hand rail with hover-revealed scheduling, moves Buyer Pack creation to the banner level instead of repeating it on every door, and quiets Field Store Signal actions.",
      "Shareable Recaps feature sharper light-paper contrast and borderless 4:3 editorial contact sheets (hiding raw camera filenames and duplicate status badges), while Photo Wall consolidates into a single compact toolbar with hover-revealed selection checkboxes.",
      "Program Performance aligns headline KPI numerals cleanly above single-overlay Benchmark charts with crisp tabular axis typography; Client Home tucks deeper breakdowns behind an expandable bar so your core overview fits effortlessly on screen; mobile sticky controls and alerts stay clear of the top bar and bottom dock; and Bulk Upload, Express Request Forms, Ask Spark, What's New, Brand Kit, Inbox, Workspace, and Settings all share one cohesive studio finish.",
    ],
  },
  {
    id: "2026-12-13s59",
    date: "December 13, 2026",
    title: "Head-to-Head Banner Compare, Executive Activation Plan Readouts, SKU-Prefilled Booking Intelligence, Interactive Buyer Pitch Decks & Faster Reporting",
    items: [
      "Reports & ROI now includes a 2-row Head-to-Head Compare mode on the Banner and Market matrix to benchmark any two retailers or regions side-by-side across conversion, units per demo, on-shelf availability, pricing, and POS lift, complete with 1-click Copy Brief and Buyer Proof Pack links.",
      "Activation Plans add on-demand Executive Plan Readouts grounded in your approved program results, 1-click Copy Plan Brief and CSV export, sortable market and venue tables, and a 1-click Schedule remaining stops as Wave action scoped directly to your plan's target banners and markets.",
      "Repeat Demo links now prefill your top SKUs automatically on the New Request form alongside a live Door & Sample Stock context card flagging store reorder leads, shelf stock alerts, and low market sample stock before you submit.",
      "Shared Buyer Pitch Decks now let buyers filter shopper quotes and field photos by theme, click Instant Buyer Q&A chips for top SKUs and display or POS lift, and step cleanly through slides on phones; shared Campaign Reports show honest market-filter empty states with active section scroll-spy, and Field Sampling, Sample Stock, and Billing pages upgrade to synced reporting windows, proportional table bars, and faster page loads.",
    ],
  },
  {
    id: "2026-12-12s58",
    date: "December 12, 2026",
    title: "Timing & Velocity Insights, Repeat-Visit Fatigue, Banner Scorecard Matrix, Unified Store Timeline, Smarter Ask Spark & Closed-Loop Rebooking",
    items: [
      "Timing & Velocity now reveals Weekday and Time-of-Day conversion and units per demo across all programs inside Performance Insights, alongside a Scale Up vs. Rest & Rotate repeat-visit view comparing First-Time Shopper % and flagging over-rotated doors.",
      "Buyer Report adds a By Banner Matrix | By Store toggle to compare retailers side-by-side on conversion, shelf availability, pricing, and POS lift, while Store Profiles unify visits, shelf checks, photos, and shopper quotes into one chronological timeline with 1-click Distributor Restock Briefs and Repeat Best Visit booking.",
      "Ask Spark can now answer questions across Store Signals, Budget Pacing & ROI Leaderboards, Buyer Report merchandising lift, and Account Map whitespace coverage.",
      "Where to Go Next adds 1-click multi-door Wave booking with live Warehouse Sample Stock & Budget Pacing checks; Buyer Proof Packs support 1-click passcode PowerPoint downloads, QBR vs. Post-Wave Follow-Up modes, grounded Retailer Pitch Note drafts, and Copy Buyer Pitch Summary; and custom recaps, Photo Gallery, Approvals, ROI & Pacing, Demo Costs, and Rebates get cleaner toolbars, synced reporting windows, magnitude bars, and low-sample guards.",
    ],
  },
  {
    id: "2026-12-12s57",
    date: "December 12, 2026",
    title: "Grounded Executive & Merchandising Briefs, Clearer Shelf & Sample Confidence, Inline Table Bars, Account Map Triage Filters & Faster Loading",
    items: [
      "Program Report and Shelf & Price Check now offer 1-click Executive Readouts and Merchandising Briefs grounded strictly in your approved window numbers, complete with copy and Ask Spark follow-up actions.",
      "Per-store On-Shelf Availability now excludes unclear photos to match your headline score, displays the clear-visit denominator right beneath each store rate, labels market bars with visit counts, and mutes low-sample cells on SKU Scorecard, Shelf & Price Check, and Multi-Brand Portfolio.",
      "Buyer Report and Retailer POS tables now feature proportional inline magnitude bars, row hover highlights, sticky store headers, and smooth layout-matched loading skeletons; Multi-Brand Portfolio headlines now show prior-period changes.",
      "Sub-reports tuck Saved Views behind a tidy toolbar button to bring KPIs higher on the screen, Shelf & Price Check groups secondary exports into one Export & share menu, Program Report inside Home stays cleanly in sync with your Overview date range, and Account Map adds 1-click Overdue and Field Signals filters alongside full signal expansion.",
    ],
  },
  {
    id: "2026-12-12s56",
    date: "December 12, 2026",
    title: "High-Agency Studio Polish: Single-Row KPIs, Topbar Ask Spark, Driver Ledgers & Editorial Recap Cards",
    items: [
      "Program Performance KPIs now sit in one balanced single row across laptop screens with quiet hover-revealed explainers and single-line footnotes so your main trend chart stays visible right away, and fixed the duplicated word on the Purchase Intent sample basis label.",
      "Ask Spark (⌘J) now docks neatly beside Jump (⌘K) in the top command bar instead of floating over bottom-right cards or actions.",
      "Performance drivers now display as a clean aligned ledger with proportional change bars (without repeating your Executive Takeaway text), the sticky 30d / 90d / YTD horizon bar spans cleanly edge-to-edge with a hairline divider, and empty schedule/pacing states compress into a single tidy bar.",
      "Recap cards now feature cleaner venue titles (stripping redundant leading dates), uncluttered photography without duplicate status overlays, crisp spacing on retailer and state labels, and non-overlapping Sampled / Sold / Conv metrics.",
    ],
  },
  {
    id: "2026-12-12s55",
    date: "December 12, 2026",
    title: "Crisper Ask Spark Streaming Typography",
    items: [
      "Fixed a text-encoding glitch on live Ask Spark responses so apostrophes, quotes, and dashes render cleanly in both new answers and earlier conversation threads.",
    ],
  },
  {
    id: "2026-12-12s54",
    date: "December 12, 2026",
    title: "Inline KPI Trend Sparklines, Tabbed Deep-Dive Insights, Shared Reporting Period Sync, Sticky Home Controls & 1-Click Ask Spark Chart Analysis",
    items: [
      "Program Performance KPI tiles now include crisp inline weekly trend sparklines at a glance plus an optional Benchmark toggle on the active weekly trend chart.",
      "Home Overview now replaces the long vertical stack inside deeper insights with a compact Performance Drivers bar and a focused 3-tab analytics drawer (Shopper & Shelf Voice, Geo & Markets, and Goals & Timeline), alongside a softly sticky 30d / 90d / YTD horizon bar.",
      "Your selected reporting period now stays in sync across Home, SKU Scorecard, Shelf & Voice, Buyer Report, and Program Report with exact inclusive date counts, and quiet Ask Spark triggers on key charts open the assistant pre-filled with your active metric, date window, and territory.",
    ],
  },
  {
    id: "2026-12-11s52",
    date: "December 11, 2026",
    title: "Streamlined Home Navigation: Overview & Program Report",
    items: [
      "Merged the separate Performance tab directly into Home Overview so your headline KPIs, interactive charts, Executive Takeaway, field photography, recommended actions, upcoming schedule, and expandable performance insights all live together in one view alongside Program Report.",
    ],
  },
  {
    id: "2026-12-11s48",
    date: "December 11, 2026",
    title: "Performance-First Home Dashboard, Exact Reporting Windows & Conversion Math, Clean Recap Titles & Photo Counts, Pre-Filled Repeat Bookings, and Sharper Readability",
    items: [
      "Client Home now brings Program Performance metrics, Purchase Intent, and interactive charts straight to the top of your Overview, followed by a concise Executive Takeaway paired with recent field photography, expandable weekly commentary, recommended store actions, upcoming activations, and a compact setup bar once your program is live.",
      "Reporting accuracy upgrades: Events run now counts distinct activations, 30-day and 90-day filters span exact inclusive calendar dates, switching from Home Overview into Performance or Program Report keeps your chosen reporting period, Conversion % clearly shows the eligible tasting denominator alongside any non-retail samples excluded, and Recap cards match the exact visible photo count shown inside each recap.",
      "Clicking Book repeat demo now carries the venue, date context, and recap notes cleanly into the pre-filled booking form; client-facing recap titles strip internal tracking codes and template prefixes; Account Map fixes mobile button overlaps and tucks secondary controls into a tidy menu; and secondary labels gain stronger contrast across light and dark modes.",
    ],
  },
  {
    id: "2026-12-11s47",
    date: "December 11, 2026",
    title: "Collapsed Navigation Rail Tooltip & Flyout Layering Fix",
    items: [
      "Portaled collapsed sidebar tooltips and the More navigation menu to the top viewport layer and raised the desktop rail above the workspace frame so hover labels, brand switching, and secondary menus never tuck behind page content.",
    ],
  },
  {
    id: "2026-12-11s46",
    date: "December 11, 2026",
    title: "Refined Collapsed Navigation Rail, Compact Brand Switcher Flyout, Instant Scrubbing Tooltips & More Menu",
    items: [
      "The collapsed navigation rail now replaces the cropped header mark with a crisp Spark monogram aligned cleanly with the top bar, smoothly cross-fading to the expand control on hover or focus alongside a quiet right-edge click handle and footer expand button.",
      "Every rail icon centers onto one balanced column with subtle section dividers, a distinct Compass icon for Plans, live status dots for unread alerts and approvals, a compact workspace avatar that opens the full brand switcher beside the rail, and a More flyout so secondary pages stay one click away without expanding.",
      "Sweeping your cursor across collapsed icons now glides a single instant tooltip pill showing each page name, live counts, and keyboard shortcuts with smooth width transitions that respect reduced-motion preferences.",
    ],
  },
  {
    id: "2026-12-11s45",
    date: "December 11, 2026",
    title: "Live Notification Triage, Persistent Ask Spark & Faster Command Search, Projector-Ready Pitch Mode, Richer Shared Leave-Behinds & Upgraded Rebate Uploads",
    items: [
      "The notification bell now brings brand users live workspace updates with 1-click navigation straight to each recap, approval, store, or request, segmented All / Unread / Action needed tabs, and an explicit Mark all read control so unread alerts never disappear just because you opened the drawer.",
      "Ask Spark (⌘J) now preserves your in-progress draft and conversation when you toggle the drawer closed and back open, adds 1-click retry and single-thread delete, and surfaces annual goal pace forecasts and conversion change drivers in assistant responses; Quick Jump (⌘K) adds instant arrow-key scrolling, live searching feedback, and shortcuts to Portfolio, ROI Pacing, Demo Cost, Retailer POS, and Theme customization, while the Workspace Picker gains full keyboard navigation.",
      "Shared Buyer Pitch decks add a dark-stage Presentation Mode with a collapsible slide filmstrip and a refined passcode folio, Brand Kit Visual Studio shows clearly labeled example specimens before your first custom generation, consumer rebate upload pages adopt a crisp light-paper layout with collapsible optional receipt details, and shared Photo Albums, Store Dossiers, Program Reports, Plans, Field Marketing, Calendar, Inventory, and Academy receive editorial photo spreads, activation channel visuals, and unified loading and empty states.",
    ],
  },
  {
    id: "2026-12-11s44",
    date: "December 11, 2026",
    title: "Richer Interactive Charts, Click-to-Drill-Down Maps & Heatmaps, Goal Pace Forecasts, Faster Dashboards & Upgraded Portfolio View",
    items: [
      "Hovering the weekly performance chart now reads out both primary and comparison metrics together (and docks cleanly above the chart on mobile), sparse-week programs show crisp point markers and labels, ranked bar charts support 1-click PNG downloads, and Reports' Slide Card now includes Units Sold, Conversion %, and prior-period deltas.",
      "Click any week point on the weekly velocity chart to open a Week Drill-Down sheet straight to that week's approved recaps, click any SKU or retailer bar on Home to drill in, tap states on the US map to filter locally (with new Conversion %, Avg per event, and Show all states views), click Day × Time heatmap cells to view samples per hour and schedule follow-up demos, and click What Changed driver chips to cross-filter by retailer, state, or SKU.",
      "Added plain-English metric formula explainers and target reference lines across Home, Reports, POS, Shelf, Demo Costs, and ROI Pacing, deterministic Key Takeaways strips above key tables, frozen first columns and sticky headers on wide data tables, annual goal pace forecasts with projected hit dates and demos-needed run-rates, an upgraded sortable Multi-Brand Portfolio view with CSV export, and streamlined dashboard data loading for faster page opens.",
    ],
  },
  {
    id: "2026-12-11s43",
    date: "December 11, 2026",
    title: "2×2 Recap Highlight Collages, Custom Photo Album Notes, Direct Recap Photo Pinning & Saved Request Templates",
    items: [
      "Create co-branded 2×2 activation highlight collage graphics (in standard 4:3 or square 1:1 format with your brand logo, store details, and headline metrics) right from Photo Gallery or any Recap, and pin standout shots for your Buyer Deck or assemble a curated album directly inside a recap.",
      "Sharing a curated photo album from Photo Gallery, Photo Wall, or a Recap now opens a quick composer so you can add a custom album title and buyer intro note before copying the link.",
      "New Requests now lets you save and reuse named campaign templates (preserving tactic, SKUs, time window, staffing count, distributor, and notes while leaving venue and date blank), and the external express request form adds weekly or biweekly repeat chips plus a \"Next venue (keep SKUs & setup)\" flow and optional device contact memory.",
    ],
  },
  {
    id: "2026-12-11s42",
    date: "December 11, 2026",
    title: "Cleaner Recap & Buyer Pitch Layouts, Streamlined Home & Reports Charts, Polished Light/Dark Depth & Quieter Workspaces",
    items: [
      "Recaps and shared recap links now consolidate header actions into a primary Download PDF button, a secondary quick action, and a tidy More menu with crisp icons, uniform 4:3 photo thumbnails, and Newsreader editorial headings; shared Buyer Pitch decks also adopt cleaner single-border readout sheets and hairline-divided top-door lists.",
      "Client Home replaces the repeated headline metric strip above Program Performance with a calmer Executive Brief and Purchase Intent summary, while Reports merges the focus and date controls into one slim bar, tucks chart overlays into a compact Overlay menu with a calm slate-blue comparison line, and standardizes breakdown sub-tabs.",
      "Refined Light and Dark mode elevation shadows, upgraded the account menu with cleaner borderless rows and hairline dividers, polished the collapsed navigation rail, and quieted Account Map, My Requests, and Recaps list cards with sharper alignment and calmer action controls.",
    ],
  },
  {
    id: "2026-12-11s41",
    date: "December 11, 2026",
    title: "Faster Reports Loading, Viewport-Scoped Account Map Waves, Snappier Quick-Peek Previews & Smarter Live Refresh",
    items: [
      "Reports Hub now prioritizes headline metrics and charts first while loading lower sections smoothly as you scroll (and automatically expands every section for jump-links and PDF exports), making date and cross-filter switches noticeably faster.",
      "Account Map's \"Filter to map area\" now keeps \"Select all\" and \"Book wave\" strictly aligned with the stores inside your zoomed map viewport, making regional wave scheduling faster and more accurate.",
      "Recap and Request quick-peek panels load photos and shift context in a single fast pass with next-row prefetching, and live shift views pause background refresh while your tab is hidden and catch up the moment you return.",
    ],
  },
  {
    id: "2026-12-11s36",
    date: "December 11, 2026",
    title: "Smarter Ask Spark Analysis, Persistent Field Plan & Report Views, Clear Return Paths, Smooth Large Account Maps & Faster Pitch Loads",
    items: [
      "Ask Spark now answers field marketing plan pacing, overdue store rankings, MSRP shelf price drift, conversion change drivers, and distributor or chain breakdowns, while displaying your active territory pill right in the header with more reliable workspace links and 1-click retry.",
      "Field Marketing & Plans now preserve filters in the URL with CSV exports and clearer status badges, My Requests stays aligned with your active territory, and Reports Hub remembers your active territory and date range inside saved views.",
      "Added clear Back-button return paths from Approvals, Schedule, Plans, and Recaps, expanded ⌘K shortcuts, upgraded Account Map's store rail for smooth 60fps scrolling on large store lists with arrow-key stepping, and trimmed page downloads so Home and shared Buyer Pitch decks open even faster.",
    ],
  },
  {
    id: "2026-12-10s35",
    date: "December 10, 2026",
    title: "Territory-Aware Ask Spark & Reports, Faster Page Loads, Upgraded Store Dossiers & Campaign Reports, and Smooth Photo Wall Pinning",
    items: [
      "Ask Spark now respects your pinned territory filter automatically, fixes product scorecard lookups so regional flavor and chain questions work reliably, and keeps every chart callout, feedback summary, shelf health view, buyer readout, and demo cost report aligned with your active states and chains.",
      "Navigating between your dashboard, account map, inbox, upcoming schedule, and activation plans is snappier with fewer round-trips, fixed account map shortcut links, and read-only calendar protection so scheduled visits stay locked.",
      "Shared Store Dossiers add 1-click Photos (.zip) downloads, sortable product and visit tables with totals, expandable full visit and shopper quote lists, and enriched CSV exports; Campaign Reports add sortable activation tables with totals and quick search, recaps add 1-click Copy Recap Brief (and CSV export on shared links) with universal iPhone photo support, and Photo Wall pinning updates instantaneously without losing your place.",
    ],
  },
  {
    id: "2026-12-10s34",
    date: "December 10, 2026",
    title: "Schedule Table & Readiness, Faster Approvals & Inbox Triage, Sortable Billing & Rebate Ledgers, and Upgraded Buyer Pitch Decks",
    items: [
      "Upcoming Schedule adds a compact staffing readiness summary strip, a sortable Table view alongside the day-by-day list, and 1-click Schedule Brief and CSV exports; Approvals now show live Requests and Recaps counts right on each tab, auto-switch to Recaps when Requests are clear, add sort and timing filters, and support Bulk Decline with a shared note.",
      "Inbox & Activity now respects your active territory scope across every stream, adds instant / search, Soonest Event sorting, Bulk Decline, 1-click Copy Triage Brief, and Client Feedback CSV downloads; Competitor Mentions and Regional Feedback now filter by pinned states and chains too.",
      "Billing, Plans & Usage, and Rebate Receipts add clickable column sorting, sticky totals footers, 1-click aging and ops briefs, safety confirmations on sensitive plan actions, and instant iPhone photo previews; Buyer Pitch Decks add sortable Retailer Banner, US State, Placement, and Winning SKU tables with totals, searchable Top Performing Doors in Cards or Table view, a 1-click Deck/Readout layout toggle, Copy Brief, and expanded CSV downloads.",
    ],
  },
  {
    id: "2026-12-10s33",
    date: "December 10, 2026",
    title: "Faster Dashboards & Reports, Ask Spark Tables & Stop Control, Velocity Metrics, Territory Consistency & Client Photo ZIP Downloads",
    items: [
      "Client Home and Program Performance now load in fewer round-trips with sharper Purchase Intent and Brand Awareness comparisons, weighted SKU Scorecard totals, small-sample badges, and full territory-filter consistency across Geographic Heatmaps, Recap Totals, Field Photos, and Buyer Report exports.",
      "Buyer Report and Retailer POS add sortable columns, sticky totals footers, Units per Visit vs. median comparisons, honest Cost per Unit readouts, POS-to-rep halo multiples, and baseline lift percentages.",
      "Ask Spark now renders structured Markdown tables with right-aligned numbers and 1-click Copy Table and CSV downloads, adds a Stop button while streaming, and speeds up interactive answers across Spark; clients can also download every photo from a recap in one click with Photos (.zip), and Activation Plans add Copy Plan Brief, Export Slate CSV, sortable columns, and sticky totals.",
    ],
  },
  {
    id: "2026-12-10s32",
    date: "December 10, 2026",
    title: "Unified Map Pin Cards, Store Profile Briefs & Filters, Inline Field Plan Editing & Sortable Stock Ledgers",
    items: [
      "Upgraded every live field, schedule, activation plan, and campaign report map with theme-matched pin cards and 1-click Store Details and Directions actions, and finished rolling out Spark's resilient photo loader (with automatic iPhone photo decoding and click-to-retry) across Store Profiles, shared Store Dossiers, shared Field Program pages, and review drawers.",
      "Field Marketing Plans now open Forecast and Log editors inline directly beneath the active row (with Enter to save and Escape to close), tuck secondary row actions into a quiet overflow menu, and add clickable column sorting with a sticky Filtered Totals footer.",
      "Store Profiles add 1-click Copy Store Brief (including active field signals and shopper quotes), SKU-scoped Build Buyer Deck handoffs, and Visit History filter pills (All, With photos, Shelf / OOS signal, Upcoming); Sample Stock and Demo Costs & Finance Exceptions add clickable column sorting, sticky filtered totals, instant search, and 1-click Spend & Reconciliation Briefs.",
    ],
  },
  {
    id: "2026-12-10s31",
    date: "December 10, 2026",
    title: "Account Map Store Selection Stability, Smoother Pin Popovers & Cleaner Map Controls",
    items: [
      "Fixed a browser freeze when clicking or hovering over store pins on Account Map after panning or zooming, and eliminated pin-hover flicker so every click opens cleanly on the first tap.",
      "Selecting a pin anywhere on a large store list now surfaces that store right at the top of the side panel, tracks the popover smoothly as the map pans, and opens store profiles faster—including unmapped accounts and store names in Field Store Signals.",
      "Cleaned up the top map control pills into a single aligned row so they stay clear of map pins, and streamlined the side-panel sort pills (Default, Overdue, Attention, Recent, A–Z) onto a single line.",
    ],
  },
  {
    id: "2026-12-10s30",
    date: "December 10, 2026",
    title: "Filtered Schedule Summary Strip, Recap Filter & 1-Click Schedule Brief in My Requests",
    items: [
      "Added a compact filtered-slice summary strip above the My Requests table showing booked vs. pending counts, upcoming events awaiting staffing within 72 hours, and overdue recaps for the active filter slice.",
      "Added a Recap status filter (Recap due, Recap submitted, No recap owed yet) alongside 1-click summary pills to isolate upcoming unstaffed events or overdue recaps instantly.",
      "Added a 1-click Copy Schedule Brief button (also available in Actions) to copy a clean, paste-ready summary of booked, pending, awaiting-staffing, and overdue-recap events for team updates.",
    ],
  },
  {
    id: "2026-12-10s29",
    date: "December 10, 2026",
    title: "Full-App Resilient Photo Loading, Interactive Shelf & Voice Hub & Account Map Territory Tools",
    items: [
      "Photo Gallery, Photo Library Search, Photo Wall, shared Curated Photo Albums, Before/After shelf sliders, and Shelf & Voice photo grids now use Spark's resilient photo loader with automatic iPhone HEIC decoding, special-character filename handling, eager top tiles, and click-to-retry recovery.",
      "Shelf & Voice Intelligence adds clickable sorting across every compliance and pricing column (Store, Last Audited, OSA %, Facings, Shelf Price, MSRP Drift %, Missing Tags, and OOS Visits), a sticky Program Shelf Benchmark summary footer, an interactive Before & After scrub slider (with a Side-by-Side toggle), 1-click Copy Merchandising Brief, and Package into Buyer Deck handoff.",
      "Account Map adds instant store-rail sort pills (Most Overdue, Needs Attention, Recent Demo, and A–Z), 1-click Copy Territory Coverage Brief, a contextual Buyer Deck button when filtered to a banner or market, and enriched CSV exports with Retailer Banner, Visit Count, Days Since Last Demo, and Active Field Signals.",
    ],
  },
  {
    id: "2026-12-10s27",
    date: "December 10, 2026",
    title: "Chart Distribution Summaries & PNG Export, Rebate Retail Return & Multi-Brand Velocity Compare",
    items: [
      "Every chart across Spark now shows a compact Distribution Summary Strip (Mean, Median, Peak, and Top-3 share) in Table and Fullscreen modes, plus a 1-click Save PNG button for crisp slide-ready chart downloads.",
      "Rebates & Verified Trial now highlights Verified Retail Return (retail spend multiple per rebate dollar) and Cost per Verified Buyer in the headline KPI strip, adds per-store and per-SKU return multiples, and includes 1-click Copy Rebate & Trial ROI Brief.",
      "Multi-Brand Portfolio Compare now adds normalized Units per Demo and Sampled per Demo velocity columns, portfolio-share micro-bars, a Portfolio Total & Baseline footer, clickable column sorting across both the brand and store tables, and 1-click Copy Portfolio QBR Brief.",
    ],
  },
  {
    id: "2026-12-10s26",
    date: "December 10, 2026",
    title: "Interactive Report Cross-Filtering, Upgraded ROI Leaderboard & Sortable Cohort Benchmarks",
    items: [
      "Clicking any state in Program Reports or any market row in the Cohort Matrix now cross-filters the entire report in place so every chart and breakdown updates together (with a direct Map shortcut on each row), while product bars and SKU quadrant cards link straight to the Flavor & SKU Scorecard and launch a SKU Buyer Pack in one click.",
      "Budget Pacing & ROI now highlights Projected Month-End Variance against elapsed-month pace, adds an Efficiency Index vs. Workspace Avg badge on every leaderboard row, supports instant search and clickable sorting across all 9 columns, and adds 1-click Copy ROI & Reallocation Brief plus per-retailer Build Buyer Deck handoffs.",
      "The Cohort Matrix adds inline banner and market search, clickable sorting across all 11 columns, and a sticky Program Benchmark & Totals baseline row; the Repeat-Visit Curve turns every 1-Visit Winner pill into a clickable store profile drawer and adds Export Repeat Curve CSV plus Copy Cohort & Cadence Brief.",
    ],
  },
  {
    id: "2026-12-10s25",
    date: "December 10, 2026",
    title: "Full-Catalog SKU & Retailer Conversion Tracking",
    items: [
      "Sample-to-sale conversion by product now pulls in every active SKU sampled across your approved demos — including multi-SKU events logged as combined totals and recaps that record flavors through product-selection lists.",
      "Fixed an issue where a SKU sampled across both solo and multi-SKU activations could appear alone with an understated conversion rate; each SKU now weights combined-total demos by its share of samples poured while keeping direct per-SKU unit counts unsplit.",
      "Top Retailers under Units Sold and Conversion % now rolls up all approved activations across the full date window so every retail banner is represented accurately.",
    ],
  },
  {
    id: "2026-12-10s24",
    date: "December 10, 2026",
    title: "Reliable Recap Photo Loading, Automatic iPhone Photo Conversion & Full-Screen Recovery",
    items: [
      "Every recap photo gallery, shared recap link, quick-peek drawer, and full-screen zoom viewer now eagerly loads visible photos and steps cleanly through thumbnail, full-size, and original photo fallbacks so no tiles appear as blank white boxes.",
      "iPhone HEIC photos that haven't finished server conversion yet now convert on demand and decode automatically right in the browser — including when zooming full-screen or downloading a recap's photos ZIP.",
      "Photos with store numbers or special characters in filenames (such as # or spaces) now load consistently, and any temporarily unreachable photo offers a clear Retry button right on the tile.",
    ],
  },
  {
    id: "2026-12-10s23",
    date: "December 10, 2026",
    title: "Field Plan Search & Briefs, Invoice AP Summaries, Report Executive Briefs & Faster Maps",
    items: [
      "Search Field Marketing plans by venue, market lead, SKU, or request code, filter with quick status pills (Draft / Unbooked, Booked, Needs Results, Missing Address), and copy a ready-to-share RMM Plan Brief in one click.",
      "Shared invoices and Billing & Invoices now include 1-click Copy Link, Copy AP Summary, and Line Items CSV exports for accounting teams, plus a smooth paper loading state.",
      "Shared Field Program pages and Campaign Reports now offer 1-click Copy Brief, interactive market filter pills, and Activations CSV downloads — alongside faster first-paint loading on campaign reports and live field views.",
    ],
  },
  {
    id: "2026-12-10s22",
    date: "December 10, 2026",
    title: "Docked Approval Inspector, Upgraded Store Dossiers, Buyer Report Filters & Faster Home Loading",
    items: [
      "Inspect pending requests side-by-side in a docked Split pane on Approvals without losing your place in the queue, stepping through requests and approving directly from the inspector.",
      "Shared Store Dossiers now include 1-click Copy Link and Copy Store Brief actions in the header, formatted visit dates, and editorial shopper pull-quotes ready for buyer follow-ups.",
      "Buyer Report now adds instant store search, quick status pills (Has Recommendation, Needs Decision, POS Matched), 1-click Copy Buyer Brief, and Package into Buyer Deck handoff — alongside faster Home, Billing, and report loading.",
    ],
  },
  {
    id: "2026-12-10s21",
    date: "December 10, 2026",
    title: "Shelf Concept Customization in Buyer Decks, Store Drawer Quick Actions, POS & SKU Briefs & Faster Charts",
    items: [
      "Toggle, reorder, and annotate the Proposed Shelf & Cold-Box Concept slide directly inside the Buyer Proof Pack builder — complete with a live thumbnail preview when your studio concept is ready or a quick shortcut to Brand Kit → Visual Studio.",
      "Turn side-by-side flavor comparisons and register results into buyer-ready materials in one click with Copy Line-Review Brief and Build Buyer Deck for Selected SKUs on Flavor & SKU Scorecard, plus Copy POS Velocity Brief and Package into Buyer Deck on Retailer POS.",
      "Share a door's public Store Dossier or launch a pre-filled Book Repeat Demo request straight from the slide-over store profile drawer across every report, schedule, and recap view, alongside refreshed editorial styling on shared visit links and faster chart loading.",
    ],
  },
  {
    id: "2026-12-10s20",
    date: "December 10, 2026",
    title: "Cleaner Pre-Shift Stock Check Ledger on Home & Live Schedule",
    items: [
      "Redesigned the 72-hour pre-shift distributor restock banner into a calm, scannable hairline ledger with cleaned store names, human dates (Thu, Dec 10 / Audited Nov 8), clickable door profiles, concise shelf-gap tags, collapsible expand/show-all controls, and lighter 1-click Copy note actions.",
    ],
  },
  {
    id: "2026-12-10s19",
    date: "December 10, 2026",
    title: "Shelf Concept Slides in Buyer Decks, Upgraded Shared Photo Albums, Distributor Shelf Fix Packs & Supply Runway Bars",
    items: [
      "Retailer Shelf & Cold-Box Concept visuals created in Brand Kit → Visual Studio now appear automatically as a dedicated lookbook slide in shared Buyer Pitch Decks (Deck and Readout views) and export directly into downloaded PowerPoint (.pptx) decks.",
      "Share curated field photography in one click with the new Share Album button on Photo Wall, opening upgraded editorial Photo Album links with category and market filters, Copy Link, and Photos .zip downloads (plus matching editorial styling on Program Summaries and Invoices).",
      "Shelf & Voice now adds 1-click Copy Fix Digest and Export Flagged CSV actions grouping out-of-stock, missing-tag, low-facing, and MSRP-drift doors by market for your distributor or broker rep, while Sample Stock adds visual Weeks-of-Supply runway bars and a 1-click Copy 3PL Restock Brief.",
    ],
  },
  {
    id: "2026-12-10s18",
    date: "December 10, 2026",
    title: "Refined Workspace Typography, Unified Home Field Signals, Lookbook Visual Studio & Rebate ROI Benchmarks",
    items: [
      "Refreshed Spark's workspace typography and shared buyer leave-behinds (Buyer Proof Packs, Campaign Reports, Shared Recaps, and Store Dossiers) with crisper body legibility, editorial serif titles and shopper quotes on warm archival paper, and subtle lookbook photo framing.",
      "Home now combines Restock & OOS alerts, Reorder & Promo Leads, and Buyer Deck Activity into one calm 3-tab panel, while Brand Kit → Visual Studio replaces raw style strings with clean art-direction presets and a neutral studio paper preview mat (with an optional alpha-grid toggle).",
      "Reports & ROI → Rebates now adds a Funnel & Retail Basket ROI strip (Submitted → Verified %, Verified → Paid %, Avg Verified Basket, and Retail Basket per $1 Rebate), per-row approval rates, and instant search across Top Redeeming Stores and SKUs.",
    ],
  },
  {
    id: "2026-12-09s17",
    date: "December 9, 2026",
    title: "Faster Consumer Rebate Claims, Printable Table-Tent QR Signs & 1-Click Repeat Demo Booking",
    items: [
      "Shoppers scanning your consumer rebate QR links now get faster single-request mobile loading, automatic receipt detail pre-filling on photo upload, and a live 3-step claim status tracker link they can bookmark anytime.",
      "Download print-ready 4×6 tasting-table QR tent signs directly from Reports & ROI → Rebates so in-store shoppers can scan and claim trial offers right at the table.",
      "Shared and workspace recaps now include 1-click Book Repeat Demo links pre-filled with the store, address, and sampled SKUs (plus a Print 1-Pager action on shared recaps), alongside direct Email rep, Book demo, and Book visit buttons on Home leads and new ⌘K Jump shortcuts.",
    ],
  },
  {
    id: "2026-12-09s16",
    date: "December 9, 2026",
    title: "Rich Link Previews & Crisp Browser Icons Across Shared Spark Links",
    items: [
      "Shared links to your Buyer Proof Packs, Recap Reports, Store Dossiers, Live Demo workspace, and the Spark Product Showcase now unfurl with crisp editorial preview cards across iMessage, Slack, LinkedIn, and email.",
      "Added dedicated vector browser-tab and iOS Home Screen icons across Spark and the Product Showcase so pinned tabs and mobile bookmarks stay instantly recognizable.",
    ],
  },
  {
    id: "2026-12-09s15",
    date: "December 9, 2026",
    title: "Expanded Empty-State & Setup Illustrations and Full Meadowlark Visual Studio Demo",
    items: [
      "Added five new lightweight transparent illustrations matching Spark's Light and Dark editorial look across Sample Stock, Billing & Invoices, Retailer POS & Reports, SKU Scorecards, and the Brand Setup Wizard.",
      "Upgraded the interactive Meadowlark Botanicals live demo with a complete Brand Visual Studio tab — inspect all three transparent SKU packshots with a live Before/After phone-photo comparison slider, a 4:3 Ideal Tasting Table Setup guide, a 16:9 Buyer Proof Pack cover embedded into exported PowerPoint (.pptx) decks, a 16:9 chilled cold-box placement concept, and a 1-click Brand Visual Pack (.zip) download.",
    ],
  },
  {
    id: "2026-12-09s14",
    date: "December 9, 2026",
    title: "Retailer Shelf Concept Mockups, Brand Visual Pack (.zip) & Cover-Embedded PowerPoint Decks",
    items: [
      "Generate 16:9 Retailer Endcap & Cold-Box shelf placement mockups inside Brand Kit → Visual Studio using your real product photos and target MSRP so category buyers can picture how your brand block looks stocked in-store.",
      "Download all of your SKU packshots, tasting setup guide, buyer pitch cover, and shelf placement concepts in one organized archive using the new Download Visual Pack (.zip) button in Brand Kit and Visual Studio.",
      "Your 16:9 Buyer Proof Pack cover banner now embeds directly onto Slide 1 of downloaded PowerPoint (.pptx) decks and Deck-mode presentations, while slimmer navigation and release-note loading make every workspace page open faster.",
    ],
  },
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
];
