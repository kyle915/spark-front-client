import { useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Link } from "react-router";
import {
  ArrowRight,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  Inbox,
  Mail,
} from "lucide-react";
import { PitchDeckQueriesBuyerPitchDecksQuery } from "@/api/queries/PitchDeckQueries";
import type { PitchDeckQueriesBuyerPitchDecksQuery as BuyerPitchDecksQueryType } from "@api/queries/__generated__/PitchDeckQueriesBuyerPitchDecksQuery.graphql";
import { UpdateBuyerInquiryStatusMutation } from "@/api/mutations/UpdateBuyerInquiryStatusMutation";
import type { UpdateBuyerInquiryStatusMutation as UpdateBuyerInquiryStatusMutationType } from "@api/mutations/__generated__/UpdateBuyerInquiryStatusMutation.graphql";
import { ProgramShareLinkQuery } from "@/api/queries/ProgramShareLinkQuery";
import type { ProgramShareLinkQuery as ProgramShareLinkQueryType } from "@api/queries/__generated__/ProgramShareLinkQuery.graphql";
import { useAlertStore } from "@/store/alertStore";
import { pitchPublicUrl, programPublicUrl } from "@/utils/publicHosts";
import {
  BUYER_INQUIRY_STATUS_OPTIONS,
  buildBuyerInquiryExpansionWaveUrl,
  buyerInquiryStatusLabel,
  buyerInquiryStatusStyle,
  normalizeBuyerInquiryStatus,
  type BuyerInquiryRow,
  type BuyerInquiryStatus,
} from "./buyerInquiryHelpers";

interface ViewedSharedItem {
  key: string;
  kind: "deck" | "program";
  title: string;
  subtitle: string | null;
  views: number;
  inquiries: number;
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

/**
 * Compact live buyer-deck & program-link view counter + Buyer Inquiries strip
 * for Client Home. Renders nothing until at least one active shared link has
 * been opened or a buyer submits an inquiry.
 */
export function SharedDeckEngagementStrip({
  tenantId,
  embedded = false,
  compactEmbedded = false,
}: {
  tenantId: string;
  embedded?: boolean;
  /** Suppress duplicate inner <h2> header when embedded inside ClientRecommendedActionsWorkbench. */
  compactEmbedded?: boolean;
}) {
  const decksData = useLazyLoadQuery<BuyerPitchDecksQueryType>(
    PitchDeckQueriesBuyerPitchDecksQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const programData = useLazyLoadQuery<ProgramShareLinkQueryType>(
    ProgramShareLinkQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );

  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitStatusUpdate] = useMutation<UpdateBuyerInquiryStatusMutationType>(
    UpdateBuyerInquiryStatusMutation,
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [inquiriesOpen, setInquiriesOpen] = useState<boolean>(false);
  const [statusOverrides, setStatusOverrides] = useState<
    Record<string, { status: BuyerInquiryStatus; statusUpdatedAt?: string | null; statusNote?: string }>
  >({});
  const [savingInquiryUuid, setSavingInquiryUuid] = useState<string | null>(null);

  const inquiries = useMemo<BuyerInquiryRow[]>(
    () =>
      (decksData.buyerInquiries ?? []).map((q) => {
        const override = statusOverrides[q.uuid];
        return {
          uuid: q.uuid,
          sourceKind: q.sourceKind,
          deckUuid: q.deckUuid,
          deckTitle: q.deckTitle,
          token: q.token,
          retailer: q.retailer,
          market: q.market,
          buyerName: q.buyerName,
          buyerEmail: q.buyerEmail,
          company: q.company,
          intent: q.intent,
          intentLabel: q.intentLabel,
          storesCount: q.storesCount,
          note: q.note,
          createdAt: q.createdAt,
          status: override?.status ?? q.status,
          statusUpdatedAt: override?.statusUpdatedAt ?? q.statusUpdatedAt,
          statusNote: override?.statusNote ?? q.statusNote,
        };
      }),
    [decksData.buyerInquiries, statusOverrides],
  );

  const handleInquiryStatusChange = (
    inquiryUuid: string,
    nextStatus: BuyerInquiryStatus,
    existingNote?: string | null,
  ) => {
    setSavingInquiryUuid(inquiryUuid);
    commitStatusUpdate({
      variables: {
        inquiryUuid,
        status: nextStatus,
        note: existingNote ?? null,
        tenantId,
      },
      onCompleted: (res, errors) => {
        setSavingInquiryUuid((curr) => (curr === inquiryUuid ? null : curr));
        const out = res?.updateBuyerInquiryStatus;
        if (errors?.length || !out?.ok) {
          showAlert(
            out?.error || errors?.[0]?.message || "Could not update inquiry status.",
            "error",
          );
          return;
        }
        setStatusOverrides((prev) => ({
          ...prev,
          [inquiryUuid]: {
            status: normalizeBuyerInquiryStatus(out.inquiry?.status ?? nextStatus),
            statusUpdatedAt: out.inquiry?.statusUpdatedAt ?? new Date().toISOString(),
            statusNote: out.inquiry?.statusNote ?? existingNote ?? "",
          },
        }));
        showAlert(
          `Inquiry marked ${buyerInquiryStatusLabel(out.inquiry?.status ?? nextStatus)}.`,
          "success",
        );
      },
      onError: () => {
        setSavingInquiryUuid((curr) => (curr === inquiryUuid ? null : curr));
        showAlert("Could not update inquiry status.", "error");
      },
    });
  };

  const items = useMemo<ViewedSharedItem[]>(() => {
    const now = Date.now();
    const out: ViewedSharedItem[] = [];

    for (const d of decksData.buyerPitchDecks ?? []) {
      if (d.revokedAt) continue;
      if (d.expiresAt) {
        const expMs = Date.parse(d.expiresAt);
        if (Number.isFinite(expMs) && expMs < now) continue;
      }
      const inqCount = d.inquiryCount ?? 0;
      if ((d.viewCount ?? 0) <= 0 && inqCount <= 0) continue;
      const context = [d.buyerName, d.retailerFilter, d.marketFilter]
        .filter(Boolean)
        .join(" · ");
      out.push({
        key: `deck:${d.uuid}`,
        kind: "deck",
        title: d.title || "Buyer pack",
        subtitle: context || null,
        views: d.viewCount,
        inquiries: inqCount,
        lastViewedAt: d.lastViewedAt ?? null,
        sortKey: d.lastInquiryAt || d.lastViewedAt || d.createdAt || "",
        url: pitchPublicUrl(d.token),
      });
    }

    const prog = programData.programShareLink;
    const progInquiries = inquiries.filter((q) => q.sourceKind === "program").length;
    if (
      prog?.enabled &&
      !prog.expired &&
      prog.token &&
      ((prog.views ?? 0) > 0 || progInquiries > 0)
    ) {
      out.push({
        key: `program:${prog.token}`,
        kind: "program",
        title: "Live program summary link",
        subtitle: "Always-current leave-behind",
        views: prog.views ?? 0,
        inquiries: progInquiries,
        lastViewedAt: prog.lastViewedAt ?? null,
        sortKey: prog.lastViewedAt || "",
        url: programPublicUrl(prog.token),
      });
    }

    out.sort((a, b) => {
      if (b.inquiries !== a.inquiries) return b.inquiries - a.inquiries;
      const cmp = b.sortKey.localeCompare(a.sortKey);
      if (cmp !== 0) return cmp;
      return b.views - a.views;
    });
    return out;
  }, [decksData.buyerPitchDecks, inquiries, programData.programShareLink]);

  if (items.length === 0 && inquiries.length === 0) {
    if (!embedded) return null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 py-1 text-xs" style={{ color: "var(--spark-text-meta)" }}>
        <span>No buyer pack opens or retail buyer inquiries recorded yet.</span>
        <Link
          to="/buyer-report?deck=1"
          className="font-medium underline underline-offset-2"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          Open buyer packs
        </Link>
      </div>
    );
  }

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
      className={embedded ? "space-y-3" : "spark-card p-4 sm:p-5 space-y-3"}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {compactEmbedded ? (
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
        ) : (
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
        )}

        <div className="flex items-center gap-2.5">
          {inquiries.length > 0 ? (
            <button
              type="button"
              onClick={() => setInquiriesOpen((v) => !v)}
              aria-expanded={inquiriesOpen}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer transition hover:opacity-90"
              style={{
                background: "var(--spark-ok-bg)",
                color: "var(--spark-ok-ink)",
                border: "1px solid var(--spark-ok-border)",
              }}
            >
              <Inbox size={12.5} strokeWidth={2} />
              <span className="tab-num">
                {inquiries.length} buyer{" "}
                {inquiries.length === 1 ? "inquiry" : "inquiries"}
              </span>
              {inquiriesOpen ? (
                <ChevronUp size={12.5} />
              ) : (
                <ChevronDown size={12.5} />
              )}
            </button>
          ) : null}

          <Link
            to="/buyer-report?deck=1"
            className="inline-flex items-center gap-1 text-xs font-medium no-underline transition hover:opacity-80"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            <span>Manage buyer packs</span>
            <ArrowRight size={12.5} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {inquiries.length > 0 && (inquiriesOpen || items.length === 0) ? (
        <div
          className="rounded-xl p-3.5 space-y-2.5"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-xs font-semibold"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Inbound buyer inquiries
            </span>
            <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Convert buyer interest directly into a demo wave
            </span>
          </div>
          <ul className="space-y-2 list-none p-0 m-0">
            {inquiries.slice(0, 6).map((inq) => {
              const rel = formatRelativeViewed(inq.createdAt);
              const waveUrl = buildBuyerInquiryExpansionWaveUrl(inq);
              const scopeName = inq.retailer || inq.company || "";
              const statusVal = normalizeBuyerInquiryStatus(inq.status);
              const statusStyle = buyerInquiryStatusStyle(statusVal);
              const statusSaving = savingInquiryUuid === inq.uuid;
              return (
                <li
                  key={inq.uuid}
                  className="rounded-xl p-3 flex flex-wrap items-start justify-between gap-3"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="px-2 py-0.5 rounded-md text-xs font-semibold"
                        style={statusStyle}
                      >
                        {buyerInquiryStatusLabel(statusVal)}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-md text-xs font-semibold"
                        style={{
                          background: "var(--spark-ok-bg)",
                          color: "var(--spark-ok-ink)",
                          border: "1px solid var(--spark-ok-border)",
                        }}
                      >
                        {inq.intentLabel}
                      </span>
                      <span
                        className="text-xs font-semibold"
                        style={{ color: "var(--spark-text)" }}
                      >
                        {inq.buyerName || "Retail buyer"}
                        {scopeName ? ` · ${scopeName}` : ""}
                      </span>
                      {inq.storesCount ? (
                        <span
                          className="text-xs font-medium tab-num"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          ({inq.storesCount} doors)
                        </span>
                      ) : null}
                      {rel ? (
                        <span
                          className="text-xs tab-num"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          · {rel}
                        </span>
                      ) : null}
                    </div>
                    {inq.note ? (
                      <p
                        className="text-xs m-0 leading-snug"
                        style={{ color: "var(--spark-text-secondary)" }}
                      >
                        “{inq.note}”
                      </p>
                    ) : null}
                    <p
                      className="text-xs m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {[inq.buyerEmail, inq.deckTitle].filter(Boolean).join(" · ")}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0 max-w-full">
                    <select
                      aria-label={`Pipeline status for ${inq.buyerName || "buyer inquiry"}`}
                      value={statusVal}
                      disabled={statusSaving}
                      onChange={(e) =>
                        handleInquiryStatusChange(
                          inq.uuid,
                          normalizeBuyerInquiryStatus(e.target.value),
                          inq.statusNote,
                        )
                      }
                      className="rounded-lg px-2 py-1 text-xs font-medium cursor-pointer disabled:opacity-60"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    >
                      {BUYER_INQUIRY_STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    {inq.buyerEmail ? (
                      <a
                        href={`mailto:${encodeURIComponent(inq.buyerEmail)}?subject=${encodeURIComponent(`Re: ${inq.deckTitle || "Sampling Expansion"}`)}`}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium no-underline transition hover:opacity-85"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text-secondary)",
                        }}
                      >
                        <Mail size={12} />
                        <span>Reply</span>
                      </a>
                    ) : null}
                    <Link
                      to={waveUrl}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold no-underline transition hover:opacity-90"
                      style={{
                        background: "var(--spark-text)",
                        color: "var(--spark-surface)",
                        border: "1px solid var(--spark-text)",
                      }}
                    >
                      <CalendarPlus size={12} />
                      <span>Plan Expansion Wave</span>
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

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
                    className="text-xs font-semibold tab-num px-1.5 py-0.5 rounded-md shrink-0"
                    style={{
                      background: "var(--spark-surface-2)",
                      color: "var(--spark-text-secondary)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    {item.views.toLocaleString("en-US")}{" "}
                    {item.views === 1 ? "view" : "views"}
                  </span>
                  {item.inquiries > 0 ? (
                    <span
                      className="text-xs font-semibold tab-num px-1.5 py-0.5 rounded-md shrink-0"
                      style={{
                        background: "var(--spark-ok-bg)",
                        color: "var(--spark-ok-ink)",
                        border: "1px solid var(--spark-ok-border)",
                      }}
                    >
                      {item.inquiries}{" "}
                      {item.inquiries === 1 ? "inquiry" : "inquiries"}
                    </span>
                  ) : null}
                </div>
                <p
                  className="text-xs m-0 mt-0.5 truncate"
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
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition hover:opacity-85 cursor-pointer"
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
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium no-underline transition hover:opacity-85"
                  style={{
                    background: "transparent",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text)",
                  }}
                >
                  <span>Open</span>
                  <ExternalLink size={12} strokeWidth={1.85} />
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
