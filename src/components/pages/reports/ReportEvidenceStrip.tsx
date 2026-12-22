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

/** The sections live under other lenses, so the report switches lens before it scrolls. */
type OnJump = (sectionId: string) => void;

const Jump: React.FC<{ to: string; onJump: OnJump; children: string }> = ({
  to,
  onJump,
  children,
}) => (
  <button
    type="button"
    onClick={() => onJump(to)}
    className="text-xs underline underline-offset-2 bg-transparent border-0 p-0 cursor-pointer print:hidden"
    style={META}
  >
    {children}
  </button>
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
  onJump: OnJump;
}> = ({ themesRef, mentionsRef, shelfRef, onJump }) => {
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
        {leads.length > 0 ? <Jump to="report-themes" onJump={onJump}>All themes</Jump> : null}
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
          <Jump to="report-competitors" onJump={onJump}>Other brands</Jump>
        </p>
      ) : null}
      {shelf ? (
        <p className="text-sm mt-2 m-0" style={SECONDARY}>
          {shelf.label}: {shelf.share}
          <span style={META}> · {shelf.basis}</span>
          {" · "}
          <Jump to="report-shelf" onJump={onJump}>On shelf</Jump>
        </p>
      ) : null}
    </section>
  );
};

const VoiceCardPreloader: React.FC<Window & { onJump: OnJump }> = ({
  tenantId,
  startDate,
  endDate,
  onJump,
}) => {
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
      onJump={onJump}
    />
  );
};

const EvidenceShimmer: React.FC = () => (
  <div
    data-testid="report-evidence-shimmer"
    className="min-h-[132px] spark-skeleton-bar rounded-[12px]"
    aria-hidden="true"
  />
);

const Guard: React.FC<{ children: ReactNode }> = ({ children }) => (
  <ErrorBoundary fallback={null}>
    <Suspense fallback={<EvidenceShimmer />}>{children}</Suspense>
  </ErrorBoundary>
);

/** Shopper voice, top competitor, and shelf pulse for this range. Hides itself when empty. */
const ReportEvidenceStrip: React.FC<Window & { onJump: OnJump }> = (props) => (
  <Guard>
    <VoiceCardPreloader {...props} />
  </Guard>
);

export default ReportEvidenceStrip;
