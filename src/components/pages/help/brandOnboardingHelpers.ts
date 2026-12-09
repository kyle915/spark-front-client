export interface BrandFaqPair {
  question: string;
  answer: string;
}

export interface BrandOnboardingSnapshot {
  tenantName: string;
  logoUrl: string | null;
  primaryColor: string | null;
  darkCssVariables: Record<string, string>;
  lightCssVariables: Record<string, string>;
  skuCount: number;
  skuNames: string[];
  faqCount: number;
  hasTalkingPoints: boolean;
  talkingPoints: string;
  existingFaqs: BrandFaqPair[];
  memberCount: number;
  pendingInviteCount: number;
  isBrandAdmin: boolean;
  canInviteTeam: boolean;
}

export type BrandOnboardingStepId = "identity" | "products" | "faqs" | "team";

export interface BrandOnboardingStepState {
  id: BrandOnboardingStepId;
  title: string;
  description: string;
  done: boolean;
  statusLabel: string;
}

export interface BrandOnboardingSummary {
  steps: BrandOnboardingStepState[];
  doneCount: number;
  totalCount: number;
  pct: number;
  isComplete: boolean;
}

const DEFAULT_THEME_PRIMARY_HEX = "#12439B";
const HEX6_RE = /^#[0-9A-F]{6}$/;
const HEX3_RE = /^#[0-9A-F]{3}$/;

export function normalizeHexColor(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? "").trim().toUpperCase();
  if (!trimmed) return null;
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (HEX6_RE.test(withHash)) return withHash;
  if (HEX3_RE.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

export function isCustomBrandAccent(color: string | null | undefined): boolean {
  const normalized = normalizeHexColor(color);
  if (!normalized) return false;
  return normalized !== DEFAULT_THEME_PRIMARY_HEX;
}

export function extractPrimaryColorFromTheme(
  darkVars: Record<string, string> | null | undefined,
  lightVars: Record<string, string> | null | undefined,
): string | null {
  const candidates = [
    darkVars?.["--color-primary"],
    lightVars?.["--color-primary"],
    darkVars?.["--color-accent"],
    lightVars?.["--color-accent"],
  ];
  for (const c of candidates) {
    const hex = normalizeHexColor(c);
    if (hex) return hex;
  }
  return null;
}

export function computeBrandOnboardingSummary(
  snapshot: BrandOnboardingSnapshot,
): BrandOnboardingSummary {
  const hasLogo = Boolean(snapshot.logoUrl?.trim());
  const hasCustomColor = isCustomBrandAccent(snapshot.primaryColor);
  const identityDone = hasLogo || hasCustomColor;
  const productsDone = snapshot.skuCount > 0;
  const faqsDone = snapshot.faqCount > 0 || snapshot.hasTalkingPoints;
  const teamDone = snapshot.memberCount > 1 || snapshot.pendingInviteCount > 0;

  const identityStatus =
    hasLogo && hasCustomColor
      ? `Logo & accent ${snapshot.primaryColor} set`
      : hasLogo
        ? "Brand logo uploaded"
        : hasCustomColor
          ? `Accent ${snapshot.primaryColor} saved`
          : "Logo & accent color pending";

  const productsStatus =
    snapshot.skuCount > 0
      ? `${snapshot.skuCount} active SKU${snapshot.skuCount === 1 ? "" : "s"}`
      : "No SKUs added yet";

  const faqsStatus =
    snapshot.faqCount > 0 && snapshot.hasTalkingPoints
      ? `${snapshot.faqCount} FAQ${snapshot.faqCount === 1 ? "" : "s"} & talking points live`
      : snapshot.faqCount > 0
        ? `${snapshot.faqCount} shopper FAQ${snapshot.faqCount === 1 ? "" : "s"} saved`
        : snapshot.hasTalkingPoints
          ? "Talking points saved"
          : "No FAQs or talking points yet";

  const teamStatus =
    snapshot.memberCount > 1
      ? `${snapshot.memberCount} workspace members${
          snapshot.pendingInviteCount > 0
            ? ` · ${snapshot.pendingInviteCount} pending`
            : ""
        }`
      : snapshot.pendingInviteCount > 0
        ? `${snapshot.pendingInviteCount} invite${snapshot.pendingInviteCount === 1 ? "" : "s"} sent`
        : `${Math.max(1, snapshot.memberCount)} member · invite teammates`;

  const steps: BrandOnboardingStepState[] = [
    {
      id: "identity",
      title: "Brand Identity",
      description: "Set your primary accent color and upload your brand logo for decks and field sheets.",
      done: identityDone,
      statusLabel: identityStatus,
    },
    {
      id: "products",
      title: "Products / SKUs",
      description: "Add the SKUs ambassadors sample and track on shelf during store demos.",
      done: productsDone,
      statusLabel: productsStatus,
    },
    {
      id: "faqs",
      title: "Shopper FAQs & Talking Points",
      description: "Give field ambassadors crisp answers to top shopper questions before shift day.",
      done: faqsDone,
      statusLabel: faqsStatus,
    },
    {
      id: "team",
      title: "Invite Your Team",
      description: "Bring marketing, sales, or regional leads into your Spark workspace.",
      done: teamDone,
      statusLabel: teamStatus,
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  const totalCount = steps.length;
  const pct = Math.round((doneCount / totalCount) * 100);

  return {
    steps,
    doneCount,
    totalCount,
    pct,
    isComplete: doneCount >= totalCount,
  };
}

export function brandOnboardingDismissKey(
  tenantId: string | number | null | undefined,
): string {
  return `spark.brandOnboarding.dismissed.${tenantId ?? "default"}`;
}

export function shouldShowClientOnboardingCard(args: {
  isBrandAdmin: boolean;
  dismissed: boolean;
  doneCount: number;
  totalCount: number;
}): boolean {
  if (!args.isBrandAdmin) return false;
  if (args.dismissed) return false;
  return args.doneCount < args.totalCount;
}
