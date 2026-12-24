import React from "react";
import {
  ShoppingCart,
  Target,
  BarChart3,
  UserPlus,
  Boxes,
  Users,
  DollarSign,
  CalendarCheck,
  ClipboardList,
  UsersRound,
  Building2,
  Eye,
  BadgeDollarSign,
} from "lucide-react";
const metricIcons: Record<string, React.ReactNode> = {
  totalEvents: <CalendarCheck />,
  totalRequests: <ClipboardList />,
  totalClients: <UsersRound />,
  totalDistributors: <Building2 />,
  totalConsumersSampled: <UsersRound />,
  totalPurchases: <ShoppingCart />,
  overallConversionRate: <Target />,
  totalDemos: <BarChart3 />,
  newCustomersSampled: <UserPlus />,
  boxesSold: <Boxes />,
  additionalDisplays: <Users />,
  revenueGenerated: <DollarSign />,
  totalCansSold: <ShoppingCart />,
  multiPacksSold: <Boxes />,
  singleCansSold: <ShoppingCart />,
  brandAwareness: <Eye />,
  purchaseIntent: <BadgeDollarSign />,
};

export interface MetricCardProps {
  metricKey: string;
  title: string;
  value: string;
  /** The earlier figure, already formatted. Omit it when there is none. */
  previous?: string | null;
  /** The period `previous` belongs to, such as "Q3 2026". */
  previousLabel?: string;
}

/** A figure with the earlier one beside it. */
export function MetricCard({
  metricKey,
  title,
  value,
  previous,
  previousLabel = "the previous period",
}: MetricCardProps) {
  const icon = metricIcons[metricKey];
  return (
    <div
      className="spark-card hov relative px-4 py-4 lg:px-5"
      style={{ borderRadius: "var(--spark-radius-control)" }}
    >
      <div className="flex items-start gap-3">
        {icon ? (
          <div
            className="p-2 rounded-full flex items-center justify-center shrink-0 mt-0.5"
            style={{
              background: "rgba(var(--spark-ink-rgb),0.04)",
              color: "rgba(var(--spark-ink-rgb),0.55)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <div className="w-4 h-4">{icon}</div>
          </div>
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="label-mini">{title}</p>
          <p
            className="tab-num text-2xl lg:text-3xl font-bold leading-tight mt-1.5"
            style={{ letterSpacing: "-0.03em" }}
          >
            {value}
          </p>
          {previous ? (
            <p
              className="text-xs tab-num mt-2.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {previous} in {previousLabel}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
