import React, {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useLocation, useNavigate } from "react-router";
import { ClientHomeOverviewQuery } from "@/api/queries/ClientHomeOverviewQuery";
import type { ClientHomeOverviewQuery as ClientHomeOverviewQueryType } from "@api/queries/__generated__/ClientHomeOverviewQuery.graphql";
import ErrorBoundary from "@/components/ErrorBoundary";
import { BrandViewSwitch } from "@/components/brandGroup/BrandViewSwitch";
import { useBrandView } from "@/components/brandGroup/useBrandView";
import {
  ProgramPerformanceStage,
  type ProgramStageSummary,
} from "@/components/charts/ProgramPerformanceStage";
import { SOLID_STICKY_BAR } from "@/components/dashboard/solidStickyBar";
import PaceToGoalHero from "@/components/insights/PaceToGoalHero";
import ClientFieldProofStrip from "@/components/pages/client-dashboard/ClientFieldProofStrip";
import { RecentPhotosSkeleton } from "@/components/pages/client-dashboard/RecentPhotosCarousel";
import ClientProgramSnapshot, {
  type ClientPurchaseIntentSummary,
} from "@/components/pages/client-dashboard/ClientProgramSnapshot";
import {
  StageLiveActivityProbe,
  WeeklySummaryLiveProbe,
} from "@/components/pages/client-dashboard/LiveActivityProbes";
import RepeatVisitLine from "@/components/pages/client-dashboard/RepeatVisitLine";
import {
  isReportHash,
  resolveClientDashboardLegacyHash,
} from "@/components/pages/client-dashboard/clientDashboardNav";
import {
  lookaheadDaysForHorizon,
  SNAPSHOT_HORIZON_OPTIONS,
} from "@/components/pages/client-dashboard/clientSnapshotHelpers";
import {
  DeferredReportBand,
  ReportPartNotLoaded,
} from "@/components/pages/reports/DeferredReportBand";
import { computePriorDateWindow } from "@/components/pages/reports/programReportHelpers";
import {
  ReportSectionNav,
  type ReportNavItem,
} from "@/components/pages/reports/ReportSectionNav";
import DashboardProgramSwitch from "@/field/DashboardProgramSwitch";
import { isTorchTenant } from "@/field/torch";
import { useDashboardProgram } from "@/field/useDashboardProgram";
import { useSidebarCounts, type SidebarCounts } from "@/hooks/useSidebarCounts";
import { DashboardSkeleton, PanelSkeleton } from "@/layout/PageSkeletons";
import { copyOrDownloadBrandedCard } from "@/shared/copyBrandedCard";
import { PhoneFold } from "@/shared/PhoneFold";
import { openFoldAt, PhoneFoldPage, useFoldsOnPhone } from "@/shared/foldOnPhone";
import PresentModeControl from "@/shared/PresentModeControl";
import { togglePresentMode } from "@/shared/presentMode";
import { PrintNote } from "@/shared/PrintNote";
import { RetryOnFailure } from "@/shared/RetryOnFailure";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { StillLoading } from "@/shared/StillLoading";
import { TerritoryScopeBadge } from "@/shared/TerritoryScopeBadge";
import { usePrintEverything } from "@/shared/usePrintEverything";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { useChannelLensStore } from "@/store/channelLensStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
  useTerritoryStore,
} from "@/store/territoryStore";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { ExportMenu } from "./ExportMenu";
import { createFlag } from "./flag";
import { KeyFigures } from "./KeyFigures";
import { findSection, sectionIdForHash } from "./programAnchors";
import {
  periodOptions,
  stageRange,
  type PeriodKey,
  type ProgramWindow,
} from "./programPeriod";
import {
  hasLiveProgramSignals,
  summaryCardTiles,
  summarySentence,
} from "./programSummary";
import { useProgramPeriod } from "./useProgramPeriod";
import { WeekAheadPanel } from "./WeekAheadPanel";
import { WhatChangedBeside } from "./WhatChangedBeside";

const LazyBrandComparePanel = lazy(
  () => import("@/components/brandGroup/BrandCompare"),
);
const LazyFieldMarketingScorecard = lazy(
  () => import("@/field/FieldMarketingScorecard"),
);
const ProgramReportBody = lazy(() =>
  import("@/components/pages/reports/SparkReports").then((m) => ({
    default: m.ProgramReportBody,
  })),
);

const showAlert = (message: string, kind: "success" | "info" | "warning" | "error") =>
  useAlertStore.getState().showAlert(message, kind);

const RESULTS_LINK: ReportNavItem = { id: "performance", label: "Results" };
const STAFF_ONLY_LINK = [{ id: "staff-only", label: "Staff only", staffOnly: true }];

/** What a section above or below the results needs to know about them. */
export interface ProgramDashboardContext {
  tenantId: string;
  window: ProgramWindow;
}

export interface ProgramDashboardProps {
  title: string;
  /** Staff get the 7-day range, target editing and brand access in the comparison. */
  staff?: boolean;
  /** Links to what the page shows above its results. */
  linksBefore?: readonly ReportNavItem[];
  /** Extra controls in the page's one control row. */
  controls?: ReactNode;
  /** What needs a decision, across the full width under the control row. */
  needsYou: (ctx: ProgramDashboardContext) => ReactNode;
  /** Today's work, under what needs you. */
  today?: (ctx: ProgramDashboardContext) => ReactNode;
  /** Suggested next steps. */
  whatNext?: (ctx: ProgramDashboardContext) => ReactNode;
  /** Results that must never reach a client. */
  staffOnly?: (ctx: ProgramDashboardContext) => ReactNode;
  /** Lets the results be folded away. */
  results?: { hidden: boolean; setHidden: (hidden: boolean) => void };
}

/** Reads everything above the fold in one request, so the results appear together. */
const ResultsHydrator: React.FC<{
  tenantId: string;
  window: ProgramWindow;
  children: ReactNode;
}> = ({ tenantId, window: { startDate, endDate }, children }) => {
  const scope = useActiveTerritoryScope();
  const channel = useChannelLensStore((s) => s.lens);
  const variables = useMemo(() => {
    const prior = computePriorDateWindow(startDate, endDate);
    return {
      tenantId,
      startDate,
      endDate,
      priorStartDate: prior?.startDate ?? startDate,
      priorEndDate: prior?.endDate ?? endDate,
      hasPrior: Boolean(prior),
      ...territoryFilterArgs(scope),
      ...(channel !== "all" ? { channel } : {}),
    } as ClientHomeOverviewQueryType["variables"];
  }, [tenantId, startDate, endDate, scope, channel]);
  useLazyLoadQuery<ClientHomeOverviewQueryType>(
    ClientHomeOverviewQuery,
    variables,
    { fetchPolicy: "store-or-network" },
  );
  return <>{children}</>;
};

/** The sidebar's counts for one brand. Null when they did not load, which is not the same as none. */
interface BrandCounts {
  tenantId: string;
  counts: SidebarCounts | null;
}

const TellCounts: React.FC<BrandCounts & { onCounts: (next: BrandCounts) => void }> = ({
  tenantId,
  counts,
  onCounts,
}) => {
  useLayoutEffect(() => onCounts({ tenantId, counts }), [tenantId, counts, onCounts]);
  return null;
};

const ReadCounts: React.FC<{
  tenantId: string;
  onCounts: (next: BrandCounts) => void;
}> = (props) => <TellCounts {...props} counts={useSidebarCounts()} />;

/** Reads the counts off to one side, so the page neither waits for them nor falls with them. */
const SidebarCountsProbe: React.FC<{
  tenantId: string;
  onCounts: (next: BrandCounts) => void;
}> = (props) => (
  <ErrorBoundary key={props.tenantId} fallback={<TellCounts {...props} counts={null} />}>
    <Suspense fallback={null}>
      <ReadCounts {...props} />
    </Suspense>
  </ErrorBoundary>
);

/** Whether this brand has started, from the sidebar's counts or, if those are zero or missing, its results. */
function useLiveProgram(tenantId: string) {
  const [told, setTold] = useState<BrandCounts | null>(null);
  const known = told?.tenantId === tenantId;
  const counts = known ? told.counts : null;
  const [seen, setSeen] = useState<{
    tenantId: string;
    totalSampled?: number;
    eventsRun?: number;
    weeklySummary?: string | null;
  } | null>(null);
  const observe = useCallback(
    (next: NonNullable<typeof seen>) =>
      setSeen((prev) => {
        const merged = { ...(prev?.tenantId === next.tenantId ? prev : {}), ...next };
        return JSON.stringify(merged) === JSON.stringify(prev) ? prev : merged;
      }),
    [],
  );
  const liveFromCounts =
    counts !== null &&
    hasLiveProgramSignals({
      tracker: counts.tracker,
      upcoming: counts.upcoming,
      recapsDue: counts.recapsDue,
      done30d: counts.done30d,
      recapsNeedsReview: counts.recapsNeedsReview,
      pendingWalkups: counts.pendingWalkups,
    });
  return {
    keepCounts: setTold,
    upcoming: counts?.upcoming ?? 0,
    // Until the counts have answered, the page treats the brand as started.
    live:
      !known ||
      liveFromCounts ||
      (seen?.tenantId === tenantId &&
        hasLiveProgramSignals({
          totalSampled: seen.totalSampled,
          eventsRun: seen.eventsRun,
          weeklySummary: seen.weeklySummary,
        })),
    probe: known && !liveFromCounts,
    observe,
  };
}

/** When someone last left the dashboard, also by a reload. A quick look back is not a first look. */
let lastLeftAt = 0;
const LAST_LEFT_KEY = "spark.dashboard.lastLeftAt";
const FIRST_LOOK_AFTER_MS = 60_000;

function noteLeft() {
  lastLeftAt = Date.now();
  try {
    window.sessionStorage.setItem(LAST_LEFT_KEY, String(lastLeftAt));
  } catch {
    /* storage is off: only a reload is then a first look again */
  }
}

function isFirstLook(): boolean {
  let stored = 0;
  try {
    stored = Number(window.sessionStorage.getItem(LAST_LEFT_KEY)) || 0;
  } catch {
    /* storage is off */
  }
  return Date.now() - Math.max(lastLeftAt, stored) > FIRST_LOOK_AFTER_MS;
}

const ProgramPage: React.FC<ProgramDashboardProps> = ({
  title,
  staff = false,
  linksBefore,
  controls,
  needsYou,
  today,
  whatNext,
  staffOnly,
  results,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { tenantId: rawTenantId, tenantSlug, tenantMeta, user } = useAuthStore();
  const tenantId = rawTenantId ? String(rawTenantId) : "";
  const brandLabel =
    tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) ||
    tenantMeta?.requestUrlName;
  const torch = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const { program, choose: chooseProgram } = useDashboardProgram(torch);
  const fieldProgram = torch && program === "field";
  const { view: brandView, choose: chooseBrandView } = useBrandView();
  const comparing = brandView === "compare" && Boolean(tenantId);
  const scope = useActiveTerritoryScope();
  const setTerritoryMode = useTerritoryStore((s) => s.setMode);
  const { keepCounts, upcoming, live, probe, observe } = useLiveProgram(tenantId);

  const { selected, period, window: dates, pending, choose, shareUrl } =
    useProgramPeriod({
      staff,
      userKey: String(user?.uuid || user?.id || user?.email || "anon"),
      tenantKey: tenantId || "default",
    });
  const context: ProgramDashboardContext = { tenantId, window: dates };
  const reportWindow = useMemo(
    () => ({ label: dates.heading, startDate: dates.startDate, endDate: dates.endDate }),
    [dates],
  );

  // What the results are for. A change here starts anything that failed over.
  const resultsKey = JSON.stringify([
    tenantId,
    dates.startDate,
    dates.endDate,
    territoryFilterArgs(scope),
  ]);

  const resultsHidden = results?.hidden ?? false;
  const showResults = Boolean(tenantId) && !fieldProgram && !resultsHidden;

  // On a phone the report loads as it nears the screen, or at once for a link into it.
  const hash = (location.hash || (typeof window === "undefined" ? "" : window.location.hash)).toLowerCase();
  const [reportWanted, setReportWanted] = useState(
    () => isReportHash(hash) || hash === "#staff-only",
  );
  const [linkedToResults, setLinkedToResults] = useState(hash === "#performance");
  const [exporting, setExporting] = useState(false);
  // Goes up each time the reader asks for every photo.
  const [allPhotosAsked, setAllPhotosAsked] = useState(0);
  const showAllPhotos = useCallback(() => setAllPhotosAsked((n) => n + 1), []);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const { printing, loadAll, printNote } = usePrintEverything(pageRef);
  // A wide screen asks for the whole page at once, so no section waits for the
  // one above it. A phone keeps loading each section as its row is reached, and
  // so does a return within a minute: asking for everything on each pass through
  // the page would use up the questions a client may ask in that minute.
  const folds = useFoldsOnPhone();
  const [openedWide] = useState(() => !folds && isFirstLook());
  useEffect(() => {
    window.addEventListener("pagehide", noteLeft);
    return () => {
      window.removeEventListener("pagehide", noteLeft);
      noteLeft();
    };
  }, []);
  const loadTogether = openedWide && !fieldProgram;

  useEffect(() => {
    let timers: number[] = [];
    const stop = () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers = [];
    };
    const follow = (target: string) => {
      const legacy = resolveClientDashboardLegacyHash(target);
      if (legacy) {
        navigate(legacy, { replace: true });
        return;
      }
      if (isReportHash(target) || target === "#staff-only") setReportWanted(true);
      if (target === "#performance") setLinkedToResults(true);
      stop();
      const sectionId = sectionIdForHash(target);
      if (!sectionId) return;
      let opened = false;
      const aim = (behavior: ScrollBehavior) => {
        const section = findSection(sectionId);
        opened = opened || openFoldAt(section);
        section?.scrollIntoView({ behavior, block: "start" });
      };
      // The panels above load as they scroll past, so aim again once they settle.
      timers = [
        window.setTimeout(() => aim("smooth"), 60),
        window.setTimeout(() => aim("auto"), 1200),
        window.setTimeout(() => aim("auto"), 3000),
      ];
    };
    follow(hash);
    const onHashChange = () => follow(window.location.hash.toLowerCase());
    window.addEventListener("hashchange", onHashChange);
    // A second tap on the same link changes no address, yet its section may be folded again.
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
      if (link && link.hash === window.location.hash) onHashChange();
    };
    document.addEventListener("click", onClick);
    // The reader's own scroll wins.
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", stop, { passive: true });
    window.addEventListener("pointerdown", stop);
    window.addEventListener("keydown", stop);
    return () => {
      window.removeEventListener("hashchange", onHashChange);
      document.removeEventListener("click", onClick);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", stop);
      window.removeEventListener("pointerdown", stop);
      window.removeEventListener("keydown", stop);
      stop();
    };
  }, [hash, location.key, navigate, tenantId]);

  // Kept with what it is for: never the last dates', territory's or brand's figure beside these results.
  const [intent, setIntent] = useState<{
    resultsKey: string;
    summary: ClientPurchaseIntentSummary | null;
  } | null>(null);
  const keepIntent = useCallback(
    (summary: ClientPurchaseIntentSummary | null) => {
      const next = { resultsKey, summary };
      setIntent((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    },
    [resultsKey],
  );
  const purchaseIntent = intent?.resultsKey === resultsKey ? intent.summary : null;
  const [intentFailed, setIntentFailed] = useState(false);

  // Kept with its brand, so the last brand's figures are never copied under the next one's name.
  const [published, setPublished] = useState<{
    tenantId: string;
    summary: ProgramStageSummary;
  } | null>(null);
  const publishSummary = useCallback(
    (next: ProgramStageSummary) => setPublished({ tenantId, summary: next }),
    [tenantId],
  );
  // A failed read clears what came before it, so the last dates' figures never stand in for these.
  const [resultsFailed, setResultsFailed] = useState(false);
  const noteResultsFailed = useCallback((failed: boolean) => {
    setResultsFailed(failed);
    if (failed) setPublished(null);
  }, []);
  const summary = published?.tenantId === tenantId ? published.summary : null;
  const sentence = summary ? summarySentence(summary) : null;
  const [tilesAway] = useState(createFlag);
  // Never the last dates' figures while the next ones load.
  const figures =
    summary && !pending && summary.startDate === dates.startDate && summary.endDate === dates.endDate
      ? summary
      : null;

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      showAlert("Link copied. It opens for people with a Spark login.", "success");
    } catch {
      showAlert(
        "The link did not copy. Copy the address from the top of your browser instead.",
        "warning",
      );
    }
  }, [shareUrl]);

  const copyCard = useCallback(async () => {
    if (!summary) return;
    try {
      const { outcome } = await copyOrDownloadBrandedCard({
        kind: "kpi-snapshot",
        brandName: brandLabel || "Program",
        periodLabel: summary.friendlyDates,
        tiles: summaryCardTiles(summary),
        footerNote: "Compiled from approved recaps on Spark by Ignite Productions",
      });
      if (outcome === "copied") {
        showAlert("Co-branded card copied to clipboard.", "success");
      } else {
        showAlert("Saved co-branded PNG card.", "info");
      }
    } catch {
      showAlert("Couldn't copy card right now.", "warning");
    }
  }, [summary, brandLabel]);

  const copySummary = useCallback(async () => {
    if (!sentence) {
      showAlert(
        resultsFailed
          ? "Results did not load, so there is nothing to copy yet."
          : "Results are still loading. Try again in a moment.",
        "info",
      );
      return;
    }
    const territory = [
      scope.states.length > 0 ? `States: ${scope.states.join(", ")}` : "",
      scope.chains.length > 0 ? `Chains: ${scope.chains.join(", ")}` : "",
    ].filter(Boolean);
    const lines = [
      `${brandLabel || "Program"} — Executive Summary (${dates.heading}: ${dates.startDate} to ${dates.endDate})`,
      ...(scope.active && territory.length > 0 ? [`Territory: ${territory.join(" · ")}`] : []),
      ...(purchaseIntent
        ? [`Purchase intent: ${purchaseIntent.rate}${purchaseIntent.asked ? ` (${purchaseIntent.asked})` : ""}`]
        : []),
      "",
      sentence,
      ...(upcoming > 0 ? [`Upcoming scheduled activations: ${upcoming.toLocaleString("en-US")}`] : []),
      "",
      "Compiled from approved recaps on Spark by Ignite Productions",
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showAlert("Copied executive summary to clipboard.", "success");
    } catch {
      showAlert("Couldn't copy executive summary right now.", "error");
    }
  }, [brandLabel, dates, scope, purchaseIntent, sentence, resultsFailed, upcoming]);

  const comingUp = (
    <PhoneFold key="coming-up" title="Coming up" note="Events on the calendar" eager>
      <section
        data-testid="client-home-upcoming-and-pacing"
        aria-label="Coming up"
        className="empty:hidden has-[>[data-still-loading]]:hidden"
      >
        <RetryOnFailure what="Upcoming events" resetKey={resultsKey} className="spark-card px-5 py-4">
          {(attempt, waiting) => (
            <Suspense fallback={waiting ?? <StillLoading />}>
              <WeekAheadPanel
                tenantId={tenantId}
                horizonDays={lookaheadDaysForHorizon(period.horizon)}
                attempt={attempt}
              />
            </Suspense>
          )}
        </RetryOnFailure>
      </section>
    </PhoneFold>
  );
  // With no approved event in these dates, what is booked says more than a row of zeros.
  const nothingYet = summary?.totalEvents === 0 && !summary.channelLabel && upcoming > 0;

  const stage = (
    <>
      {nothingYet ? comingUp : null}
      {resultsFailed ? null : (
        <section aria-label="Program summary">
          {sentence ? (
            <p
              data-testid="client-home-plain-summary"
              className="text-xl font-medium leading-snug tracking-[-0.015em] m-0 tab-num text-spark-text"
            >
              {summary ? summarySentence(summary, { aboveTheTiles: true }) : null}
            </p>
          ) : (
            <div className="skeleton-block h-7 w-72 max-w-full rounded" />
          )}
        </section>
      )}

      <ProgramPerformanceStage
        tenantId={tenantId}
        startDate={dates.startDate}
        endDate={dates.endDate}
        range={stageRange(period)}
        rangeLabel={dates.heading}
        sectionTitle="Program performance"
        purchaseIntent={purchaseIntent}
        purchaseIntentPending={intent?.resultsKey !== resultsKey && !intentFailed}
        photos={
          <RetryOnFailure what="Recent photos" resetKey={resultsKey} className="py-4">
            {(attempt, waiting) => (
              <Suspense fallback={waiting ?? <RecentPhotosSkeleton />}>
                <ClientFieldProofStrip
                  tenantId={tenantId}
                  startDate={dates.startDate}
                  endDate={dates.endDate}
                  horizon={period.horizon}
                  layout="showcase"
                  onSeeAll={showAllPhotos}
                  attempt={attempt}
                />
              </Suspense>
            )}
          </RetryOnFailure>
        }
        aside={
          <WhatChangedBeside
            tenantId={tenantId}
            startDate={dates.startDate}
            endDate={dates.endDate}
            rangeLabel={dates.heading}
          />
        }
        collapseWhenEmpty={!live && !linkedToResults}
        hideHeaderActions
        onSummaryChange={publishSummary}
        onTilesAway={tilesAway.set}
        onFailed={noteResultsFailed}
      />

      {/* Reads the purchase-intent figure for the row above; draws nothing itself unless it fails. */}
      <RetryOnFailure what="Purchase intent" resetKey={resultsKey} onFailed={setIntentFailed}>
        {(attempt) => (
          <div className="sr-only" aria-hidden="true" inert>
            <Suspense fallback={<StillLoading />}>
              <ClientProgramSnapshot
                tenantId={tenantId}
                horizon={period.horizon}
                onHorizonChange={choose}
                dates={dates}
                embeddedInCard
                hideDuplicateKpis
                onPurchaseIntentChange={keepIntent}
                attempt={attempt}
              />
            </Suspense>
          </div>
        )}
      </RetryOnFailure>

      <PhoneFold title="Pace to goal" note="This year's goal" eager>
        <PaceToGoalHero tenantId={tenantId} onlyWithTarget={!staff} />
      </PhoneFold>

      <RetryOnFailure what="Repeat visits" resetKey={resultsKey}>
        {(attempt, waiting) => (
          <Suspense fallback={waiting ?? <StillLoading />}>
            <RepeatVisitLine
              tenantId={tenantId}
              startDate={dates.startDate}
              endDate={dates.endDate}
              {...territoryFilterArgs(scope)}
              attempt={attempt}
            />
          </Suspense>
        )}
      </RetryOnFailure>

      {nothingYet ? null : comingUp}
    </>
  );

  const presentRange = (
    <div
      role="group"
      aria-label="Switch presentation date horizon"
      className="inline-flex items-center gap-0.5"
    >
      {SNAPSHOT_HORIZON_OPTIONS.map((opt) => (
        <button
          key={opt.key}
          type="button"
          aria-pressed={selected === opt.key}
          onClick={() => choose(opt.key)}
          className={`px-2 py-0.5 rounded-md text-xs font-semibold cursor-pointer transition border-0 ${
            selected === opt.key
              ? "bg-[var(--spark-lime)] text-[var(--spark-on-accent)]"
              : "bg-transparent text-spark-secondary"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );

  return (
    <div
      ref={pageRef}
      data-printing={printing ? "" : undefined}
      className="spark-dash spark-fade-in spark-scale"
    >
      <PrintNote text={printNote} />
      <div className="spark-dash-bar" style={SOLID_STICKY_BAR} data-testid="dashboard-control-row">
        <div className="spark-dash-title">
          <SparkPageHeader title={title} />
          <KeyFigures summary={figures} tilesAway={tilesAway} />
        </div>
        <div className="spark-dash-controls">
          {scope.active ? (
            <TerritoryScopeBadge
              scope={scope}
              onResetToNational={() => setTerritoryMode("national")}
            />
          ) : null}
          <BrandViewSwitch
            tenantId={rawTenantId}
            view={brandView}
            onChange={chooseBrandView}
          />
          {torch && !comparing ? (
            <DashboardProgramSwitch program={program} onChange={chooseProgram} />
          ) : null}
          {controls}
          {showResults && !comparing ? (
            <>
              <select
                aria-label="Overview date horizon"
                value={selected}
                onChange={(e) => choose(e.target.value as PeriodKey)}
                className="spark-input rounded-md px-2.5 py-1.5 text-xs font-semibold max-sm:min-h-[44px]"
              >
                {periodOptions(staff, selected).map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
              <ExportMenu
                ready={Boolean(summary) && !pending}
                failed={resultsFailed}
                onOpen={() => setExporting(true)}
                onCopyBrief={() => summary?.copyBrief()}
                onCsv={() => summary?.exportCsv()}
                onCopyLink={() => void copyLink()}
                onPresent={() => togglePresentMode()}
                onCopyCard={() => void copyCard()}
                onHideResults={results ? () => results.setHidden(true) : undefined}
              />
            </>
          ) : null}
        </div>
        {showResults && !comparing ? (
          <div className="spark-dash-links" style={SOLID_STICKY_BAR}>
            <ReportSectionNav
              before={linksBefore}
              first={RESULTS_LINK}
              last={staffOnly ? STAFF_ONLY_LINK : undefined}
            />
          </div>
        ) : null}
      </div>

      {comparing ? (
        <Suspense fallback={<PanelSkeleton label="Loading portfolio" />}>
          <LazyBrandComparePanel tenantId={tenantId} canManageAccess={staff} />
        </Suspense>
      ) : (
        <>
          {fieldProgram ? (
            <div
              id="performance"
              className="spark-dash-anchor"
              data-testid="client-home-field-marketing"
            >
              <ErrorBoundary
                fallback={
                  <SparkEmptyState
                    title="Field marketing scorecard couldn't load"
                    body="Try opening Plans from the sidebar to review field activations."
                  />
                }
              >
                <Suspense fallback={<DashboardSkeleton />}>
                  <LazyFieldMarketingScorecard />
                </Suspense>
              </ErrorBoundary>
            </div>
          ) : (
            <>
              {needsYou(context)}
              {today?.(context)}
            </>
          )}

          {fieldProgram ? null : whatNext?.(context)}

          {resultsHidden && results && !fieldProgram ? (
            <section
              id="performance"
              aria-label="Results hidden"
              className="spark-dash-anchor spark-card px-5 py-3 flex items-center justify-between gap-3 flex-wrap"
            >
              <p className="text-sm m-0 text-spark-secondary">Results are hidden.</p>
              <button
                type="button"
                onClick={() => results.setHidden(false)}
                className="spark-btn-ghost !py-1.5 !px-3 !text-sm"
              >
                Show results
              </button>
            </section>
          ) : null}

          {showResults ? (
            <div id="performance" className="spark-dash-anchor">
              <div className="sr-only" aria-hidden="true" inert>
                <PresentModeControl
                  extraControls={presentRange}
                  onCopySummary={copySummary}
                  copyLabel="Copy executive summary"
                />
              </div>
              {/* Staff land on their work first; on a phone the results load as they near the screen. */}
              <DeferredReportBand
                forceMount={!staff || linkedToResults || reportWanted || exporting || loadAll || loadTogether}
                minHeight={900}
              >
                <div className={`space-y-5 transition-opacity ${pending ? "spark-pending-dim" : ""}`}>
                  <ErrorBoundary key={tenantId} fallback={stage}>
                    <Suspense fallback={<DashboardSkeleton />}>
                      <ResultsHydrator tenantId={tenantId} window={dates}>
                        <div className="space-y-5">{stage}</div>
                      </ResultsHydrator>
                    </Suspense>
                  </ErrorBoundary>
                </div>
              </DeferredReportBand>
            </div>
          ) : null}

          {!tenantId && !fieldProgram ? (
            <p className="text-sm m-0 text-spark-secondary">Pick a brand to see its results.</p>
          ) : null}

          {/* The rest of the report, on the same page and the same dates */}
          {tenantId && !resultsHidden ? (
            <section id="client-program-report" aria-label="Full report">
              <DeferredReportBand
                forceMount={reportWanted || loadAll || loadTogether}
                minHeight={1200}
                anchorId="report-cohorts"
              >
                <ErrorBoundary resetKey={resultsKey} fallback={<ReportPartNotLoaded />}>
                  <Suspense fallback={<DashboardSkeleton />}>
                    <ProgramReportBody
                      embedded
                      initialRange={period.horizon}
                      fixedWindow={reportWindow}
                      printing={printing}
                      loadAll={loadAll || loadTogether}
                      allPhotosAsked={allPhotosAsked}
                    />
                  </Suspense>
                </ErrorBoundary>
              </DeferredReportBand>
            </section>
          ) : null}

          {showResults && staffOnly ? staffOnly(context) : null}
        </>
      )}

      {tenantId ? <SidebarCountsProbe tenantId={tenantId} onCounts={keepCounts} /> : null}
      {probe && tenantId && showResults && !comparing ? (
        <>
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <StageLiveActivityProbe
                tenantId={tenantId}
                startDate={dates.startDate}
                endDate={dates.endDate}
                onObserved={observe}
              />
            </Suspense>
          </ErrorBoundary>
          <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
              <WeeklySummaryLiveProbe tenantId={tenantId} onObserved={observe} />
            </Suspense>
          </ErrorBoundary>
        </>
      ) : null}
    </div>
  );
};

/**
 * The one results page, for staff and clients: same control row, same results,
 * same report. Staff pages pass in the work queue, today's row, the next steps
 * and the staff-only section; nothing here fetches or names them.
 */
export const ProgramDashboard: React.FC<ProgramDashboardProps> = (props) => (
  <PhoneFoldPage.Provider value={true}>
    <ProgramPage {...props} />
  </PhoneFoldPage.Provider>
);

export default ProgramDashboard;
