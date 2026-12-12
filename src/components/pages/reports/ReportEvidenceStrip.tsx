import { Suspense, useEffect, useMemo, type ReactNode } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import {
  usePreloadedQuery,
  useQueryLoader,
  type PreloadedQuery,
} from "react-relay/hooks";
import { TenantFeedbackThemesQuery } from "@/api/queries/TenantFeedbackThemesQuery";
import type { TenantFeedbackThemesQuery as ThemesQuery } from "@api/queries/__generated__/TenantFeedbackThemesQuery.graphql";
import { TenantCompetitorMentionsQuery } from "@/api/queries/TenantCompetitorMentionsQuery";
import type { TenantCompetitorMentionsQuery as MentionsQuery } from "@api/queries/__generated__/TenantCompetitorMentionsQuery.graphql";
import { ShelfSummaryQuery } from "@/api/queries/ShelfSummaryQuery";
import type { ShelfSummaryQuery as ShelfQuery } from "@api/queries/__generated__/ShelfSummaryQuery.graphql";
import { recapsLabel } from "@/lib/feedbackThemes";
import { leadThemes } from "@/lib/reportEvidence";
import { topBrands } from "@/lib/commentInsights";
import { shelfFigures } from "@/lib/shelfSummary";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";

const META = { color: "var(--spark-text-meta)" } as const;
const TEXT = { color: "var(--spark-text)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;

type Window = { tenantId: string; startDate: string; endDate: string };

const Jump: React.FC<{ href: string; children: string }> = ({ href, children }) => (
  <a href={href} className="text-xs underline underline-offset-2" style={META}>
    {children}
  </a>
);

/**
 * Themes, the top competitor, and shelf summary already computed for this
 * range. Preloaded in parallel by VoiceCardPreloader so all 3 queries fly
 * out together instead of waterfalling through Suspense.
 */
const VoiceCard: React.FC<{
  themesRef: PreloadedQuery<ThemesQuery>;
  mentionsRef: PreloadedQuery<MentionsQuery>;
  shelfRef: PreloadedQuery<ShelfQuery>;
}> = ({ themesRef, mentionsRef, shelfRef }) => {
  const themesData = usePreloadedQuery<ThemesQuery>(
    TenantFeedbackThemesQuery,
    themesRef,
  );
  const mentionsData = usePreloadedQuery<MentionsQuery>(
    TenantCompetitorMentionsQuery,
    mentionsRef,
  );
  const shelfData = usePreloadedQuery<ShelfQuery>(
    ShelfSummaryQuery,
    shelfRef,
  );

  const themes = themesData.tenantFeedbackThemes;
  const leads = useMemo(
    () => (themes.status === "ready" ? leadThemes(themes.themes) : []),
    [themes],
  );
  const competitor = useMemo(() => {
    const result = mentionsData.tenantCompetitorMentions;
    if (result.status !== "ready") return null;
    return topBrands(result.brands, 1)[0] ?? null;
  }, [mentionsData]);
  const shelf = useMemo(() => {
    const summary = shelfData.shelfSummary;
    if (summary.status === "unavailable") return null;
    return shelfFigures(summary)[0] ?? null;
  }, [shelfData]);

  if (leads.length === 0 && !competitor && !shelf) return null;

  return (
    <section className="spark-card p-5 sm:p-6" aria-label="What the field showed">
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <h2 className="display text-lg font-bold" style={{ letterSpacing: "-0.02em" }}>
          What the field showed
        </h2>
        {leads.length > 0 ? <Jump href="#report-themes">All themes</Jump> : null}
      </div>
      {leads.length > 0 ? (
        <ul className="m-0 mt-3 p-0 list-none flex flex-col gap-2">
          {leads.map((theme) => (
            <li key={`${theme.section}|${theme.label}`} className="text-sm" style={TEXT}>
              <span className="font-medium">{theme.label}</span>
              <span style={META}>
                {" · "}
                {recapsLabel(theme.recapCount)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {competitor ? (
        <p className="text-sm mt-3 m-0" style={SECONDARY}>
          People also mentioned {competitor.brand}
          <span style={META}>
            {" · "}
            {recapsLabel(competitor.recapCount)}
          </span>
          {" · "}
          <Jump href="#report-competitors">Other brands</Jump>
        </p>
      ) : null}
      {shelf ? (
        <p className="text-sm mt-2 m-0" style={SECONDARY}>
          {shelf.label}: {shelf.share}
          <span style={META}> · {shelf.basis}</span>
          {" · "}
          <Jump href="#report-shelf">On shelf</Jump>
        </p>
      ) : null}
    </section>
  );
};

const VoiceCardPreloader: React.FC<Window> = ({ tenantId, startDate, endDate }) => {
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const [themesRef, loadThemes] = useQueryLoader<ThemesQuery>(
    TenantFeedbackThemesQuery,
  );
  const [mentionsRef, loadMentions] = useQueryLoader<MentionsQuery>(
    TenantCompetitorMentionsQuery,
  );
  const [shelfRef, loadShelf] = useQueryLoader<ShelfQuery>(ShelfSummaryQuery);

  useEffect(() => {
    const vars = { tenantId, startDate, endDate, ...territoryArgs };
    loadThemes(vars, { fetchPolicy: "store-or-network" });
    loadMentions(vars, { fetchPolicy: "store-or-network" });
    loadShelf(vars, { fetchPolicy: "store-or-network" });
  }, [tenantId, startDate, endDate, territoryArgs, loadThemes, loadMentions, loadShelf]);

  if (!themesRef || !mentionsRef || !shelfRef) return null;
  return (
    <VoiceCard
      themesRef={themesRef}
      mentionsRef={mentionsRef}
      shelfRef={shelfRef}
    />
  );
};

const EvidenceShimmer: React.FC = () => (
  <div
    data-testid="report-evidence-shimmer"
    className="min-h-[132px] animate-pulse rounded-[12px] bg-[var(--spark-surface-2)]"
    aria-hidden="true"
  />
);

const Guard: React.FC<{ children: ReactNode }> = ({ children }) => (
  <ErrorBoundary fallback={null}>
    <Suspense fallback={<EvidenceShimmer />}>{children}</Suspense>
  </ErrorBoundary>
);

/** Shopper voice, top competitor, and shelf pulse for this range. Hides itself when empty. */
const ReportEvidenceStrip: React.FC<Window> = (props) => (
  <Guard>
    <VoiceCardPreloader {...props} />
  </Guard>
);

export default ReportEvidenceStrip;
