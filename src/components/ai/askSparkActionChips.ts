import { buildStoreScheduleHref } from "@/lib/storeProfile";
import { extractRetailerBannerName } from "@/store/buyerPackStore";

export type AskSparkActionChipKind =
  | "wave"
  | "store_profile"
  | "buyer_pack"
  | "rmm_email";

export interface AskSparkActionChip {
  key: string;
  kind: AskSparkActionChipKind;
  label: string;
  href: string;
  entityLabel?: string;
  externalMailto?: boolean;
}

export interface AskSparkActionSource {
  readonly tool?: string | null;
  readonly label?: string | null;
  readonly link?: string | null;
}

const ACTION_TOOLS = new Set([
  "get_recommended_next_actions",
  "get_store_signals",
  "get_store_recommendations",
]);

const STORE_TOOLS = new Set([
  "get_recommended_next_actions",
  "get_store_signals",
  "get_store_recommendations",
  "get_store_performance",
  "get_store_dossier_and_coverage",
]);

const WAVE_TOOLS = new Set([
  "propose_demo_wave",
  "get_recommended_next_actions",
  "get_store_recommendations",
]);

const BUYER_TOOLS = new Set([
  "get_buyer_report_and_merchandising_lift",
  "get_recommended_next_actions",
  "get_store_recommendations",
]);

const GENERIC_LINK_LABELS = new Set([
  "store",
  "store profile",
  "store dossier",
  "store performance",
  "store signals",
  "store recommendations",
  "recommended actions",
  "recommended next actions",
  "view store",
  "open store",
  "profile",
  "details",
  "account map",
  "wave planner",
  "open wave planner",
  "demo wave",
  "buyer report",
  "buyer pack",
  "schedule visit",
  "book demo",
  "repeat demo",
]);

const MARKDOWN_LINK_RE = /(!)?\[([^\]\n]+)\]\(([^)\n]+)\)/g;
const STORE_PROFILE_PATH_RE = /^\/stores?\/([^/?#]+)$/i;
const RESTOCK_OOS_GUIDANCE_RE =
  /\b(out[- ]of[- ]stock|oos|stockout|restock|re-?order|zero facings|shelf gap|missing price tags?|low stock)\b/i;
const STORE_CONTEXT_WORD_RE =
  /\b(store|door|retailer|chain|endcap|shelf|aisle|distributor|manager|buyer|rmm|demo|sampling|visit|location|account)\b/i;

/**
 * Only allow relative internal Spark app paths (starting with a single `/`,
 * never `//`, `/\`, `javascript:`, or `data:`) or `mailto:` links without
 * header-injection control characters.
 */
export function isSafeAskSparkActionHref(href: string): boolean {
  const clean = (href ?? "").trim();
  if (!clean || /[\r\n\0]/.test(clean)) return false;
  if (/^mailto:/i.test(clean)) {
    return clean.length > "mailto:".length;
  }
  if (
    clean.startsWith("/") &&
    !clean.startsWith("//") &&
    !clean.startsWith("/\\")
  ) {
    return true;
  }
  return false;
}

function cleanEntityText(raw: string | null | undefined): string {
  const stripped = (raw ?? "")
    .replace(/^store:\s*/i, "")
    .replace(/[*_`]/g, "")
    .trim();
  if (!stripped) return "";
  if (GENERIC_LINK_LABELS.has(stripped.toLowerCase())) return "";
  return stripped;
}

function stripMarkdownForExcerpt(markdown: string, maxChars: number): string {
  const plain = (markdown ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[([^\]\n]*)\]\([^)\n]+\)/g, "$1")
    .replace(/\[([^\]\n]+)\]\([^)\n]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`~>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return "";
  if (plain.length <= maxChars) return plain;
  return `${plain.slice(0, maxChars - 1).trimEnd()}…`;
}

function buildAskSparkRmmMailto(opts: {
  brandName?: string | null;
  targetLabel?: string | null;
  hasRestockSignal: boolean;
  answerMarkdown: string;
}): string {
  const brand = (opts.brandName ?? "").trim();
  const target = (opts.targetLabel ?? "").trim();
  const topic = opts.hasRestockSignal
    ? "Restock & shelf follow-up"
    : "Recommended store actions";

  const subject = [brand || "Spark follow-up", topic, target || null]
    .filter(Boolean)
    .join(" · ");

  const excerpt = stripMarkdownForExcerpt(opts.answerMarkdown, 260);
  const bodyLines = [
    "Hi team,",
    "",
    target
      ? `Sharing a Spark follow-up for ${target}${brand ? ` (${brand})` : ""}:`
      : `Sharing a Spark follow-up${brand ? ` for ${brand}` : ""}:`,
    "",
    excerpt || "Please review the recommended store actions in Spark.",
    "",
    "Can we align on next steps and target timing?",
  ];

  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyLines.join("\n"))}`;
}

/**
 * Derives up to 4 crisp, deduplicated 1-click action chips (`+ Wave`,
 * `Store profile`, `Build Buyer Pack`, `Draft RMM email`) from a completed
 * Ask Spark answer and its grounded tool sources.
 *
 * Returns `[]` cleanly for general non-store/non-action answers.
 */
export function deriveAskSparkActionChips(
  sources: readonly AskSparkActionSource[],
  answerMarkdown: string,
  brandName?: string | null,
): AskSparkActionChip[] {
  const answer = (answerMarkdown ?? "").trim();
  const safeSources = Array.isArray(sources) ? sources : [];
  if (!answer && safeSources.length === 0) return [];

  const tools = new Set<string>();
  const collectedLinks: Array<{ text: string; href: string }> = [];

  // 1. Markdown links inside the answer take highest priority for entity specificity.
  if (answer) {
    MARKDOWN_LINK_RE.lastIndex = 0;
    let match: RegExpExecArray | null = MARKDOWN_LINK_RE.exec(answer);
    while (match !== null) {
      const isImage = Boolean(match[1]);
      const text = (match[2] ?? "").trim();
      const rawHref = (match[3] ?? "").trim();
      if (!isImage && rawHref.startsWith("/") && isSafeAskSparkActionHref(rawHref)) {
        collectedLinks.push({ text, href: rawHref });
      }
      match = MARKDOWN_LINK_RE.exec(answer);
    }
  }

  // 2. Source links & tool names from grounded Ask Spark tool calls.
  for (const src of safeSources) {
    const tool = (src.tool ?? "").trim().toLowerCase();
    if (tool) tools.add(tool);
    const rawLink = (src.link ?? "").trim();
    if (rawLink.startsWith("/") && isSafeAskSparkActionHref(rawLink)) {
      collectedLinks.push({ text: (src.label ?? "").trim(), href: rawLink });
    }
  }

  let explicitStoreProfileHref: string | null = null;
  let explicitAccountMapStoreHref: string | null = null;
  let explicitRequestCreateHref: string | null = null;
  let explicitWavePlannerHref: string | null = null;
  let explicitBanner = "";
  let primaryStore = "";
  let hasBuyerReportLink = false;

  for (const item of collectedLinks) {
    let parsed: URL;
    try {
      parsed = new URL(item.href, "https://spark.local");
    } catch {
      continue;
    }
    const pathname = parsed.pathname;
    const params = parsed.searchParams;

    if (STORE_PROFILE_PATH_RE.test(pathname)) {
      if (!explicitStoreProfileHref) {
        explicitStoreProfileHref = item.href;
      }
      if (!primaryStore) {
        const label = cleanEntityText(item.text);
        if (label) primaryStore = label;
      }
      continue;
    }

    if (pathname === "/requests/create") {
      if (
        !explicitRequestCreateHref ||
        (!explicitRequestCreateHref.includes("?") && item.href.includes("?"))
      ) {
        explicitRequestCreateHref = item.href;
      }
      const venue = (params.get("venue") ?? "").trim();
      if (venue && !primaryStore) {
        primaryStore = venue;
      }
      continue;
    }

    if (pathname === "/account-map") {
      const isWave =
        params.get("wave") === "1" || Boolean((params.get("waveStores") ?? "").trim());
      if (isWave && !explicitWavePlannerHref) {
        explicitWavePlannerHref = item.href;
      }
      const q = (params.get("q") ?? "").trim();
      if (q) {
        if (!primaryStore) primaryStore = q;
        if (!explicitAccountMapStoreHref) explicitAccountMapStoreHref = item.href;
      }
      const waveNames = (params.get("waveNames") ?? "").trim();
      if (waveNames && !primaryStore) {
        const first = waveNames
          .split(/[|,]/)
          .map((s) => s.trim())
          .find(Boolean);
        if (first) primaryStore = first;
      }
      continue;
    }

    if (pathname === "/buyer-report") {
      hasBuyerReportLink = true;
      const chain = (params.get("chain") || params.get("retailer") || "").trim();
      if (chain && !explicitBanner) {
        explicitBanner = chain;
      }
    }
  }

  const hasActionTool = Array.from(tools).some((t) => ACTION_TOOLS.has(t));
  const hasStoreTool = Array.from(tools).some((t) => STORE_TOOLS.has(t));
  const hasWaveTool = Array.from(tools).some((t) => WAVE_TOOLS.has(t));
  const hasBuyerTool = Array.from(tools).some((t) => BUYER_TOOLS.has(t));

  const retailerBanner =
    explicitBanner || (primaryStore ? extractRetailerBannerName(primaryStore) : "");

  const hasRestockOrOosGuidance =
    Boolean(answer) &&
    RESTOCK_OOS_GUIDANCE_RE.test(answer) &&
    (Boolean(primaryStore || retailerBanner || explicitStoreProfileHref) ||
      hasStoreTool ||
      hasActionTool ||
      STORE_CONTEXT_WORD_RE.test(answer));

  const chips: AskSparkActionChip[] = [];
  const seenKinds = new Set<AskSparkActionChipKind>();
  const seenHrefs = new Set<string>();

  const addChip = (chip: AskSparkActionChip) => {
    if (chips.length >= 4) return;
    if (seenKinds.has(chip.kind) || seenHrefs.has(chip.href)) return;
    if (!isSafeAskSparkActionHref(chip.href)) return;
    seenKinds.add(chip.kind);
    seenHrefs.add(chip.href);
    chips.push(chip);
  };

  // 1. + Wave
  const waveHref =
    explicitRequestCreateHref ??
    explicitWavePlannerHref ??
    (primaryStore ? buildStoreScheduleHref({ name: primaryStore }) : null) ??
    (hasWaveTool ? "/account-map?wave=1" : null);

  if (waveHref) {
    addChip({
      key: "wave",
      kind: "wave",
      label: "+ Wave",
      href: waveHref,
      entityLabel: primaryStore || retailerBanner || undefined,
    });
  }

  // 2. Store profile
  const storeProfileHref =
    explicitStoreProfileHref ??
    explicitAccountMapStoreHref ??
    (primaryStore ? `/account-map?q=${encodeURIComponent(primaryStore)}` : null);

  if (storeProfileHref) {
    addChip({
      key: "store_profile",
      kind: "store_profile",
      label: "Store profile",
      href: storeProfileHref,
      entityLabel: primaryStore || undefined,
    });
  }

  // 3. Build Buyer Pack
  const buyerPackHref = retailerBanner
    ? `/buyer-report?chain=${encodeURIComponent(retailerBanner)}`
    : hasBuyerTool || hasBuyerReportLink
      ? "/buyer-report"
      : null;

  if (buyerPackHref) {
    addChip({
      key: "buyer_pack",
      kind: "buyer_pack",
      label: "Build Buyer Pack",
      href: buyerPackHref,
      entityLabel: retailerBanner || undefined,
    });
  }

  // 4. Draft RMM email
  if (hasActionTool || hasRestockOrOosGuidance) {
    const targetLabel = primaryStore || retailerBanner || null;
    const mailtoHref = buildAskSparkRmmMailto({
      brandName,
      targetLabel,
      hasRestockSignal: hasRestockOrOosGuidance,
      answerMarkdown: answer,
    });
    addChip({
      key: "rmm_email",
      kind: "rmm_email",
      label: "Draft RMM email",
      href: mailtoHref,
      entityLabel: targetLabel || undefined,
      externalMailto: true,
    });
  }

  return chips;
}
