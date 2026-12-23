import { useMemo } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { TenantInsightsQuery } from "@/api/queries/TenantInsightsQuery";
import { EmptySection } from "@/shared/EmptySection";
import type { TenantInsightsQuery as TenantInsightsQueryType } from "@api/queries/__generated__/TenantInsightsQuery.graphql";

/**
 * Bucket scoreboard panel for the dashboards.
 *
 * Loads `tenantInsights` for ONE client (tenant) and renders a fixed set of
 * deterministic buckets as tiles: a label (`title`), a headline number
 * (`metric`) and a one-line takeaway (`detail`). Every tile looks the same; none
 * of them is a task, so none is coloured.
 *
 * Mounted on both dashboards (admin DashboardEvent and the client
 * SparkClientDashboard) near the KPI charts / Ask-AI button, scoped to the
 * active tenant via `useAuthStore().tenantId`, the same id every per-tenant
 * surface uses. The caller renders nothing when no tenant is in scope; this
 * component is wrapped in a <Suspense> by the dashboard (same as the other
 * lazy-loaded dashboard cards) so it loads the data the app's usual way and
 * doesn't block first paint.
 *
 * A small "updated …" line shows when the buckets were last computed. When
 * the tenant has nothing worth surfacing yet (`items` empty) one line says so.
 */

/**
 * Format the `generatedAt` timestamp into a short, friendly caption: a relative
 * phrase for recent values ("just now", "5 min ago", "3 hr ago", "2 days ago")
 * and a short date for anything older / undatable. Returns null when there's
 * nothing usable to show so the caller can omit the caption entirely.
 */
const formatUpdated = (raw: string | null | undefined): string | null => {
  if (!raw) return null;
  const ms = new Date(raw).getTime();
  if (!Number.isFinite(ms)) return null;
  const diffSec = Math.round((Date.now() - ms) / 1000);
  if (diffSec < 0) return "just now";
  if (diffSec < 60) return "just now";
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  const days = Math.floor(hr / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

/* ───────────────────────── scoreboard tile ───────────────────────── */

// Label, then the headline number (left out when `metric` is empty), then the
// muted `detail` line.
const InsightTile: React.FC<{
  title: string;
  detail: string;
  metric?: string | null;
}> = ({ title, detail, metric }) => {
  const hasMetric = !!metric && metric.trim().length > 0;
  return (
    <div className="h-full rounded-[8px] border border-spark-hairline px-4 py-3.5">
      <p className="text-xs font-medium m-0 text-spark-secondary">{title}</p>
      {hasMetric && (
        <p
          className="display tab-num font-bold mt-1.5"
          style={{
            fontSize: "clamp(1.4rem, 3vw, 1.9rem)",
            letterSpacing: "-0.03em",
            lineHeight: 1.05,
            color: "var(--spark-text)",
          }}
        >
          {metric}
        </p>
      )}
      <p
        className="text-[13px] mt-1.5 leading-relaxed"
        style={{ color: "var(--spark-text-secondary)" }}
      >
        {detail}
      </p>
    </div>
  );
};

/* ───────────────────────── panel ───────────────────────── */

const TenantInsightsPanel: React.FC<{
  tenantId: string;
  /** Inclusive page range; scopes retail-sales programs' cards. */
  startDate?: string;
  endDate?: string;
}> = ({ tenantId, startDate, endDate }) => {
  const data = useLazyLoadQuery<TenantInsightsQueryType>(
    TenantInsightsQuery,
    { tenantId, startDate: startDate ?? null, endDate: endDate ?? null },
    { fetchPolicy: "store-or-network" },
  );

  const insights = data?.tenantInsights;
  const items = useMemo(() => insights?.items ?? [], [insights]);
  const updated = formatUpdated(insights?.generatedAt);

  if (!insights) return null;
  if (items.length === 0) {
    return (
      <EmptySection title="Insights">Nothing yet. This fills in as recaps are approved.</EmptySection>
    );
  }

  return (
    <div className="spark-card p-5 sm:p-6">
      <div className="flex items-baseline justify-between mb-4 flex-wrap gap-2">
        <h2 className="spark-section-title">Insights</h2>
        {updated && (
          <p className="text-xs m-0 text-spark-meta">
            {insights.scopeLabel
              ? `${insights.scopeLabel} · updated ${updated}`
              : `Updated ${updated}`}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {items.map((item, i) => {
          // 5 fixed buckets read cleanly as a 2-col grid with the last tile
          // (momentum) spanning full width so an odd count never leaves an
          // awkward orphan. Anchored on the momentum bucket, with a fallback
          // to the trailing odd tile for legacy / shorter payloads.
          const isLastOdd = items.length % 2 === 1 && i === items.length - 1;
          const spanFull = item.key?.toLowerCase() === "momentum" || isLastOdd;
          return (
            <div
              key={`${item.key ?? item.title}-${i}`}
              className={spanFull ? "md:col-span-2" : undefined}
            >
              <InsightTile title={item.title} detail={item.detail} metric={item.metric} />
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default TenantInsightsPanel;
