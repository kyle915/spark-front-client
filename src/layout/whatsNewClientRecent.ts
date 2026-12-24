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
    id: "2026-12-24s136",
    date: "December 24, 2026",
    title: "Recaps from Ignite no longer need your approval",
    items: [
      "When Ignite runs your program, our team checks and approves each recap before you see it. Spark no longer asks you to sign off on it too.",
      "Approvals now shows only the activation requests that wait for a decision.",
      "If something looks off, choose Leave feedback on the recap. It goes to the Ignite team.",
    ],
  },
  {
    id: "2026-12-24s132",
    date: "December 24, 2026",
    title: "A clearer look across Spark",
    items: [
      "Every page has the same plain look now: white page, dark words, large figures and thin lines between sections. Pages and links are where they were, and you can still choose dark in the account menu.",
      "The newest demo photos stand beside your main number, one from each demo. Swipe or use the arrows, choose a photo to see it large, or go on to all the photos from the same dates. If one does not load, the next takes its place.",
      "The map names every state that has a figure. In What changed, a fall is drawn differently from a rise. The weekly chart keeps every holiday name.",
      "Reports has the same sections as the dashboard, and how a number is counted is behind the small i beside its title. Printed, the report is about a dozen pages, with your products in one table.",
      "Dates without results start with what is booked next. On a phone, store and product names show in full.",
      "Best day, best time and best store now say how many demos a place on the list needs, and a tie has no winner. The product table says when its total differs from the units sold above it, and why.",
      "No number changed, and neither did what any number counts.",
    ],
  },
  {
    id: "2026-12-24s130",
    date: "December 24, 2026",
    title: "A dashboard that starts with the answer",
    items: [
      "Your results open with one large number. Beside every change you see what the number was before, and the reasons for it stand next to the weekly chart.",
      "On the chart, the period before is a lighter bar next to each week, and a striped bar covers only part of a week. The week in progress says This week, so far, and a week with nothing recorded yet is an empty outline, not a zero.",
      "The rest of the page reads in four parts: Products and repeat visits, Where and when, Shoppers and shelf, All numbers and photos. Every section and number from before is still there, and on paper each heading stays with its section.",
      "As you scroll, your key figures stay in the bar at the top. What waits for your decision stands side by side in one row, each with its button.",
    ],
  },
  {
    id: "2026-12-24s131",
    date: "December 24, 2026",
    title: "The dashboard fills in faster",
    items: [
      "On a computer, the results and the full report now load together when you open the page. Before, the report waited for the results to finish.",
      "Every section and every number is the same as before.",
    ],
  },
  {
    id: "2026-12-23s125",
    date: "December 23, 2026",
    title: "Flavors with the same name are counted separately",
    items: [
      "When two product lines have a flavor with the same name, each demo now counts for the line that was poured. Demo counts, samples and rates for those flavors may change. Brand totals stay the same.",
      "Reports that added both lines together under one flavor name now show each line on its own.",
    ],
  },
  {
    id: "2026-12-23s122",
    date: "December 23, 2026",
    title: "Product conversion rates follow your dashboard",
    items: [
      "A product's conversion rate now counts the same retail and on-premise demos as the main dashboard. Many product rates will change, and so may the product with the highest one. Units sold, samples and demo counts stay the same.",
      "Field events still count in units, samples and demos, but no longer in product rates. New buyer packs use the same rule, and packs you already shared keep their numbers.",
      "Small gaps can remain, for example where a demo did not say which products it featured. Plan rates still count every demo in the plan, field events included.",
      "On the dashboard, the product scorecard and plans, a product, retailer or market with nothing to divide by gets no rate. It is a blank in tables, and left out of lists ranked by conversion.",
      "Copy a summary of your plans and it says how many sales counted toward the rate, and how many people or samples they were divided by.",
      "If themes from shopper comments are not ready within a few seconds, the product scorecard opens without them. They are saved when they are ready and show on your next visit.",
    ],
  },
  {
    id: "2026-12-23s121",
    date: "December 23, 2026",
    title: "Your dashboard's dates on Reports and Photos, and time to undo",
    items: [
      "Pick a period on your dashboard, such as last month, last quarter or this year, and Reports and Photos open on the same dates. 30 days and 90 days on Photos cover the same days as your dashboard.",
      "Home tells you when recaps are waiting for your review, on its own line next to your approvals.",
      "If you approve a request by mistake, press Undo in the next few seconds. The page or panel you approved it from stays open.",
      "On a phone, every button for the photos you choose fits on the screen.",
      "In the dashboard's Export menu, Copy link to this view says who can open it: people with a Spark login. Copy brief includes how each number changed from the period before.",
    ],
  },
  {
    id: "2026-12-23s120",
    date: "December 23, 2026",
    title: "Buyer packs",
    items: [
      "The page you send a retail buyer is now called a buyer pack everywhere. It carries your brand's name.",
      "When you build one from Reports, it covers the dates you are looking at and shows the day its link works until. Your list of buyer packs shows that day too.",
    ],
  },
  {
    id: "2026-12-23s119",
    date: "December 23, 2026",
    title: "Product sales in plain words",
    items: [
      "When a recap gives one sales total for several products, a product no longer shows \"0 sold\" beside a conversion rate. The dashboard says the rate comes from shared sales totals. The scorecard, its downloads and buyer packs leave the sold count out.",
      "Spark opens light from the first moment, without a dark flash. If you chose dark, it opens dark.",
    ],
  },
  {
    id: "2026-12-23s118",
    date: "December 23, 2026",
    title: "Photos open where you are",
    items: [
      "Click a photo and it now opens in the middle of your screen, wherever you have scrolled to. Close is always in reach, and Escape works too.",
      "On a long list, the buttons for the rows you picked stay in view at the bottom of the screen.",
    ],
  },
  {
    id: "2026-12-22s118",
    date: "December 22, 2026",
    title: "One clean results page",
    items: [
      "Admin and Client now share one results page. Results, stores, products, shopper feedback and photos sit in the same order in both, with the same numbers for the same dates and filters.",
      "If one part of the dashboard does not load, the rest now stays up. The part that is missing says so, with a Try again link.",
      "In \"Generate buyer readout\", the \"1-Click Post-Wave Follow-Up\" button now makes the 30-day deck, with the note and passcode you typed.",
    ],
  },
  {
    id: "2026-12-22s117",
    date: "December 22, 2026",
    title: "Shopper feedback in real counts",
    items: [
      "Shopper feedback now shows how many recaps mention something, out of how many had a shopper comment. It replaces the old \"% positive\" and \"% likely to buy\", which were estimates.",
      "Shelf alerts, such as an empty spot or a missing price tag, are sent once the recap is approved, and only once per recap.",
    ],
  },
  {
    id: "2026-12-22s116",
    date: "December 22, 2026",
    title: "Clearer ambassador names and view-only logins",
    items: [
      "Ambassadors now show by first name and last initial, such as \"Quinn Z.\", on every page, file and sheet.",
      "You see ambassadors once Ignite has approved them for your shift.",
      "Distributor logins are view only. They show that distributor's own demos, requests and recaps, without approve or edit buttons.",
    ],
  },
  {
    id: "2026-12-21s114",
    date: "December 21, 2026",
    title: "Plans are easier to read",
    items: [
      "Each plan is one row with its dates, progress and next step, grouped by what is in progress, upcoming and past. A timeline view shows them on the calendar.",
      "A plan's page starts with progress against each goal and what is left to do. The brief has its own tab.",
      "On a phone, stops are a simple list with the same actions as on a computer.",
    ],
  },
  {
    id: "2026-12-21s113",
    date: "December 21, 2026",
    title: "Home and Program Report are now one page",
    items: [
      "Home now holds the whole report: results, stores and products, repeat visits, map, best times, shoppers, shelf, every recap number and photos.",
      "One date control drives everything on the page, and the links along the top jump to each section.",
      "Links you saved to the old Program Report tab still work and open at the right section.",
    ],
  },
  {
    id: "2026-12-21s112",
    date: "December 21, 2026",
    title: "Launches and price changes on your weekly chart",
    items: [
      "The weekly chart can now show notes for launches and price changes, next to the holiday weeks. Hover a marked week to read what happened.",
    ],
  },
  {
    id: "2026-12-21s111",
    date: "December 21, 2026",
    title: "A shorter Program report, and a clearer Home",
    items: [
      "Program report opens on Overview: headline results, the weekly chart, the brief, and your top stores and products. Stores, shoppers and photos each have their own tab.",
      "Home shows stores worth rebooking, with their results. Rebook opens the scheduler with those stores filled in. Nothing is booked until you schedule it.",
      "Weekly charts mark US holiday weeks. Weeks that are only partly in range are lighter and left out of the average and peak.",
      "Buyer readouts show the date their results were taken. Export & share now has two choices: a live link that updates, or a frozen copy that stays the same.",
      "Cost rates stay hidden until every visit has its demo fee, so a partial cost is never shown as the full one.",
      "On the Buyer report, All now covers the whole program instead of a recent window.",
    ],
  },
  {
    id: "2026-12-21s110",
    date: "December 21, 2026",
    title: "Easier on your phone",
    items: [
      "Simpler top bar — On a phone, the top bar shows the menu, your brand and search. Notifications, territory and your account are in the menu.",
      "Bigger buttons — Buttons and menus on phones are large enough to tap the first time, and date ranges open as one menu.",
      "Territory only where it works — Pin territory shows on the pages it filters and stays out of the way on the rest.",
      "Ask Spark shows its dates — Answers list the dates they cover when Spark queried a date range. New chat, past chats and copy are in one menu.",
      "Clear empty pages — An empty page says why it is empty, such as filters hiding requests, with a button to fix it.",
    ],
  },
  {
    id: "2026-12-21s109",
    date: "December 21, 2026",
    title: "Easier recaps and photos",
    items: [
      "Photos beside the answers — Open a recap on a computer and the photos are on the left with the results on the right, so you can check one against the other without scrolling.",
      "Store names you can read — Lists, recaps and photos show the store first and the city under it, such as Total Wine over Madison, WI. Hover over the name for the full address.",
      "Totals you can trust — The totals above the recap list appear once every matching recap has loaded, so they are never a partial sum.",
      "One row of photo filters — Search, dates and a Filters menu sit on one line above the photos, and photos fill their tiles.",
    ],
  },
  {
    id: "2026-12-21s108",
    date: "December 21, 2026",
    title: "Cleaner and more private shared recap pages",
    items: [
      "Removed the retail buyer inquiry form from shared client recap links so each recap focuses purely on event results, photos, and client sign-off.",
      "Ambassador names on shared client recaps now show first name and last initial only.",
    ],
  },
  {
    id: "2026-12-21s107",
    date: "December 21, 2026",
    title: "Store-by-store numbers and simpler report tabs",
    items: [
      "Real stores, not just chains — Doors hit and the Stores chart now count each location, such as Total Wine in Omaha and Total Wine in Orlando. Chain totals are on the Retailers tab.",
      "ROI and buyer reports match your recaps — Units sold and visits on Budget Pacing and the Buyer Report now come from your approved recaps, so they agree with the Program report.",
      "Clearer charts — Units sold and conversion can be added as their own weekly chart under the first one, and a note appears when the last two full weeks fell by 20% or more.",
      "Four report tabs — Results, Stores, Products, and Budget, with the pages for each right underneath.",
      "What to do at each store — A new chart shows samples against conversion for every store, with advice to rebook, restock, fix, or pause. A store needs 30 samples before it gets advice, and one click plans next month at the stores worth rebooking.",
      "Home shows what matters — Units sold per demo replaces average samples per event, and your yearly goal shows progress and the projected finish once a target is set.",
    ],
  },
  {
    id: "2026-12-21s106",
    date: "December 21, 2026",
    title: "Client-safe Excel export with clickable photo links",
    items: [
      "One-click Excel export on Recaps — Download a spreadsheet of every approved recap matching your active brand, date range, and filters, instead of only the current page.",
      "Clickable photo links in every row — Each recap includes separate Photo 1, Photo 2, and recap share links ready to open in Excel or Google Sheets, plus a Summary tab with live totals.",
      "Client-safe by default — Ambassador names, GPS coordinates, internal notes, and receipt files are automatically omitted from client-safe Excel downloads.",
    ],
  },
  {
    id: "2026-12-21s104",
    date: "December 21, 2026",
    title: "Complete program dashboards, clearer tabs, and plan management",
    items: [
      "Complete program dashboards — Engagement-led activations now populate Program performance, weekly charts, and event totals across every brand.",
      "Clearer Home tabs & highlight photos — Moved Overview and Program Report into a clear underline tab bar right under Home, and kept single and paired highlight photos properly framed without wide cropping.",
      "Delete plans & cleaner navigation — Delete plans directly from the Plans list or plan page with confirmation (linked requests remain safely in your tracker). Billing & Invoices has been removed from the client menu.",
    ],
  },
  {
    id: "2026-12-21s102",
    date: "December 21, 2026",
    title: "Compact photo carousel and easier-to-read labels",
    items: [
      "Photos moved below performance — Recent photos now sit below Program performance in a compact horizontal carousel with previous and next arrows on desktop, so your numbers and chart show right away.",
      "Easier-to-read text across Spark — Raised small labels, badges, and captions across dashboards, reports, and trackers to a consistent, readable minimum size.",
      "Faster background loading — Brand lists, request counts, and recap summaries now make fewer repeat lookups behind the scenes so pages settle quicker, especially on larger programs.",
    ],
  },
  {
    id: "2026-12-21s101",
    date: "December 21, 2026",
    title: "Faster client home and steadier request list paging",
    items: [
      "Faster client home load — Client home now fetches only the core summary numbers before displaying your overview, letting recent photos and upcoming events stream in separately instead of holding up the first screen.",
      "Steadier paging on My Requests — Large request lists load 50 rows first and now wait for you to click Load 50 more instead of auto-loading every remaining page in the background.",
      "Less background traffic during load — Spark now waits until a page finishes loading before warming other views in the background, and skips re-fetching the page you are already viewing.",
    ],
  },
  {
    id: "2026-12-21s99",
    date: "December 21, 2026",
    title: "Simpler client home and clearer program metrics",
    items: [
      "Focused home layout — Home now shows one date-range control, a single Export menu (Copy brief, CSV, Share executive snapshot, Present, and Copy card), one plain summary sentence from approved numbers, a Needs your decision bar when actions wait, large recent photos, applicable metrics with one chart, and upcoming events when scheduled.",
      "Only metrics that fit your program — Events-only brands no longer see Units sold or Conversion on Home or Program report headline figures. When retail sales apply with no units recorded yet, Spark explains why. Internal overdue recap counts no longer appear on client home or in the client navigation.",
      "Cleaner photo captions — Recent photos now display store name, city and state, and date beneath each frame, with Pin and Share appearing on hover, focus, or in a menu on touch screens.",
    ],
  },
  {
    id: "2026-12-21s98",
    date: "December 21, 2026",
    title: "Cleaner recap lists, clearer weekly charts, and steadier loading",
    items: [
      "Recaps, event titles, and detail pages — Scan rows now line up in columns with photo, store name, city and state, date, ambassador, and result, and the whole row opens the recap. Event names and recap detail titles use cleaner store-first labels in the regular title font.",
      "Weekly charts, date ranges, and photo search — Weekly totals now show as bars with the current week marked In progress and excluded from peaks and averages. Client home uses one date-range control, hides empty Executive takeaway sections, and photo search uses one search box with automatic fallback to plain filtering.",
      "Quieter screens and layout fixes — Removed numbered section labels, rotating loading phrases, and decorative calendar pictures on empty trackers and plans. Loading screens show Still loading after five seconds, unused side columns collapse cleanly, and the live activity screen is now called Live board.",
    ],
  },
  {
    id: "2026-12-21s97",
    date: "December 21, 2026",
    title: "Charts, CSV Export, Slide Bullets & Buyer Talking Points in Ask Spark",
    items: [
      "Visual charts & instant exports in Ask Spark — Answers with tables now render interactive inline bar or trend charts, let you export tables straight to CSV, and copy clean executive bullet points in one click.",
      "Faster answers & smarter starter prompts — Ask Spark now starts with tailored prompts like Draft buyer talking points from approved recaps, uses exact code calculations when needed, and caches identical repeat questions for instant replies.",
    ],
  },
  {
    id: "2026-12-21s96",
    date: "December 21, 2026",
    title: "Faster Page Loads, Smoother Recap Scrolling & Cleaner Release History",
    items: [
      "Leaner styles & faster What's New — Trimmed unused styling across Spark and moved older release notes into expandable history so pages and updates load noticeably faster.",
      "Smoother scrolling on Recaps & fewer repeat refreshes — Long recap lists now paint off-screen rows lazily while keeping action menus sharp, and key pages reuse cached data instead of re-fetching unnecessarily on open.",
    ],
  },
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
];
