import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import SparkOverlay from "@/shared/SparkOverlay";
import { TOPBAR_SHORTCUTS } from "./topbarShortcuts";
import type { WhatsNewEntry } from "./whatsNewClientRecent";

export interface TopbarInfoModalProps {
  panel: "whatsNew" | "shortcuts";
  isClient: boolean;
  onClose: () => void;
}

const WhatsNewContent: React.FC<{ isClient: boolean }> = ({ isClient }) => {
  const [entries, setEntries] = useState<WhatsNewEntry[] | null>(null);
  const [archiveLoaded, setArchiveLoaded] = useState(false);
  const [loadingArchive, setLoadingArchive] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setArchiveLoaded(false);
    setLoadingArchive(false);
    const loader = isClient
      ? import("./whatsNewClientRecent").then((mod) => mod.RECENT_CLIENT_WHATS_NEW)
      : import("./whatsNewRecent").then((mod) => mod.recentWhatsNewFor(false));
    void loader
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch(() => {
        if (!cancelled) setEntries([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isClient]);

  const handleLoadEarlier = () => {
    if (archiveLoaded || loadingArchive) return;
    setLoadingArchive(true);
    const loader = isClient
      ? import("./whatsNewClient").then((mod) => mod.CLIENT_WHATS_NEW)
      : import("./whatsNew").then((mod) => mod.whatsNewFor(false));
    void loader
      .then((fullList) => {
        setEntries(fullList);
        setArchiveLoaded(true);
      })
      .catch(() => {
        /* keep recent entries visible */
      })
      .finally(() => {
        setLoadingArchive(false);
      });
  };

  if (entries === null) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading release notes">
        <div className="skeleton-block h-4 w-32 rounded" />
        <div className="skeleton-block h-16 w-full rounded-lg" />
        <div className="skeleton-block h-16 w-full rounded-lg" />
      </div>
    );
  }

  return (
    <>
      <div
        className="divide-y"
        style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
      >
        {entries.map((entry) => (
          <section
            key={entry.id}
            className="py-4 first:pt-0 last:pb-0"
            style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
          >
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium tab-num"
              style={{
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-meta)",
                border: "1px solid var(--spark-hairline, var(--spark-border))",
              }}
            >
              {entry.date}
            </span>
            <h3
              className="text-[15px] font-semibold mt-1.5 m-0"
              style={{ color: "var(--spark-text)" }}
            >
              {entry.title}
            </h3>
            <ul className="mt-2 space-y-1.5 list-disc pl-5 text-sm leading-relaxed">
              {entry.items.map((item) => (
                <li key={item} style={{ color: "var(--spark-text-secondary)" }}>
                  {item}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {!archiveLoaded ? (
        <div
          className="mt-4 pt-4"
          style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
        >
          <button
            type="button"
            data-testid="whats-new-load-archive-btn"
            disabled={loadingArchive}
            onClick={handleLoadEarlier}
            className="spark-btn-ghost px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {loadingArchive
              ? "Loading earlier release notes…"
              : "Show earlier release notes"}
          </button>
        </div>
      ) : null}
    </>
  );
};

export const TopbarInfoModal: React.FC<TopbarInfoModalProps> = ({
  panel,
  isClient,
  onClose,
}) => {
  if (typeof document === "undefined") return null;
  const heading =
    panel === "whatsNew" ? "What's new in Spark" : "Keyboard shortcuts";
  return createPortal(
    <SparkOverlay
      open={true}
      onClose={onClose}
      size="md"
      label={panel === "shortcuts" ? "Keyboard shortcuts" : "What's new"}
    >
      <div className="max-h-[80vh] flex flex-col overflow-hidden -mx-[1.35rem] -mt-[1.25rem] -mb-[1.15rem] rounded-[17px]">
        <div
          className="shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-b"
          style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
        >
          <h2
            className="text-lg font-semibold tracking-tight m-0"
            style={{ color: "var(--spark-text)" }}
          >
            {heading}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={
              panel === "whatsNew"
                ? "Close what's new"
                : "Close keyboard shortcuts"
            }
            className="spark-focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition hover:opacity-80 cursor-pointer"
            style={{
              background: "var(--spark-surface-2)",
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <X size={15} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto spark-scroll-thin px-6 py-4">
          {panel === "whatsNew" ? (
            <WhatsNewContent isClient={isClient} />
          ) : (
            <div
              className="divide-y"
              style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
            >
              {TOPBAR_SHORTCUTS.map((group) => (
                <section
                  key={group.scope}
                  className="py-3.5 first:pt-0 last:pb-0"
                  style={{
                    borderColor: "var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <p
                    className="text-xs font-medium m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {group.scope}
                  </p>
                  <div className="mt-2 space-y-1.5">
                    {group.keys.map(([key, what]) => (
                      <div
                        key={key}
                        className="flex items-center justify-between gap-4 text-sm"
                      >
                        <span style={{ color: "var(--spark-text-secondary)" }}>
                          {what}
                        </span>
                        <kbd
                          className="text-xs px-2 py-0.5 rounded-md shrink-0 tab-num"
                          style={{
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-border)",
                            color: "var(--spark-text)",
                          }}
                        >
                          {key}
                        </kbd>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>

        <div
          className="shrink-0 flex items-center justify-end gap-2 px-6 py-3 border-t"
          style={{
            borderColor: "var(--spark-hairline, var(--spark-border))",
            background: "var(--spark-surface)",
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer transition hover:opacity-90"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
          >
            Close
          </button>
        </div>
      </div>
    </SparkOverlay>,
    document.body,
  );
};

export default TopbarInfoModal;
