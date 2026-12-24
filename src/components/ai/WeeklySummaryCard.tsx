import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import PreviewDataBadge from "@/shared/PreviewDataBadge";
import { isPreviewRecord } from "@/field/torch";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { TenantWeeklySummaryQuery } from "@/api/queries/TenantWeeklySummaryQuery";
import type { TenantWeeklySummaryQuery as TenantWeeklySummaryQueryType } from "@api/queries/__generated__/TenantWeeklySummaryQuery.graphql";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import { CopyBrandedCardButton } from "@/shared/CopyBrandedCardButton";
import { dispatchOpenAskSpark } from "@/lib/askSparkEvent";
import {
  summaryIsStale,
  summaryParagraphs,
  weekLabel,
} from "@/lib/weeklySummary";
import { cn } from "@/lib/utils";
import { useFoldNumber } from "@/shared/foldOnPhone";
import { RetryOnFailure } from "@/shared/RetryOnFailure";
import { useAuthStore } from "@/store/authStore";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import {
  buildWeeklySummaryAskPrompt,
  formatWeeklySummaryForShare,
  mergeSummaryArchive,
  type WeeklySummaryArchiveItem,
} from "./weeklySummaryShare";

const META = { color: "var(--spark-text-meta)" } as const;

const NON_TERMINAL_ABBREV_RE = /\b(?:Dr|Mr|Mrs|Ms|St|vs|No|Inc|Co|U\.S)\.$/i;

function splitSummarySentences(text: string): string[] {
  const rawParts = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  const merged: string[] = [];
  for (const part of rawParts) {
    if (
      merged.length > 0 &&
      NON_TERMINAL_ABBREV_RE.test(merged[merged.length - 1])
    ) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${part}`;
    } else {
      merged.push(part);
    }
  }
  return merged;
}

export interface ExecutiveTakeawayPreview {
  previewText: string;
  isTruncated: boolean;
}

/**
 * Extracts a crisp 2-3 sentence Executive Takeaway preview for Client Home
 * Overview so long multi-paragraph weekly narratives stay scannable above the
 * fold until the user expands the full summary.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function extractExecutiveTakeawayPreview(
  text: string,
  maxSentences = 3,
  maxChars = 340,
): ExecutiveTakeawayPreview {
  const paragraphs = summaryParagraphs(text);
  const fullNormalized = paragraphs.join(" ").trim();
  if (!fullNormalized) {
    return { previewText: "", isTruncated: false };
  }

  const sentences = splitSummarySentences(fullNormalized);
  if (sentences.length <= 2 && fullNormalized.length <= maxChars) {
    return { previewText: fullNormalized, isTruncated: false };
  }

  const picked: string[] = [];
  let runningLen = 0;
  for (let i = 0; i < sentences.length && picked.length < maxSentences; i += 1) {
    const sentence = sentences[i];
    const nextLen = runningLen + (picked.length > 0 ? 1 : 0) + sentence.length;
    if (picked.length >= 2 && nextLen > maxChars) break;
    picked.push(sentence);
    runningLen = nextLen;
  }

  const preview = picked.join(" ").trim();
  if (preview.length > maxChars + 80) {
    const cut = preview.slice(0, maxChars).replace(/\s+\S*$/, "").trim();
    return {
      previewText: `${cut}…`,
      isTruncated: true,
    };
  }

  const isTruncated =
    picked.length < sentences.length || preview.length < fullNormalized.length;
  return {
    previewText: isTruncated ? preview : fullNormalized,
    isTruncated,
  };
}

const WEEKLY_SUMMARY_ARCHIVE_QUERY = `
  query TenantWeeklySummaryArchive($tenantId: ID!, $limit: Int) {
    tenantWeeklySummaries(tenantId: $tenantId, limit: $limit) {
      weekStart
      weekEnd
      text
      isDraft
      reviewedAt
    }
  }
`;

/**
 * The brand's weekly summary on a dashboard: what ran, the numbers, and what
 * consumers said, with:
 *   - 1-click CopyMorphButton ("Copy update" formatted for Slack/leadership)
 *   - Compact ‹ / › week archive stepper across reviewed summaries
 *   - Pre-seeded "Ask Spark follow-up" chip for that week's window
 */
const Body: React.FC<{
  tenantId: string;
  forClient: boolean;
  className?: string;
  embeddedInCard?: boolean;
  attempt: number;
}> = ({ tenantId, forClient, className, embeddedInCard = false, attempt }) => {
  const { tenantMeta, tenantSlug } = useAuthStore();
  const brandName = tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug);

  const data = useLazyLoadQuery<TenantWeeklySummaryQueryType>(
    TenantWeeklySummaryQuery,
    { tenantId },
    { fetchPolicy: attempt > 0 ? "network-only" : "store-or-network", fetchKey: attempt },
  );
  const latest = data.tenantWeeklySummary ?? null;

  const [fetchedArchive, setFetchedArchive] = useState<
    WeeklySummaryArchiveItem[]
  >([]);
  const [archiveLoaded, setArchiveLoaded] = useState(false);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [weekIndex, setWeekIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);

  const archiveLoadedRef = useRef(false);
  const archivePromiseRef = useRef<Promise<WeeklySummaryArchiveItem[]> | null>(
    null,
  );
  const pendingStepOlderRef = useRef(false);
  const fetchedArchiveRef = useRef<WeeklySummaryArchiveItem[]>([]);
  const activeTenantRef = useRef(tenantId);
  activeTenantRef.current = tenantId;

  useEffect(() => {
    setWeekIndex(0);
    setExpanded(false);
    setFetchedArchive([]);
    setArchiveLoaded(false);
    setArchiveLoading(false);
    archiveLoadedRef.current = false;
    archivePromiseRef.current = null;
    pendingStepOlderRef.current = false;
    fetchedArchiveRef.current = [];
  }, [tenantId]);

  const loadArchive = useCallback((): Promise<WeeklySummaryArchiveItem[]> => {
    if (archiveLoadedRef.current) {
      return Promise.resolve(fetchedArchiveRef.current);
    }
    if (archivePromiseRef.current) {
      return archivePromiseRef.current;
    }
    const requestedTenantId = tenantId;
    setArchiveLoading(true);
    const promise = executeAuthenticatedGraphQL<{
      tenantWeeklySummaries?: ReadonlyArray<WeeklySummaryArchiveItem> | null;
    }>(
      WEEKLY_SUMMARY_ARCHIVE_QUERY,
      { tenantId: requestedTenantId, limit: 12 },
      { operationKind: "query" },
    )
      .then((res) => {
        const rows = Array.isArray(res.data?.tenantWeeklySummaries)
          ? [...res.data.tenantWeeklySummaries]
          : [];
        if (activeTenantRef.current === requestedTenantId) {
          archiveLoadedRef.current = true;
          fetchedArchiveRef.current = rows;
          setArchiveLoaded(true);
          setFetchedArchive(rows);
        }
        return rows;
      })
      .catch(() => {
        if (activeTenantRef.current === requestedTenantId) {
          archiveLoadedRef.current = true;
          setArchiveLoaded(true);
        }
        return [] as WeeklySummaryArchiveItem[];
      })
      .finally(() => {
        if (activeTenantRef.current === requestedTenantId) {
          setArchiveLoading(false);
        }
        if (archivePromiseRef.current === promise) {
          archivePromiseRef.current = null;
        }
      });
    archivePromiseRef.current = promise;
    return promise;
  }, [tenantId]);

  const archive = useMemo(
    () => mergeSummaryArchive(latest, fetchedArchive, forClient),
    [latest, fetchedArchive, forClient],
  );

  const safeIndex = Math.min(weekIndex, Math.max(0, archive.length - 1));
  const summary = archive[safeIndex];
  useFoldNumber(summary ? weekLabel(summary.weekStart, summary.weekEnd) : null);
  if (!summary) return null;
  if (forClient && summary.isDraft) return null;

  const isArchiveView =
    safeIndex > 0 || summaryIsStale(summary.weekEnd, new Date());
  const showStepper = latest !== null;
  const canStepOlder = !archiveLoaded || safeIndex < archive.length - 1;
  const canStepNewer = safeIndex > 0;

  const handleStepOlder = () => {
    if (!archiveLoadedRef.current) {
      if (pendingStepOlderRef.current) return;
      pendingStepOlderRef.current = true;
      const requestedTenantId = tenantId;
      void loadArchive().then((rows) => {
        pendingStepOlderRef.current = false;
        if (activeTenantRef.current !== requestedTenantId) return;
        const merged = mergeSummaryArchive(latest, rows, forClient);
        if (merged.length > 1) {
          setWeekIndex((i) => Math.min(merged.length - 1, i + 1));
          setExpanded(false);
        }
      });
      return;
    }
    if (safeIndex < archive.length - 1) {
      setWeekIndex((i) => Math.min(archive.length - 1, i + 1));
      setExpanded(false);
    }
  };

  const shareText = formatWeeklySummaryForShare({
    brandName,
    weekStart: summary.weekStart,
    weekEnd: summary.weekEnd,
    text: summary.text,
  });
  const askPrompt = buildWeeklySummaryAskPrompt({
    weekStart: summary.weekStart,
    weekEnd: summary.weekEnd,
  });
  const compactTakeawayMode = forClient && embeddedInCard;
  const paragraphs = summaryParagraphs(summary.text);
  const takeawayPreview = compactTakeawayMode
    ? extractExecutiveTakeawayPreview(summary.text)
    : null;
  const showCollapsedTakeaway =
    Boolean(takeawayPreview?.isTruncated) && !expanded;

  return (
    <section
      className={cn(
        embeddedInCard
          ? "px-4 pb-4 pt-4 sm:px-5 sm:pb-5 border-t"
          : "spark-card p-5 sm:p-6",
        className,
      )}
      style={
        embeddedInCard
          ? { borderColor: "var(--spark-hairline, var(--spark-border))" }
          : undefined
      }
    >
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="spark-section-title" data-fold-title>Weekly summary</h2>
          {isPreviewRecord(summary.text) ? <PreviewDataBadge /> : null}
          {isArchiveView ? (
            <span
              className="px-2 py-0.5 rounded-md text-xs font-semibold"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
              }}
            >
              Archive
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          {showStepper ? (
            <button
              type="button"
              disabled={!canStepOlder}
              aria-busy={archiveLoading || undefined}
              onMouseEnter={() => {
                void loadArchive();
              }}
              onFocus={() => {
                void loadArchive();
              }}
              onClick={handleStepOlder}
              aria-label="Previous week summary"
              title="Previous reviewed week"
              className="dash-btn is-icon p-1 rounded-md cursor-pointer disabled:opacity-35 transition"
              style={{
                border: "1px solid var(--spark-border)",
                background: "transparent",
                color: "var(--spark-text-secondary)",
              }}
            >
              <ChevronLeft size={13} strokeWidth={1.9} />
            </button>
          ) : null}
          <p className="text-xs tab-num m-0 px-0.5" style={META}>
            {weekLabel(summary.weekStart, summary.weekEnd)}
          </p>
          {showStepper ? (
            <button
              type="button"
              disabled={!canStepNewer}
              onClick={() => {
                setWeekIndex((i) => Math.max(0, i - 1));
                setExpanded(false);
              }}
              aria-label="Next week summary"
              title="Newer reviewed week"
              className="dash-btn is-icon p-1 rounded-md cursor-pointer disabled:opacity-35 transition"
              style={{
                border: "1px solid var(--spark-border)",
                background: "transparent",
                color: "var(--spark-text-secondary)",
              }}
            >
              <ChevronRight size={13} strokeWidth={1.9} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {showCollapsedTakeaway && takeawayPreview ? (
          <p
            data-testid="weekly-summary-preview"
            className="text-sm leading-relaxed m-0"
            style={{ color: "var(--spark-text)" }}
          >
            {takeawayPreview.previewText}
          </p>
        ) : (
          paragraphs.map((paragraph, i) => (
            <p
              key={i}
              className="text-sm leading-relaxed m-0"
              style={{ color: "var(--spark-text)" }}
            >
              {paragraph}
            </p>
          ))
        )}
        {takeawayPreview?.isTruncated ? (
          <button
            type="button"
            data-testid="weekly-summary-expand-toggle"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
            className="dash-btn-text self-start inline-flex items-center gap-1 text-xs font-semibold bg-transparent border-0 p-0 cursor-pointer hover:underline underline-offset-4"
            style={{ color: "var(--spark-text)" }}
          >
            {expanded ? "Show less" : "Read full weekly summary"}
          </button>
        ) : null}
      </div>

      <div
        className="mt-4 pt-3.5 flex items-center justify-between gap-2 flex-wrap"
        style={{
          borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <CopyMorphButton
            text={shareText}
            label="Copy update"
            copiedLabel="Copied for Slack"
            title="Copy formatted update for Slack or leadership email"
            className="dash-btn px-2.5 py-1.5 rounded-lg text-xs font-semibold"
            style={{
              border: "1px solid var(--spark-border)",
              background: "var(--spark-surface-2)",
              color: "var(--spark-text)",
            }}
          />
          <CopyBrandedCardButton
            card={{
              kind: "weekly-summary",
              weekLabel: weekLabel(summary.weekStart, summary.weekEnd),
              headline: summaryParagraphs(summary.text)[0] ?? null,
              bullets: summaryParagraphs(summary.text).slice(1),
              isArchive: isArchiveView,
            }}
          />
          <button
            type="button"
            onClick={() =>
              dispatchOpenAskSpark({
                tenantId,
                question: askPrompt,
              })
            }
            className="dash-btn px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition hover:opacity-90"
            style={{
              border: "1px solid var(--spark-border)",
              background: "transparent",
              color: "var(--spark-text-secondary)",
            }}
            title="Open Ask Spark pre-seeded with this week's window"
          >
            <span>Ask Spark follow-up</span>
          </button>
        </div>

        <p className="text-xs m-0" style={META}>
          {summary.isDraft ? (
            <>
              Draft · hidden from brand until reviewed.{" "}
              <Link
                to="/weekly-summaries"
                className="underline underline-offset-2"
              >
                Review it
              </Link>
            </>
          ) : (
            "Compiled from approved recaps"
          )}
        </p>
      </div>
    </section>
  );
};

const WeeklySummaryCard: React.FC<{
  tenantId: string;
  forClient?: boolean;
  className?: string;
  embeddedInCard?: boolean;
}> = ({ tenantId, forClient = false, className, embeddedInCard = false }) => {
  if (!tenantId) return null;
  return (
    <RetryOnFailure
      key={tenantId}
      what="Weekly summary"
      className={embeddedInCard ? "px-5 py-4" : "spark-card px-5 py-4"}
    >
      {(attempt, waiting) => (
        <Suspense fallback={waiting}>
          <Body
            tenantId={tenantId}
            forClient={forClient}
            className={className}
            embeddedInCard={embeddedInCard}
            attempt={attempt}
          />
        </Suspense>
      )}
    </RetryOnFailure>
  );
};

export default WeeklySummaryCard;
