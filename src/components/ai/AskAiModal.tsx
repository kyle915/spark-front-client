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
  Copy,
  CornerDownRight,
  Download,
  History,
  ListChecks,
  Mail,
  MessageSquare,
  Mic,
  MicOff,
  Pencil,
  Plus,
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
import {
  exportAnswerTablesToCsv,
  formatAnswerAsExecBullets,
  hasMarkdownTable,
} from "./aiAnswerExport";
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
  formatEntityChipLabel,
  formatSessionTimestamp,
  formatThreadTranscript,
} from "./chatFormatters";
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
  isSafeAskSparkActionHref,
  type AskSparkActionChip,
} from "./askSparkActionChips";
import { routeContextLabel } from "./routeAskSparkPrompts";
import {
  ADMIN_ASK_THREAD_STORAGE_PREFIX,
  adminAskThreadKey,
  appendAdminAskTurn,
  clearAdminAskThread,
  loadAdminAskThread,
  saveAdminAskThread,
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
type RawTenantAiSource = {
  readonly tool?: string | null;
  readonly label?: string | null;
  readonly link?: string | null;
};
type PersistedAskEnvelope = {
  conversationId: string | null;
  turns: DataTurn[];
  metaById: Record<string, TurnEvidenceMeta>;
};

type SpeechRecognitionResultEventLike = {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const host = window as Window & {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return host.SpeechRecognition ?? host.webkitSpeechRecognition ?? null;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RECAP_VIEW_PATH_RE =
  /^\/recap\/view(?:-custom)?\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENT_VIEW_PATH_RE =
  /^\/event\/view\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GENERIC_SUBJECT_LABELS = new Set([
  "this recap",
  "this event",
  "recap",
  "event",
  "untitled",
]);

function envelopeStorageKey(threadKey: string | null): string | null {
  if (!threadKey) return null;
  // Shares ADMIN_ASK_THREAD_STORAGE_PREFIX so logout clearAllAdminAskThreads wipes it too.
  return `${ADMIN_ASK_THREAD_STORAGE_PREFIX}envelope:${threadKey}`;
}

function getSessionStorageSafe(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function sanitizePersistedMeta(
  raw: unknown,
): Record<string, TurnEvidenceMeta> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, TurnEvidenceMeta> = {};
  for (const [turnId, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!turnId || !entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const sources: StreamBrandChatSource[] = [];
    if (Array.isArray(obj.sources)) {
      for (const s of obj.sources) {
        if (!s || typeof s !== "object") continue;
        const item = s as Record<string, unknown>;
        const link = typeof item.link === "string" ? item.link.trim() : "";
        const label = typeof item.label === "string" ? item.label.trim() : "";
        if (!label || !link.startsWith("/") || !isSafeAskSparkActionHref(link)) {
          continue;
        }
        sources.push({
          tool: typeof item.tool === "string" ? item.tool : "",
          label,
          detail: typeof item.detail === "string" ? item.detail : "",
          link,
          linkLabel:
            typeof item.linkLabel === "string" && item.linkLabel
              ? item.linkLabel
              : label,
        });
      }
    }
    const links: StreamBrandChatLink[] = [];
    if (Array.isArray(obj.links)) {
      for (const l of obj.links) {
        if (!l || typeof l !== "object") continue;
        const item = l as Record<string, unknown>;
        const url = typeof item.url === "string" ? item.url.trim() : "";
        const label = typeof item.label === "string" ? item.label.trim() : "";
        if (!label || !url.startsWith("/") || !isSafeAskSparkActionHref(url)) {
          continue;
        }
        links.push({ label, url });
      }
    }
    if (sources.length > 0 || links.length > 0) {
      out[turnId] = { sources, links };
    }
  }
  return out;
}

function loadAdminAskEnvelope(threadKey: string | null): PersistedAskEnvelope {
  const legacyTurns = loadAdminAskThread(threadKey);
  const key = envelopeStorageKey(threadKey);
  const storage = getSessionStorageSafe();
  if (!key || !storage) {
    return { conversationId: null, turns: legacyTurns, metaById: {} };
  }
  try {
    const raw = storage.getItem(key);
    if (!raw) {
      return { conversationId: null, turns: legacyTurns, metaById: {} };
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const conversationId =
      typeof parsed.conversationId === "string" && parsed.conversationId.trim()
        ? parsed.conversationId.trim()
        : null;
    const metaById = sanitizePersistedMeta(parsed.metaById);
    // Prefer sanitized turns from adminAskThreadStorage when present so both stay aligned.
    return { conversationId, turns: legacyTurns, metaById };
  } catch {
    return { conversationId: null, turns: legacyTurns, metaById: {} };
  }
}

function saveAdminAskEnvelope(
  threadKey: string | null,
  envelope: PersistedAskEnvelope,
): void {
  const key = envelopeStorageKey(threadKey);
  const storage = getSessionStorageSafe();
  if (!key || !storage) return;
  if (envelope.turns.length === 0 && !envelope.conversationId) {
    try {
      storage.removeItem(key);
    } catch {
      /* ignore storage errors */
    }
    return;
  }
  try {
    storage.setItem(
      key,
      JSON.stringify({
        conversationId: envelope.conversationId,
        turns: envelope.turns,
        metaById: envelope.metaById,
      }),
    );
  } catch {
    try {
      storage.setItem(
        key,
        JSON.stringify({
          conversationId: envelope.conversationId,
          metaById: {},
        }),
      );
    } catch {
      /* ignore quota/private-mode errors */
    }
  }
}

function clearAdminAskEnvelope(threadKey: string | null): void {
  const key = envelopeStorageKey(threadKey);
  const storage = getSessionStorageSafe();
  if (!key || !storage) return;
  try {
    storage.removeItem(key);
  } catch {
    /* ignore storage errors */
  }
}

function buildScopedTurnEvidenceMeta(opts: {
  rawSources?: ReadonlyArray<RawTenantAiSource | null> | null;
  scope: AskAiScope;
  recapId?: string | null;
  eventId?: string | null;
  subjectLabel?: string;
  pathname: string;
}): TurnEvidenceMeta {
  const sources: StreamBrandChatSource[] = [];
  const seenLinks = new Set<string>();

  const pushSource = (src: {
    tool: string;
    label: string;
    link: string;
    detail?: string;
  }) => {
    const cleanLink = src.link.trim();
    const cleanLabel = src.label.trim();
    if (
      !cleanLabel ||
      !cleanLink.startsWith("/") ||
      !isSafeAskSparkActionHref(cleanLink) ||
      seenLinks.has(cleanLink)
    ) {
      return;
    }
    seenLinks.add(cleanLink);
    sources.push({
      tool: src.tool.trim() || `${opts.scope}_scope`,
      label: cleanLabel,
      detail: src.detail?.trim() || "",
      link: cleanLink,
      linkLabel: cleanLabel,
    });
  };

  for (const item of opts.rawSources ?? []) {
    if (!item) continue;
    pushSource({
      tool: item.tool ?? `${opts.scope}_scope`,
      label: item.label ?? "",
      link: item.link ?? "",
    });
  }

  const cleanSubject = (opts.subjectLabel ?? "").trim();
  const usableSubject =
    cleanSubject && !GENERIC_SUBJECT_LABELS.has(cleanSubject.toLowerCase())
      ? cleanSubject
      : "";
  const cleanPath = (opts.pathname ?? "").trim();

  if (opts.scope === "recap") {
    const hasRecapLink = sources.some(
      (s) => s.link.startsWith("/recap/") || s.link.startsWith("/recaps/"),
    );
    if (!hasRecapLink) {
      const cleanRecapId = (opts.recapId ?? "").trim();
      if (RECAP_VIEW_PATH_RE.test(cleanPath)) {
        pushSource({
          tool: "recap_scope",
          label: usableSubject || "Filed recap",
          link: cleanPath,
        });
      } else if (UUID_RE.test(cleanRecapId)) {
        pushSource({
          tool: "recap_scope",
          label: usableSubject || "Filed recap",
          link: cleanPath.includes("custom")
            ? `/recap/view-custom/${cleanRecapId}`
            : `/recap/view/${cleanRecapId}`,
        });
      }
    }
  } else if (opts.scope === "event") {
    const hasEventLink = sources.some((s) => s.link.startsWith("/event/"));
    if (!hasEventLink) {
      const cleanEventId = (opts.eventId ?? "").trim();
      if (EVENT_VIEW_PATH_RE.test(cleanPath)) {
        pushSource({
          tool: "event_scope",
          label: usableSubject || "Event details",
          link: cleanPath,
        });
      } else if (UUID_RE.test(cleanEventId)) {
        pushSource({
          tool: "event_scope",
          label: usableSubject || "Event details",
          link: `/event/view/${cleanEventId}`,
        });
      }
    }
  } else if (opts.scope === "tenant" && sources.length === 0) {
    pushSource({
      tool: "tenant_performance",
      label: "Program performance",
      link: "/client-dashboard#performance",
    });
    pushSource({
      tool: "tenant_recommended_actions",
      label: "Recommended actions",
      link: "/client-dashboard#recommended-actions",
    });
  }

  if ((opts.scope === "recap" || opts.scope === "event") && usableSubject) {
    const hasStoreOrMapLink = sources.some(
      (s) =>
        s.link.startsWith("/store/") ||
        s.link.startsWith("/stores/") ||
        s.link.startsWith("/account-map"),
    );
    if (!hasStoreOrMapLink) {
      pushSource({
        tool: "account_map",
        label: usableSubject,
        link: `/account-map?q=${encodeURIComponent(usableSubject)}`,
      });
    }
    const hasRepeatWaveLink = sources.some((s) =>
      s.link.startsWith("/requests/create"),
    );
    if (!hasRepeatWaveLink) {
      pushSource({
        tool: "repeat_wave",
        label: "Schedule repeat wave",
        link: `/requests/create?venue=${encodeURIComponent(usableSubject)}`,
      });
    }
  }

  return { sources, links: [] };
}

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

const userBubbleStyle: React.CSSProperties = {
  background: "var(--spark-surface-2)",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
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
  sources,
  links,
  scopeLabel,
  thoughtSeconds: thoughtSec,
  hasChart,
  fallbackBlurb,
  onNavigate,
}: {
  sources: readonly StreamBrandChatSource[];
  links: readonly StreamBrandChatLink[];
  scopeLabel: string;
  thoughtSeconds?: number | null;
  hasChart?: boolean;
  fallbackBlurb: string;
  onNavigate: () => void;
}) {
  const waveAction = sources.find(
    (s) => s.tool === "propose_demo_wave" && s.link.includes("wave=1"),
  );
  const regularSources = sources.filter((s) => s !== waveAction);
  const evidenceCount = regularSources.length + links.length;

  return (
    <div className="space-y-2">
      <AskSparkEvidenceBar
        sourceCount={evidenceCount > 0 ? evidenceCount : undefined}
        scopeLabel={scopeLabel}
        thoughtSeconds={thoughtSec}
        hasChart={hasChart}
      >
        {evidenceCount > 0 ? (
          <div className="flex flex-wrap gap-1.5" aria-label="Sources">
            {regularSources.map((s) => (
              <Link
                key={`${s.tool}:${s.link}`}
                to={s.link}
                onClick={onNavigate}
                className="inline-flex items-center gap-1 max-w-full rounded-md px-2 py-0.5 text-[11px] no-underline transition hover:opacity-80"
                style={chipStyle}
                title={`Open ${s.linkLabel || s.label}`}
              >
                <span style={TEXT}>{formatEntityChipLabel(s.label, s.link)}</span>
                {s.detail ? <span style={META}>· {s.detail}</span> : null}
                <ArrowUpRight size={10.5} style={META} />
              </Link>
            ))}
            {links.map((l) => (
              <Link
                key={l.url}
                to={l.url}
                onClick={onNavigate}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] no-underline transition hover:opacity-80"
                style={chipStyle}
                title={`Open ${l.label}`}
              >
                <span style={TEXT}>{formatEntityChipLabel(l.label, l.url)}</span>
                <ArrowUpRight size={10.5} style={META} />
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-[11.5px] leading-snug" style={META}>
            {fallbackBlurb}
          </p>
        )}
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
              Draft wave ready
              {waveAction.detail ? ` · ${waveAction.detail}` : ""}
            </p>
            <p className="text-[11.5px] mt-0.5 leading-snug" style={META}>
              Pre-loads stores, dates, and hours in Wave Planner — nothing books until you confirm.
            </p>
          </div>
          <Link
            to={waveAction.link}
            onClick={onNavigate}
            className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold shrink-0 no-underline transition hover:opacity-90 active:scale-[0.98]"
            style={limeBtn}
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
  onNavigate?: () => void;
}) {
  if (chips.length === 0) return null;
  const chipClass =
    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium no-underline transition bg-spark-surface border border-spark-border text-spark-text hover:bg-spark-surface-2 hover:border-[rgba(var(--spark-ink-rgb),0.3)] active:scale-[0.98]";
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
  const [initialEnvelope] = useState<PersistedAskEnvelope>(() =>
    loadAdminAskEnvelope(threadKey),
  );
  const [question, setQuestion] = useState("");
  const [pendingData, setPendingData] = useState<string | null>(null);
  const [streamStatus, setStreamStatus] = useState<string | null>(null);
  const [streamText, setStreamText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [retryPrompt, setRetryPrompt] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(
    () => initialEnvelope.conversationId,
  );
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [deletingThreadId, setDeletingThreadId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [dictating, setDictating] = useState(false);
  const speechCtor = useMemo(() => getSpeechRecognitionCtor(), []);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [turnMetaById, setTurnMetaById] = useState<
    Record<string, TurnEvidenceMeta>
  >(() => initialEnvelope.metaById);
  const [dataTurns, setDataTurns] = useState<DataTurn[]>(
    () => initialEnvelope.turns,
  );
  const startedAt = useRef(0);
  const listEnd = useRef<HTMLDivElement | null>(null);
  const threadsMenuRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const consumedInitialRef = useRef<string | null>(null);
  const activeThreadKeyRef = useRef<string | null>(threadKey);
  const cachedConversationIdRef = useRef<string | null>(
    initialEnvelope.conversationId,
  );
  const turnMetaByIdRef = useRef<Record<string, TurnEvidenceMeta>>(
    initialEnvelope.metaById,
  );
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const didInitialScrollRef = useRef(false);
  const streamAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    turnMetaByIdRef.current = turnMetaById;
  }, [turnMetaById]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [question]);

  useDismissableLayer(threadsOpen, () => setThreadsOpen(false), threadsMenuRef, {
    priority: LAYER_PRIORITY.POPOVER,
  });

  const stopDictation = useCallback(() => {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        if (typeof rec.abort === "function") rec.abort();
        else rec.stop();
      } catch {
        /* ignore stop/abort errors on inactive recognition sessions */
      }
    }
    if (mountedRef.current) setDictating(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      streamAbortRef.current?.abort();
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      if (rec) {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        try {
          if (typeof rec.abort === "function") rec.abort();
          else rec.stop();
        } catch {
          /* ignore cleanup errors */
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      stopDictation();
    }
  }, [open, stopDictation]);

  // Re-hydrate from sessionStorage whenever the active brand or detail scope changes.
  useEffect(() => {
    if (activeThreadKeyRef.current === threadKey) return;
    activeThreadKeyRef.current = threadKey;
    didInitialScrollRef.current = false;
    consumedInitialRef.current = null;
    requestSeqRef.current += 1;
    streamAbortRef.current?.abort();
    stopDictation();
    const env = loadAdminAskEnvelope(threadKey);
    cachedConversationIdRef.current = env.conversationId;
    turnMetaByIdRef.current = env.metaById;
    setPendingData(null);
    setStreamStatus(null);
    setStreamText("");
    setNotice(null);
    setRetryPrompt(null);
    setQuestion("");
    setConversationId(env.conversationId);
    setSessions([]);
    setThreadsOpen(false);
    setDeletingThreadId(null);
    setConfirmClear(false);
    setTurnMetaById(env.metaById);
    setDataTurns(env.turns);
  }, [threadKey, stopDictation]);

  // Hydrate saved DB conversation threads for tenant-scoped Admin Ask Spark.
  // Compares server conversationId against cached sessionStorage conversationId
  // so stale cached turns from another thread never split-brain with the server.
  useEffect(() => {
    if (scope !== "tenant" || !tenantId) return;
    let live = true;
    const targetThreadKey = threadKey;
    fetchQuery<BrandChatQueryType>(
      environment,
      BrandChatQuery,
      { tenantId, conversationId: null },
      { fetchPolicy: "store-or-network" },
    )
      .toPromise()
      .then((data) => {
        if (!live || activeThreadKeyRef.current !== targetThreadKey) return;
        const v = data?.brandChat;
        if (!v || !v.ok) return;
        setSessions([...(v.sessions ?? [])]);
        const serverCid = v.conversationId ?? null;
        const cachedCid = cachedConversationIdRef.current;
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

        const conversationChanged = serverCid !== cachedCid;
        setConversationId(serverCid);
        cachedConversationIdRef.current = serverCid;

        if (conversationChanged) {
          // Server points at a different conversation than sessionStorage — replace stale cache.
          turnMetaByIdRef.current = meta;
          setTurnMetaById(meta);
          setDataTurns(mapped);
          saveAdminAskThread(targetThreadKey, mapped);
          saveAdminAskEnvelope(targetThreadKey, {
            conversationId: serverCid,
            turns: mapped,
            metaById: meta,
          });
        } else if (mapped.length > 0) {
          const mergedMeta = { ...turnMetaByIdRef.current, ...meta };
          turnMetaByIdRef.current = mergedMeta;
          setTurnMetaById(mergedMeta);
          setDataTurns((prev) => {
            const shouldAdoptServer =
              prev.length === 0 ||
              mapped.some((m) => !prev.some((p) => p.id === m.id));
            const next = shouldAdoptServer ? mapped : prev;
            saveAdminAskThread(targetThreadKey, next);
            saveAdminAskEnvelope(targetThreadKey, {
              conversationId: serverCid,
              turns: next,
              metaById: mergedMeta,
            });
            return next;
          });
        }
      })
      .catch(() => {
        /* graceful fallback to sessionStorage history */
      });
    return () => {
      live = false;
    };
  }, [scope, tenantId, threadKey]);

  const loadSavedThread = useCallback(
    (targetId: string) => {
      if (!tenantId || pendingData) return;
      if (targetId === conversationId) {
        setThreadsOpen(false);
        return;
      }
      const targetThreadKey = threadKey;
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
          if (
            !mountedRef.current ||
            activeThreadKeyRef.current !== targetThreadKey
          ) {
            return;
          }
          const v = data?.brandChat;
          if (!v || !v.ok) return;
          const nextCid = v.conversationId ?? targetId;
          setConversationId(nextCid);
          cachedConversationIdRef.current = nextCid;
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
          turnMetaByIdRef.current = meta;
          setTurnMetaById(meta);
          setDataTurns(mapped);
          saveAdminAskThread(targetThreadKey, mapped);
          saveAdminAskEnvelope(targetThreadKey, {
            conversationId: nextCid,
            turns: mapped,
            metaById: meta,
          });
        })
        .catch(() => {});
    },
    [tenantId, pendingData, conversationId, threadKey],
  );

  const deleteThread = useCallback(
    (targetConversationId: string) => {
      if (!tenantId || pendingData || deletingThreadId) return;
      const prevSessions = sessions;
      const wasActive = targetConversationId === conversationId;
      const targetThreadKey = threadKey;
      setDeletingThreadId(targetConversationId);
      setSessions((prev) =>
        prev.filter((s) => s.conversationId !== targetConversationId),
      );
      if (wasActive) {
        clearAdminAskThread(targetThreadKey);
        clearAdminAskEnvelope(targetThreadKey);
        cachedConversationIdRef.current = null;
        turnMetaByIdRef.current = {};
        setDataTurns([]);
        setTurnMetaById({});
        setConversationId(null);
        setNotice(null);
        setRetryPrompt(null);
        setConfirmClear(false);
      }
      commitMutation<BrandChatMutationsClearMutation>(environment, {
        mutation: ClearBrandChatMutation,
        variables: { tenantId, conversationId: targetConversationId },
        onCompleted: (res) => {
          if (!mountedRef.current) return;
          setDeletingThreadId(null);
          if (!res.clearBrandChat.ok) {
            setSessions(prevSessions);
            setNotice(res.clearBrandChat.reason || "Couldn't delete that thread.");
          }
        },
        onError: () => {
          if (!mountedRef.current) return;
          setDeletingThreadId(null);
          setSessions(prevSessions);
          setNotice("Couldn't delete that thread. Try again.");
        },
      });
    },
    [tenantId, pendingData, deletingThreadId, sessions, conversationId, threadKey],
  );

  const editPrompt = useCallback((promptText: string) => {
    const clean = repairMojibakeText(promptText);
    setQuestion(clean);
    setNotice(null);
    setRetryPrompt(null);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        const len = clean.length;
        try {
          el.setSelectionRange(len, len);
        } catch {
          /* ignore selection errors */
        }
      }
    });
  }, []);

  const isBusy = Boolean(pendingData);
  const canAsk =
    question.trim().length > 0 &&
    !isBusy &&
    (Boolean(tenantId) || scope === "tenant");

  useEffect(() => {
    if (isBusy) {
      stopDictation();
    }
  }, [isBusy, stopDictation]);

  const toggleDictation = useCallback(() => {
    if (!speechCtor || isBusy) return;
    if (dictating) {
      stopDictation();
      return;
    }
    try {
      const rec = new speechCtor();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = "en-US";
      rec.onresult = (ev) => {
        const chunks: string[] = [];
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const item = ev.results[i];
          if (item?.[0]?.transcript) chunks.push(item[0].transcript);
        }
        const spoken = chunks.join(" ").trim();
        if (spoken && mountedRef.current) {
          setQuestion((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
        }
      };
      rec.onerror = () => {
        if (recognitionRef.current === rec) {
          recognitionRef.current = null;
        }
        if (mountedRef.current) setDictating(false);
      };
      rec.onend = () => {
        if (recognitionRef.current === rec) {
          recognitionRef.current = null;
        }
        if (mountedRef.current) setDictating(false);
      };
      recognitionRef.current = rec;
      setDictating(true);
      rec.start();
    } catch {
      recognitionRef.current = null;
      setDictating(false);
    }
  }, [speechCtor, isBusy, dictating, stopDictation]);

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
      stopDictation();
      const requestThreadKey = threadKey;
      requestSeqRef.current += 1;
      const reqSeq = requestSeqRef.current;
      let nextConversationId = conversationId;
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
                nextConversationId = cid;
                cachedConversationIdRef.current = cid;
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
        if (
          controller.signal.aborted ||
          result.kind === "aborted" ||
          requestSeqRef.current !== reqSeq
        ) {
          return;
        }
        const elapsed = thoughtSeconds(Date.now() - startedAt.current);
        if (result.kind === "http_error") {
          if (result.fallbackEligible) {
            shouldRunGraphQlFallback = true;
          } else {
            const errMessage =
              result.status === 429
                ? result.retryAfterSec
                  ? `Rate limit reached — wait ${result.retryAfterSec}s before trying again.`
                  : result.message ||
                    "Too many requests — slow down and try again shortly."
                : result.status === 403
                  ? result.message || "Ask Spark isn't available for this account."
                  : result.message || "Couldn't complete that request. Try again.";
            const failedTurn: DataTurn = {
              id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              question: q,
              ok: false,
              answer: "",
              reason: errMessage,
              thoughtFor: elapsed,
            };
            const nextTurns = appendAdminAskTurn(requestThreadKey, failedTurn);
            saveAdminAskEnvelope(requestThreadKey, {
              conversationId: nextConversationId,
              turns: nextTurns,
              metaById: turnMetaByIdRef.current,
            });
            if (mountedRef.current && activeThreadKeyRef.current === requestThreadKey) {
              setDataTurns(nextTurns);
              setPendingData(null);
              setStreamStatus(null);
              setStreamText("");
              setRetryPrompt(q);
              setNotice(errMessage);
            }
            return;
          }
        } else if (result.kind === "stream_interrupted") {
          if (result.conversationId) {
            nextConversationId = result.conversationId;
            cachedConversationIdRef.current = result.conversationId;
            if (mountedRef.current) {
              setConversationId(result.conversationId);
            }
          }
          const interruptedTurn: DataTurn = result.partialText.trim()
            ? {
                id: `interrupted-${Date.now()}`,
                question: q,
                ok: true,
                answer: `${result.partialText.trim()}\n\n*(Connection interrupted)*`,
                reason: null,
                thoughtFor: elapsed,
              }
            : {
                id: `interrupted-${Date.now()}`,
                question: q,
                ok: false,
                answer: "",
                reason: "Connection interrupted before the answer finished.",
                thoughtFor: elapsed,
              };
          const nextTurns = appendAdminAskTurn(requestThreadKey, interruptedTurn);
          saveAdminAskEnvelope(requestThreadKey, {
            conversationId: nextConversationId,
            turns: nextTurns,
            metaById: turnMetaByIdRef.current,
          });
          if (mountedRef.current && activeThreadKeyRef.current === requestThreadKey) {
            setDataTurns(nextTurns);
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
            const resolvedCid = streamed.conversationId ?? t.conversationId ?? null;
            nextConversationId = resolvedCid;
            cachedConversationIdRef.current = resolvedCid;
            if (mountedRef.current) {
              setConversationId(resolvedCid);
              if (resolvedCid) {
                setSessions((prev) => {
                  const existing = prev.find((s) => s.conversationId === resolvedCid);
                  const updated: ChatSession = existing
                    ? {
                        ...existing,
                        turnCount: existing.turnCount + 1,
                        lastAt: t.createdAt || new Date().toISOString(),
                      }
                    : {
                        conversationId: resolvedCid,
                        title: q.slice(0, 80),
                        turnCount: 1,
                        lastAt: t.createdAt || new Date().toISOString(),
                      };
                  return [
                    updated,
                    ...prev.filter((s) => s.conversationId !== resolvedCid),
                  ].slice(0, 15);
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

          if (requestSeqRef.current !== reqSeq) return;

          const elapsed = thoughtSeconds(Date.now() - startedAt.current);
          const res = data?.tenantAiAnswer;
          if (res) {
            completedTurn = {
              id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              question: q,
              ok: res.ok,
              answer: res.answer,
              reason: res.reason,
              chart: res.chart,
              thoughtFor: elapsed,
            };
            if (res.ok) {
              const rawSources = (
                res as {
                  readonly sources?: ReadonlyArray<RawTenantAiSource | null> | null;
                }
              )?.sources;
              completedMeta = buildScopedTurnEvidenceMeta({
                rawSources,
                scope,
                recapId,
                eventId,
                subjectLabel,
                pathname: location.pathname,
              });
            }
          } else {
            completedTurn = {
              id: `dn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              question: q,
              ok: false,
              answer: "",
              reason: "No response from the answer service.",
              thoughtFor: elapsed,
            };
          }
        } catch {
          if (requestSeqRef.current !== reqSeq) return;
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
      if (requestSeqRef.current !== reqSeq) {
        return;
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
      const nextMetaById = completedMeta
        ? { ...turnMetaByIdRef.current, [completedTurn.id]: completedMeta }
        : turnMetaByIdRef.current;
      saveAdminAskEnvelope(requestThreadKey, {
        conversationId: nextConversationId,
        turns: nextTurns,
        metaById: nextMetaById,
      });
      if (mountedRef.current && activeThreadKeyRef.current === requestThreadKey) {
        if (completedMeta) {
          turnMetaByIdRef.current = nextMetaById;
          setTurnMetaById(nextMetaById);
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
      subjectLabel,
      conversationId,
      location.pathname,
      territoryScope,
      stopDictation,
    ],
  );

  const stopStreaming = useCallback(() => {
    requestSeqRef.current += 1;
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    if (pendingData) {
      const elapsed = thoughtSeconds(Date.now() - startedAt.current);
      const stoppedTurn: DataTurn = streamText.trim()
        ? {
            id: `stopped-${Date.now()}`,
            question: pendingData,
            ok: true,
            answer: `${streamText.trim()}\n\n*(Response stopped)*`,
            reason: null,
            thoughtFor: elapsed,
          }
        : {
            id: `stopped-${Date.now()}`,
            question: pendingData,
            ok: false,
            answer: "",
            reason: "Response stopped before completion.",
            thoughtFor: elapsed,
          };
      const nextTurns = appendAdminAskTurn(threadKey, stoppedTurn);
      saveAdminAskEnvelope(threadKey, {
        conversationId,
        turns: nextTurns,
        metaById: turnMetaByIdRef.current,
      });
      setDataTurns(nextTurns);
    }
    setPendingData(null);
    setStreamStatus(null);
    setStreamText("");
  }, [pendingData, streamText, threadKey, conversationId]);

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
  const threadTranscript = useMemo(
    () =>
      dataTurns.length > 0
        ? formatThreadTranscript(dataTurns, copy.title)
        : "",
    [dataTurns, copy.title],
  );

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
                aria-haspopup="menu"
                aria-expanded={threadsOpen}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition hover:opacity-85 cursor-pointer"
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
                  role="menu"
                  aria-label="Past conversations"
                  className="spark-popover absolute left-0 top-full mt-1 w-64 max-h-64 overflow-y-auto spark-scroll-thin rounded-xl p-1.5 z-50 space-y-0.5"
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
                          onClick={() => loadSavedThread(s.conversationId)}
                          className="flex-1 min-w-0 flex items-start justify-between gap-2 rounded-md px-2.5 py-2 text-left transition hover:opacity-90 cursor-pointer border-0 bg-transparent"
                          style={{
                            color: active
                              ? "var(--spark-text)"
                              : "var(--spark-text-secondary)",
                            fontWeight: active ? 600 : 500,
                          }}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[11.5px] truncate m-0" style={TEXT}>
                              {s.title || "Conversation"}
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
                          data-testid={`ask-ai-delete-thread-${s.conversationId}`}
                          disabled={isBusy || isDeleting}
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
                          aria-label={`Delete thread ${s.title || "Conversation"}`}
                          title="Delete thread"
                        >
                          <Trash2 size={12} strokeWidth={1.85} aria-hidden="true" />
                        </button>
                      </div>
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
                cachedConversationIdRef.current = null;
                clearAdminAskThread(threadKey);
                clearAdminAskEnvelope(threadKey);
                turnMetaByIdRef.current = {};
                setTurnMetaById({});
                setDataTurns([]);
                setNotice(null);
                setRetryPrompt(null);
                setConfirmClear(false);
                setThreadsOpen(false);
              }}
              disabled={isBusy}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition hover:opacity-80 disabled:opacity-45 cursor-pointer"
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
          <div className="flex items-center gap-1.5 shrink-0">
            <CopyThreadButton transcript={threadTranscript} disabled={isBusy} />
            {confirmClear ? (
              <span className="inline-flex items-center gap-1.5 text-[11px]" style={META}>
                <button
                  type="button"
                  data-testid="ask-ai-confirm-clear-btn"
                  disabled={isBusy}
                  onClick={() => {
                    setConfirmClear(false);
                    clearAdminAskThread(threadKey);
                    clearAdminAskEnvelope(threadKey);
                    cachedConversationIdRef.current = null;
                    turnMetaByIdRef.current = {};
                    setTurnMetaById({});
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
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition hover:opacity-80 disabled:opacity-45 cursor-pointer"
                style={{
                  background: "transparent",
                  color: "var(--spark-text-meta)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <RotateCcw size={11} strokeWidth={1.9} />
                <span>Clear</span>
              </button>
            )}
          </div>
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
                className="text-xs font-medium"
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
                    className="group flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs font-medium text-left transition hover:opacity-90 active:scale-[0.99] cursor-pointer"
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
              const isStoppedTurn = dt.id.startsWith("stopped-");
              const isInterruptedTurn = dt.id.startsWith("interrupted-");
              const isRecoverableTurn = !dt.ok || isStoppedTurn || isInterruptedTurn;
              const isCompletedTurn = dt.ok && !isStoppedTurn && !isInterruptedTurn;
              const storedMeta = turnMetaById[dt.id];
              const turnMeta: TurnEvidenceMeta | undefined =
                storedMeta ??
                (dt.ok && (scope === "recap" || scope === "event")
                  ? buildScopedTurnEvidenceMeta({
                      rawSources: null,
                      scope,
                      recapId,
                      eventId,
                      subjectLabel,
                      pathname: location.pathname,
                    })
                  : undefined);
              const effectiveSources = turnMeta?.sources ?? [];
              const effectiveLinks = turnMeta?.links ?? [];
              const cleanAnswer = repairMojibakeText(dt.answer);
              const linkedAnswer = autolinkEntitiesInMarkdown(
                cleanAnswer,
                effectiveLinks,
              );
              const actionChips = isCompletedTurn
                ? deriveAskSparkActionChips(
                    [
                      ...effectiveSources,
                      ...effectiveLinks.map((l) => ({
                        label: l.label,
                        link: l.url,
                      })),
                    ],
                    linkedAnswer,
                    isOpsAllBrands ? null : tenantName,
                  )
                : [];
              const followups =
                isLatest && !pendingData && isCompletedTurn
                  ? deriveAskSparkFollowups({
                      question: dt.question,
                      answer: dt.answer,
                      sourceTools: effectiveSources.map((s) => s.tool),
                      pathname: location.pathname,
                      priorQuestions: dataTurns.slice(0, idx).map((p) => p.question),
                    })
                  : [];
              const scopeLabel =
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
                      : "program & ops data";
              return (
                <Fragment key={dt.id}>
                  <li className="space-y-2.5">
                    <div className="flex justify-end">
                      <p
                        className="max-w-[86%] rounded-lg rounded-br-sm px-3.5 py-2 text-[13.5px] leading-relaxed bg-spark-surface-2 text-spark-text"
                        style={userBubbleStyle}
                      >
                        {repairMojibakeText(dt.question)}
                      </p>
                    </div>
                    <div
                      className="rounded-lg rounded-tl-sm px-3.5 py-3 text-[13.5px] space-y-2.5"
                      style={{
                        background: "rgba(var(--spark-ink-rgb),0.03)",
                        border: "1px solid var(--spark-hairline, var(--spark-border))",
                      }}
                    >
                      {dt.ok ? (
                        <>
                          <SourceChips
                            sources={effectiveSources}
                            links={effectiveLinks}
                            scopeLabel={scopeLabel}
                            thoughtSeconds={dt.thoughtFor}
                            hasChart={Boolean(dt.chart)}
                            fallbackBlurb={copy.blurb}
                            onNavigate={onClose}
                          />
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
                                <div className="skeleton-block h-44 rounded-lg mt-2" />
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
                            className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                            style={{
                              ...META,
                              borderTop:
                                "1px solid var(--spark-hairline, var(--spark-border))",
                            }}
                          >
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                              {dt.answer ? (
                                <>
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
                                  <CopyBulletsReplyButton
                                    text={cleanAnswer}
                                    question={dt.question}
                                  />
                                  {hasMarkdownTable(cleanAnswer) ? (
                                    <ExportCsvReplyButton
                                      text={cleanAnswer}
                                      question={dt.question}
                                    />
                                  ) : null}
                                </>
                              ) : null}
                              {isRecoverableTurn ? (
                                <>
                                  <button
                                    type="button"
                                    data-testid="ask-ai-retry-turn-btn"
                                    disabled={isBusy}
                                    onClick={() => void ask(dt.question)}
                                    className="inline-flex items-center gap-1 text-[11px] font-medium transition hover:opacity-80 disabled:opacity-45 cursor-pointer"
                                    style={{
                                      color: "var(--spark-text)",
                                      background: "transparent",
                                      border: "none",
                                      padding: 0,
                                    }}
                                  >
                                    <RotateCcw size={11} strokeWidth={2} aria-hidden="true" />
                                    <span>Retry</span>
                                  </button>
                                  <button
                                    type="button"
                                    data-testid="ask-ai-edit-prompt-btn"
                                    disabled={isBusy}
                                    onClick={() => editPrompt(dt.question)}
                                    className="inline-flex items-center gap-1 text-[11px] font-medium transition hover:opacity-80 disabled:opacity-45 cursor-pointer"
                                    style={{
                                      ...META,
                                      background: "transparent",
                                      border: "none",
                                      padding: 0,
                                    }}
                                  >
                                    <Pencil size={11} strokeWidth={1.9} aria-hidden="true" />
                                    <span>Edit prompt</span>
                                  </button>
                                </>
                              ) : null}
                            </div>
                            {dt.thoughtFor != null ? (
                              <span>{thoughtLabel(dt.thoughtFor)}</span>
                            ) : null}
                          </div>
                        </>
                      ) : (
                        <div className="space-y-2">
                          <p className="text-[13px]" style={META}>
                            {dt.reason || "Couldn't answer that from this client's data."}
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              data-testid="ask-ai-retry-turn-btn"
                              disabled={isBusy}
                              onClick={() => void ask(dt.question)}
                              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium transition hover:opacity-85 disabled:opacity-45 cursor-pointer"
                              style={chipStyle}
                            >
                              <RotateCcw size={11} strokeWidth={2} aria-hidden="true" />
                              <span style={TEXT}>Retry</span>
                            </button>
                            <button
                              type="button"
                              data-testid="ask-ai-edit-prompt-btn"
                              disabled={isBusy}
                              onClick={() => editPrompt(dt.question)}
                              className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium transition hover:opacity-85 disabled:opacity-45 cursor-pointer"
                              style={{
                                background: "transparent",
                                color: "var(--spark-text-secondary)",
                                border: "1px solid var(--spark-border)",
                              }}
                            >
                              <Pencil size={11} strokeWidth={1.9} aria-hidden="true" />
                              <span>Edit prompt</span>
                            </button>
                          </div>
                        </div>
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
                          className="group inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11.5px] font-medium text-left transition hover:opacity-85 active:scale-[0.98] cursor-pointer"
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
                    className="max-w-[86%] rounded-lg rounded-br-sm px-3.5 py-2 text-[13.5px] leading-relaxed bg-spark-surface-2 text-spark-text"
                    style={userBubbleStyle}
                  >
                    {pendingData}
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
                    <SparkThinkingDots label={streamStatus || "Streaming answer…"} />
                    <AiMarkdown links={false}>{streamText}</AiMarkdown>
                  </div>
                ) : streamStatus ? (
                  <div
                    className="rounded-lg rounded-tl-sm px-3.5 py-3 text-[13px]"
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
              <>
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
                {" · "}
                <button
                  type="button"
                  onClick={() => editPrompt(retryPrompt)}
                  className="underline underline-offset-2 cursor-pointer"
                  style={{
                    ...META,
                    background: "transparent",
                    border: "none",
                    padding: 0,
                  }}
                >
                  Edit prompt
                </button>
              </>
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
                if (canAsk) void ask();
              }
            }}
            disabled={isBusy}
            placeholder={copy.placeholder}
            aria-label="Ask Spark"
            className="spark-no-inner-focus-ring flex-1 min-w-0 max-h-36 resize-none bg-transparent py-1 text-[13.5px] leading-snug outline-none disabled:opacity-60"
            style={{ color: "var(--spark-text)" }}
          />
          {speechCtor && !isBusy ? (
            <button
              type="button"
              data-testid="ask-ai-voice-mic-btn"
              onClick={toggleDictation}
              aria-pressed={dictating}
              aria-label={dictating ? "Stop voice dictation" : "Dictate question"}
              title={dictating ? "Stop voice dictation" : "Dictate question"}
              className="h-8 w-8 shrink-0 rounded-md inline-flex items-center justify-center transition hover:opacity-90 active:scale-95 cursor-pointer"
              style={
                dictating
                  ? {
                      background: "rgba(239, 90, 42, 0.14)",
                      color: "var(--spark-orange)",
                      border: "1px solid rgba(239, 90, 42, 0.45)",
                    }
                  : {
                      background: "transparent",
                      color: "var(--spark-text-secondary)",
                      border: "1px solid var(--spark-border)",
                    }
              }
            >
              {dictating ? (
                <MicOff size={14} strokeWidth={1.9} className="animate-pulse" aria-hidden="true" />
              ) : (
                <Mic size={14} strokeWidth={1.85} aria-hidden="true" />
              )}
            </button>
          ) : null}
          {isBusy ? (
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
