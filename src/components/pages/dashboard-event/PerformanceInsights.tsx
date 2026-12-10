import { Eye, ShoppingCart, CalendarDays, Target } from "lucide-react";

type PerformanceInsightsData = {
  knewAboutBrand: number;
  knewAboutBrandPercentage: number;
  willingToPurchase: number;
  willingToPurchasePercentage: number;
  bestMonth?: {
    month: string;
    eventsCount: number;
    consumersCount: number;
  } | null;
  growthRate: number;
};

export default function PerformanceInsights({
  data,
}: {
  data: PerformanceInsightsData;
}) {
  const formatPercent = (value: number) => `${value.toFixed(1)}%`;
  const formatNumber = (value: number) => value.toLocaleString();

  const bestMonth = data.bestMonth;

  const insights = [
    {
      id: 1,
      title: "Knew about brand",
      value: formatNumber(data.knewAboutBrand),
      subtitle: `${formatPercent(data.knewAboutBrandPercentage)} of sampled`,
      icon: Eye,
      positive: false,
    },
    {
      id: 2,
      title: "Willing to purchase",
      value: formatNumber(data.willingToPurchase),
      subtitle: `${formatPercent(data.willingToPurchasePercentage)} of sampled`,
      icon: ShoppingCart,
      positive: true,
    },
    {
      id: 3,
      title: "Best month",
      value: bestMonth?.month ?? "—",
      subtitle: bestMonth
        ? `${bestMonth.eventsCount} events · ${bestMonth.consumersCount.toLocaleString()} consumers`
        : "No data",
      icon: CalendarDays,
      positive: false,
    },
    {
      id: 4,
      title: "Growth rate",
      value: `${data.growthRate >= 0 ? "+" : ""}${formatPercent(data.growthRate)}`,
      subtitle: "Events vs last period",
      icon: Target,
      positive: data.growthRate > 0,
    },
  ];

  return (
    <section
      data-testid="performance-insights-ledger"
      className="space-y-3 w-full"
      aria-label="Performance Insights"
    >
      <div className="flex items-center gap-2">
        <Target
          size={15}
          strokeWidth={1.65}
          style={{ color: "var(--spark-text-meta)" }}
          aria-hidden="true"
        />
        <h2 className="display text-base font-bold m-0">Performance Insights</h2>
      </div>

      <div
        className="spark-card overflow-hidden grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-px"
        style={{ background: "var(--spark-border)" }}
      >
        {insights.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.id}
              className="p-4 sm:p-5 flex flex-col justify-between gap-2"
              style={{ background: "var(--spark-surface)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="label-mini"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {item.title}
                </span>
                <Icon
                  size={15}
                  strokeWidth={1.65}
                  style={{ color: "var(--spark-text-meta)" }}
                  aria-hidden="true"
                />
              </div>

              <div
                className="display text-2xl sm:text-3xl font-bold tab-num"
                style={{
                  color: item.positive ? "var(--spark-ok-ink)" : "var(--spark-text)",
                  letterSpacing: "-0.025em",
                }}
              >
                {item.value}
              </div>

              <div
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {item.subtitle}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
