import {
  RECENT_CLIENT_WHATS_NEW,
  type WhatsNewEntry,
} from "./whatsNewClientRecent";

export type { WhatsNewEntry } from "./whatsNewClientRecent";
export { RECENT_CLIENT_WHATS_NEW } from "./whatsNewClientRecent";

/**
 * Recent staff-only "What's new" entries. Loaded first when Ignite staff open
 * "What's new"; older history stays in whatsNewStaffArchive.ts until expanded.
 */
export const RECENT_STAFF_WHATS_NEW: WhatsNewEntry[] = [
  {
    id: "2026-12-22s119o",
    date: "December 22, 2026",
    title: "Ambassadors no longer sign in",
    staffOnly: true,
    items: [
      "Ambassadors do everything with the link for their event, so their sign-in links and passwords are off. Staff and client sign-in works as before.",
      "On People and Talent, add an ambassador with a name and email. They are ready to book right away, with no invite to accept.",
    ],
  },
  {
    id: "2026-12-22s118o",
    date: "December 22, 2026",
    title: "Long Drink shifts, photos and brand logos",
    staffOnly: true,
    items: [
      "On the dashboard, a confirmed Long Drink shift now says \"Confirmed, waiting for check-in\" until it starts. It is flagged only if nobody has checked in by then.",
      "Uploading a brand logo on the Theme page works again, and saved logos no longer disappear after a while.",
      "A photo you add to a recap shows right away and still opens after you save.",
    ],
  },
  {
    id: "2026-12-22s117o",
    date: "December 22, 2026",
    title: "AI spending limits, and newer AI models",
    staffOnly: true,
    items: [
      "AI spending is now broken down by feature, model and brand in Settings. At $5 in 24 hours, staff get an email and background jobs pause. At $10, every AI feature pauses until spending drops.",
      "Spark moved off the OpenAI models that close in January and February.",
      "Ambassador logins can change only their own work: their profile, shifts, clock times and recaps. They can no longer change a brand's jobs, plans or forms, or download its data.",
      "Comments from web check-in recaps are read again, starting with recaps filed from December 22.",
      "The spoken store brief on the check-in page goes away when its voice model closes in January. The written brief stays.",
    ],
  },
  {
    id: "2026-12-22s116o",
    date: "December 22, 2026",
    title: "What clients and distributors see",
    staffOnly: true,
    items: [
      "Clients see ambassadors as \"Quinn Z.\" with no email, phone, address, photo or resume. Your own pages still show full details.",
      "Client sheets, Excel files and PDFs use the short name too, for everyone who opens them.",
      "Applicants appear to a client only after you approve them. Notes to staff stay out of client reports and decks.",
      "Distributor logins are view only and show only their own demos. Weekly summaries, decks and brand averages are off for them.",
      "A client can staff, invite and rate only ambassadors who have worked with or applied to their brand.",
    ],
  },
  {
    id: "2026-12-21s115o",
    date: "December 21, 2026",
    title: "Everything ambassadors do is now on the web",
    staffOnly: true,
    items: [
      "The Spark phone app is retired. Ambassadors check in, check out and send recaps from the web link for their event, and there is nothing to download.",
      "Adding an ambassador to a shift books them right away. The \"Send invite\" option is gone, because offers could only be accepted in the app.",
      "Chat and announcements to ambassadors are hidden, along with the BA activation list on People. They only reached the app. Announcements to clients work as before.",
      "Nudge buttons that opened a chat now say Contact and show the ambassador's phone and email. Nudge on missing recaps tells you to text or call.",
      "Spark no longer accepts government IDs or driver's licenses, and brands can no longer require them. Alcohol, food handler and other certificates work as before.",
    ],
  },
  {
    id: "2026-12-21s114o",
    date: "December 21, 2026",
    title: "Plans show what needs doing next",
    staffOnly: true,
    items: [
      "Next steps lists missing recaps, stops to approve, stops to staff and recaps to review, each with a button.",
      "A staffed plan that has not started no longer says it needs recaps. Plans now count missing recaps the same way the Missing Recaps page does.",
      "A plan that ended under its goal says so, where it used to say Complete.",
    ],
  },
  {
    id: "2026-12-21s112o",
    date: "December 21, 2026",
    title: "Chart notes, and cost rates that wait for pay",
    staffOnly: true,
    items: [
      "Choose Add a note under the weekly chart to mark a launch, price change or other event. The brand sees it on its own chart. Use the ✕ beside a note to remove it.",
      "Campaign Cost hides cost per sample and per sale until every shift has a pay rate, on the page and in the CSV. Before, they counted spend only.",
      "Reliability no longer counts a second copy of a demo as a missing recap.",
    ],
  },
  {
    id: "2026-12-21s111o",
    date: "December 21, 2026",
    title: "One work queue, demo completion, and quieter pages",
    staffOnly: true,
    items: [
      "The dashboard has a Demo completion card for the last 30 days: booked or walk-up, worked, recap filed, recap approved, where demos drop off, and how long clients usually wait to see a recap.",
      "Reliability now counts walk-up demos. It was blank for brands that only use walk-up links.",
      "The work queue groups repeats into one row you can expand. The same queue is in Inbox. The dashboard refreshes itself every two minutes while it is open.",
      "People has one row of tabs, and Remove is in the ⋯ menu.",
      "Budget Pacing says how many visits have no demo fee and links to Demo Costs. Campaign Cost says No rate card instead of $0.00.",
    ],
  },
  {
    id: "2026-12-21s110o",
    date: "December 21, 2026",
    title: "Faster check-in for ambassadors",
    staffOnly: true,
    items: [
      "One line for a known ambassador — Someone who checked in on that phone before sees their short name and the last four digits of their number, with Change beside it. Event types now fit on the first screen.",
      "Photo status — Each check-in photo says Waiting, Uploading, Saved or Failed, so nobody leaves before photos are in.",
      "Tracker says why it is empty — Master Tracker tells you when a territory or filter is hiding requests, how many, and lets you clear it.",
      "Ask Spark names the brand — For admins, answers now name the brand they are about instead of saying This brand.",
    ],
  },
  {
    id: "2026-12-21s109o",
    date: "December 21, 2026",
    title: "Faster recap review",
    staffOnly: true,
    items: [
      "Fixed decision bar — Approve and Send back stay in view at the bottom while you scroll, on computers and phones.",
      "Checks only when something needs a look — Review checks show when one is flagged. When all pass, open Staff review at the end of the recap to see them.",
      "Engaged and Sold columns — The Recaps table lists each number in its own column, lined up on the right.",
      "PDF moved — Download the PDF from Export & more.",
    ],
  },
  {
    id: "2026-12-21s107o",
    date: "December 21, 2026",
    title: "View as Client matches the client, and cleaner admin lists",
    staffOnly: true,
    items: [
      "View as Client — The Program report now counts approved recaps only in client view, the same as a brand user sees. Before, it included recaps still waiting for review.",
      "Units per dollar — The ROI leaderboard only rates demos that have a recorded cost, so demos nobody has costed no longer make spend look better than it was.",
      "Rate cards — On Campaign Cost, use Set rate card beside a brand to enter what Ignite bills per demo. Nothing is filled in for you. It feeds the unbilled estimate, the margin, and new draft invoices.",
      "Reliability — The admin home shows how many shifts checked in on time and how many recaps came in within a day over the last 30 days, for the brand you have open.",
      "Admin lists — The work queue shows the store name instead of the full check-in title, Timesheet comes first under Payroll, and Remove is quieter on the Team page.",
    ],
  },
  {
    id: "2026-12-21s105o",
    date: "December 21, 2026",
    title: "Original Admin menu restored and faster server response times",
    staffOnly: true,
    items: [
      "Original Admin menu restored — Brought back the grouped Today, Requests, Recaps, Analytics, Workspace, Admin, Build, Catalogs, and System sidebar sections while keeping Billing & Invoices removed from client view.",
      "Warm server & database indexes — Kept one warm server instance running to remove cold-start delays and added concurrent database indexes for recap files, field values, attendance lookups, and event end times.",
    ],
  },
  {
    id: "2026-12-21s104o",
    date: "December 21, 2026",
    title: "Full Admin sidebar restored and engagement-led KPI fallback",
    staffOnly: true,
    items: [
      "Full Admin sidebar restored — Put Walk-ups, Missing Recaps, and Weekly Summaries back in the Admin sidebar alongside Account Map, Approvals, Plans, Photos, Inbox & Activity, and Reports & ROI.",
      "Engagement-led KPI fallback — Added fallback counting for people approached, interacted, or uniquely served when a brand has no sampled field, fixing empty dashboards for Luckin Coffee, Dude Wipes, Brand Revolution, Bastion Buntin, Breakaway, and Sipli without double-counting.",
    ],
  },
  {
    id: "2026-12-21s103o",
    date: "December 21, 2026",
    title: "Restored key pages to the Admin sidebar",
    staffOnly: true,
    items: [
      "Direct sidebar access — Restored Account Map, Approvals, Plans, and Photos directly in the Admin sidebar and aligned labels to Inbox & Activity and Reports & ROI.",
      "Clearer pending counts — Approvals now carries its own pending-approval badge instead of combining with Requests, and Plans routes straight to Field Marketing for Torch.",
    ],
  },
  {
    id: "2026-12-21s102o",
    date: "December 21, 2026",
    title: "Faster large-account loading across requests, recaps, and workspaces",
    staffOnly: true,
    items: [
      "Request list and sidebar counts — Combined redundant auth and tenant lookups, folded shift and timezone loading into fewer queries, and removed heavy grouping on missing-recap counts while keeping the exact same totals and privacy rules.",
      "Brand lists, workspace switching, and recaps — Eliminated per-row partner and shared-activation lookups, narrowed workspace loading to only needed columns, and switched unfiltered recap totals to faster index-backed counts.",
      "Lower overhead on large pages — Reused already-loaded request and event details in memory for market, open-shift, and recap-count fields, cutting hundreds of extra thread hops per 50-row page with zero database migrations.",
    ],
  },
  {
    id: "2026-12-21s100o",
    date: "December 21, 2026",
    title: "Unified Admin Work Queue, Cleaner Recap Review & Streamlined Navigation",
    staffOnly: true,
    items: [
      "One work queue across brands — Live check-in alerts, overdue notices, and cross-brand pending queues now share one deduplicated, oldest-first list with brand and type filters and keyboard navigation. Discarding visible notices moved into a menu with a confirmation showing how many notices will be hidden for every admin.",
      "Focused recap review bar — Previous, Next, Send back, and Approve & next stay visible while Edit, Share, Approve without advancing, Archive, and Delete sit inside the More menu (Delete last, with confirmation). When nothing is flagged, review checks collapse into a single expandable No issues found line.",
      "Eight top-level admin links — Sidebar groups daily work under Dashboard, Inbox, Schedule, Requests (Walk-ups, Plans, Account Map), Recaps (Photos, Missing), People, Reports, and Payroll (Timesheet, Receipts, Payments). Catalogs, templates, clients, team, imports, and system pages moved to Settings, all searchable in Jump.",
    ],
  },
  {
    id: "2026-12-21s97o",
    date: "December 21, 2026",
    title: "Ask Spark Model Routing, Code Interpreter, 3 Ops Tools & Quality Telemetry",
    staffOnly: true,
    items: [
      "Code interpreter, adaptive routing & cache tuning — Enabled code interpreter with a 25/day per-brand cap, added adaptive routing between gpt-6.1-terra and gpt-6.2-sol, moved dynamic context after static instructions for higher cache hits, and added a short-TTL repeat-answer cache.",
      "Three new staff ops tools & voice parity — Added ops_ba_reliability_lookup, ops_unbilled_revenue_summary, and ops_ai_spend_status strictly for Ignite staff, plus Web Speech voice dictation inside the admin Ask Spark modal.",
      "Quality telemetry loop & scheduler parity — Added chatQuality rollups (cache-hit %, reasoning tokens, thumbs counts, unsupported turns, and PII-redacted feedback clusters) to AI Telemetry and updated all 4 scheduler parity tests to 54 specs.",
    ],
  },
  {
    id: "2026-12-21s96o",
    date: "December 21, 2026",
    title: "Receipt Flag Launch, Overnight AI Batch Workflow & Faster API Concurrency",
    staffOnly: true,
    items: [
      "Finance check fix & receipt flags enabled — Batched duplicate-receipt lookups to remove per-visit queries, sanitized cross-brand flag details, hid internal late-filing notices from brand views, and enabled advisory receipt flags in production.",
      "Nightly AI batch workflow & async endpoints — Wired overnight batch helpers across receipts, consumer mentions, comment insights, and feedback themes (dry-run by default until opted in), fixed product-feeling storage, and moved 11 REST endpoints off the async event loop.",
      "Faster CI & leaner frontend — Added 25-minute shard caps, hang stack traces, and duration logging to backend CI; trimmed unused CSS, rolled older changelog entries into archive chunks, tuned mount data refreshes, and extracted pure helpers from core mega-files.",
    ],
  },
  {
    id: "2026-12-20s95o",
    date: "December 20, 2026",
    title: "Batch Invoicing, BA Reliability Scorecard & Field Recovery Polish",
    staffOnly: true,
    items: [
      "Batch invoicing & online invoice checkout — Generate multiple brand draft invoices in a single server call with per-brand error isolation, and support secure Stripe Checkout payment links on shared invoices when enabled.",
      "Unified BA reliability scorecard & field recovery — Added a staff-only Reliability tab inside People combining show-up, on-time, recap timing, drops, flags, and ratings; Live Board highlights shifts checked out over 4 hours with no recap, and check-in warns clearly when phone storage is full.",
      "Batch AI helpers & leaner frontend — Expanded overnight batch helpers across receipts, consumer mentions, comment insights, and feedback themes while keeping receipt flags off pending brand-view sanitization, and consolidated shared export, date, currency, and chat helpers.",
    ],
  },
  {
    id: "2026-12-20s94o",
    date: "December 20, 2026",
    title: "Critical Reliability Fixes, Weekly Summary Bulk Send & Ops Automation",
    staffOnly: true,
    items: [
      "Recap decline, support email & queue fixes — Resolved a bug that interrupted recap decline alerts and dropped support reply emails, fixed System Health cross-tenant queue totals, excluded archived brands from Approvals totals, restored Account Map store signals, and fixed carrier tracking and public drop page branding.",
      "Accurate overdue aging & cleaner ops screens — Missing recaps now age from the event date when shift times are missing, Inbox and Approvals separate direct items from cross-brand queues, People skips email welcomes for walk-up placeholder numbers, Plans & Billing handles uncapped tiers accurately, and mobile filters scroll cleanly.",
      "Bulk weekly sends, automation & faster chats — Added multi-select Send all reviewed on Weekly Summaries, eliminated chat inbox query fan-out, rate-limited public signup, added an overnight photo-batch cron, daily Wingspan reconciliation cron, morning digest exception rollup, and an optional disabled-by-default Gemini lane.",
    ],
  },
  {
    id: "2026-12-20s93o",
    date: "December 20, 2026",
    title: "Dashboard Cold-Load Fix, Weekend Staffing View & Denser Recap Triage",
    staffOnly: true,
    items: [
      "Cold-load crash & sidebar cleanup — Role-restricted dashboard queries now wait for sign-in to finish so home loads cleanly; secondary nav groups stay collapsed by default, duplicate account buttons are removed, and the recap action bar centers properly inside the page.",
      "Staffing Board weekend view & System Health — Added auto-scroll to active days plus Active days and Agenda toggles on the Staffing Board, widened System Health and Weekly Summaries with active-week browsing, and added search to recent error lists.",
      "Faster recap review & accurate attention queue — Compacted recap list filters, surfaced inline bulk actions, reconciled missing-photo warnings and repeated confirmation badges, and aligned Receipt & clock checks links with clear store, date, and BA context.",
    ],
  },
  {
    id: "2026-12-20s92o",
    date: "December 20, 2026",
    title: "Checked-In Status Labels & Live Board Title",
    staffOnly: true,
    items: [
      "Checked in, not on the clock — Status pills, filters, map labels, and headings on Live Board, Today, Calendar, Walk-ups, Timesheet, and BA check-in now say \"Checked in\" and \"Check-in\" instead of \"On the clock\" and \"Time clock\". The On the Clock page is now titled Live Board; open shifts read \"Still checked in\" in the Timesheet CSV.",
    ],
  },
  {
    id: "2026-12-20s91o",
    date: "December 20, 2026",
    title: "Accurate AI Cost Tracking, Overnight Photo Tagging & Smarter Routing",
    staffOnly: true,
    items: [
      "Accurate spend tracking after fallback retries — When a lower-cost background AI call is busy and retries on the standard tier, Spark now records the real billed tier so daily spend totals stay accurate.",
      "Overnight batch photo tagging ready to run — Added an optional overnight photo-library tagging job (half-price over a 24-hour window, dry-run by default) that skips photos changed before results return.",
      "Faster checks & updated backup models — Quick receipt photo counts skip extra thinking time, bulk Hours Check notes and emailed POS alias matching use lower-cost background capacity, and store lookup fallbacks prioritize newer models.",
    ],
  },
  {
    id: "2026-12-20s90o",
    date: "December 20, 2026",
    title: "More Reliable Photo Capture, Distance Filter & Readability Fixes",
    staffOnly: true,
    items: [
      "Fewer unreadable photo drops on mobile — Check-in now saves picked photos into memory immediately and retries once before flagging a file unreadable, protecting mobile and iCloud uploads from temporary read hiccups.",
      "Distance warnings filter in System Health — Added a calm Distance warnings filter pill with live counts inside Check-in signals so staff can spot mis-pinned venues without mixing them into critical failures.",
      "Comma-decimal inputs, clearer labels & reliability fixes — Upgraded remaining decimal inputs to accept comma decimals, raised tiny labels across the largest views for easier reading, and fixed two rare backend error-handling paths.",
    ],
  },
  {
    id: "2026-12-19s89o",
    date: "December 19, 2026",
    title: "Field Reliability Upgrades, Geofence Signals & Second-Shift Labels",
    staffOnly: true,
    items: [
      "Back-to-back store recaps stay distinct — Filing another same-day recap on any store standing link now labels it Second shift (or Third shift) automatically and explains that it will not overwrite the first filing.",
      "Smarter photo upload retries & clearer failure signals — Transient upload resets now back off and reuse the active upload link before requesting a new one, queued recap refusal alerts include a sanitized failure reason, and distance warnings over 0.5 mi now appear in Check-in signals.",
      "Comma-decimal parity, stale-tab refresh & micro-type floor — Mileage fields on check-in and event pages now accept comma decimals cleanly, check-in pages show a gentle refresh banner when a newer update deploys, and the last 9 tiny labels in Brand Kit Studio moved up to 11px.",
    ],
  },
  {
    id: "2026-12-19s88o",
    date: "December 19, 2026",
    title: "Smoother Spend Amount Entry on Mobile & Non-US Keyboards",
    staffOnly: true,
    items: [
      "Accepts whole dollars & comma decimals — Account Spend Amount fields now accept 1-3 digit whole dollars (like 38 saved as 38.00) and comma decimals from European or non-US phone keyboards (like 38,50 saved as 38.50) while still stripping thousands commas.",
      "One-tap fix chips for ambiguous 4-digit entries — When someone enters 4 or more digits without a decimal (like 2489), the field offers quick Use $24.89 and Use $2489.00 buttons so BAs never get stuck.",
    ],
  },
  {
    id: "2026-12-19s87o",
    date: "December 19, 2026",
    title: "Clearer Geofence Prompt & Accurate Walk-Up GPS Labels",
    staffOnly: true,
    items: [
      "Clearer check-in location prompt — Added a reassuring line inside the distance confirmation popup explaining that BAs are not blocked and should tap Confirm & check in anyway when at the right store instead of starting a second check-in.",
      "Accurate Walk-ups Geofence status — Distinguished between Not clocked in, No venue pin (clock-in GPS captured but event lacks coordinates), and No GPS in the Walk-ups quick inspector so live punches are no longer mislabeled.",
    ],
  },
  {
    id: "2026-12-19s86o",
    date: "December 19, 2026",
    title: "Micro-Type Floor, Theme-Token Parity & Zero Remaining Pulse Skeletons",
    staffOnly: true,
    items: [
      "Readable micro-type & concentric field cards — Raised sub-12px labels across Training Hub, System Health, Store Prep, and Check-In while tightening outer check-in card radii to consistent 12px/8px steps.",
      "Theme-safe provider submit & studio chrome — Replaced hardcoded light and dark surface colors on provider mobile submit and studio frames with theme-aware variables so both appearances stay balanced.",
      "Zero remaining pulse skeletons or broad transitions — Converted every remaining pulsing skeleton to directional shimmer bars and narrowed all 21 broad hover transitions to explicit GPU-safe properties.",
    ],
  },
  {
    id: "2026-12-19s85o",
    date: "December 19, 2026",
    title: "Editorial Polish Pass, Unified Elevation Tokens & Quieter Scheduling Queues",
    staffOnly: true,
    items: [
      "Calmer scheduling & staffing boards — Routine staffed, confirmed, live, and booked states now display as plain text with a quiet status dot on the BA calendar, staffing board, and Field Marketing tracker so conflicts and unstaffed shifts jump out immediately.",
      "Consistent elevation & shimmer tokens — Added shared elevation levels and reduced-motion-safe shimmer loading bars, clearing 20 pulsing skeleton blocks, 21 sticky footer shadow literals, and 3 unnecessary blur effects on flat controls.",
      "Cleaner operational copy — Shortened header subtitles and removed filler phrasing and prose em-dashes across pending signups, brands, people, billing, missing recaps, setup guide, request creation, and custom recap views.",
    ],
  },
  {
    id: "2026-12-19s84o",
    date: "December 19, 2026",
    title: "Unified API Transport, Complete Error Logging & Centralized Brand Policies",
    staffOnly: true,
    items: [
      "Shared API transport across admin modals — Moved the last 12 authenticated raw request helpers in jobs, invites, talent readiness, team, goals, notifications, recent submissions, and request dialogs onto the shared client with cancel support and automatic session refresh.",
      "Zero silent background catches — Replaced the remaining 46 silent catch blocks across server helpers with structured warning or debug logs (guarding against recursive error-monitor logging) and removed the last 3 stray startup print statements.",
      "Clean workflow drift gate & brand policies — Explicitly allowlisted branch-only deployment workflows so the parity checker exits cleanly on all 80 shared files, and centralized five remaining brand policy checks into one shared module.",
    ],
  },
];

export const RECENT_WHATS_NEW_ORDER: readonly string[] = [
  "2026-12-23s118",
  "2026-12-22s119o",
  "2026-12-22s118",
  "2026-12-22s118o",
  "2026-12-22s117o",
  "2026-12-22s117",
  "2026-12-22s116o",
  "2026-12-22s116",
  "2026-12-21s115o",
  "2026-12-21s114o",
  "2026-12-21s114",
  "2026-12-21s113",
  "2026-12-21s112o",
  "2026-12-21s112",
  "2026-12-21s111o",
  "2026-12-21s111",
  "2026-12-21s110o",
  "2026-12-21s110",
  "2026-12-21s109o",
  "2026-12-21s109",
  "2026-12-21s108",
  "2026-12-21s107o",
  "2026-12-21s107",
  "2026-12-21s106",
  "2026-12-21s105o",
  "2026-12-21s104",
  "2026-12-21s104o",
  "2026-12-21s103o",
  "2026-12-21s102",
  "2026-12-21s102o",
  "2026-12-21s101",
  "2026-12-21s100o",
  "2026-12-21s99",
  "2026-12-21s98",
  "2026-12-21s97o",
  "2026-12-21s97",
  "2026-12-21s96o",
  "2026-12-21s96",
  "2026-12-20s95o",
  "2026-12-20s95",
  "2026-12-20s94o",
  "2026-12-20s94",
  "2026-12-20s93o",
  "2026-12-20s93",
  "2026-12-20s92o",
  "2026-12-20s91o",
  "2026-12-20s90o",
  "2026-12-20s90",
  "2026-12-19s89o",
  "2026-12-19s88o",
  "2026-12-19s87o",
  "2026-12-19s86o",
  "2026-12-19s86",
  "2026-12-19s85o",
  "2026-12-19s85",
  "2026-12-19s84o",
  "2026-12-19s84",
  "2026-12-18s84o",
  "2026-12-18s83o",
  "2026-12-18s83",
  "2026-12-18s82o",
  "2026-12-18s82",
  "2026-12-18s81o",
  "2026-12-18s81",
  "2026-12-18s80o",
  "2026-12-18s80",
  "2026-12-18s79o",
  "2026-12-18s79",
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
