import { useMemo, useState } from "react";
import { MessageSquare, TrendingUp, Package } from "lucide-react";
import { useLazyLoadQuery } from "react-relay/hooks";

import { AiInsightCard } from "./AiInsightCard";
import type { AIInsightItem } from "./types";
import { AiInsightsSkeleton } from "./AiInsightsSkeleton";
import { LatestInsightsQuery } from "@/api/queries/LatestInsightsQuery";
import type { LatestInsightsQuery as LatestInsightsQueryType } from "@/api/queries/__generated__/LatestInsightsQuery.graphql";
import { InsightsAggregatesQuery } from "@/api/queries/InsightsAggregatesQuery";
import type { InsightsAggregatesQuery as InsightsAggregatesQueryType } from "@/api/queries/__generated__/InsightsAggregatesQuery.graphql";
import { useAuthStore } from "@/store/authStore";

interface Props {
  insights?: AIInsightItem[];
  isLoading?: boolean;
}

const focusTabs = [
  {
    value: "feedback",
    label: "Customer Feedback Analysis",
    icon: <MessageSquare size={15} strokeWidth={1.85} />,
    category: "Customer Feedback",
    description:
      "Structured synthesis of customer satisfaction, service quality, and store execution notes.",
  },
  {
    value: "trends",
    label: "Metric Behavior & Trends",
    icon: <TrendingUp size={15} strokeWidth={1.85} />,
    category: "Metric Trends",
    description:
      "Key performance metrics, conversions, and pattern recognition over time from recap aggregates.",
  },
  {
    value: "products",
    label: "Product Comments Analysis",
    icon: <Package size={15} strokeWidth={1.85} />,
    category: "Product Analysis",
    description:
      "SKU sampling and sales breakdown from filed recaps — top movers and week-over-week shifts.",
  },
];

function useAggregateInsights(tenantId: string) {
  const year = new Date().getFullYear();
  const aggregateStart = `${year}-01-01`;
  const aggregateEnd = new Date().toISOString().slice(0, 10);

  const aggregateData = useLazyLoadQuery<InsightsAggregatesQueryType>(
    InsightsAggregatesQuery,
    {
      tenantId,
      year,
      startDate: aggregateStart,
      endDate: aggregateEnd,
    },
    { fetchPolicy: "store-and-network" },
  );

  const trendInsights = useMemo((): AIInsightItem[] => {
    const kpis = aggregateData.tenantKpis;
    if (!kpis) return [];
    const months = kpis.monthlyTrend ?? [];
    const latest = months[months.length - 1];
    const prior = months[months.length - 2];
    const items: AIInsightItem[] = [
      {
        id: "trend-recaps",
        title: `${kpis.recaps.toLocaleString()} recaps filed YTD`,
        description: `${kpis.consumersReached.toLocaleString()} consumers reached · ${kpis.samplesDistributed.toLocaleString()} samples distributed.`,
        priority: "Medium",
        category: "Metric Trends",
        iconLucide: "TrendingUp",
      },
    ];
    if (latest && prior) {
      const sampleDelta = latest.samples - prior.samples;
      const dir = sampleDelta >= 0 ? "up" : "down";
      items.unshift({
        id: "trend-month",
        title: `${latest.month}: ${latest.samples.toLocaleString()} samples`,
        description: `${dir === "up" ? "↑" : "↓"} ${Math.abs(sampleDelta).toLocaleString()} vs prior month · ${latest.engagements.toLocaleString()} engagements.`,
        priority: Math.abs(sampleDelta) > 50 ? "High" : "Low",
        category: "Metric Trends",
        iconLucide: "TrendingUp",
      });
    }
    return items;
  }, [aggregateData.tenantKpis]);

  const productInsights = useMemo((): AIInsightItem[] => {
    const ytd =
      aggregateData.tenantFieldSamplingReport?.ytdSkuBreakdown?.items ?? [];
    const week =
      aggregateData.tenantFieldSamplingReport?.weekSkuBreakdown?.items ?? [];
    const topYtd = [...ytd].sort((a, b) => b.total - a.total).slice(0, 3);
    const topWeek = [...week].sort((a, b) => b.total - a.total).slice(0, 3);
    const items: AIInsightItem[] = topYtd.map((row, i) => ({
      id: `sku-ytd-${i}`,
      title: row.product || "Unknown SKU",
      description: `${row.total.toLocaleString()} units sampled YTD.`,
      priority: i === 0 ? "High" : "Medium",
      category: "Product Analysis",
      iconLucide: "Package",
    }));
    if (topWeek[0]) {
      items.unshift({
        id: "sku-week-leader",
        title: `This week: ${topWeek[0].product}`,
        description: `${topWeek[0].total.toLocaleString()} units — leading SKU in the last 7 days.`,
        priority: "High",
        category: "Product Analysis",
        iconLucide: "Package",
      });
    }
    return items;
  }, [aggregateData.tenantFieldSamplingReport]);

  return { trendInsights, productInsights };
}

function AiInsightsWithAggregates({
  insights,
  isLoading,
  tenantId,
}: Props & { tenantId: string }) {
  const [activeTab, setActiveTab] = useState(focusTabs[0].value);
  const { trendInsights, productInsights } = useAggregateInsights(tenantId);

  const latestInsightsData = useLazyLoadQuery<LatestInsightsQueryType>(
    LatestInsightsQuery,
    { tenantId },
    { fetchPolicy: "store-and-network" },
  );

  const normalizePriority = (
    value?: string | null,
  ): AIInsightItem["priority"] => {
    const normalized = value?.toLowerCase();
    if (normalized === "high") return "High";
    if (normalized === "medium") return "Medium";
    if (normalized === "low") return "Low";
    return "Low";
  };

  const feedbackInsights = useMemo(() => {
    const reports = latestInsightsData.latestInsights?.reports ?? [];
    return reports.map((report) => ({
      id: report.id,
      title: report.title || "Untitled Insight",
      description: report.content || "No details available yet.",
      priority: normalizePriority(report.priority),
      category: "Customer Feedback",
      iconLucide: "MessageSquare",
    }));
  }, [latestInsightsData.latestInsights?.reports]);

  const combinedInsights = useMemo(() => {
    const server = [...feedbackInsights, ...trendInsights, ...productInsights];
    if (!feedbackInsights.length) {
      return [...(insights ?? []), ...trendInsights, ...productInsights];
    }
    const nonFeedback = (insights ?? []).filter(
      (insight) => insight.category !== "Customer Feedback",
    );
    return [...nonFeedback, ...server];
  }, [feedbackInsights, trendInsights, productInsights, insights]);

  const totalNewInsights =
    feedbackInsights.length + trendInsights.length + productInsights.length;

  const renderInsightsByPriority = (items: AIInsightItem[]) => {
    if (!items.length) {
      return (
        <div
          className="rounded-xl p-6 text-center text-xs"
          style={{
            border: "1px dashed var(--spark-border)",
            background: "var(--spark-surface-2, transparent)",
            color: "var(--spark-text-meta)",
          }}
        >
          No data available.
        </div>
      );
    }

    const high = items.filter((i) => i.priority === "High");
    const medium = items.filter((i) => i.priority === "Medium");
    const low = items.filter((i) => i.priority === "Low");

    return (
      <div className="space-y-4">
        {high.length > 0 && (
          <div>
            <AiInsightCard insight={high[0]} compact={false} />
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 items-start">
          {[...high.slice(1), ...medium, ...low].map((insight, i) => (
            <AiInsightCard key={insight.id || i} insight={insight} compact />
          ))}
        </div>
      </div>
    );
  };

  if (isLoading) return <AiInsightsSkeleton />;

  return (
    <section className="spark-card p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="display text-lg sm:text-xl font-bold m-0">
              Customer Feedback Synthesis
            </h2>
            <span
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold tab-num"
              style={{
                background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.05))",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
              }}
            >
              {totalNewInsights} {totalNewInsights === 1 ? "signal" : "signals"}
            </span>
          </div>
          <p
            className="text-xs mt-1 m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Structured synthesis of shopper feedback, service quality, and recurring store notes.
          </p>
        </div>

        <div className="pill-group" role="tablist" aria-label="Feedback synthesis view">
          {focusTabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.value}
              onClick={() => setActiveTab(tab.value)}
              className={`pill-btn inline-flex items-center gap-1.5 ${
                activeTab === tab.value ? "on" : ""
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div
        className="pt-4"
        style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
      >
        {focusTabs.map(
          (tab) =>
            tab.value === activeTab && (
              <div key={tab.value} className="space-y-4">
                <div>
                  <h3 className="display text-base font-bold m-0">{tab.label}</h3>
                  <p
                    className="text-xs mt-0.5 m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {tab.description}
                  </p>
                </div>
                {renderInsightsByPriority(
                  combinedInsights.filter((i) => i.category === tab.category),
                )}
              </div>
            ),
        )}
      </div>
    </section>
  );
}

export function AiInsightsSection({
  insights = [],
  isLoading = false,
}: Props) {
  const tenantId = useAuthStore((state) => state.tenantId);

  if (!tenantId) {
    return (
      <section className="spark-card p-6">
        <div
          className="rounded-xl p-6 text-center text-xs"
          style={{
            border: "1px dashed var(--spark-border)",
            color: "var(--spark-text-meta)",
          }}
        >
          Please select a brand workspace to view customer feedback synthesis.
        </div>
      </section>
    );
  }

  return (
    <AiInsightsWithAggregates
      insights={insights}
      isLoading={isLoading}
      tenantId={tenantId}
    />
  );
}
