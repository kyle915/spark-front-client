import {
  normalizeTenantKey,
  tenantLogoCandidates,
} from "@/layout/tenantLogo";

/* Impact is the one heavy condensed face present on effectively every phone
   and desktop, which is why the brand's own guide falls back to it. No
   webfont round trip on a page BAs open on store LTE. */
const DISPLAY =
  'Bungee, Impact, Haettenschweiler, "Arial Narrow Bold", "Franklin Gothic Bold", sans-serif';

const INK = "#0A0A0A";
const CREAM = "#F4EFE3";
const BLOOD = "#D9251D";
const GOLD = "#FFD83D";
const MUTED = "#8C8880";

export type TrainingHubTheme = {
  isLiquidDeath: boolean;
  displayFont: string;
  bg: string;
  text: string;
  accent: string;
  secondary: string;
  muted: string;
  cardBg: string;
  cardBorder: string;
  description: string;
  buttonBg: string;
  buttonColor: string;
  videoButtonBg: string;
};

export function isLiquidDeathBrand(
  brandName: string | null | undefined,
): boolean {
  return normalizeTenantKey(brandName).includes("liquiddeath");
}

/** LD keeps its guide skin; everyone else gets neutral Spark dark + lime. */
export function trainingHubTheme(
  brandName: string | null | undefined,
): TrainingHubTheme {
  if (isLiquidDeathBrand(brandName)) {
    return {
      isLiquidDeath: true,
      displayFont: DISPLAY,
      bg: INK,
      text: CREAM,
      accent: BLOOD,
      secondary: GOLD,
      muted: MUTED,
      cardBg: "#121110",
      cardBorder: "rgba(244,239,227,0.14)",
      description: "rgba(244,239,227,0.72)",
      buttonBg: CREAM,
      buttonColor: INK,
      videoButtonBg: GOLD,
    };
  }
  return {
    isLiquidDeath: false,
    displayFont: "'Geist', 'Geist Fallback', 'Helvetica Neue', Arial, sans-serif",
    bg: "#ffffff",
    text: "#171a1c",
    accent: "#171a1c",
    secondary: "rgba(23, 26, 28, 0.78)",
    muted: "rgba(23, 26, 28, 0.58)",
    cardBg: "#ffffff",
    cardBorder: "#d5d9da",
    description: "rgba(23, 26, 28, 0.76)",
    buttonBg: "#171a1c",
    buttonColor: "#ffffff",
    videoButtonBg: "#171a1c",
  };
}

/** Same official marks check-in / spark-form resolve; null when unknown. */
export function trainingHubLogoSrc(
  brandName: string | null | undefined,
): string | null {
  return tenantLogoCandidates({ name: brandName ?? "" })[0] ?? null;
}
