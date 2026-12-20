export type RecapChannelKey =
  | "retail"
  | "onprem"
  | "event"
  | "guerilla"
  | "seeding";

export type RecapChannelBadgeTone = "neutral" | "sky" | "amber";

export interface RecapChannelBadge {
  key: RecapChannelKey;
  label: string;
  tone: RecapChannelBadgeTone;
}

export interface RecapChannelStat {
  label: string;
  value: string;
  tone?: "lime" | undefined;
}

export interface RecapChannelStatInput {
  recapType?: string | null;
  engagements?: number | null;
  consumersSampled?: number | null;
  isDryDemo?: boolean | null;
  peopleEngaged?: number | null;
  productsSold?: number | null;
  accountSpendAmount?: number | null;
  fileCount?: number | null;
}

export function classifyRecapChannelBadge(
  recapType?: string | null,
): RecapChannelBadge {
  const norm = (recapType ?? "").trim().toLowerCase();
  if (norm === "onprem") {
    return { key: "onprem", label: "On-Premise", tone: "amber" };
  }
  if (norm === "event") {
    return { key: "event", label: "Field Event", tone: "sky" };
  }
  if (norm === "guerilla") {
    return { key: "guerilla", label: "Field · Guerilla", tone: "sky" };
  }
  if (norm === "seeding") {
    return { key: "seeding", label: "Seeding", tone: "neutral" };
  }
  return { key: "retail", label: "In-Store", tone: "neutral" };
}

/** Calm hairline badge styles tuned for both light & dark Spark themes (never neon). */
export function recapChannelBadgeStyle(tone: RecapChannelBadgeTone): {
  background: string;
  border: string;
  color: string;
} {
  if (tone === "amber") {
    return {
      background: "var(--spark-warn-bg)",
      border: "1px solid var(--spark-warn-border)",
      color: "var(--spark-warn-badge-ink)",
    };
  }
  if (tone === "sky") {
    return {
      background: "var(--spark-info-bg)",
      border: "1px solid color-mix(in srgb, var(--spark-info-ink) 28%, transparent)",
      color: "var(--spark-info-ink)",
    };
  }
  return {
    background: "var(--spark-surface-2)",
    border: "1px solid var(--spark-border)",
    color: "var(--spark-text-secondary)",
  };
}

const fmtCount = (n: number | null | undefined): string =>
  n != null ? n.toLocaleString("en-US") : "—";

/**
 * Resolve channel-native 3-column summary metrics for Recap cards and Quick Peek.
 *
 * - In-Store (`retail`): Sampled / Reached · Sold · Conv (exact legacy behavior).
 * - On-Premise (`onprem`): Sampled / Reached · Sold · Tab spend (when present) else Conv.
 * - Field Event / Guerilla (`event` | `guerilla`): avoids dead `Sold: —` + `Conv: —`
 *   cells by surfacing Engaged / Sold / Photos / Channel cleanly.
 * - Seeding (`seeding`): Sampled / Drops · Photos · Channel ("Seeding").
 */
export function resolveRecapChannelStats(
  recap: RecapChannelStatInput,
  conv: { convValue: string; convLive: boolean },
): [RecapChannelStat, RecapChannelStat, RecapChannelStat] {
  const { key } = classifyRecapChannelBadge(recap.recapType);
  const hasDryPeople = Boolean(
    recap.isDryDemo && recap.peopleEngaged != null && recap.peopleEngaged > 0,
  );
  const hasSampled = recap.consumersSampled != null && recap.consumersSampled > 0;
  const hasEngagements = recap.engagements != null && recap.engagements > 0;
  const reachLabel = hasDryPeople
    ? "Engaged"
    : recap.consumersSampled != null && !recap.isDryDemo
      ? "Sampled"
      : "Reached";
  const reachValue = hasDryPeople
    ? fmtCount(recap.peopleEngaged)
    : hasEngagements
      ? fmtCount(recap.engagements)
      : hasSampled
        ? fmtCount(recap.consumersSampled)
        : fmtCount(recap.engagements ?? recap.consumersSampled);

  if (key === "onprem") {
    const hasSpend =
      recap.accountSpendAmount != null && recap.accountSpendAmount > 0;
    return [
      { label: reachLabel, value: reachValue },
      { label: "Sold", value: fmtCount(recap.productsSold) },
      hasSpend
        ? {
            label: "Tab spend",
            value: `$${Math.round(recap.accountSpendAmount!).toLocaleString("en-US")}`,
          }
        : {
            label: "Conv",
            value: conv.convValue,
            tone: conv.convLive ? "lime" : undefined,
          },
    ];
  }

  if (key === "event" || key === "guerilla") {
    const hasPeople = recap.peopleEngaged != null && recap.peopleEngaged > 0;
    const hasSold = recap.productsSold != null && recap.productsSold > 0;
    const hasFiles = recap.fileCount != null && recap.fileCount > 0;

    const stat1: RecapChannelStat = {
      label: "Sampled",
      value: fmtCount(recap.consumersSampled ?? recap.engagements),
    };

    const stat2: RecapChannelStat = hasPeople
      ? {
          label: "Engaged",
          value: recap.peopleEngaged!.toLocaleString("en-US"),
        }
      : hasSold
        ? {
            label: "Sold",
            value: recap.productsSold!.toLocaleString("en-US"),
          }
        : {
            label: "Photos",
            value: (recap.fileCount ?? 0).toLocaleString("en-US"),
          };

    const stat3: RecapChannelStat =
      hasSold && hasPeople
        ? {
            label: "Sold",
            value: recap.productsSold!.toLocaleString("en-US"),
          }
        : hasFiles && hasPeople
          ? {
              label: "Photos",
              value: recap.fileCount!.toLocaleString("en-US"),
            }
          : {
              label: "Channel",
              value: key === "guerilla" ? "Field" : "Event",
            };

    return [stat1, stat2, stat3];
  }

  if (key === "seeding") {
    const hasSampled =
      recap.consumersSampled != null && recap.consumersSampled > 0;
    return [
      hasSampled
        ? {
            label: "Sampled",
            value: recap.consumersSampled!.toLocaleString("en-US"),
          }
        : {
            label: "Drops",
            value: fmtCount(recap.engagements ?? recap.consumersSampled),
          },
      {
        label: "Photos",
        value: (recap.fileCount ?? 0).toLocaleString("en-US"),
      },
      {
        label: "Channel",
        value: "Seeding",
      },
    ];
  }

  return [
    { label: reachLabel, value: reachValue },
    { label: "Sold", value: fmtCount(recap.productsSold) },
    {
      label: "Conv",
      value: conv.convValue,
      tone: conv.convLive ? "lime" : undefined,
    },
  ];
}
