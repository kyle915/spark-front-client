import { Eye, ShoppingCart, CalendarDays, Target } from "lucide-react";

type InsightsData = {
  highestWillingnessToBuy?: {
    marketName: string;
    willingCount: number;
  } | null;

  strongestBrandAwareness?: {
    marketName: string;
    brandAwareCount: number;
  } | null;

  topConvertingMarket?: {
    marketName: string;
    conversionRate: number;
  } | null;

  bestMonth?: {
    month: string;
    recapsCount: number;
    consumersCount: number;
  } | null;
};

type InsightItem = {
  id: number;
  label: string;
  main: string;
  sub: string;
  icon: typeof Target;
};

function formatMonth(month: string) {
  try {
    const date = new Date(month);
    return new Intl.DateTimeFormat("en-US", {
      month: "long",
      year: "numeric",
    }).format(date);
  } catch {
    return month;
  }
}

function buildInsights(data?: InsightsData): InsightItem[] {
  if (!data) return [];

  const insights: InsightItem[] = [];

  if (data.topConvertingMarket) {
    insights.push({
      id: 1,
      label: "TOP CONVERTING MARKET",
      main: data.topConvertingMarket.marketName,
      sub: `${data.topConvertingMarket.conversionRate}% conversion rate`,
      icon: Target,
    });
  }

  if (data.highestWillingnessToBuy) {
    insights.push({
      id: 2,
      label: "HIGHEST WILLINGNESS TO BUY",
      main: data.highestWillingnessToBuy.marketName,
      sub: `${data.highestWillingnessToBuy.willingCount.toLocaleString()} consumers willing`,
      icon: ShoppingCart,
    });
  }

  if (data.strongestBrandAwareness) {
    insights.push({
      id: 3,
      label: "STRONGEST BRAND AWARENESS",
      main: data.strongestBrandAwareness.marketName,
      sub: `${data.strongestBrandAwareness.brandAwareCount.toLocaleString()} aware consumers`,
      icon: Eye,
    });
  }

  if (data.bestMonth) {
    insights.push({
      id: 4,
      label: "MOST ACTIVE MONTH",
      main: formatMonth(data.bestMonth.month),
      sub: `${data.bestMonth.recapsCount} events · ${data.bestMonth.consumersCount.toLocaleString()} consumers`,
      icon: CalendarDays,
    });
  }

  return insights;
}

export default function VerticalPerformanceInsights({
  insightsData,
}: {
  insightsData?: InsightsData;
}) {
  const insights = buildInsights(insightsData);

  if (!insights.length) return null;

  return (
    <section className="spark-card p-5 w-full flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Target
          size={16}
          strokeWidth={1.85}
          style={{ color: "var(--spark-text-meta)" }}
          aria-hidden="true"
        />
        <h2
          className="display text-base font-bold m-0"
          style={{ color: "var(--spark-text)" }}
        >
          Performance Highlights
        </h2>
      </div>

      <div className="flex flex-col">
        {insights.map((item, idx) => (
          <div
            key={item.id}
            className="flex items-start gap-3 py-3"
            style={
              idx > 0
                ? {
                    borderTop:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }
                : undefined
            }
          >
            <span
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
              style={{
                background:
                  "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
                border: "1px solid var(--spark-hairline, var(--spark-border))",
                color: "var(--spark-text-secondary)",
              }}
              aria-hidden="true"
            >
              <item.icon size={15} strokeWidth={1.8} />
            </span>

            <div className="min-w-0 flex-1">
              <p
                className="label-mini m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {item.label}
              </p>
              <p
                className="display text-sm sm:text-base font-bold truncate m-0 mt-0.5"
                style={{ color: "var(--spark-text)" }}
              >
                {item.main}
              </p>
              <p
                className="text-xs font-medium tab-num m-0 mt-0.5"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {item.sub}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
