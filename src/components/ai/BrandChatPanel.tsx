import {
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useLocation } from "react-router";
import {
  ArrowUpRight,
  CalendarPlus,
  Check,
  ChevronDown,
  Clock,
  Copy,
  CornerDownRight,
  Download,
  History,
  ListChecks,
  Mail,
  MessageSquare,
  Presentation,
  RotateCcw,
  Square,
  Store,
  Trash2,
} from "lucide-react";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import { PaperPlaneSendButton } from "@/motion/FeedbackActionButton";
import { commitMutation, fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";
import { BrandChatQuery } from "@/api/queries/BrandChatQuery";
import type { BrandChatQuery as BrandChatQueryType } from "@api/queries/__generated__/BrandChatQuery.graphql";
import {
  AskBrandChatMutation,
  ClearBrandChatMutation,
  ReportBrandChatUnhelpfulMutation,
} from "@/api/mutations/BrandChatMutations";
import type { BrandChatMutationsAskMutation } from "@api/mutations/__generated__/BrandChatMutationsAskMutation.graphql";
import type { BrandChatMutationsClearMutation } from "@api/mutations/__generated__/BrandChatMutationsClearMutation.graphql";
import type { BrandChatMutationsReportUnhelpfulMutation } from "@api/mutations/__generated__/BrandChatMutationsReportUnhelpfulMutation.graphql";
import type { JumpOrigin } from "@/motion/opsMotion";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import AiMarkdown from "./LazyAiMarkdown";
import { autolinkEntitiesInMarkdown } from "./aiMarkdownEntityLinks";
import {
  deriveChartFromMarkdownTable,
  exportAnswerTablesToCsv,
  formatAnswerAsExecBullets,
  hasMarkdownTable,
  isValidAiChart,
} from "./aiAnswerExport";
import type { AiChart } from "./AiChartView";
import AskSparkPopoverFrame, { SparkThinkingDots } from "./AskSparkPopoverFrame";

const LazyAiChartView = lazy(() => import("./AiChartView"));
import {
  AskSparkChannelPill,
  AskSparkDateWindowPill,
  AskSparkEvidenceBar,
  AskSparkPendingStatus,
  AskSparkTerritoryPill,
  appendChannelToPath,
  applyChannelPromptContext,
  formatAskSparkForSlack,
  resolveAskSparkDateWindow,
} from "./AskSparkGroundingBar";
import { deriveAskSparkFollowups } from "./askSparkFollowups";
import {
  deriveAskSparkActionChips,
  type AskSparkActionChip,
} from "./askSparkActionChips";
import { routeContextLabel } from "./routeAskSparkPrompts";
import { repairMojibakeText, streamBrandChat } from "./brandChatStream";
import {
  formatEntityChipLabel,
  formatSessionTimestamp,
  formatThreadTranscript,
} from "./chatFormatters";
import {
  channelLensLabel,
  useChannelLensStore,
} from "@/store/channelLensStore";
import { useReportingPeriodStore } from "@/store/reportingPeriodStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";

/**
 * Client Ask Spark floating bottom-right pop-up.
 *
 * Read-only multi-turn chat grounded strictly in the brand's own approved
 * recaps, store roster, POS lift, and wave planner.
 */

type View = NonNullable<BrandChatQueryType["response"]["brandChat"]>;
type Turn = View["turns"][number];
type PanelTurn = Turn & {
  readonly stopped?: boolean;
  readonly chart?: AiChart | null;
};
type ChatSession = View["sessions"][number];

const BUYER_TALKING_POINTS_PROMPT =
  "Draft buyer talking points from approved recaps";

function buildClientStarterPrompts(
  pathname: string,
  routePrompts: readonly string[] | undefined,
  rawSuggestions: readonly string[],
): string[] {
  const cleanPath = (pathname || "/").split("?")[0].replace(/\/+$/, "") || "/";
  const isRecapRoute =
    cleanPath.startsWith("/recaps") ||
    cleanPath.startsWith("/custom-recap") ||
    cleanPath.startsWith("/recap/") ||
    cleanPath === "/my-approvals" ||
    cleanPath === "/approvals" ||
    cleanPath.startsWith("/photos");
  const isReportRoute =
    cleanPath === "/buyer-report" ||
    cleanPath === "/retailer-pos" ||
    cleanPath === "/reports" ||
    cleanPath.startsWith("/reports/") ||
    cleanPath === "/roi-pacing" ||
    cleanPath === "/demo-costs";
  const isStoreOrScheduleRoute =
    cleanPath === "/account-map" ||
    cleanPath.startsWith("/store/") ||
    cleanPath === "/upcoming" ||
    cleanPath.startsWith("/upcoming/") ||
    cleanPath === "/calendar";

  const kpiRoutePrompts = isRecapRoute
    ? [
        BUYER_TALKING_POINTS_PROMPT,
        "Which 5 stores should we rebook?",
        "Summarize retail conversion by chain",
      ]
    : isReportRoute
      ? [
          BUYER_TALKING_POINTS_PROMPT,
          "Summarize retail conversion by chain",
          "How many cans sampled MTD?",
          "Which 5 stores should we rebook?",
        ]
      : isStoreOrScheduleRoute
        ? [
            "Which 5 stores should we rebook?",
            BUYER_TALKING_POINTS_PROMPT,
            "Plan next month's 15-store demo wave",
          ]
        : [
            BUYER_TALKING_POINTS_PROMPT,
            "How many cans sampled MTD?",
            "Summarize retail conversion by chain",
            "Which 5 stores should we rebook?",
          ];

  const merged = [
    ...(kpiRoutePrompts.slice(0, 2)),
    ...(routePrompts?.slice(0, 2) ?? []),
    ...kpiRoutePrompts.slice(2),
    ...rawSuggestions,
  ];
  return Array.from(new Set(merged.map((s) => s.trim()).filter(Boolean))).slice(0, 5);
}

const META = { color: "var(--spark-text-meta)" } as const;
const TEXT = { color: "var(--spark-text)" } as const;

const chip: React.CSSProperties = {
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text-secondary)",
  background: "var(--spark-surface-2)",
};

const askBtn: React.CSSProperties = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
};

const STATUS_NOTE: Record<string, string> = {
  not_grounded: "Not shown: a figure in the draft answer didn't match your data.",
  failed: "",
  limited: "",
};

function CopyReplyButton({ text }: { text: string }) {
  return (
    <CopyMorphButton
      text={text}
      label="Copy"
      copiedLabel="Copied"
      title="Copy answer"
      className="text-[11px]"
      style={{ ...META, background: "transparent", border: "none", padding: 0 }}
      iconSize={11}
    />
  );
}

function CopySlackReplyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        if (timerRef.current != null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      /* ignore clipboard denial */
    }
  };

  return (
    <button
      type="button"
      data-testid="ask-spark-copy-slack-btn"
      onClick={() => void handleCopy()}
      title="Copy Slack-formatted answer with clickable Spark links"
      className="inline-flex items-center gap-1 text-[11px] transition hover:opacity-80 cursor-pointer"
      style={{ ...META, background: "transparent", border: "none", padding: 0 }}
    >
      {copied ? (
        <Check size={11} strokeWidth={2.2} aria-hidden="true" />
      ) : (
        <MessageSquare size={11} strokeWidth={1.85} aria-hidden="true" />
      )}
      <span>{copied ? "Copied for Slack" : "Copy for Slack"}</span>
    </button>
  );
}

function CopyBulletsReplyButton({
  text,
  question,
}: {
  text: string;
  question?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    const bullets = formatAnswerAsExecBullets(text, question);
    if (!bullets) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(bullets);
        setCopied(true);
        if (timerRef.current != null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      /* ignore clipboard denial */
    }
  };

  return (
    <button
      type="button"
      data-testid="ask-spark-copy-bullets-btn"
      onClick={() => void handleCopy()}
      title="Copy clean plain-text executive slide bullets"
      className="inline-flex items-center gap-1 text-[11px] transition hover:opacity-80 cursor-pointer"
      style={{ ...META, background: "transparent", border: "none", padding: 0 }}
    >
      {copied ? (
        <Check size={11} strokeWidth={2.2} aria-hidden="true" />
      ) : (
        <ListChecks size={11} strokeWidth={1.85} aria-hidden="true" />
      )}
      <span>{copied ? "Copied bullets" : "Copy bullets"}</span>
    </button>
  );
}

function ExportCsvReplyButton({
  text,
  question,
}: {
  text: string;
  question?: string;
}) {
  const [exported, setExported] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleExport = () => {
    const res = exportAnswerTablesToCsv(text, question);
    if (!res.ok) return;
    setExported(true);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setExported(false), 1800);
  };

  return (
    <button
      type="button"
      data-testid="ask-spark-export-csv-btn"
      onClick={handleExport}
      title="Download table data as formula-safe CSV"
      className="inline-flex items-center gap-1 text-[11px] transition hover:opacity-80 cursor-pointer"
      style={{ ...META, background: "transparent", border: "none", padding: 0 }}
    >
      {exported ? (
        <Check size={11} strokeWidth={2.2} aria-hidden="true" />
      ) : (
        <Download size={11} strokeWidth={1.85} aria-hidden="true" />
      )}
      <span>{exported ? "Exported CSV" : "Export CSV"}</span>
    </button>
  );
}

function CopyThreadButton({
  transcript,
  disabled,
}: {
  transcript: string;
  disabled?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (!transcript.trim()) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(transcript);
        setCopied(true);
        if (timerRef.current != null) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      /* ignore clipboard denial */
    }
  };

  return (
    <button
      type="button"
      data-testid="ask-spark-copy-thread-btn"
      onClick={() => void handleCopy()}
      disabled={disabled || !transcript.trim()}
      title="Copy full Q&A thread transcript"
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition hover:opacity-80 disabled:opacity-45 cursor-pointer"
      style={{
        background: "transparent",
        color: "var(--spark-text-meta)",
        border: "1px solid var(--spark-border)",
      }}
    >
      {copied ? (
        <Check size={11} strokeWidth={2.2} aria-hidden="true" />
      ) : (
        <Copy size={11} strokeWidth={1.85} aria-hidden="true" />
      )}
      <span>{copied ? "Copied" : "Copy thread"}</span>
    </button>
  );
}

function SourceChips({
  turn,
  hasChart,
  onNavigate,
}: {
  turn: Turn;
  hasChart?: boolean;
  onNavigate: () => void;
}) {
  const waveAction = turn.sources.find(
    (s) => s.tool === "propose_demo_wave" && s.link.includes("wave=1"),
  );
  const regularSources = turn.sources.filter((s) => s !== waveAction);
  const evidenceCount = regularSources.length + turn.links.length;

  return (
    <div className="space-y-2">
      <AskSparkEvidenceBar
        sourceCount={evidenceCount}
        scopeLabel="approved program data"
        hasChart={hasChart}
      >
        {evidenceCount > 0 ? (
          <div className="flex flex-wrap gap-1.5" aria-label="Sources">
            {regularSources.map((s) => (
              <Link
                key={s.tool}
                to={s.link}
                onClick={onNavigate}
                className="inline-flex items-center gap-1 max-w-full rounded-md px-2.5 py-1 text-[11.5px] leading-snug no-underline transition hover:opacity-80"
                style={chip}
                title={`Open ${s.linkLabel}`}
              >
                <span style={TEXT}>{s.label}</span>
                {s.detail ? <span style={META}>· {s.detail}</span> : null}
                <ArrowUpRight size={11} strokeWidth={1.8} style={META} />
              </Link>
            ))}
            {turn.links.map((l) => (
              <Link
                key={l.url}
                to={l.url}
                onClick={onNavigate}
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] no-underline transition hover:opacity-80"
                style={chip}
                title={`Open ${l.label}`}
              >
                <span style={TEXT}>{formatEntityChipLabel(l.label, l.url)}</span>
                <ArrowUpRight size={11} strokeWidth={1.8} style={META} />
              </Link>
            ))}
          </div>
        ) : undefined}
      </AskSparkEvidenceBar>
      {waveAction ? (
        <div
          className="pt-2.5 flex flex-wrap items-center justify-between gap-2.5"
          style={{
            borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold" style={TEXT}>
              Draft wave ready{waveAction.detail ? ` · ${waveAction.detail}` : ""}
            </p>
            <p className="text-[11.5px] mt-0.5 leading-snug" style={META}>
              Pre-loads stores, dates, and hours in Wave Planner — nothing books until you confirm.
            </p>
          </div>
          <Link
            to={waveAction.link}
            onClick={onNavigate}
            className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold shrink-0 no-underline transition hover:opacity-90 active:scale-[0.98]"
            style={askBtn}
          >
            {waveAction.label}
            <ArrowUpRight size={13} strokeWidth={2} />
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function AskSparkActionChipIcon({ kind }: { kind: AskSparkActionChip["kind"] }) {
  switch (kind) {
    case "wave":
      return <CalendarPlus size={12} strokeWidth={1.85} aria-hidden="true" />;
    case "store_profile":
      return <Store size={12} strokeWidth={1.85} aria-hidden="true" />;
    case "buyer_pack":
      return <Presentation size={12} strokeWidth={1.85} aria-hidden="true" />;
    case "rmm_email":
      return <Mail size={12} strokeWidth={1.85} aria-hidden="true" />;
  }
}

function AskSparkActionChipsRow({
  chips,
  onNavigate,
}: {
  chips: readonly AskSparkActionChip[];
  onNavigate: () => void;
}) {
  if (chips.length === 0) return null;
  const chipClass =
    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium no-underline transition bg-spark-surface border border-spark-border text-spark-text hover:bg-spark-surface-2 hover:border-[rgba(var(--spark-ink-rgb),0.3)] active:scale-[0.98]";
  return (
    <div
      data-testid="ask-spark-action-chips"
      aria-label="Quick actions"
      className="mt-2.5 flex flex-wrap items-center gap-1.5"
    >
      {chips.map((action) => {
        const title = action.entityLabel
          ? `${action.label} · ${action.entityLabel}`
          : action.label;
        if (action.externalMailto) {
          return (
            <a
              key={action.key}
              href={action.href}
              title={title}
              className={chipClass}
            >
              <AskSparkActionChipIcon kind={action.kind} />
              <span>{action.label}</span>
            </a>
          );
        }
        return (
          <Link
            key={action.key}
            to={action.href}
            onClick={onNavigate}
            title={title}
            className={chipClass}
          >
            <AskSparkActionChipIcon kind={action.kind} />
            <span>{action.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

function TurnView({
  turn,
  flagged,
  brandName,
  windowLabel,
  territoryLabel,
  channelLabel,
  onFlagUnhelpful,
  onNavigate,
}: {
  turn: PanelTurn;
  flagged: boolean;
  brandName?: string | null;
  windowLabel?: string | null;
  territoryLabel?: string | null;
  channelLabel?: string | null;
  onFlagUnhelpful: (turnId: string) => void;
  onNavigate: () => void;
}) {
  const answered = turn.status === "answered";
  const cleanQuestion = repairMojibakeText(turn.question);
  const cleanAnswer = repairMojibakeText(turn.answer);
  const linkedAnswer = answered
    ? autolinkEntitiesInMarkdown(cleanAnswer, turn.links)
    : cleanAnswer;
  const slackText = answered && cleanAnswer
    ? formatAskSparkForSlack(linkedAnswer, {
        brandName,
        windowLabel,
        territoryLabel,
        channelLabel,
      })
    : "";
  const canFlagUnhelpful =
    !turn.stopped &&
    !String(turn.id).startsWith("stopped-") &&
    !String(turn.id).startsWith("interrupted-");
  const showCsvExport = answered && Boolean(cleanAnswer) && hasMarkdownTable(cleanAnswer);
  const inlineChart: AiChart | null = useMemo(() => {
    if (!answered || !canFlagUnhelpful) return null;
    if (isValidAiChart(turn.chart)) return turn.chart;
    return deriveChartFromMarkdownTable(cleanAnswer, cleanQuestion);
  }, [answered, canFlagUnhelpful, turn.chart, cleanAnswer, cleanQuestion]);
  const actionChips =
    answered && canFlagUnhelpful
      ? deriveAskSparkActionChips(
          [
            ...turn.sources,
            ...turn.links.map((l) => ({ label: l.label, link: l.url })),
          ],
          linkedAnswer,
          brandName,
        )
      : [];
  return (
    <li className="space-y-2.5">
      <div className="flex justify-end">
        <p
          className="max-w-[86%] rounded-lg rounded-br-sm px-3.5 py-2 text-[13.5px] leading-relaxed"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        >
          {cleanQuestion}
        </p>
      </div>
      <div
        className="rounded-lg rounded-tl-sm px-3.5 py-3 text-[13.5px]"
        style={{
          background: "rgba(var(--spark-ink-rgb),0.03)",
          border: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        {answered ? (
          <SourceChips
            turn={turn}
            hasChart={Boolean(inlineChart)}
            onNavigate={onNavigate}
          />
        ) : null}
        {answered ? (
          <AiMarkdown
            links={false}
            allowInternalLinks
            onInternalNavigate={onNavigate}
          >
            {linkedAnswer}
          </AiMarkdown>
        ) : (
          <p className="text-[13px]" style={META}>
            {cleanAnswer}
          </p>
        )}
        {inlineChart ? (
          <div data-testid="brand-chat-inline-chart">
            <Suspense
              fallback={
                <div className="skeleton-block h-44 rounded-lg mt-2" />
              }
            >
              <LazyAiChartView chart={inlineChart} />
            </Suspense>
          </div>
        ) : null}
        {actionChips.length > 0 ? (
          <AskSparkActionChipsRow chips={actionChips} onNavigate={onNavigate} />
        ) : null}
        {STATUS_NOTE[turn.status] ? (
          <p className="text-xs mt-1.5" style={META}>
            {STATUS_NOTE[turn.status]}
          </p>
        ) : null}
        {answered || turn.status === "not_grounded" ? (
          <div
            className="mt-2.5 pt-2 flex flex-wrap items-center justify-between gap-2"
            style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
          >
            {answered && cleanAnswer ? (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <CopyReplyButton text={cleanAnswer} />
                <CopySlackReplyButton text={slackText} />
                <CopyBulletsReplyButton
                  text={cleanAnswer}
                  question={cleanQuestion}
                />
                {showCsvExport ? (
                  <ExportCsvReplyButton
                    text={cleanAnswer}
                    question={cleanQuestion}
                  />
                ) : null}
              </div>
            ) : (
              <span />
            )}
            {!canFlagUnhelpful ? null : flagged ? (
              <span className="text-[11px]" style={META}>
                Flagged for your Ignite team — thanks!
              </span>
            ) : (
              <button
                type="button"
                onClick={() => onFlagUnhelpful(String(turn.id))}
                className="text-[11px] underline underline-offset-2 transition hover:opacity-80 cursor-pointer"
                style={{ ...META, background: "transparent", border: "none", padding: 0 }}
              >
                Not helpful?
              </button>
            )}
          </div>
        ) : null}
      </div>
    </li>
  );
}

export default function BrandChatPanel({
  open = true,
  tenantId,
  initialQuestion,
  initialQuestionKey,
  routePrompts,
  onClose,
}: {
  open?: boolean;
  tenantId: string;
  origin?: JumpOrigin | null;
  initialQuestion?: string;
  initialQuestionKey?: number;
  routePrompts?: readonly string[];
  onClose: () => void;
}) {
  const location = useLocation();
  const territoryScope = useActiveTerritoryScope();
  const reportingPeriod = useReportingPeriodStore((s) => s.period);
  const channelLens = useChannelLensStore((s) => s.lens);
  const dateWin = resolveAskSparkDateWindow(reportingPeriod);
  const [view, setView] = useState<View | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [turns, setTurns] = useState<PanelTurn[]>([]);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [switchingThread, setSwitchingThread] = useState(false);
  const [deletingThreadId, setDeletingThreadId] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [streamStatus, setStreamStatus] = useState<string | null>(null);
  const [streamText, setStreamText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [retryPrompt, setRetryPrompt] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const listEnd = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const threadsMenuRef = useRef<HTMLDivElement | null>(null);
  const consumedInitialRef = useRef<string | null>(null);
  const loadedTenantRef = useRef<string>(tenantId);
  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
    };
  }, []);

  // Only auto-focus on desktop pointer devices so mobile viewports don't pop
  // the software keyboard over the thread when opening the panel.
  useEffect(() => {
    if (!open || !view || left === 0) return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: fine)").matches
    ) {
      textareaRef.current?.focus();
    }
  }, [open, view, left]);

  // Auto-grow the multiline composer textarea up to 144px.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [question]);

  // Dismiss past-threads menu on outside click or Escape.
  useDismissableLayer(threadsOpen, () => setThreadsOpen(false), threadsMenuRef, {
    priority: LAYER_PRIORITY.POPOVER,
  });

  const upsertSessionEntry = useCallback(
    (convId: string | null | undefined, promptText: string, createdAt: string) => {
      if (!convId) return;
      setSessions((prev) => {
        const existing = prev.find((s) => s.conversationId === convId);
        const updated: ChatSession = existing
          ? {
              ...existing,
              turnCount: existing.turnCount + 1,
              lastAt: createdAt || new Date().toISOString(),
            }
          : {
              conversationId: convId,
              title: promptText.slice(0, 80),
              turnCount: 1,
              lastAt: createdAt || new Date().toISOString(),
            };
        return [updated, ...prev.filter((s) => s.conversationId !== convId)].slice(
          0,
          15,
        );
      });
    },
    [],
  );

  const retryLoad = useCallback(() => {
    setLoadError(null);
    setLoadAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let live = true;
    if (loadedTenantRef.current !== tenantId) {
      loadedTenantRef.current = tenantId;
      streamAbortRef.current?.abort();
      setView(null);
      setTurns([]);
      setSessions([]);
      setConversationId(null);
      setQuestion("");
      setPending(null);
      setStreamStatus(null);
      setStreamText("");
      setNotice(null);
      setRetryPrompt(null);
      setLeft(null);
      setConfirmClear(false);
      setThreadsOpen(false);
    }
    setLoadError(null);
    fetchQuery<BrandChatQueryType>(
      environment,
      BrandChatQuery,
      { tenantId, conversationId: null },
      { fetchPolicy: loadAttempt > 0 ? "network-only" : "store-or-network" },
    )
      .toPromise()
      .then((data) => {
        if (!live) return;
        const v = data?.brandChat;
        if (!v || !v.ok) {
          setLoadError(v?.reason || "Ask Spark isn't available.");
          return;
        }
        setView(v);
        setTurns([...v.turns]);
        setSessions([...(v.sessions ?? [])]);
        setConversationId(v.conversationId ?? null);
        setLeft(v.questionsLeftThisHour);
        if (v.reason) setNotice(v.reason);
      })
      .catch(() => live && setLoadError("Couldn't load Ask Spark. Try again."));
    return () => {
      live = false;
    };
  }, [tenantId, loadAttempt]);

  const loadConversation = useCallback(
    (targetConversationId: string) => {
      if (pending || targetConversationId === conversationId) {
        setThreadsOpen(false);
        return;
      }
      streamAbortRef.current?.abort();
      setThreadsOpen(false);
      setSwitchingThread(true);
      setNotice(null);
      setRetryPrompt(null);
      setConfirmClear(false);
      fetchQuery<BrandChatQueryType>(
        environment,
        BrandChatQuery,
        { tenantId, conversationId: targetConversationId },
        { fetchPolicy: "network-only" },
      )
        .toPromise()
        .then((data) => {
          const v = data?.brandChat;
          if (!v || !v.ok) {
            setNotice(v?.reason || "Couldn't open that conversation.");
            return;
          }
          setView(v);
          setTurns([...v.turns]);
          setSessions([...(v.sessions ?? [])]);
          setConversationId(v.conversationId ?? targetConversationId);
          setLeft(v.questionsLeftThisHour);
        })
        .catch(() => setNotice("Couldn't open that conversation. Try again."))
        .finally(() => setSwitchingThread(false));
    },
    [pending, conversationId, tenantId],
  );

  useEffect(() => {
    listEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns.length, pending, streamText.length]);

  const ask = useCallback(
    (raw?: string) => {
      const q = (raw ?? question).trim();
      if (!q || pending) return;
      setPending(q);
      setStreamStatus(null);
      setStreamText("");
      setQuestion("");
      setNotice(null);
      setRetryPrompt(null);

      streamAbortRef.current?.abort();
      const controller = new AbortController();
      streamAbortRef.current = controller;
      const activeChannel = useChannelLensStore.getState().lens;
      const activePath = appendChannelToPath(
        location.pathname || "/",
        activeChannel,
      );
      const outgoingQuestion = applyChannelPromptContext(q, activeChannel);
      const tArgs = territoryFilterArgs(territoryScope);
      const activeWindow = resolveAskSparkDateWindow(
        useReportingPeriodStore.getState().period,
      );

      const runGraphQlFallback = () => {
        setStreamStatus(null);
        setStreamText("");
        const askVariables = {
          tenantId,
          question: outgoingQuestion,
          conversationId,
          currentPath: activePath,
          ...tArgs,
          reportingPeriod: activeWindow.reportingPeriod,
          startDate: activeWindow.startDate,
          endDate: activeWindow.endDate,
        } as BrandChatMutationsAskMutation["variables"];
        commitMutation<BrandChatMutationsAskMutation>(environment, {
          mutation: AskBrandChatMutation,
          variables: askVariables,
          onCompleted: (res) => {
            const reply = res.askBrandChat;
            setPending(null);
            setLeft(reply.questionsLeftThisHour);
            if (reply.turn) {
              setTurns((prev) => [...prev, reply.turn!]);
              setConversationId(reply.conversationId ?? null);
              upsertSessionEntry(
                reply.conversationId ?? reply.turn.conversationId,
                reply.turn.question,
                reply.turn.createdAt,
              );
            } else if (reply.reason) {
              setNotice(reply.reason);
              setQuestion(q);
            }
          },
          onError: () => {
            setPending(null);
            setQuestion(q);
            setNotice("Couldn't reach Ask Spark. Try again.");
          },
        });
      };

      void streamBrandChat(
        {
          tenantId,
          question: outgoingQuestion,
          conversationId,
          currentPath: activePath,
          ...tArgs,
          reportingPeriod: activeWindow.reportingPeriod,
          startDate: activeWindow.startDate,
          endDate: activeWindow.endDate,
          signal: controller.signal,
        },
        {
          onConversationId: (cid) => {
            if (!controller.signal.aborted && cid) {
              setConversationId(cid);
            }
          },
          onStatus: (label) => {
            if (!controller.signal.aborted) setStreamStatus(label);
          },
          onDelta: (delta) => {
            if (!controller.signal.aborted) {
              setStreamText((prev) => prev + delta);
            }
          },
        },
      ).then((result) => {
        if (controller.signal.aborted || result.kind === "aborted") return;
        if (result.kind === "http_error") {
          if (result.fallbackEligible) {
            runGraphQlFallback();
            return;
          }
          setPending(null);
          setStreamStatus(null);
          setStreamText("");
          setQuestion(q);
          if (result.status === 429) {
            setNotice(
              result.retryAfterSec
                ? `Rate limit reached — wait ${result.retryAfterSec}s before trying again.`
                : result.message || "Too many requests — slow down and try again shortly.",
            );
          } else if (result.status === 403) {
            setNotice(result.message || "Ask Spark isn't available for this account.");
          } else {
            setNotice(result.message || "Couldn't complete that request. Try again.");
          }
          return;
        }
        if (result.kind === "stream_interrupted") {
          if (result.conversationId) {
            setConversationId(result.conversationId);
          }
          if (result.partialText.trim()) {
            const partialTurn: PanelTurn = {
              id: `interrupted-${Date.now()}`,
              conversationId: result.conversationId ?? conversationId ?? "",
              question: q,
              answer: `${result.partialText.trim()}\n\n*(Connection interrupted)*`,
              status: "answered",
              createdAt: new Date().toISOString(),
              sources: [],
              links: [],
              stopped: true,
            };
            setTurns((prev) => [...prev, partialTurn]);
          }
          setPending(null);
          setStreamStatus(null);
          setStreamText("");
          setRetryPrompt(q);
          setNotice("Connection interrupted");
          return;
        }
        const { reply } = result;
        setPending(null);
        setStreamStatus(null);
        setStreamText("");
        setLeft(reply.questionsLeftThisHour);
        if (typeof reply.questionsPerHour === "number" && reply.questionsPerHour > 0) {
          setView((prev) =>
            prev ? { ...prev, questionsPerHour: reply.questionsPerHour! } : prev,
          );
        }
        if (reply.turn) {
          setTurns((prev) => [...prev, reply.turn!]);
          setConversationId(reply.conversationId ?? null);
          upsertSessionEntry(
            reply.conversationId ?? reply.turn.conversationId,
            reply.turn.question,
            reply.turn.createdAt,
          );
        } else if (reply.reason) {
          setNotice(reply.reason);
          setQuestion(q);
        }
      });
    },
    [
      question,
      pending,
      tenantId,
      conversationId,
      location.pathname,
      territoryScope,
      upsertSessionEntry,
    ],
  );

  const stopStreaming = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    if (pending && streamText.trim()) {
      const partialTurn: PanelTurn = {
        id: `stopped-${Date.now()}`,
        conversationId: conversationId ?? "",
        question: pending,
        answer: `${streamText.trim()}\n\n*(Response stopped)*`,
        status: "answered",
        createdAt: new Date().toISOString(),
        sources: [],
        links: [],
        stopped: true,
      };
      setTurns((prev) => [...prev, partialTurn]);
    }
    setPending(null);
    setStreamStatus(null);
    setStreamText("");
  }, [pending, streamText, conversationId]);

  const flagUnhelpful = useCallback(
    (turnId: string) => {
      setFlaggedIds((prev) => ({ ...prev, [turnId]: true }));
      commitMutation<BrandChatMutationsReportUnhelpfulMutation>(environment, {
        mutation: ReportBrandChatUnhelpfulMutation,
        variables: { turnId, currentPath: location.pathname || "/" },
      });
    },
    [location.pathname],
  );

  useEffect(() => {
    const seeded = (initialQuestion ?? "").trim();
    if (!seeded || !view || pending || left === 0) return;
    const seedToken = `${initialQuestionKey ?? 0}:${seeded}`;
    if (consumedInitialRef.current === seedToken) return;
    consumedInitialRef.current = seedToken;
    ask(seeded);
  }, [initialQuestion, initialQuestionKey, view, pending, left, ask]);

  const newChat = () => {
    setTurns([]);
    setConversationId(null);
    setNotice(null);
    setRetryPrompt(null);
    setConfirmClear(false);
    setThreadsOpen(false);
  };

  const deleteThread = useCallback(
    (targetConversationId: string) => {
      if (pending || deletingThreadId) return;
      const prevSessions = sessions;
      const wasActive = targetConversationId === conversationId;
      setDeletingThreadId(targetConversationId);
      setSessions((prev) =>
        prev.filter((s) => s.conversationId !== targetConversationId),
      );
      if (wasActive) {
        setTurns([]);
        setConversationId(null);
        setNotice(null);
        setRetryPrompt(null);
      }
      commitMutation<BrandChatMutationsClearMutation>(environment, {
        mutation: ClearBrandChatMutation,
        variables: { tenantId, conversationId: targetConversationId },
        onCompleted: (res) => {
          setDeletingThreadId(null);
          if (!res.clearBrandChat.ok) {
            setSessions(prevSessions);
            setNotice(res.clearBrandChat.reason || "Couldn't delete that thread.");
          }
        },
        onError: () => {
          setDeletingThreadId(null);
          setSessions(prevSessions);
          setNotice("Couldn't delete that thread. Try again.");
        },
      });
    },
    [pending, deletingThreadId, sessions, conversationId, tenantId],
  );

  const clearAll = () => {
    commitMutation<BrandChatMutationsClearMutation>(environment, {
      mutation: ClearBrandChatMutation,
      variables: { tenantId, conversationId: null },
      onCompleted: (res) => {
        setConfirmClear(false);
        if (res.clearBrandChat.ok) {
          newChat();
          setSessions([]);
          setNotice("Your chat history for this brand was cleared.");
        } else {
          setNotice(res.clearBrandChat.reason || "History could not be cleared.");
        }
      },
      onError: () => {
        setConfirmClear(false);
        setNotice("History could not be cleared. Try again.");
      },
    });
  };

  const brand = view?.brandName || "your brand";
  const pageLabel = routeContextLabel(location.pathname);
  const dataSuggestions = useMemo(
    () =>
      buildClientStarterPrompts(
        location.pathname,
        routePrompts,
        view?.suggestions ?? [],
      ),
    [location.pathname, routePrompts, view?.suggestions],
  );

  const canAsk = Boolean(question.trim()) && !pending && left !== 0 && Boolean(view);

  const hasTerritoryScope =
    territoryScope.states.length > 0 || territoryScope.chains.length > 0;
  const threadTranscript = useMemo(
    () =>
      turns.length > 0
        ? formatThreadTranscript(turns, view?.brandName)
        : "",
    [turns, view?.brandName],
  );

  const headerActions = (
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <AskSparkDateWindowPill />
          <AskSparkChannelPill />
          {hasTerritoryScope ? (
            <AskSparkTerritoryPill
              states={territoryScope.states}
              chains={territoryScope.chains}
              summaryLabel={territoryScope.summaryLabel}
            />
          ) : null}
        </div>
        {turns.length > 0 || sessions.length > 0 ? (
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          {sessions.length > 0 ? (
            <div ref={threadsMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setThreadsOpen((open) => !open)}
                disabled={Boolean(pending) || switchingThread}
                aria-haspopup="menu"
                aria-expanded={threadsOpen}
                aria-busy={switchingThread || undefined}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition hover:opacity-80 disabled:opacity-45 cursor-pointer"
                style={{
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <History
                  size={11}
                  strokeWidth={1.9}
                  className={switchingThread ? "opacity-60" : undefined}
                />
                {switchingThread ? (
                  <span
                    className="inline-flex items-center"
                    aria-label="Switching conversation"
                  >
                    <span className="skeleton-block inline-block h-2.5 w-14 rounded" />
                  </span>
                ) : (
                  <span>Threads ({sessions.length})</span>
                )}
                <ChevronDown size={11} strokeWidth={1.9} />
              </button>
              {threadsOpen ? (
                <div
                  role="menu"
                  aria-label="Past conversations"
                  className="spark-popover absolute left-0 mt-1.5 w-64 max-h-64 overflow-y-auto spark-scroll-thin rounded-xl p-1.5 z-30 space-y-0.5"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                    boxShadow: "var(--spark-elev-2)",
                  }}
                >
                  {sessions.map((s) => {
                    const active = s.conversationId === conversationId;
                    const ts = formatSessionTimestamp(s.lastAt);
                    const isDeleting = deletingThreadId === s.conversationId;
                    return (
                      <div
                        key={s.conversationId}
                        className="w-full flex items-start gap-1 rounded-md transition"
                        style={{
                          background: active
                            ? "var(--spark-surface-2)"
                            : "transparent",
                        }}
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => loadConversation(s.conversationId)}
                          className="flex-1 min-w-0 flex items-start justify-between gap-2 rounded-md px-2.5 py-2 text-left transition hover:opacity-90 cursor-pointer"
                          style={{
                            background: "transparent",
                            border: "none",
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <p
                              className="text-[11.5px] font-medium truncate m-0"
                              style={TEXT}
                            >
                              {s.title || "Untitled chat"}
                            </p>
                            <p className="text-[10.5px] m-0 mt-0.5 tab-num" style={META}>
                              {s.turnCount} {s.turnCount === 1 ? "turn" : "turns"}
                              {ts ? ` · ${ts}` : ""}
                            </p>
                          </div>
                          {active ? (
                            <Check
                              size={12}
                              strokeWidth={2.2}
                              className="shrink-0 mt-0.5"
                              style={{ color: "var(--spark-text)" }}
                            />
                          ) : null}
                        </button>
                        <button
                          type="button"
                          data-testid={`brand-chat-delete-thread-${s.conversationId}`}
                          disabled={Boolean(pending) || isDeleting}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteThread(s.conversationId);
                          }}
                          className="shrink-0 mt-1 mr-1 inline-flex h-7 w-7 items-center justify-center rounded-md transition hover:bg-[rgba(var(--spark-ink-rgb),0.08)] disabled:opacity-40 cursor-pointer"
                          style={{
                            background: "transparent",
                            color: "var(--spark-text-meta)",
                            border: "none",
                          }}
                          aria-label={`Delete thread ${s.title || "Untitled chat"}`}
                          title="Delete thread"
                        >
                          <Trash2 size={12} strokeWidth={1.85} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}
          {turns.length > 0 ? (
            <span className="text-[11px] truncate" style={META}>
              {turns.length} {turns.length === 1 ? "message" : "messages"}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {turns.length > 0 ? (
            <>
              <CopyThreadButton
                transcript={threadTranscript}
                disabled={Boolean(pending)}
              />
              <button
                type="button"
                onClick={newChat}
                disabled={Boolean(pending)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition hover:opacity-80 disabled:opacity-45 cursor-pointer"
                style={{
                  background: "transparent",
                  color: "var(--spark-text-meta)",
                  border: "1px solid var(--spark-border)",
                }}
                title="Start a fresh conversation"
              >
                <RotateCcw size={11} strokeWidth={1.9} />
                <span>New chat</span>
              </button>
            </>
          ) : null}
          {confirmClear ? (
            <span className="inline-flex items-center gap-1.5 text-[11px]" style={META}>
              <button
                type="button"
                onClick={clearAll}
                className="rounded-md px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                style={{
                  background: "rgba(210,72,27,0.12)",
                  color: "var(--spark-flag-ink, #a8340f)",
                  border: "none",
                }}
              >
                Clear all
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-[11px] underline cursor-pointer"
                style={{ ...META, background: "transparent", border: "none", padding: 0 }}
              >
                Keep
              </button>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={Boolean(pending)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md transition hover:opacity-80 disabled:opacity-45 cursor-pointer"
              style={{
                background: "transparent",
                color: "var(--spark-text-meta)",
                border: "none",
              }}
              title="Clear chat history"
              aria-label="Clear chat history"
            >
              <Trash2 size={12} strokeWidth={1.85} />
            </button>
          )}
        </div>
      </div>
        ) : null}
      </div>
    );

  return (
    <AskSparkPopoverFrame
      open={open}
      title="Ask Spark"
      contextLabel={pageLabel}
      subtitle={`Grounded in ${brand}'s approved data`}
      headerExtra={headerActions}
      onClose={onClose}
    >
      {/* Scrollable thread */}
      <div
        className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-4"
        aria-live="polite"
      >
        {loadError ? (
          <div
            role="alert"
            className="rounded-lg p-3.5 space-y-2.5"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <p className="text-xs leading-relaxed" style={TEXT}>
              {loadError}
            </p>
            <button
              type="button"
              data-testid="brand-chat-retry-btn"
              onClick={retryLoad}
              className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 active:scale-[0.98] cursor-pointer"
              style={askBtn}
            >
              <RotateCcw size={12} strokeWidth={2} aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : !view ? (
          <div className="space-y-2.5 pt-2">
            <SparkThinkingDots label="Loading your program context…" />
          </div>
        ) : (
          <>
            {turns.length === 0 && !pending ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed" style={META}>
                  Ask about {brand}&apos;s stores, conversion, POS lift, shopper voice, or plan your next demo wave. Read-only.
                </p>
                <div className="space-y-1.5">
                  <p
                    className="text-xs font-medium"
                    style={META}
                  >
                    Try asking on {pageLabel}
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {dataSuggestions.map((s) => {
                      const isBuyerTalkingPoints = s === BUYER_TALKING_POINTS_PROMPT;
                      return (
                        <button
                          key={s}
                          type="button"
                          data-testid={
                            isBuyerTalkingPoints
                              ? "brand-chat-buyer-talking-points-chip"
                              : undefined
                          }
                          onClick={() => ask(s)}
                          className="group flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium text-left transition hover:opacity-90 active:scale-[0.99] cursor-pointer"
                          style={
                            isBuyerTalkingPoints
                              ? {
                                  ...chip,
                                  borderColor:
                                    "var(--spark-ok-border, var(--spark-border))",
                                }
                              : chip
                          }
                        >
                          <span style={TEXT}>{s}</span>
                          <ArrowUpRight
                            size={13}
                            strokeWidth={1.85}
                            className="shrink-0 opacity-50 group-hover:opacity-100 transition"
                            style={TEXT}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : null}

            {turns.length > 0 || pending ? (
              <ul className="space-y-4">
                {turns.map((t, idx) => {
                  const isLatest = idx === turns.length - 1;
                  const followups =
                    isLatest && !pending && left !== 0 && t.status === "answered"
                      ? deriveAskSparkFollowups({
                          question: t.question,
                          answer: t.answer,
                          sourceTools: t.sources.map((s) => s.tool),
                          pathname: location.pathname,
                          priorQuestions: turns.slice(0, idx).map((p) => p.question),
                        })
                      : [];
                  return (
                    <Fragment key={t.id}>
                      <TurnView
                        turn={t}
                        flagged={Boolean(flaggedIds[String(t.id)])}
                        brandName={view?.brandName}
                        windowLabel={dateWin.label}
                        territoryLabel={
                          territoryScope.active ? territoryScope.summaryLabel : null
                        }
                        channelLabel={
                          channelLens !== "all" ? channelLensLabel(channelLens) : null
                        }
                        onFlagUnhelpful={flagUnhelpful}
                        onNavigate={onClose}
                      />
                      {followups.length > 0 ? (
                        <li
                          className="flex flex-wrap gap-1.5 pt-0.5"
                          aria-label="Follow-up prompts"
                        >
                          {followups.map((prompt) => (
                            <button
                              key={prompt}
                              type="button"
                              onClick={() => ask(prompt)}
                              className="group inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium text-left transition hover:opacity-85 active:scale-[0.98] cursor-pointer"
                              style={chip}
                            >
                              <CornerDownRight
                                size={11}
                                strokeWidth={2}
                                className="shrink-0 opacity-60 group-hover:opacity-100"
                                style={TEXT}
                              />
                              <span style={TEXT}>{prompt}</span>
                            </button>
                          ))}
                        </li>
                      ) : null}
                    </Fragment>
                  );
                })}
                {pending ? (
                  <li className="space-y-2.5">
                    <div className="flex justify-end">
                      <p
                        className="max-w-[86%] rounded-lg rounded-br-sm px-3.5 py-2 text-[13.5px]"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text)",
                        }}
                      >
                        {pending}
                      </p>
                    </div>
                    {streamText ? (
                      <div
                        className="rounded-lg rounded-tl-sm px-3.5 py-3 text-[13.5px] space-y-2"
                        style={{
                          background: "rgba(var(--spark-ink-rgb),0.03)",
                          border: "1px solid var(--spark-hairline, var(--spark-border))",
                        }}
                      >
                        <AiMarkdown links={false}>{streamText}</AiMarkdown>
                        <SparkThinkingDots
                          label={streamStatus || "Verifying against your data…"}
                        />
                      </div>
                    ) : streamStatus ? (
                      <SparkThinkingDots label={streamStatus} />
                    ) : (
                      <AskSparkPendingStatus isClient />
                    )}
                  </li>
                ) : null}
              </ul>
            ) : null}
          </>
        )}
        <div ref={listEnd} />
      </div>

      {/* Empty-quota banner */}
      {left === 0 && view ? (
        <div
          role="status"
          className="mx-3.5 mb-2 flex items-start gap-2 rounded-lg px-3 py-2 text-[11.5px] leading-snug"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text-secondary)",
          }}
        >
          <Clock
            size={13}
            strokeWidth={1.9}
            className="shrink-0 mt-0.5"
            style={META}
          />
          <span>
            You&apos;ve used all {view.questionsPerHour} questions for this hour. Quota resets automatically on a rolling 60-minute window.
          </span>
        </div>
      ) : null}

      {/* Notice banner */}
      {notice ? (
        <div
          className="px-4 pb-1.5 flex items-center justify-between gap-2 text-[11.5px]"
          style={META}
          role="status"
        >
          <span>
            {retryPrompt ? `${notice} — ` : notice}
            {retryPrompt ? (
              <button
                type="button"
                onClick={() => {
                  const q = retryPrompt;
                  setRetryPrompt(null);
                  setNotice(null);
                  ask(q);
                }}
                className="font-semibold underline underline-offset-2 cursor-pointer"
                style={{ color: "var(--spark-text)", background: "transparent", border: "none", padding: 0 }}
              >
                Retry
              </button>
            ) : null}
          </span>
        </div>
      ) : null}

      {/* Sticky composer */}
      <form
        className="shrink-0 px-3.5 pt-2.5 pb-3"
        style={{
          borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
          background: "var(--spark-surface)",
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (canAsk) ask();
        }}
      >
        <div
          className="flex items-end gap-1.5 rounded-lg pl-3 pr-1.5 py-1.5 border border-[var(--spark-border)] focus-within:border-[var(--spark-text)] transition"
          style={{
            background: "var(--spark-surface-2)",
          }}
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (canAsk) ask();
              }
            }}
            disabled={Boolean(pending) || !view || left === 0}
            maxLength={500}
            placeholder={
              left === 0
                ? "Hourly limit reached — resets on a rolling window"
                : "Ask about stores, conversion, POS, or next wave… (Shift+Enter for new line)"
            }
            aria-label="Ask Spark"
            className="spark-no-inner-focus-ring flex-1 min-w-0 max-h-36 resize-none bg-transparent py-1 text-[13.5px] leading-snug outline-none disabled:opacity-60"
            style={{ color: "var(--spark-text)" }}
          />
          {pending ? (
            <button
              type="button"
              data-testid="ask-spark-stop-btn"
              onClick={stopStreaming}
              className="h-8 px-2.5 shrink-0 rounded-md inline-flex items-center gap-1.5 text-[11.5px] font-semibold transition hover:opacity-90 active:scale-95 cursor-pointer"
              style={{
                background: "var(--spark-surface)",
                color: "var(--spark-text)",
                border: "1px solid var(--spark-border-strong, var(--spark-border))",
              }}
              aria-label="Stop generating response"
              title="Stop generating"
            >
              <Square size={10} fill="currentColor" strokeWidth={0} aria-hidden="true" />
              <span>Stop</span>
            </button>
          ) : (
            <PaperPlaneSendButton
              type="submit"
              iconOnly
              busy={false}
              disabled={!canAsk}
              className="h-8 w-8 shrink-0 rounded-md transition hover:opacity-90 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              style={askBtn}
              aria-label="Send question"
              title="Send (Enter)"
            />
          )}
        </div>

        <div className="mt-1.5 px-0.5 flex items-center justify-between text-[10.5px]" style={META}>
          <span>Read-only · Approved program data</span>
          {left != null && view?.questionsPerHour ? (
            <span className="tab-num">
              {left}/{view.questionsPerHour} left this hr
            </span>
          ) : (
            <span className="hidden md:inline">⌘J to toggle · Esc to close</span>
          )}
        </div>
      </form>
    </AskSparkPopoverFrame>
  );
}
