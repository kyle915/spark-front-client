import { Award } from "lucide-react";
import type { ComponentType } from "react";
import { cn } from "../../../lib/utils";

export interface InsightItem {
  title: string;
  value: string;
  metric: string;
  icon: ComponentType<{ className?: string }>;
  color?: string;
  bgColor?: string;
  borderColor?: string;
}

interface Props {
  data?: InsightItem[];
  className?: string;
}

export const MarketInsightsList = ({ data = [], className = "" }: Props) => {
  return (
    <div
      data-testid="market-insights-ledger"
      className={cn(
        "flex flex-col h-full max-h-[670px] overflow-y-auto px-2 md:px-0 lg:pr-3 space-y-3",
        className,
      )}
    >
      <div
        className="sticky top-0 pb-2 z-10 flex items-center gap-2"
        style={{
          background: "var(--spark-surface)",
          borderBottom: "1px solid var(--spark-border)",
        }}
      >
        <Award
          size={16}
          strokeWidth={1.65}
          style={{ color: "var(--spark-text-meta)" }}
          aria-hidden="true"
        />
        <h3
          className="display text-base font-bold m-0"
          style={{ color: "var(--spark-text)" }}
        >
          Performance Insights
        </h3>
      </div>

      {data.length > 0 ? (
        <div
          className="spark-card overflow-hidden divide-y"
          style={{ borderColor: "var(--spark-border)" }}
        >
          {data.map((insight, index) => {
            const Icon = insight.icon;
            return (
              <div
                key={index}
                className="flex items-start gap-3.5 p-4"
                style={{
                  background: "var(--spark-surface)",
                  borderColor: "var(--spark-border)",
                }}
              >
                <div
                  className="p-2 rounded-lg shrink-0"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  <Icon className="w-4 h-4" />
                </div>

                <div className="flex-1 min-w-0">
                  <p
                    className="label-mini m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {insight.title}
                  </p>
                  <p
                    className="display text-lg font-bold tab-num mt-0.5 m-0"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {insight.value}
                  </p>
                  <p
                    className="text-xs font-medium tab-num mt-0.5 m-0"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    {insight.metric}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p
          className="text-sm px-2 py-4 m-0"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No insights available
        </p>
      )}
    </div>
  );
};
