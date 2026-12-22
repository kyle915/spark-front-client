import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  History,
  Maximize2,
  Minimize2,
  Plus,
  Trash2,
} from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  useReportingPeriodStore,
  type SharedReportingPeriod,
} from "@/store/reportingPeriodStore";
import {
  ASK_SPARK_WINDOW_OPTIONS,
  resolveAskSparkDateWindow,
} from "./AskSparkGroundingBar";
import type { AskSparkSizeToggle } from "./AskSparkPopoverFrame";
import { formatSessionTimestamp } from "./chatFormatters";

export interface AskSparkMenuThread {
  readonly conversationId: string;
  readonly title: string;
  readonly turnCount: number;
  readonly lastAt: string;
}

const ITEM =
  "w-full flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-xs font-medium text-left transition hover:bg-[var(--spark-surface-2)] disabled:opacity-45 cursor-pointer";
const ITEM_STYLE: React.CSSProperties = {
  background: "transparent",
  border: "none",
  color: "var(--spark-text)",
};
const META = { color: "var(--spark-text-meta)" } as const;
const ICON = { size: 13, strokeWidth: 1.85, "aria-hidden": true } as const;

/** Everything in the Ask Spark header that is not the title or close. */
export const AskSparkMenu: React.FC<{
  testIdPrefix: string;
  busy: boolean;
  switching?: boolean;
  threads: readonly AskSparkMenuThread[];
  activeThreadId: string | null;
  deletingThreadId: string | null;
  onOpenThread: (id: string) => void;
  onDeleteThread: (id: string) => void;
  onNewChat?: () => void;
  transcript: string;
  clear?: { label: string; confirmLabel: string; onConfirm: () => void };
  /** Recap and event questions are not date-scoped. */
  showDates?: boolean;
  size: AskSparkSizeToggle;
}> = ({
  testIdPrefix,
  busy,
  switching = false,
  threads,
  activeThreadId,
  deletingThreadId,
  onOpenThread,
  onDeleteThread,
  onNewChat,
  transcript,
  clear,
  showDates = true,
  size,
}) => {
  const [open, setOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const copyTimer = useRef<number | null>(null);
  const period = useReportingPeriodStore((s) => s.period);
  const setPeriod = useReportingPeriodStore((s) => s.setPeriod);

  const close = () => {
    setOpen(false);
    setConfirmClear(false);
  };
  useDismissableLayer(open, close, ref, { priority: LAYER_PRIORITY.POPOVER });

  useEffect(
    () => () => {
      if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
    },
    [],
  );

  const copyThread = async () => {
    try {
      await navigator.clipboard.writeText(transcript);
      setCopied(true);
      if (copyTimer.current != null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard denied */
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        data-testid={`${testIdPrefix}-menu-btn`}
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-busy={switching || undefined}
        aria-label="Chat history and options"
        title="Chat history and options"
        className="spark-focus-ring inline-flex h-7 w-7 items-center justify-center rounded-[8px] transition hover:bg-[var(--spark-surface-2)] cursor-pointer"
        style={{ background: "transparent", border: "none", color: "var(--spark-text-secondary)" }}
      >
        <History size={15} strokeWidth={1.85} aria-hidden="true" />
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="Chat history and options"
          className="spark-popover absolute right-0 top-full mt-1.5 w-72 max-w-[calc(100vw-3rem)] max-h-[min(400px,56dvh)] overflow-y-auto spark-scroll-thin rounded-[14px] p-1.5 z-50"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
            boxShadow: "var(--spark-elev-2)",
          }}
        >
          {onNewChat ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onNewChat();
                close();
              }}
              className={ITEM}
              style={ITEM_STYLE}
            >
              <Plus {...ICON} />
              New chat
            </button>
          ) : null}
          {transcript.trim() ? (
            <button
              type="button"
              data-testid="ask-spark-copy-thread-btn"
              disabled={busy}
              onClick={() => void copyThread()}
              className={ITEM}
              style={ITEM_STYLE}
            >
              {copied ? <Check {...ICON} /> : <Copy {...ICON} />}
              {copied ? "Copied" : "Copy thread"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              size.toggle();
              close();
            }}
            className={`${ITEM} hidden md:flex`}
            style={ITEM_STYLE}
          >
            {size.expanded ? <Minimize2 {...ICON} /> : <Maximize2 {...ICON} />}
            {size.label}
          </button>
          {showDates ? (
            <label
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
              style={META}
            >
              If I don&apos;t name dates
              <select
                value={resolveAskSparkDateWindow(period).reportingPeriod}
                onChange={(e) => setPeriod(e.target.value as SharedReportingPeriod)}
                className="rounded-[8px] px-2 py-1 text-xs"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                {ASK_SPARK_WINDOW_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.longLabel}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {threads.length > 0 ? (
            <div
              className="mt-1 pt-1"
              style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
            >
              <p className="px-2.5 py-1 text-xs m-0" style={META}>
                Past chats
              </p>
              {threads.map((t) => {
                const active = t.conversationId === activeThreadId;
                const ts = formatSessionTimestamp(t.lastAt);
                const title = t.title || "Untitled chat";
                return (
                  <div
                    key={t.conversationId}
                    className="flex items-center gap-1 rounded-[8px]"
                    style={{ background: active ? "var(--spark-surface-2)" : undefined }}
                  >
                    <button
                      type="button"
                      disabled={busy || switching}
                      aria-current={active || undefined}
                      onClick={() => {
                        onOpenThread(t.conversationId);
                        close();
                      }}
                      className={`${ITEM} min-w-0 flex-1`}
                      style={ITEM_STYLE}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{title}</span>
                        <span className="block font-normal tab-num" style={META}>
                          {t.turnCount} {t.turnCount === 1 ? "turn" : "turns"}
                          {ts ? ` · ${ts}` : ""}
                        </span>
                      </span>
                      {active ? <Check {...ICON} className="shrink-0" /> : null}
                    </button>
                    <button
                      type="button"
                      data-testid={`${testIdPrefix}-delete-thread-${t.conversationId}`}
                      disabled={busy || deletingThreadId === t.conversationId}
                      onClick={() => onDeleteThread(t.conversationId)}
                      className="shrink-0 inline-flex h-7 w-7 items-center justify-center rounded-[8px] transition hover:bg-[rgba(var(--spark-ink-rgb),0.08)] disabled:opacity-40 cursor-pointer"
                      style={{ ...META, background: "transparent", border: "none" }}
                      aria-label={`Delete chat ${title}`}
                      title="Delete chat"
                    >
                      <Trash2 {...ICON} />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}

          {clear ? (
            <div
              className="mt-1 pt-1"
              style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
            >
              {confirmClear ? (
                <div className="flex items-center gap-2 px-1">
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-confirm-clear-btn`}
                    disabled={busy}
                    onClick={() => {
                      clear.onConfirm();
                      close();
                    }}
                    className="flex-1 rounded-[8px] px-2.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-45"
                    style={{
                      background: "transparent",
                      border: "1px solid currentColor",
                      color: "var(--spark-flag-ink, var(--spark-orange))",
                    }}
                  >
                    {clear.confirmLabel}
                  </button>
                  <button
                    type="button"
                    data-testid={`${testIdPrefix}-cancel-clear-btn`}
                    onClick={() => setConfirmClear(false)}
                    className="flex-1 rounded-[8px] px-2.5 py-2 text-xs font-medium cursor-pointer"
                    style={{
                      background: "transparent",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                    }}
                  >
                    Keep
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-clear-btn`}
                  disabled={busy}
                  onClick={() => setConfirmClear(true)}
                  className={ITEM}
                  style={ITEM_STYLE}
                >
                  <Trash2 {...ICON} />
                  {clear.label}
                </button>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default AskSparkMenu;
