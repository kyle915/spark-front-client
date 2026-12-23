export interface CampaignFunnelInput {
  events: number;
  recaps: number;
  consumersReached: number;
  samplesDistributed: number;
  productsSold: number;
  cansSold: number;
  packsSold: number;
  totalEngagements: number;
  firstTimeConsumers: number;
  brandAwareConsumers: number;
  willingToPurchase: number;
}

export interface CampaignFunnelStage {
  key: string;
  label: string;
  value: number;
  barPct: number;
  rateNote: string | null;
}

/**
 * Units sold as a share of samples handed out, or of people reached when no
 * samples were recorded. The base is named because the percent often stands
 * away from its counts. Null when either count is missing or it passes 100%.
 */
export function campaignConversion(
  kpis: Pick<CampaignFunnelInput, "productsSold" | "samplesDistributed" | "consumersReached">,
): { pct: string; base: string } | null {
  const sold = kpis.productsSold;
  const [count, base] =
    kpis.samplesDistributed > 0
      ? [kpis.samplesDistributed, "samples handed out"]
      : [kpis.consumersReached, "people reached"];
  if (!(sold > 0) || !(count > 0) || sold > count) return null;
  return { pct: `${((sold / count) * 100).toFixed(1)}%`, base };
}

export function buildCampaignFunnel(
  kpis: CampaignFunnelInput,
): CampaignFunnelStage[] {
  const [answerBase, answerBaseLabel] =
    kpis.samplesDistributed > 0
      ? [kpis.samplesDistributed, "of samples handed out"]
      : kpis.totalEngagements > kpis.consumersReached
        ? [kpis.totalEngagements, "of engagements"]
        : [kpis.consumersReached, "of people reached"];

  const pctOf = (num: number, denom: number, suffix: string): string | null => {
    if (!(num > 0) || !(denom > 0) || num > denom) return null;
    return `${Math.round((num / denom) * 100)}% ${suffix}`;
  };

  const candidates: Array<{
    key: string;
    label: string;
    value: number;
    rateNote: string | null;
  }> = [
    {
      key: "reached",
      label: "Consumers reached",
      value: kpis.consumersReached,
      rateNote:
        kpis.events > 0
          ? `${Math.round(kpis.consumersReached / kpis.events).toLocaleString("en-US")} avg / event`
          : null,
    },
    {
      key: "sampled",
      label: "Samples distributed",
      value: kpis.samplesDistributed,
      rateNote: pctOf(kpis.samplesDistributed, kpis.consumersReached, "of people reached"),
    },
    {
      key: "first_time",
      label: "First-time trial",
      value: kpis.firstTimeConsumers,
      rateNote: pctOf(kpis.firstTimeConsumers, answerBase, answerBaseLabel),
    },
    {
      key: "willing",
      label: "Willing to purchase",
      value: kpis.willingToPurchase,
      rateNote: pctOf(kpis.willingToPurchase, answerBase, answerBaseLabel),
    },
    {
      key: "sold",
      label: "Units sold",
      value: kpis.productsSold,
      rateNote: (() => {
        const conv = campaignConversion(kpis);
        return conv ? `${conv.pct} of ${conv.base}` : null;
      })(),
    },
  ];

  const active = candidates.filter((c) => c.value > 0);
  if (active.length === 0) return [];
  const maxVal = Math.max(1, ...active.map((c) => c.value));

  return active.map((c) => ({
    ...c,
    barPct: Math.min(100, Math.max(4, Math.round((c.value / maxVal) * 100))),
  }));
}
