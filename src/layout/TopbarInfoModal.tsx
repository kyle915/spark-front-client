import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import SparkOverlay from "@/shared/SparkOverlay";
import { LeafTabs } from "@/motion/LeafTabs";
import { TOPBAR_SHORTCUTS } from "./topbarShortcuts";
import type { WhatsNewEntry } from "./whatsNewClientRecent";
import {
  groupConsecutiveWhatsNewEntries,
  humanizeWhatsNewTitle,
  parseWhatsNewBullet,
} from "./whatsNewFormat";

export interface TopbarInfoModalProps {
  panel: "whatsNew" | "shortcuts";
  isClient: boolean;
  onClose: () => void;
}

type AudienceFilter = "all" | "ops" | "client";

const ADMIN_AUDIENCE_OPTIONS: readonly {
  key: AudienceFilter;
  label: string;
}[] = [
  { key: "all", label: "All updates" },
  { key: "ops", label: "Team & Ops" },
  { key: "client", label: "Brand Portal" },
];

const WhatsNewContent: React.FC<{ isClient: boolean }> = ({ isClient }) => {
  const [entries, setEntries] = useState<WhatsNewEntry[] | null>(null);
  const [archiveLoaded, setArchiveLoaded] = useState(false);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [audience, setAudience] = useState<AudienceFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    let cancelled = false;
    setArchiveLoaded(false);
    setLoadingArchive(false);
    setAudience("all");
    setSearchQuery("");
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

  const visibleEntries = useMemo(() => {
    if (!entries) return [];
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (!isClient) {
        if (audience === "ops" && !entry.staffOnly) return false;
        if (audience === "client" && entry.staffOnly) return false;
      }
      if (!q) return true;
      const haystack = `${entry.date}\n${humanizeWhatsNewTitle(entry.title)}\n${entry.items.join("\n")}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, isClient, audience, searchQuery]);

  const groupedEntries = useMemo(
    () =>
      groupConsecutiveWhatsNewEntries(visibleEntries, {
        groupByAudience: !isClient,
      }),
    [visibleEntries, isClient],
  );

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
      {!isClient ? (
        <div
          data-testid="whats-new-admin-toolbar"
          className="mb-4 pb-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b"
          style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
        >
          <LeafTabs
            size="sm"
            ariaLabel="Release note audience"
            value={audience}
            onChange={setAudience}
            options={ADMIN_AUDIENCE_OPTIONS}
          />
          <div className="relative sm:w-52">
            <Search
              size={14}
              strokeWidth={1.75}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"
              style={{ color: "var(--spark-text-meta)" }}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search updates…"
              aria-label="Search release notes"
              className="spark-input w-full pl-8 pr-7 py-1.5 text-xs rounded-lg"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear release notes search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded hover:opacity-80 cursor-pointer"
                style={{ color: "var(--spark-text-meta)" }}
              >
                <X size={12} strokeWidth={2} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {visibleEntries.length === 0 ? (
        <div
          className="py-10 text-center text-sm"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No updates match &ldquo;{searchQuery.trim()}&rdquo;.
          {!archiveLoaded ? (
            <div className="mt-3">
              <button
                type="button"
                onClick={handleLoadEarlier}
                className="spark-btn-ghost px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Search earlier release notes
              </button>
            </div>
          ) : null}
        </div>
      ) : (
        <div
          className="divide-y"
          style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
        >
          {groupedEntries.map((group) => (
            <section
              key={group.key}
              className="py-4 first:pt-0 last:pb-0"
              style={{
                borderColor: "var(--spark-hairline, var(--spark-border))",
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium tab-num"
                  style={{
                    background: "var(--spark-surface-2)",
                    color: "var(--spark-text-meta)",
                    border:
                      "1px solid var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  {group.date}
                </span>
                {!isClient ? (
                  <span
                    className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium"
                    style={
                      group.staffOnly
                        ? {
                            background:
                              "color-mix(in srgb, var(--spark-ok-ink) 12%, transparent)",
                            color: "var(--spark-ok-ink)",
                            border:
                              "1px solid color-mix(in srgb, var(--spark-ok-ink) 26%, transparent)",
                          }
                        : {
                            background: "var(--spark-surface-2)",
                            color: "var(--spark-text-secondary)",
                            border:
                              "1px solid var(--spark-hairline, var(--spark-border))",
                          }
                    }
                  >
                    {group.staffOnly ? "Team & Ops" : "Brand Portal"}
                  </span>
                ) : null}
              </div>

              <div className="mt-2.5 space-y-4">
                {group.entries.map((entry) => {
                  const title = humanizeWhatsNewTitle(entry.title);
                  return (
                    <div key={entry.id}>
                      <h3
                        className="text-[15px] font-semibold leading-snug m-0 break-words [overflow-wrap:anywhere]"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {title}
                      </h3>
                      <ul className="mt-2 space-y-2 list-none pl-0 text-[13.5px] leading-[1.6]">
                        {entry.items.map((item, idx) => {
                          const parsed = parseWhatsNewBullet(item);
                          return (
                            <li
                              key={`${entry.id}-${idx}`}
                              className="relative pl-4 break-words [overflow-wrap:anywhere]"
                              style={{ color: "var(--spark-text-secondary)" }}
                            >
                              <span
                                aria-hidden="true"
                                className="absolute left-0 top-[0.62em] h-1.5 w-1.5 rounded-full"
                                style={{
                                  background: group.staffOnly
                                    ? "var(--spark-ok-ink)"
                                    : "var(--spark-text-meta)",
                                  opacity: group.staffOnly ? 0.8 : 0.55,
                                }}
                              />
                              {parsed.lead ? (
                                <>
                                  <strong
                                    className="font-semibold"
                                    style={{ color: "var(--spark-text)" }}
                                  >
                                    {parsed.lead}
                                  </strong>
                                  <span style={{ color: "var(--spark-text-meta)" }}>
                                    {" — "}
                                  </span>
                                  <span>{parsed.body}</span>
                                </>
                              ) : (
                                parsed.body
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {!archiveLoaded ? (
        <div
          className="mt-4 pt-4"
          style={{
            borderTop: "1px solid var(--spark-hairline, var(--spark-border))",
          }}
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
      size={panel === "whatsNew" ? "lg" : "md"}
      label={panel === "shortcuts" ? "Keyboard shortcuts" : "What's new"}
    >
      <div className="max-h-[82vh] flex flex-col overflow-hidden -mx-[1.35rem] -mt-[1.25rem] -mb-[1.15rem] rounded-[17px]">
        <div
          className="shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-b"
          style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
        >
          <div className="min-w-0">
            <h2
              className="text-lg font-semibold tracking-tight m-0"
              style={{ color: "var(--spark-text)" }}
            >
              {heading}
            </h2>
            {panel === "whatsNew" && !isClient ? (
              <p
                className="text-xs mt-0.5 m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Plain-language highlights across Ignite operations, field tools, and the brand portal.
              </p>
            ) : null}
          </div>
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

        <div className="relative flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto spark-scroll-thin px-6 pt-4 pb-8">
            {panel === "whatsNew" ? (
              <WhatsNewContent isClient={isClient} />
            ) : (
              <div
                className="divide-y"
                style={{
                  borderColor: "var(--spark-hairline, var(--spark-border))",
                }}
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
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-8"
            style={{
              background:
                "linear-gradient(to bottom, transparent, var(--spark-surface))",
            }}
          />
        </div>

        <div
          className="shrink-0 flex items-center justify-end gap-2 px-6 py-3 border-t"
          style={{
            borderColor: "var(--spark-border)",
            background: "var(--spark-surface)",
            boxShadow: "0 -6px 18px -14px rgba(0, 0, 0, 0.35)",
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
