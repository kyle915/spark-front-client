import { useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { Link } from "react-router";
import { ArrowRight, Check, Copy, ExternalLink, Eye } from "lucide-react";
import { PitchDeckQueriesBuyerPitchDecksQuery } from "@/api/queries/PitchDeckQueries";
import type { PitchDeckQueriesBuyerPitchDecksQuery as BuyerPitchDecksQueryType } from "@api/queries/__generated__/PitchDeckQueriesBuyerPitchDecksQuery.graphql";
import { ProgramShareLinkQuery } from "@/api/queries/ProgramShareLinkQuery";
import type { ProgramShareLinkQuery as ProgramShareLinkQueryType } from "@api/queries/__generated__/ProgramShareLinkQuery.graphql";
import { programLinkUrl } from "@/public/program/programShare";

interface ViewedSharedItem {
  key: string;
  kind: "deck" | "program";
  title: string;
  subtitle: string | null;
  views: number;
  lastViewedAt: string | null;
  sortKey: string;
  url: string;
}

function formatRelativeViewed(iso: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const diffMin = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 14) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function publicOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin;
  }
  return "https://client.igniteproductions.co";
}

/**
 * Compact live buyer-deck & program-link view counter strip for Client Home.
 * Renders nothing until at least one active shared link has been opened so
 * brands that haven't shared decks yet keep a zero-clutter overview.
 */
export function SharedDeckEngagementStrip({
  tenantId,
}: {
  tenantId: string;
}) {
  const decksData = useLazyLoadQuery<BuyerPitchDecksQueryType>(
    PitchDeckQueriesBuyerPitchDecksQuery,
    {},
    { fetchPolicy: "store-or-network" },
  );
  const programData = useLazyLoadQuery<ProgramShareLinkQueryType>(
    ProgramShareLinkQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const items = useMemo<ViewedSharedItem[]>(() => {
    const origin = publicOrigin();
    const now = Date.now();
    const out: ViewedSharedItem[] = [];

    for (const d of decksData.buyerPitchDecks ?? []) {
      if (d.revokedAt) continue;
      if (d.expiresAt) {
        const expMs = Date.parse(d.expiresAt);
        if (Number.isFinite(expMs) && expMs < now) continue;
      }
      if ((d.viewCount ?? 0) <= 0) continue;
      const context = [d.buyerName, d.retailerFilter, d.marketFilter]
        .filter(Boolean)
        .join(" · ");
      out.push({
        key: `deck:${d.uuid}`,
        kind: "deck",
        title: d.title || "Buyer Pitch Deck",
        subtitle: context || null,
        views: d.viewCount,
        lastViewedAt: d.lastViewedAt ?? null,
        sortKey: d.lastViewedAt || d.createdAt || "",
        url: `${origin.replace(/\/$/, "")}/pitch/${encodeURIComponent(d.token)}`,
      });
    }

    const prog = programData.programShareLink;
    if (prog?.enabled && !prog.expired && prog.token && (prog.views ?? 0) > 0) {
      out.push({
        key: `program:${prog.token}`,
        kind: "program",
        title: "Live program summary link",
        subtitle: "Always-current leave-behind",
        views: prog.views,
        lastViewedAt: prog.lastViewedAt ?? null,
        sortKey: prog.lastViewedAt || "",
        url: programLinkUrl(origin, prog.token),
      });
    }

    out.sort((a, b) => {
      const cmp = b.sortKey.localeCompare(a.sortKey);
      if (cmp !== 0) return cmp;
      return b.views - a.views;
    });
    return out;
  }, [decksData.buyerPitchDecks, programData.programShareLink]);

  if (items.length === 0) return null;

  const totalViews = items.reduce((sum, item) => sum + item.views, 0);
  const topItems = items.slice(0, 3);

  const handleCopy = async (item: ViewedSharedItem) => {
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedKey(item.key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === item.key ? null : prev));
      }, 1800);
    } catch {
      /* ignore clipboard denial */
    }
  };

  return (
    <section
      aria-label="Shared deck engagement"
      className="rounded-2xl p-4 sm:p-5 space-y-3"
      style={{
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="inline-flex items-center justify-center w-7 h-7 rounded-lg shrink-0"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
            aria-hidden
          >
            <Eye size={14} strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <h2
              className="text-sm font-semibold m-0 truncate"
              style={{ color: "var(--spark-text)" }}
            >
              Shared deck engagement
            </h2>
            <p
              className="text-xs m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <span className="tab-num font-semibold" style={{ color: "var(--spark-text-secondary)" }}>
                {totalViews.toLocaleString("en-US")}
              </span>{" "}
              total {totalViews === 1 ? "open" : "opens"} across{" "}
              {items.length} active {items.length === 1 ? "share link" : "share links"}
            </p>
          </div>
        </div>

        <Link
          to="/buyer-report?deck=1"
          className="inline-flex items-center gap-1 text-xs font-medium no-underline transition hover:opacity-80"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <span>Manage decks</span>
          <ArrowRight size={12.5} strokeWidth={2} aria-hidden="true" />
        </Link>
      </div>

      <ul className="divide-y list-none p-0 m-0" style={{ borderColor: "var(--spark-border)" }}>
        {topItems.map((item) => {
          const lastRel = formatRelativeViewed(item.lastViewedAt);
          const isCopied = copiedKey === item.key;
          return (
            <li
              key={item.key}
              className="py-2.5 first:pt-1 last:pb-0 flex flex-wrap items-center justify-between gap-2.5"
              style={{ borderColor: "var(--spark-border)" }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="text-[13px] font-medium truncate"
                    style={{ color: "var(--spark-text)" }}
                  >
                    {item.title}
                  </span>
                  <span
                    className="text-[11px] font-semibold tab-num px-1.5 py-0.5 rounded-md shrink-0"
                    style={{
                      background: "var(--spark-surface-2)",
                      color: "var(--spark-text-secondary)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    {item.views.toLocaleString("en-US")}{" "}
                    {item.views === 1 ? "view" : "views"}
                  </span>
                </div>
                <p
                  className="text-[11.5px] m-0 mt-0.5 truncate"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {[item.subtitle, lastRel ? `Last viewed ${lastRel}` : null]
                    .filter(Boolean)
                    .join(" · ") || "Active share link"}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopy(item)}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition hover:opacity-85 cursor-pointer"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-secondary)",
                  }}
                >
                  {isCopied ? (
                    <Check size={12} strokeWidth={2.1} />
                  ) : (
                    <Copy size={12} strokeWidth={1.85} />
                  )}
                  <span>{isCopied ? "Copied" : "Copy link"}</span>
                </button>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11.5px] font-medium no-underline transition hover:opacity-85"
                  style={{
                    background: "transparent",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                  }}
                >
                  <span>Open</span>
                  <ExternalLink size={11.5} strokeWidth={1.85} />
                </a>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default SharedDeckEngagementStrip;
