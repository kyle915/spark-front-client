import React, { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  Rss,
  X,
} from "lucide-react";
import SparkOverlay from "@/shared/SparkOverlay";
import SparkConfirm from "@/shared/SparkConfirm";
import { useAlertStore } from "@/store/alertStore";
import {
  fetchCalendarFeedInfo,
  rotateCalendarFeedToken,
  type CalendarFeedInfo,
} from "./calendarFeedClient";

export interface CalendarSubscribeModalProps {
  open: boolean;
  onClose: () => void;
  tenantId: string | null;
}

export const CalendarSubscribeModal: React.FC<CalendarSubscribeModalProps> = ({
  open,
  onClose,
  tenantId,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [feed, setFeed] = useState<CalendarFeedInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [rotating, setRotating] = useState(false);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const info = await fetchCalendarFeedInfo(tenantId, "tenant");
      setFeed(info);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Couldn't load calendar feed link.",
      );
      setFeed(null);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    if (!open) {
      setCopied(false);
      setConfirmResetOpen(false);
      return;
    }
    void loadFeed();
  }, [open, loadFeed]);

  const handleCopy = async () => {
    if (!feed?.icsUrl) return;
    try {
      await navigator.clipboard.writeText(feed.icsUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showAlert("Couldn't copy link — select the URL field to copy manually.", "warning");
    }
  };

  const handleConfirmRotate = async () => {
    setRotating(true);
    try {
      const updated = await rotateCalendarFeedToken(tenantId, "tenant");
      setFeed(updated);
      setCopied(false);
      setConfirmResetOpen(false);
      showAlert(
        `Calendar feed link reset (v${updated.tokenVersion}). Older links are now inactive.`,
        "success",
      );
    } catch (e) {
      showAlert(
        e instanceof Error ? e.message : "Couldn't reset calendar feed link.",
        "error",
      );
    } finally {
      setRotating(false);
    }
  };

  return (
    <>
      <SparkOverlay
        open={open}
        onClose={onClose}
        size="md"
        saving={rotating}
        label="Subscribe or sync Spark calendar"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p
                className="mono text-[10px] uppercase tracking-[0.16em]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                LIVE CALENDAR FEED
                {feed ? ` · V${feed.tokenVersion}` : ""}
              </p>
              <h2
                className="display text-lg font-bold mt-0.5"
                style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
              >
                Subscribe / Sync Calendar
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close calendar subscribe dialog"
              className="w-8 h-8 rounded-lg grid place-items-center cursor-pointer transition spark-row-hover"
              style={{
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
              }}
            >
              <X size={15} strokeWidth={1.9} />
            </button>
          </div>

          <p className="text-xs leading-relaxed" style={{ color: "var(--spark-text-secondary)" }}>
            This live feed stays synced automatically as shifts are added or rescheduled, and
            respects distributor territory scope when applicable.
          </p>

          {loading ? (
            <div
              className="rounded-xl p-4 space-y-2.5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
              aria-busy="true"
            >
              <div className="skeleton-block h-9 w-full" />
              <div className="skeleton-block h-9 w-full" />
              <div className="skeleton-block h-8 w-2/3" />
            </div>
          ) : error ? (
            <div
              className="rounded-xl p-4 space-y-3 text-xs"
              style={{
                background: "var(--spark-danger-bg, rgba(239, 90, 42, 0.08))",
                border: "1px solid var(--spark-danger-border, var(--spark-border))",
                color: "var(--spark-danger-ink, var(--spark-orange))",
              }}
            >
              <p className="m-0 font-medium">{error}</p>
              <button
                type="button"
                onClick={() => void loadFeed()}
                className="spark-btn-ghost text-xs px-3 py-1.5 rounded-lg cursor-pointer"
              >
                Try again
              </button>
            </div>
          ) : feed ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={feed.webcalUrl}
                  className="spark-btn-primary px-3.5 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 no-underline transition hover:opacity-90"
                >
                  <Calendar size={14} strokeWidth={2} />
                  Subscribe in Apple / Outlook
                </a>
                <a
                  href={feed.googleCalendarUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="spark-btn-ghost px-3.5 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 no-underline transition"
                  style={{
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                    background: "var(--spark-surface-2)",
                  }}
                >
                  <ExternalLink size={14} strokeWidth={1.9} />
                  Add to Google Calendar
                </a>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="spark-calendar-ics-url"
                  className="block mono text-[10px] uppercase tracking-[0.14em]"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Live .ics feed URL
                </label>
                <div className="flex items-stretch gap-2">
                  <input
                    id="spark-calendar-ics-url"
                    type="text"
                    readOnly
                    value={feed.icsUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="mono text-[11px] px-3 py-2 rounded-xl flex-1 min-w-0 outline-none"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="px-3 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
                    style={
                      copied
                        ? {
                            background: "var(--spark-ok-bg)",
                            border: "1px solid var(--spark-ok-border)",
                            color: "var(--spark-ok-ink)",
                          }
                        : {
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }
                    }
                  >
                    {copied ? <Check size={13} strokeWidth={2.2} /> : <Copy size={13} strokeWidth={1.9} />}
                    {copied ? "Copied" : "Copy .ics feed URL"}
                  </button>
                </div>
              </div>

              <div
                className="pt-3 flex flex-wrap items-center justify-between gap-2"
                style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
              >
                <span
                  className="inline-flex items-center gap-1.5 text-[11px]"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  <Rss size={12} strokeWidth={1.9} />
                  Private tokenized link — reset anytime if shared unintentionally.
                </span>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  disabled={rotating}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                  style={{
                    background: "transparent",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  <RefreshCw size={12} strokeWidth={1.9} />
                  Reset feed link
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </SparkOverlay>

      {confirmResetOpen ? (
        <SparkConfirm
          title="Reset calendar feed link?"
          body="This generates a new private feed URL and immediately disables the previous link for anyone subscribed to it."
          confirmLabel="Hold to reset link"
          tone="danger"
          busy={rotating}
          onConfirm={() => void handleConfirmRotate()}
          onCancel={() => setConfirmResetOpen(false)}
        />
      ) : null}
    </>
  );
};

export default CalendarSubscribeModal;
