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
  CornerDownRight,
  History,
  Mail,
  MessageSquare,
  Plus,
  Presentation,
  RotateCcw,
  Square,
  Store,
} from "lucide-react";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import { PaperPlaneSendButton } from "@/motion/FeedbackActionButton";
import { commitMutation, fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";
import { TenantAiAnswerQuery } from "@/api/queries/TenantAiAnswerQuery";
import type { TenantAiAnswerQuery as TenantAiAnswerQueryType } from "@api/queries/__generated__/TenantAiAnswerQuery.graphql";
import { BrandChatQuery } from "@/api/queries/BrandChatQuery";
import type { BrandChatQuery as BrandChatQueryType } from "@api/queries/__generated__/BrandChatQuery.graphql";
import { ClearBrandChatMutation } from "@/api/mutations/BrandChatMutations";
import type { BrandChatMutationsClearMutation } from "@api/mutations/__generated__/BrandChatMutationsClearMutation.graphql";
import useSparkRole from "@/hooks/useSparkRole";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import AiMarkdown from "./LazyAiMarkdown";
import { autolinkEntitiesInMarkdown } from "./aiMarkdownEntityLinks";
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
import {
  channelLensLabel,
  useChannelLensStore,
} from "@/store/channelLensStore";
import { useReportingPeriodStore } from "@/store/reportingPeriodStore";
import {
  repairMojibakeText,
  streamBrandChat,
  type StreamBrandChatLink,
  type StreamBrandChatSource,
} from "./brandChatStream";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import {
  ASK_AI_FOLLOWUPS,
  EVENT_ASK_AI_FOLLOWUPS,
  RECAP_ASK_AI_FOLLOWUPS,
  thoughtLabel,
  thoughtSeconds,
  type AskAiScope,
  type JumpOrigin,
} from "@/motion/opsMotion";
import { askAiModalTitle } from "./askAiSubjectName";
import { deriveAskSparkFollowups } from "./askSparkFollowups";
import {
  deriveAskSparkActionChips,
  type AskSparkActionChip,
} from "./askSparkActionChips";
import { routeContextLabel } from "./routeAskSparkPrompts";
import {
  adminAskThreadKey,
  appendAdminAskTurn,
  clearAdminAskThread,
  loadAdminAskThread,
  type AdminAskTurn,
} from "./adminAskThreadStorage";

type DataTurn = AdminAskTurn;
type ChatSession = NonNullable<
  BrandChatQueryType["response"]["brandChat"]
>["sessions"][number];
type TurnEvidenceMeta = {
  sources: readonly StreamBrandChatSource[];
  links: readonly StreamBrandChatLink[];
};

const ADMIN_OPS_STARTER_PROMPTS = [
  "Which brands have unstaffed shifts coming up this weekend?",
  "Show SLA breaches over 72h across all brands right now",
  "Which markets have less than 2 weeks of sample stock?",
  "Any overdue demo kits or expiring BA credentials?",
] as const;

const META = { color: "var(--spark-text-meta)" } as const;
const TEXT = { color: "var(--spark-text)" } as const;

const limeBtn: React.CSSProperties = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
};

const chipStyle: React.CSSProperties = {
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text-secondary)",
  background: "var(--spark-surface-2)",
};

type ScopeCopy = {
  kicker: string;
  contextBadge: string;
  title: string;
  blurb: string;
  placeholder: string;
  followups: readonly string[];
};

function scopeCopy(
  scope: AskAiScope,
  tenantName?: string,
  subjectLabel?: string,
  opsAllBrands?: boolean,
): ScopeCopy {
  switch (scope) {
    case "tenant":
      if (opsAllBrands) {
        return {
          kicker: "Ask Spark · Ops",
          contextBadge: "Ops · All Brands",
          title: "Ignite Operations · All Brands",
          blurb:
            "Cross-brand ops mode — ask about unstaffed shifts, SLA breaches >72h, low stock runway, overdue demo kits, or expiring credentials across every active brand.",
          placeholder: "Ask across all brands (staffing, SLAs, stock, kits)…",
          followups: ADMIN_OPS_STARTER_PROMPTS,
        };
      }
      return {
        kicker: "Ask Spark",
        contextBadge: "",
        title: askAiModalTitle(tenantName).replace(/\.$/, ""),
        blurb:
          "Live streaming answers with saved history — grounded in this brand's program data plus Ignite cross-brand Ops tools.",
        placeholder: "Ask about this brand or cross-brand ops…",
        followups: ASK_AI_FOLLOWUPS,
      };
    case "recap":
      return {
        kicker: "Ask Spark · Recap",
        contextBadge: "Recap",
        title: subjectLabel ? `Ask about ${subjectLabel}` : "Ask about this recap",
        blurb:
          "Answers use only this recap's filed fields, notes, stored KPIs, and photo metadata.",
        placeholder: "Ask about this recap…",
        followups: RECAP_ASK_AI_FOLLOWUPS,
      };
    case "event":
      return {
        kicker: "Ask Spark · Event",
        contextBadge: "Event",
        title: subjectLabel ? `Ask about ${subjectLabel}` : "Ask about this event",
        blurb:
          "Answers use only this event's filed recaps, notes, stored KPIs, and photo metadata.",
        placeholder: "Ask about this event…",
        followups: EVENT_ASK_AI_FOLLOWUPS,
      };
    default: {
      const _never: never = scope;
      return _never;
    }
  }
}

function formatEntityChipLabel(label: string, url: string): string {
  const clean = label.trim();
  if (url.startsWith("/store/") || url.startsWith("/stores/")) {
    return /^store:/i.test(clean) ? clean : `Store: ${clean}`;
  }
  if (url.startsWith("/recap/") || url.startsWith("/recaps/")) {
    return /^recap:/i.test(clean) ? clean : `Recap: ${clean}`;
  }
  if (url.startsWith("/reports/sku-scorecard")) {
    return /^sku:/i.test(clean) ? clean : `SKU: ${clean}`;
  }
  return clean;
}

function formatSessionTimestamp(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const diffMin = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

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
  onNavigate?: () => void;
}) {
  if (chips.length === 0) return null;
  const chipClass =
    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium no-underline transition bg-spark-surface border border-spark-border text-spark-text hover:bg-spark-surface-2 hover:border-[rgba(var(--spark-ink-rgb),0.3)] active:scale-[0.98]";
  return (
    <div
      data-testid="ask-spark-action-chips"
      aria-label="Quick actions"
      className="flex flex-wrap items-center gap-1.5"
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
            onClick={() => onNavigate?.()}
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

export const AskAiModal: React.FC<{
  open?: boolean;
  tenantId: string;
  tenantName?: string;
  scope: AskAiScope;
  recapId?: string | null;
  eventId?: string | null;
  subjectLabel?: string;
  origin?: JumpOrigin | null;
  initialQuestion?: string;
  initialQuestionKey?: number;
  routePrompts?: readonly string[];
  onClose: () => void;
}> = ({
  open = true,
  tenantId,
  tenantName,
  scope,
  recapId,
  eventId,
  subjectLabel,
  initialQuestion,
  initialQuestionKey,
  routePrompts,
  onClose,
}) => {
  const location = useLocation();
  const territoryScope = useActiveTerritoryScope();
  const reportingPeriod = useReportingPeriodStore((s) => s.period);
  const channelLens = useChannelLensStore((s) => s.lens);
  const dateWin = resolveAskSparkDateWindow(reportingPeriod);
  const { isAdmin } = useSparkRole();
  const isOpsAllBrands = scope === "tenant" && !tenantId;
  const effectiveStorageTenant = tenantId || "ops-all-brands";
  const threadKey = useMemo(
    () =>
      adminAskThreadKey({
        tenantId: effectiveStorageTenant,
        scope,
        recapId,
        eventId,
      }),
    [effectiveStorageTenant, scope, recapId, eventId],
  );
  const [question, setQuestion] = useState("");
  const [pendingData, setPendingData] = useState<string | null>(null);
  const [streamStatus, setStreamStatus] = useState<string | null>(null);
  const [streamText, setStreamText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [retryPrompt, setRetryPrompt] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [turnMetaById, setTurnMetaById] = useState<
    Record<string, TurnEvidenceMeta>
  >({});
  const [dataTurns, setDataTurns] = useState<DataTurn[]>(() =>
    loadAdminAskThread(threadKey),
  );
  const startedAt = useRef(0);
  const listEnd = useRef<HTMLDivElement | null>(null);
  const threadsMenuRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const consumedInitialRef = useRef<string | null>(null);
  const activeThreadKeyRef = useRef<string | null>(threadKey);
  const mountedRef = useRef(true);
  const didInitialScrollRef = useRef(false);
  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [question]);

  useDismissableLayer(threadsOpen, () => setThreadsOpen(false), threadsMenuRef, {
    priority: LAYER_PRIORITY.POPOVER,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      streamAbortRef.current?.abort();
    };
  }, []);

  // Re-hydrate from sessionStorage whenever the active brand or detail scope changes.
  useEffect(() => {
    if (activeThreadKeyRef.current === threadKey) return;
    activeThreadKeyRef.current = threadKey;
    didInitialScrollRef.current = false;
    consumedInitialRef.current = null;
    streamAbortRef.current?.abort();
    setPendingData(null);
    setStreamStatus(null);
    setStreamText("");
    setNotice(null);
    setRetryPrompt(null);
    setQuestion("");
    setConversationId(null);
    setSessions([]);
    setThreadsOpen(false);
    setConfirmClear(false);
    setTurnMetaById({});
    setDataTurns(loadAdminAskThread(threadKey));
  }, [threadKey]);

  // Hydrate saved DB conversation threads for tenant-scoped Admin Ask Spark.
  useEffect(() => {
    if (scope !== "tenant" || !tenantId) return;
    let live = true;
    fetchQuery<BrandChatQueryType>(
      environment,
      BrandChatQuery,
      { tenantId, conversationId: null },
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .then((data) => {
        if (!live) return;
        const v = data?.brandChat;
        if (!v || !v.ok) return;
        setSessions([...(v.sessions ?? [])]);
        setConversationId(v.conversationId ?? null);
        if (v.turns.length > 0) {
          const mapped: DataTurn[] = v.turns.map((t) => ({
            id: String(t.id),
            question: t.question,
            ok: t.status === "answered",
            answer: t.answer,
            reason: t.status === "answered" ? null : t.answer,
            thoughtFor: null,
          }));
          const meta: Record<string, TurnEvidenceMeta> = {};
          for (const t of v.turns) {
            meta[String(t.id)] = {
              sources: t.sources,
              links: t.links,
            };
          }
          setTurnMetaById((prev) => ({ ...prev, ...meta }));
          setDataTurns((prev) => (prev.length > 0 ? prev : mapped));
        }
      })
      .catch(() => {
        /* graceful fallback to sessionStorage history */
      });
    return () => {
      live = false;
    };
  }, [scope, tenantId]);

  const loadSavedThread = useCallback(
    (targetId: string) => {
      if (!tenantId || pendingData) return;
      setThreadsOpen(false);
      setConfirmClear(false);
      setNotice(null);
      setRetryPrompt(null);
      fetchQuery<BrandChatQueryType>(
        environment,
        BrandChatQuery,
        { tenantId, conversationId: targetId },
        { fetchPolicy: "network-only" },
      )
        .toPromise()
        .then((data) => {
          if (!mountedRef.current) return;
          const v = data?.brandChat;
          if (!v || !v.ok) return;
          setConversationId(v.conversationId ?? targetId);
          setSessions([...(v.sessions ?? [])]);
          const mapped: DataTurn[] = v.turns.map((t) => ({
            id: String(t.id),
            question: t.question,
            ok: t.status === "answered",
            answer: t.answer,
            reason: t.status === "answered" ? null : t.answer,
            thoughtFor: null,
          }));
          const meta: Record<string, TurnEvidenceMeta> = {};
          for (const t of v.turns) {
            meta[String(t.id)] = {
              sources: t.sources,
              links: t.links,
            };
          }
          setTurnMetaById((prev) => ({ ...prev, ...meta }));
          setDataTurns(mapped);
        })
        .catch(() => {});
    },
    [tenantId, pendingData],
  );

  const isBusy = Boolean(pendingData);
  const canAsk =
    question.trim().length > 0 &&
    !isBusy &&
    (Boolean(tenantId) || scope === "tenant");

  // Only auto-focus on desktop pointer devices so mobile viewports don't pop
  // the software keyboard over the thread when opening the panel.
  useEffect(() => {
    if (!open || isBusy) return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: fine)").matches
    ) {
      textareaRef.current?.focus();
    }
  }, [open, isBusy]);

  useEffect(() => {
    if (dataTurns.length === 0 && !pendingData && streamText.length === 0) return;
    const behavior = didInitialScrollRef.current ? "smooth" : "auto";
    didInitialScrollRef.current = true;
    listEnd.current?.scrollIntoView({ behavior, block: "end" });
  }, [dataTurns.length, pendingData, streamText.length]);

  const ask = useCallback(
    async (raw?: string) => {
      const q = (raw ?? question).trim();
      if (!q || pendingData || (!tenantId && scope !== "tenant")) return;
      const requestThreadKey = threadKey;
      setQuestion("");
      setPendingData(q);
      setStreamStatus(null);
      setStreamText("");
      setNotice(null);
      setRetryPrompt(null);
      startedAt.current = Date.now();
      let completedTurn: DataTurn | null = null;
      let completedMeta: TurnEvidenceMeta | null = null;
      let shouldRunGraphQlFallback = scope !== "tenant";

      // Tenant-scoped & All-Brands Admin Ask Spark use SSE streaming with Ops tools + DB threads.
      const activeChannel =
        scope === "tenant" ? useChannelLensStore.getState().lens : "all";
      const outgoingQuestion =
        scope === "tenant" ? applyChannelPromptContext(q, activeChannel) : q;
      const activePath =
        scope === "tenant"
          ? appendChannelToPath(location.pathname || "/", activeChannel)
          : location.pathname;

      if (scope === "tenant") {
        streamAbortRef.current?.abort();
        const controller = new AbortController();
        streamAbortRef.current = controller;
        const activeWindow = resolveAskSparkDateWindow(
          useReportingPeriodStore.getState().period,
        );
        const result = await streamBrandChat(
          {
            tenantId: tenantId || null,
            question: outgoingQuestion,
            conversationId,
            currentPath: activePath,
            ...territoryFilterArgs(territoryScope),
            reportingPeriod: activeWindow.reportingPeriod,
            startDate: activeWindow.startDate,
            endDate: activeWindow.endDate,
            signal: controller.signal,
          },
          {
            onConversationId: (cid) => {
              if (mountedRef.current && !controller.signal.aborted && cid) {
                setConversationId(cid);
              }
            },
            onStatus: (label) => {
              if (mountedRef.current && !controller.signal.aborted) {
                setStreamStatus(label);
              }
            },
            onDelta: (delta) => {
              if (mountedRef.current && !controller.signal.aborted) {
                setStreamText((prev) => prev + delta);
              }
            },
          },
        );
        if (controller.signal.aborted || result.kind === "aborted") {
          return;
        }
        const elapsed = thoughtSeconds(Date.now() - startedAt.current);
        if (result.kind === "http_error") {
          if (result.fallbackEligible) {
            shouldRunGraphQlFallback = true;
          } else {
            if (mountedRef.current && activeThreadKeyRef.current === requestThreadKey) {
              setPendingData(null);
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
            }
            return;
          }
        } else if (result.kind === "stream_interrupted") {
          if (mountedRef.current && result.conversationId) {
            setConversationId(result.conversationId);
          }
          if (result.partialText.trim()) {
            const partialTurn: DataTurn = {
              id: `interrupted-${Date.now()}`,
              question: q,
              ok: true,
              answer: `${result.partialText.trim()}\n\n*(Connection interrupted)*`,
              reason: null,
              thoughtFor: elapsed,
            };
            const nextTurns = appendAdminAskTurn(requestThreadKey, partialTurn);
            if (mountedRef.current && activeThreadKeyRef.current === requestThreadKey) {
              setDataTurns(nextTurns);
            }
          }
          if (mountedRef.current && activeThreadKeyRef.current === requestThreadKey) {
            setPendingData(null);
            setStreamStatus(null);
            setStreamText("");
            setRetryPrompt(q);
            setNotice("Connection interrupted");
          }
          return;
        } else {
          const streamed = result.reply;
          if (streamed.turn) {
            const t = streamed.turn;
            if (mountedRef.current) {
              setConversationId(streamed.conversationId ?? t.conversationId ?? null);
              const cid = streamed.conversationId ?? t.conversationId;
              if (cid) {
                setSessions((prev) => {
                  const existing = prev.find((s) => s.conversationId === cid);
                  const updated: ChatSession = existing
                    ? {
                        ...existing,
                        turnCount: existing.turnCount + 1,
                        lastAt: t.createdAt || new Date().toISOString(),
                      }
                    : {
                        conversationId: cid,
                        title: q.slice(0, 80),
                        turnCount: 1,
                        lastAt: t.createdAt || new Date().toISOString(),
                      };
                  return [updated, ...prev.filter((s) => s.conversationId !== cid)].slice(
                    0,
                    15,
                  );
                });
              }
            }
            completedTurn = {
              id: String(t.id),
              question: t.question || q,
              ok: t.status === "answered",
              answer: t.answer,
              reason: t.status === "answered" ? null : (streamed.reason || t.answer),
              thoughtFor: elapsed,
            };
            completedMeta = {
              sources: t.sources ?? [],
              links: t.links ?? [],
            };
          } else if (!streamed.ok) {
            completedTurn = {
              id: `ds-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              question: q,
              ok: false,
              answer: "",
              reason: streamed.reason || "Ask Spark couldn't complete that request.",
              thoughtFor: elapsed,
            };
          }
        }
      }

      const runGraphQlFallback = async () => {
        if (!tenantId) {
          const elapsed = thoughtSeconds(Date.now() - startedAt.current);
          completedTurn = {
            id: `do-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            question: q,
            ok: false,
            answer: "",
            reason:
              "Couldn't reach the streaming Ops assistant — try again or select a brand workspace.",
            thoughtFor: elapsed,
          };
          return;
        }
        try {
          const data = await fetchQuery<TenantAiAnswerQueryType>(
            environment,
            TenantAiAnswerQuery,
            {
              tenantId,
              question: outgoingQuestion,
              recapId: scope === "recap" ? recapId ?? null : null,
              eventId: scope === "event" ? eventId ?? null : null,
            },
            { fetchPolicy: "network-only" },
          ).toPromise();

          const elapsed = thoughtSeconds(Date.now() - startedAt.current);
          const res = data?.tenantAiAnswer;
          completedTurn = res
            ? {
                id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                question: q,
                ok: res.ok,
                answer: res.answer,
                reason: res.reason,
                chart: res.chart,
                thoughtFor: elapsed,
              }
            : {
                id: `dn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                question: q,
                ok: false,
                answer: "",
                reason: "No response from the answer service.",
                thoughtFor: elapsed,
              };
        } catch {
          const elapsed = thoughtSeconds(Date.now() - startedAt.current);
          completedTurn = {
            id: `de-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            question: q,
            ok: false,
            answer: "",
            reason: "Couldn't reach the answer service — try again.",
            thoughtFor: elapsed,
          };
        }
      };

      // Recap/event scopes or fallback-eligible streaming errors use TenantAiAnswerQuery.
      if (!completedTurn && shouldRunGraphQlFallback) {
        await runGraphQlFallback();
      }
      if (!completedTurn) {
        if (mountedRef.current && activeThreadKeyRef.current === requestThreadKey) {
          setPendingData(null);
          setStreamStatus(null);
          setStreamText("");
        }
        return;
      }

      // Always persist to the originating brand/scope thread even if the admin
      // closed the pop-up or switched brands while the query was in flight.
      const nextTurns = appendAdminAskTurn(requestThreadKey, completedTurn);
      if (mountedRef.current && activeThreadKeyRef.current === requestThreadKey) {
        if (completedMeta) {
          setTurnMetaById((prev) => ({
            ...prev,
            [completedTurn!.id]: completedMeta!,
          }));
        }
        setDataTurns(nextTurns);
        setPendingData(null);
        setStreamStatus(null);
        setStreamText("");
      }
    },
    [
      tenantId,
      threadKey,
      question,
      pendingData,
      scope,
      recapId,
      eventId,
      conversationId,
      location.pathname,
      territoryScope,
    ],
  );

  const stopStreaming = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    if (pendingData && streamText.trim()) {
      const elapsed = thoughtSeconds(Date.now() - startedAt.current);
      const stoppedTurn: DataTurn = {
        id: `stopped-${Date.now()}`,
        question: pendingData,
        ok: true,
        answer: `${streamText.trim()}\n\n*(Response stopped)*`,
        reason: null,
        thoughtFor: elapsed,
      };
      const nextTurns = appendAdminAskTurn(threadKey, stoppedTurn);
      setDataTurns(nextTurns);
    }
    setPendingData(null);
    setStreamStatus(null);
    setStreamText("");
  }, [pendingData, streamText, threadKey]);

  useEffect(() => {
    const seeded = (initialQuestion ?? "").trim();
    const seedToken = `${initialQuestionKey ?? 0}:${seeded}`;
    if (!seeded || (!tenantId && scope !== "tenant") || consumedInitialRef.current === seedToken) {
      return;
    }
    consumedInitialRef.current = seedToken;
    void ask(seeded);
  }, [initialQuestion, initialQuestionKey, tenantId, scope, ask]);

  const copy = scopeCopy(scope, tenantName, subjectLabel, isOpsAllBrands);
  const pageLabel = copy.contextBadge || routeContextLabel(location.pathname);
  const starterPrompts =
    scope === "tenant"
      ? isOpsAllBrands
        ? ADMIN_OPS_STARTER_PROMPTS
        : Array.from(
            new Set([...(routePrompts ?? []), ...ADMIN_OPS_STARTER_PROMPTS, ...copy.followups]),
          ).slice(0, 4)
      : copy.followups.slice(0, 4);

  const hasTerritoryScope =
    territoryScope.states.length > 0 || territoryScope.chains.length > 0;

  const headerExtra = (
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
        {dataTurns.length > 0 || sessions.length > 0 ? (
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div ref={threadsMenuRef} className="flex items-center gap-1.5 relative">
          {scope === "tenant" && sessions.length > 0 ? (
            <>
              <button
                type="button"
                onClick={() => setThreadsOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition hover:opacity-85 cursor-pointer"
                style={{
                  background: "var(--spark-surface-2)",
                  color: "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <History size={11} strokeWidth={1.9} />
                <span>Threads ({sessions.length})</span>
                <ChevronDown size={11} />
              </button>
              {threadsOpen ? (
                <div
                  className="absolute left-0 top-full mt-1 w-64 max-h-56 overflow-y-auto rounded-xl p-1.5 z-50 space-y-0.5"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                    boxShadow: "var(--spark-elev-2)",
                  }}
                >
                  {sessions.map((s) => {
                    const ts = formatSessionTimestamp(s.lastAt);
                    return (
                      <button
                        key={s.conversationId}
                        type="button"
                        onClick={() => loadSavedThread(s.conversationId)}
                        className="w-full text-left px-2.5 py-1.5 rounded-lg text-[11.5px] transition hover:bg-[var(--spark-surface-2)] cursor-pointer border-0 bg-transparent"
                        style={{
                          color:
                            s.conversationId === conversationId
                              ? "var(--spark-text)"
                              : "var(--spark-text-secondary)",
                          fontWeight: s.conversationId === conversationId ? 600 : 500,
                        }}
                      >
                        <div className="truncate">{s.title || "Conversation"}</div>
                        <div className="text-[10px] tab-num" style={META}>
                          {s.turnCount} {s.turnCount === 1 ? "turn" : "turns"}
                          {ts ? ` · ${ts}` : ""}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </>
          ) : (
            <span className="text-[11px]" style={META}>
              {dataTurns.length} {dataTurns.length === 1 ? "message" : "messages"}
            </span>
          )}
          {scope === "tenant" && (dataTurns.length > 0 || conversationId) ? (
            <button
              type="button"
              onClick={() => {
                setConversationId(null);
                clearAdminAskThread(threadKey);
                setDataTurns([]);
                setNotice(null);
                setRetryPrompt(null);
                setConfirmClear(false);
                setThreadsOpen(false);
              }}
              disabled={isBusy}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition hover:opacity-80 disabled:opacity-45 cursor-pointer"
              style={{
                background: "transparent",
                color: "var(--spark-text-meta)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <Plus size={11} strokeWidth={2} />
              <span>New chat</span>
            </button>
          ) : null}
        </div>
        {dataTurns.length > 0 ? (
          confirmClear ? (
            <span className="inline-flex items-center gap-1.5 text-[11px]" style={META}>
              <button
                type="button"
                data-testid="ask-ai-confirm-clear-btn"
                disabled={isBusy}
                onClick={() => {
                  setConfirmClear(false);
                  clearAdminAskThread(threadKey);
                  setDataTurns([]);
                  setNotice(null);
                  setRetryPrompt(null);
                  if (scope === "tenant" && tenantId && conversationId) {
                    const targetCid = conversationId;
                    commitMutation<BrandChatMutationsClearMutation>(environment, {
                      mutation: ClearBrandChatMutation,
                      variables: { tenantId, conversationId: targetCid },
                      onCompleted: () => {
                        setSessions((prev) =>
                          prev.filter((s) => s.conversationId !== targetCid),
                        );
                        setConversationId(null);
                      },
                    });
                  }
                }}
                className="rounded-md px-2 py-0.5 text-[11px] font-semibold cursor-pointer disabled:opacity-45"
                style={{
                  background: "rgba(210,72,27,0.12)",
                  color: "var(--spark-flag-ink, #a8340f)",
                  border: "none",
                }}
              >
                Clear thread
              </button>
              <button
                type="button"
                data-testid="ask-ai-cancel-clear-btn"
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
              data-testid="ask-ai-clear-btn"
              onClick={() => setConfirmClear(true)}
              disabled={isBusy}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition hover:opacity-80 disabled:opacity-45 cursor-pointer"
              style={{
                background: "transparent",
                color: "var(--spark-text-meta)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <RotateCcw size={11} strokeWidth={1.9} />
              <span>Clear</span>
            </button>
          )
        ) : null}
      </div>
        ) : null}
      </div>
    );

  return (
    <AskSparkPopoverFrame
      open={open}
      title="Ask Spark"
      contextLabel={pageLabel}
      roleBadge={isAdmin ? (isOpsAllBrands ? "Ops · All Brands" : "Admin · Ops") : null}
      subtitle={copy.title}
      headerExtra={headerExtra}
      onClose={onClose}
    >
      {/* Scrollable conversation thread */}
      <div
        className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-4"
        aria-live="polite"
      >
        {dataTurns.length === 0 && !pendingData ? (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed" style={META}>
              {copy.blurb}
            </p>
            <div className="space-y-1.5">
              <p
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={META}
              >
                Suggested for {pageLabel}
              </p>
              <div className="flex flex-col gap-1.5">
                {starterPrompts.map((chipLabel) => (
                  <button
                    key={chipLabel}
                    type="button"
                    onClick={() => void ask(chipLabel)}
                    className="group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-left transition hover:opacity-90 active:scale-[0.99] cursor-pointer"
                    style={chipStyle}
                  >
                    <span style={TEXT}>{chipLabel}</span>
                    <ArrowUpRight
                      size={13}
                      strokeWidth={1.85}
                      className="shrink-0 opacity-50 group-hover:opacity-100 transition"
                      style={TEXT}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <ul className="space-y-4">
            {dataTurns.map((dt, idx) => {
              const isLatest = idx === dataTurns.length - 1;
              const turnMeta = turnMetaById[dt.id];
              const waveAction = turnMeta?.sources.find(
                (s) => s.tool === "propose_demo_wave" && s.link.includes("wave=1"),
              );
              const regularSources = turnMeta
                ? turnMeta.sources.filter((s) => s !== waveAction)
                : [];
              const cleanAnswer = repairMojibakeText(dt.answer);
              const linkedAnswer = autolinkEntitiesInMarkdown(
                cleanAnswer,
                turnMeta?.links ?? [],
              );
              const isCompletedTurn =
                dt.ok &&
                !dt.id.startsWith("stopped-") &&
                !dt.id.startsWith("interrupted-");
              const actionChips = isCompletedTurn
                ? deriveAskSparkActionChips(
                    [
                      ...(turnMeta?.sources ?? []),
                      ...(turnMeta?.links ?? []).map((l) => ({
                        label: l.label,
                        link: l.url,
                      })),
                    ],
                    linkedAnswer,
                    isOpsAllBrands ? null : tenantName,
                  )
                : [];
              const followups =
                isLatest && !pendingData && dt.ok
                  ? deriveAskSparkFollowups({
                      question: dt.question,
                      answer: dt.answer,
                      sourceTools: (turnMeta?.sources ?? []).map((s) => s.tool),
                      pathname: location.pathname,
                      priorQuestions: dataTurns.slice(0, idx).map((p) => p.question),
                    })
                  : [];
              return (
                <Fragment key={dt.id}>
                  <li className="space-y-2.5">
                    <div className="flex justify-end">
                      <p
                        className="max-w-[86%] rounded-2xl rounded-br-md px-3.5 py-2 text-[13.5px] leading-relaxed"
                        style={limeBtn}
                      >
                        {repairMojibakeText(dt.question)}
                      </p>
                    </div>
                    <div
                      className="rounded-2xl rounded-tl-md px-3.5 py-3 text-[13.5px] space-y-2.5"
                      style={{
                        background: "rgba(var(--spark-ink-rgb),0.03)",
                        border: "1px solid var(--spark-hairline, var(--spark-border))",
                      }}
                    >
                      {dt.ok ? (
                        <>
                          <AskSparkEvidenceBar
                            sourceCount={
                              turnMeta
                                ? regularSources.length + turnMeta.links.length
                                : undefined
                            }
                            scopeLabel={
                              scope === "recap"
                                ? subjectLabel
                                  ? `recap (${subjectLabel})`
                                  : "this recap"
                                : scope === "event"
                                  ? subjectLabel
                                    ? `event (${subjectLabel})`
                                    : "this event"
                                  : isOpsAllBrands
                                    ? "cross-brand ops data"
                                    : "program & ops data"
                            }
                            thoughtSeconds={dt.thoughtFor}
                            hasChart={Boolean(dt.chart)}
                          >
                            {turnMeta &&
                            (regularSources.length > 0 ||
                              turnMeta.links.length > 0) ? (
                              <div className="flex flex-wrap gap-1.5" aria-label="Sources">
                                {regularSources.map((s) => (
                                  <Link
                                    key={s.tool}
                                    to={s.link}
                                    onClick={onClose}
                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] no-underline transition hover:opacity-80"
                                    style={chipStyle}
                                  >
                                    <span style={TEXT}>{s.label}</span>
                                    {s.detail ? <span style={META}>· {s.detail}</span> : null}
                                    <ArrowUpRight size={10.5} style={META} />
                                  </Link>
                                ))}
                                {turnMeta.links.map((l) => (
                                  <Link
                                    key={l.url}
                                    to={l.url}
                                    onClick={onClose}
                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] no-underline transition hover:opacity-80"
                                    style={chipStyle}
                                  >
                                    <span style={TEXT}>
                                      {formatEntityChipLabel(l.label, l.url)}
                                    </span>
                                    <ArrowUpRight size={10.5} style={META} />
                                  </Link>
                                ))}
                              </div>
                            ) : (
                              <p className="text-[11.5px] leading-snug" style={META}>
                                {copy.blurb}
                              </p>
                            )}
                          </AskSparkEvidenceBar>
                          {waveAction ? (
                            <div
                              className="rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5"
                              style={{
                                border: "1px solid var(--spark-border)",
                                background: "var(--spark-surface-2)",
                              }}
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold" style={TEXT}>
                                  Draft wave ready
                                  {waveAction.detail ? ` · ${waveAction.detail}` : ""}
                                </p>
                                <p className="text-[11.5px] mt-0.5 leading-snug" style={META}>
                                  Pre-loads stores, dates, and hours in Wave Planner — nothing books until you confirm.
                                </p>
                              </div>
                              <Link
                                to={waveAction.link}
                                onClick={onClose}
                                className="inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold shrink-0 no-underline transition hover:opacity-90 active:scale-[0.98]"
                                style={limeBtn}
                              >
                                {waveAction.label}
                                <ArrowUpRight size={13} strokeWidth={2} />
                              </Link>
                            </div>
                          ) : null}
                          <AiMarkdown
                            links={false}
                            allowInternalLinks
                            onInternalNavigate={onClose}
                          >
                            {linkedAnswer}
                          </AiMarkdown>
                          {dt.chart ? (
                            <Suspense
                              fallback={
                                <div className="spark-skeleton h-44 rounded-lg mt-2" />
                              }
                            >
                              <LazyAiChartView chart={dt.chart} />
                            </Suspense>
                          ) : null}
                          {actionChips.length > 0 ? (
                            <AskSparkActionChipsRow
                              chips={actionChips}
                              onNavigate={onClose}
                            />
                          ) : null}
                          <div
                            className="pt-2 flex items-center justify-between text-[11px]"
                            style={{
                              ...META,
                              borderTop:
                                "1px solid var(--spark-hairline, var(--spark-border))",
                            }}
                          >
                            {dt.answer ? (
                              <div className="flex items-center gap-3">
                                <CopyReplyButton text={cleanAnswer} />
                                <CopySlackReplyButton
                                  text={formatAskSparkForSlack(
                                    linkedAnswer,
                                    {
                                      brandName: isOpsAllBrands
                                        ? "All Brands"
                                        : tenantName,
                                      windowLabel: dateWin.label,
                                      channelLabel:
                                        scope === "tenant" && channelLens !== "all"
                                          ? channelLensLabel(channelLens)
                                          : null,
                                      territoryLabel: territoryScope.active
                                        ? territoryScope.summaryLabel
                                        : null,
                                    },
                                  )}
                                />
                              </div>
                            ) : (
                              <span />
                            )}
                            {dt.thoughtFor != null ? (
                              <span>{thoughtLabel(dt.thoughtFor)}</span>
                            ) : null}
                          </div>
                        </>
                      ) : (
                        <p className="text-[13px]" style={META}>
                          {dt.reason || "Couldn't answer that from this client's data."}
                        </p>
                      )}
                    </div>
                  </li>
                  {followups.length > 0 ? (
                    <li
                      className="flex flex-wrap gap-1.5 pt-0.5"
                      aria-label="Follow-up prompts"
                    >
                      {followups.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => void ask(prompt)}
                          className="group inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium text-left transition hover:opacity-85 active:scale-[0.98] cursor-pointer"
                          style={chipStyle}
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
            {pendingData ? (
              <li className="space-y-2.5">
                <div className="flex justify-end">
                  <p
                    className="max-w-[86%] rounded-2xl rounded-br-md px-3.5 py-2 text-[13.5px]"
                    style={limeBtn}
                  >
                    {pendingData}
                  </p>
                </div>
                {streamText ? (
                  <div
                    className="rounded-2xl rounded-tl-md px-3.5 py-3 text-[13.5px] space-y-2"
                    style={{
                      background: "rgba(var(--spark-ink-rgb),0.03)",
                      border: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    <SparkThinkingDots label={streamStatus || "Streaming answer…"} />
                    <AiMarkdown links={false}>{streamText}</AiMarkdown>
                  </div>
                ) : streamStatus ? (
                  <div
                    className="rounded-2xl rounded-tl-md px-3.5 py-3 text-[13px]"
                    style={{
                      background: "rgba(var(--spark-ink-rgb),0.03)",
                      border: "1px solid var(--spark-hairline, var(--spark-border))",
                    }}
                  >
                    <SparkThinkingDots label={streamStatus} />
                  </div>
                ) : (
                  <AskSparkPendingStatus />
                )}
              </li>
            ) : null}
          </ul>
        )}
        <div ref={listEnd} />
      </div>

      {/* Notice / retry banner */}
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
                  void ask(q);
                }}
                className="font-semibold underline underline-offset-2 cursor-pointer"
                style={{
                  color: "var(--spark-text)",
                  background: "transparent",
                  border: "none",
                  padding: 0,
                }}
              >
                Retry
              </button>
            ) : null}
          </span>
        </div>
      ) : null}

      {/* Sticky bottom composer */}
      <form
        className="shrink-0 px-3.5 pt-2.5 pb-3"
        style={{
          borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
          background: "var(--spark-surface)",
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (canAsk) void ask();
        }}
      >
        <div
          className="flex items-end gap-1.5 rounded-xl pl-3 pr-1.5 py-1.5 border border-[var(--spark-border)] focus-within:border-[var(--spark-text)] transition"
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
                if (canAsk) void ask();
              }
            }}
            disabled={isBusy}
            placeholder={copy.placeholder}
            aria-label="Ask Spark"
            className="spark-no-inner-focus-ring flex-1 min-w-0 max-h-36 resize-none bg-transparent py-1 text-[13.5px] leading-snug outline-none disabled:opacity-60"
            style={{ color: "var(--spark-text)" }}
          />
          {isBusy ? (
            <button
              type="button"
              data-testid="ask-spark-stop-btn"
              onClick={stopStreaming}
              className="h-8 px-2.5 shrink-0 rounded-lg inline-flex items-center gap-1.5 text-[11.5px] font-semibold transition hover:opacity-90 active:scale-95 cursor-pointer"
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
              className="h-8 w-8 shrink-0 rounded-lg transition hover:opacity-90 active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              style={limeBtn}
              aria-label="Send question"
              title="Ask Spark"
            />
          )}
        </div>

        <div className="mt-1.5 px-0.5 flex items-center justify-between text-[10.5px]" style={META}>
          <span>Grounded in Spark program data</span>
          <span className="hidden md:inline">⌘J to toggle · Esc to close</span>
        </div>
      </form>
    </AskSparkPopoverFrame>
  );
};

export default AskAiModal;
