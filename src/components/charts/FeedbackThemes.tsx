import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import ChartBlock from "@/components/charts/ChartBlock";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { SectionFinding } from "@/components/pages/reports/SectionFinding";
import { mentionFinding } from "@/components/pages/reports/sectionFindings";

const LazyBarCanvas = lazy(() => import("@/components/charts/LazyBarCanvas"));
import { SparkWorkingIndicator } from "@/motion/SparkWorkingIndicator";
import ErrorBoundary from "@/components/ErrorBoundary";
import useSparkRole from "@/hooks/useSparkRole";
import { TenantFeedbackThemesQuery } from "@/api/queries/TenantFeedbackThemesQuery";
import type { TenantFeedbackThemesQuery as TenantFeedbackThemesQueryType } from "@api/queries/__generated__/TenantFeedbackThemesQuery.graphql";
import { RefreshTenantFeedbackThemesMutation } from "@/api/mutations/RefreshTenantFeedbackThemesMutation";
import type { RefreshTenantFeedbackThemesMutation as RefreshMutationType } from "@api/mutations/__generated__/RefreshTenantFeedbackThemesMutation.graphql";
import { labelsEveryRow } from "@/lib/chartRows";
import { wrapLabel } from "@/lib/consumerBreakdown";
import { recapsLabel, themeBars, themeSections, themesBasis } from "@/lib/feedbackThemes";
import { barSeries, chartOptions, valueLabels } from "@/lib/sparkChart";
import { useAppearance } from "@/theme/appearance";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";

const everyValue = valueLabels("all");

const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;

const TITLE = "What consumers said";
const CHART_TITLE = "Themes by recaps that mention them";
const ROW_HEIGHT = 34;
const LINE_HEIGHT = 15;

type Window = { tenantId: string; startDate: string; endDate: string };
type Themes = TenantFeedbackThemesQueryType["response"]["tenantFeedbackThemes"];

const Heading: React.FC = () => (
  <h2 className="spark-section-title" data-fold-title>{TITLE}</h2>
);

/** The heading and one short sentence, when there is nothing to draw. */
const Quiet: React.FC<{ children: ReactNode; action?: ReactNode }> = ({ children, action }) => (
  <section aria-label={TITLE} className="spark-fills">
    <Heading />
    <p className="spark-section-line" data-section-empty>
      {children}
    </p>
    {action ? <div className="spark-fills-controls">{action}</div> : null}
  </section>
);

const Inner: React.FC<Window> = ({ tenantId, startDate, endDate }) => {
  useAppearance();
  const { isAdmin } = useSparkRole();
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const data = useLazyLoadQuery<TenantFeedbackThemesQueryType>(
    TenantFeedbackThemesQuery,
    { tenantId, startDate, endDate, ...territoryArgs },
    { fetchPolicy: "store-or-network" },
  );
  // A refresh answers with the new grouping; show it without a second load.
  const [refreshed, setRefreshed] = useState<Themes | null>(null);
  const [failed, setFailed] = useState(false);
  const [commit, refreshing] = useMutation<RefreshMutationType>(
    RefreshTenantFeedbackThemesMutation,
  );
  const result = refreshed ?? data.tenantFeedbackThemes;

  const sections = useMemo(() => themeSections(result.themes), [result]);
  const bars = useMemo(() => themeBars(result.themes), [result]);
  const names = useMemo(() => bars.map((b) => wrapLabel(b.label)), [bars]);
  const rowHeight = Math.max(
    ROW_HEIGHT,
    ...names.map((lines) => lines.length * LINE_HEIGHT + 8),
  );

  const refresh = () => {
    if (refreshing) return;
    setFailed(false);
    commit({
      variables: { tenantId, startDate, endDate, ...territoryArgs },
      onCompleted: (res) => {
        const next = res.refreshTenantFeedbackThemes;
        if (next) setRefreshed(next);
        else setFailed(true);
      },
      onError: () => setFailed(true),
    });
  };

  // Staff only. The server refuses anyone else as well.
  const refreshControl = isAdmin ? (
    <button
      type="button"
      onClick={refresh}
      disabled={refreshing}
      className="spark-btn-text print:hidden"
    >
      {refreshing ? "Grouping the comments again" : "Refresh"}
    </button>
  ) : null;

  useFoldNumber(
    result.status === "ready" && sections.length > 0
      ? `${result.commentCount.toLocaleString("en-US")} ${result.commentCount === 1 ? "comment" : "comments"} read`
      : result.status === "too_few"
        ? "Too few comments in these dates"
        : null,
  );

  if (result.status === "too_few") {
    return (
      <Quiet>
        Not enough consumer comments on approved recaps in these dates to group into themes.
      </Quiet>
    );
  }
  if (result.status !== "ready" || sections.length === 0) {
    return (
      <Quiet action={refreshControl}>
        Themes are not available right now.{failed ? " The refresh did not work." : ""}
      </Quiet>
    );
  }

  return (
    <section aria-label={TITLE} className="flex flex-col gap-5">
      <div>
        <Heading />
        <SectionFinding text={mentionFinding(bars, result.recapCount)} />
        <p className="spark-section-note">
          {themesBasis(result.commentCount, result.recapCount, result.truncated)}{" "}
          {refreshControl}
          {failed ? " The refresh did not work." : ""}
        </p>
      </div>

      {/* One theme is a sentence in the list below, not a one-bar chart. */}
      {bars.length > 1 ? (
        <ChartBlock
          title={CHART_TITLE}
          height={Math.max(96, bars.length * rowHeight + 36)}
          categoryHeader="Theme"
          valueHeader="Recaps"
          tableRows={bars.map((b) => ({ label: b.label, value: b.value }))}
        >
          <Suspense fallback={null}>
            <LazyBarCanvas
              data={{
                labels: names,
                datasets: [
                  barSeries({
                    label: "Recaps",
                    data: bars.map((b) => b.value),
                    horizontal: true,
                  }),
                ],
              }}
              options={chartOptions<"bar">({ horizontal: true })}
              plugins={labelsEveryRow(bars.length) ? [everyValue] : []}
            />
          </Suspense>
        </ChartBlock>
      ) : null}

      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-3">
        {sections.map((section) => {
          const sentence = result.sentences.find((s) => s.section === section.key)?.text ?? "";
          return (
          <div key={section.key} className="min-w-0">
            <h3 className="spark-section-subtitle mb-2">{section.title}</h3>
            {sentence ? (
              <p className="text-sm leading-relaxed mb-2" style={{ color: "var(--spark-text)" }}>
                {sentence}
              </p>
            ) : null}
            <ul className="m-0 p-0 list-none flex flex-col gap-3">
              {section.themes.map((theme) => (
                <li key={theme.label} className="min-w-0">
                  <p className="text-sm font-medium" style={{ color: "var(--spark-text)" }}>
                    {theme.label}
                    <span className="font-normal" style={META}>
                      {" · "}
                      {recapsLabel(theme.recapCount)}
                    </span>
                  </p>
                  {theme.quote && theme.quote !== sentence ? (
                    <p className="text-sm mt-0.5 break-words" style={SECONDARY}>
                      “{theme.quote}”
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
          );
        })}
      </div>
    </section>
  );
};

/**
 * Consumer comments from approved recaps, grouped into themes: a ranked bar
 * of every theme, then what people liked, why they passed and what they
 * asked, each with one comment as written. A failed or slow load shows one
 * sentence and leaves the rest of the page alone.
 */
export const FeedbackThemes: React.FC<Window> = (props) => (
  // Keyed on the window so a failed load does not stick after the dates change.
  <ErrorBoundary
    key={`${props.tenantId}|${props.startDate}|${props.endDate}`}
    fallback={<Quiet>Themes could not load.</Quiet>}
  >
    <Suspense
      fallback={
        <Quiet>
          <SparkWorkingIndicator label="Reading field notes" compact />
        </Quiet>
      }
    >
      <Inner {...props} />
    </Suspense>
  </ErrorBoundary>
);

export default FeedbackThemes;
