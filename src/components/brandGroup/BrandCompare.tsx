import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  ArrowDownUp,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  MapPin,
  Printer,
  Receipt,
  TrendingUp,
  X,
} from "lucide-react";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { BrandGroupAccessQuery } from "@/api/queries/BrandGroupAccessQuery";
import type { BrandGroupAccessQuery as BrandGroupAccessQueryType } from "@api/queries/__generated__/BrandGroupAccessQuery.graphql";
import { SetBrandGroupAccessMutation } from "@/api/mutations/SetBrandGroupAccessMutation";
import type { SetBrandGroupAccessMutation as SetBrandGroupAccessMutationType } from "@api/mutations/__generated__/SetBrandGroupAccessMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import { InkSwitch } from "@/motion/InkSwitch";
export { BrandViewSwitch } from "./BrandViewSwitch";

const LazySparkOverlay = lazy(() => import("@/shared/SparkOverlay"));
import {
  buildGoogleMapsStoreUrl,
  buildPortfolioCsv,
  computePortfolioRollup,
  computePortfolioVelocityBaseline,
  enrichPortfolioBrandRows,
  enrichPortfolioStoreRows,
  formatPortfolioDateTime,
  formatPortfolioQbrBrief,
  formatUsdFromCents,
  sortPortfolioBrandRows,
  sortPortfolioStoreRows,
  type BrandGroupPortfolioData,
  type PortfolioBrandSortKey,
  type PortfolioSortDir,
  type PortfolioStoreSortKey,
} from "./portfolioHelpers";

const META = { color: "var(--spark-text-meta)" } as const;
const SECONDARY = { color: "var(--spark-text-secondary)" } as const;

const PORTFOLIO_QUERY = `
  query BrandGroupPortfolioQuery(
    $tenantId: ID!
    $startDate: Date
    $endDate: Date
    $coActivationsOnly: Boolean!
  ) {
    brandGroupPortfolio(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      coActivationsOnly: $coActivationsOnly
    ) {
      groupPk
      groupName
      startDate
      endDate
      compare {
        groupPk
        groupName
        startDate
        endDate
        coActivationsOnly
        activations
        coActivations
        notes
        brands {
          tenantPk
          name
          recaps
          retailRecaps
          otherRecaps
          coActivationRecaps
          consumersSampled
          unitsSold
          conversionPct
        }
      }
      brandFinancials {
        tenantPk
        name
        openRequests
        upcomingEvents
        invoicedCents
        outstandingCents
        overdueCents
      }
      upcomingEvents {
        eventUuid
        tenantPk
        brandName
        name
        address
        city
        state
        startsAt
        endsAt
        status
        latitude
        longitude
      }
      mapStores {
        storeName
        address
        city
        state
        latitude
        longitude
        brandNames
        eventsCount
        unitsSold
        consumersSampled
        conversionPct
      }
      recentPhotos {
        url
        thumbUrl
        brandName
        storeName
        eventDate
        caption
      }
      qbrHighlights
    }
  }
`;

type Period = "30" | "90" | "ytd" | "all" | "custom";
type PortfolioTab = "overview" | "schedule" | "photos" | "billing";

const PERIODS: { key: Exclude<Period, "custom">; label: string }[] = [
  { key: "30", label: "30D" },
  { key: "90", label: "90D" },
  { key: "ytd", label: "YTD" },
  { key: "all", label: "All time" },
];

const PERIOD_TAB_OPTIONS: readonly LeafTabOption<Period>[] = [
  ...PERIODS,
  { key: "custom", label: "Custom" },
];

const iso = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const periodRange = (
  p: Period,
  customStart: string,
  customEnd: string,
): { startDate: string | null; endDate: string | null } => {
  const today = new Date();
  switch (p) {
    case "30":
    case "90": {
      const start = new Date(today);
      start.setDate(today.getDate() - Number(p));
      return { startDate: iso(start), endDate: iso(today) };
    }
    case "ytd":
      return { startDate: `${today.getFullYear()}-01-01`, endDate: iso(today) };
    case "all":
      return { startDate: null, endDate: null };
    case "custom":
      return {
        startDate: customStart.trim() || null,
        endDate: customEnd.trim() || null,
      };
    default: {
      const unreachable: never = p;
      return unreachable;
    }
  }
};

const fmt = (n: number) => n.toLocaleString();

function KpiCard({
  label,
  value,
  sub,
  tone = "default",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "warn" | "ok";
}) {
  const subColor =
    tone === "warn"
      ? "var(--spark-danger-ink, var(--spark-orange))"
      : tone === "ok"
        ? "var(--spark-ok-ink)"
        : "var(--spark-text-meta)";
  return (
    <div className="spark-card p-4">
      <p className="text-xs font-medium mb-1" style={META}>
        {label}
      </p>
      <p className="tab-num text-2xl font-bold leading-none">{value}</p>
      {sub ? (
        <p className="text-[11px] mt-1.5 font-medium" style={{ color: subColor }}>
          {sub}
        </p>
      ) : null}
    </div>
  );
}

function AccessManager({ tenantId }: { tenantId: string }) {
  const { showAlert } = useAlertStore();
  const [fetchKey, setFetchKey] = useState(0);
  const data = useLazyLoadQuery<BrandGroupAccessQueryType>(
    BrandGroupAccessQuery,
    { tenantId },
    {
      fetchPolicy: fetchKey === 0 ? "store-or-network" : "network-only",
      fetchKey,
    },
  );
  const [commit, busy] = useMutation<SetBrandGroupAccessMutationType>(SetBrandGroupAccessMutation);
  const [email, setEmail] = useState("");

  const save = (target: string, granted: boolean) =>
    commit({
      variables: { tenantId, email: target.trim(), granted },
      onCompleted: (_, errors) => {
        if (errors?.length) {
          showAlert(errors[0].message, "error");
          return;
        }
        if (granted) setEmail("");
        setFetchKey((k) => k + 1);
        showAlert(granted ? "Portfolio access granted" : "Portfolio access removed", "success");
      },
      onError: (e) => showAlert(e.message, "error"),
    });

  return (
    <div className="spark-card p-5 print:hidden">
      <p className="mono text-[10px] mb-1" style={{ letterSpacing: "0.18em", ...META }}>
        WHO CAN ACCESS PORTFOLIO PORTAL
      </p>
      <p className="text-[12px] mb-3" style={META}>
        Ignite staff always see this portal. Brand executives and distributors see it when granted
        access below.
      </p>
      <ul className="space-y-1.5 mb-3">
        {data.brandGroupAccess.length === 0 ? (
          <li className="text-sm" style={META}>
            No brand contacts granted yet.
          </li>
        ) : (
          data.brandGroupAccess.map((g) => (
            <li key={g.userPk} className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate">
                {g.name || g.email}
                {g.name ? (
                  <span className="ml-2" style={META}>
                    {g.email}
                  </span>
                ) : null}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => save(g.email, false)}
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs cursor-pointer"
              >
                Remove
              </button>
            </li>
          ))
        )}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (email.trim()) save(email, true);
        }}
      >
        <input
          type="email"
          className="spark-input px-3 py-1.5 rounded-lg text-sm flex-1 min-w-0 outline-none"
          placeholder="executive@brand.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button
          type="submit"
          disabled={busy || !email.trim()}
          className="spark-btn-primary px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
        >
          Grant
        </button>
      </form>
    </div>
  );
}

/** Multi-Brand & Distributor Executive Portfolio Portal. */
export function BrandComparePanel({
  tenantId,
  canManageAccess,
}: {
  tenantId: string;
  canManageAccess: boolean;
}) {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [period, setPeriod] = useState<Period>("90");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [coOnly, setCoOnly] = useState(false);
  const [activeTab, setActiveTab] = useState<PortfolioTab>("overview");

  const [portfolio, setPortfolio] = useState<BrandGroupPortfolioData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters for Tab 2 & Tab 3 + Table Sorting & QBR Brief
  const [scheduleBrandFilter, setScheduleBrandFilter] = useState("");
  const [scheduleStateFilter, setScheduleStateFilter] = useState("");
  const [photoBrandFilter, setPhotoBrandFilter] = useState("");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [brandSortKey, setBrandSortKey] =
    useState<PortfolioBrandSortKey>("unitsSold");
  const [brandSortDir, setBrandSortDir] = useState<PortfolioSortDir>("desc");
  const [storeSortKey, setStoreSortKey] =
    useState<PortfolioStoreSortKey>("unitsSold");
  const [storeSortDir, setStoreSortDir] = useState<PortfolioSortDir>("desc");
  const [qbrBriefCopied, setQbrBriefCopied] = useState(false);

  const range = useMemo(
    () => periodRange(period, customStart, customEnd),
    [period, customStart, customEnd],
  );

  const fetchPortfolio = useCallback(async (force = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await executeAuthenticatedGraphQL<{
        brandGroupPortfolio?: BrandGroupPortfolioData | null;
      }>(
        PORTFOLIO_QUERY,
        {
          tenantId,
          startDate: range.startDate,
          endDate: range.endDate,
          coActivationsOnly: coOnly,
        },
        { operationKind: "query", ...(force ? { bypassCache: true } : {}) },
      );
      if (res.errors?.length) {
        throw new Error(res.errors[0].message || "Couldn't load portfolio data.");
      }
      setPortfolio(res.data?.brandGroupPortfolio ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load portfolio portal.");
      setPortfolio(null);
    } finally {
      setLoading(false);
    }
  }, [tenantId, range.startDate, range.endDate, coOnly]);

  useEffect(() => {
    void fetchPortfolio(false);
  }, [fetchPortfolio]);

  const enrichedBrands = useMemo(
    () =>
      portfolio
        ? enrichPortfolioBrandRows(
            portfolio.compare.brands,
            portfolio.brandFinancials,
          )
        : [],
    [portfolio],
  );

  const velocityBaseline = useMemo(
    () =>
      portfolio
        ? computePortfolioVelocityBaseline(portfolio.compare.brands)
        : { sampledPerDemo: null, unitsPerDemo: null },
    [portfolio],
  );

  const sortedBrands = useMemo(
    () => sortPortfolioBrandRows(enrichedBrands, brandSortKey, brandSortDir),
    [enrichedBrands, brandSortKey, brandSortDir],
  );

  const rollup = useMemo(
    () => (portfolio ? computePortfolioRollup(portfolio) : null),
    [portfolio],
  );

  const availableScheduleBrands = useMemo(() => {
    if (!portfolio) return [];
    const set = new Set<string>();
    for (const ev of portfolio.upcomingEvents) {
      if (ev.brandName) set.add(ev.brandName);
    }
    for (const st of portfolio.mapStores) {
      for (const b of st.brandNames) set.add(b);
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [portfolio]);

  const availableStates = useMemo(() => {
    if (!portfolio) return [];
    const set = new Set<string>();
    for (const ev of portfolio.upcomingEvents) {
      if (ev.state?.trim()) set.add(ev.state.trim().toUpperCase());
    }
    for (const st of portfolio.mapStores) {
      if (st.state?.trim()) set.add(st.state.trim().toUpperCase());
    }
    return [...set].sort();
  }, [portfolio]);

  const filteredUpcomingEvents = useMemo(() => {
    if (!portfolio) return [];
    return portfolio.upcomingEvents.filter((ev) => {
      if (scheduleBrandFilter && ev.brandName !== scheduleBrandFilter) return false;
      if (
        scheduleStateFilter &&
        ev.state.trim().toUpperCase() !== scheduleStateFilter
      ) {
        return false;
      }
      return true;
    });
  }, [portfolio, scheduleBrandFilter, scheduleStateFilter]);

  const filteredStores = useMemo(() => {
    if (!portfolio) return [];
    const matched = portfolio.mapStores.filter((st) => {
      if (scheduleBrandFilter && !st.brandNames.includes(scheduleBrandFilter)) {
        return false;
      }
      if (
        scheduleStateFilter &&
        st.state.trim().toUpperCase() !== scheduleStateFilter
      ) {
        return false;
      }
      return true;
    });
    return sortPortfolioStoreRows(
      enrichPortfolioStoreRows(matched),
      storeSortKey,
      storeSortDir,
    );
  }, [portfolio, scheduleBrandFilter, scheduleStateFilter, storeSortKey, storeSortDir]);

  const photoBrands = useMemo(() => {
    if (!portfolio) return [];
    return [...new Set(portfolio.recentPhotos.map((p) => p.brandName).filter(Boolean))].sort();
  }, [portfolio]);

  const filteredPhotos = useMemo(() => {
    if (!portfolio) return [];
    if (!photoBrandFilter) return portfolio.recentPhotos;
    return portfolio.recentPhotos.filter((p) => p.brandName === photoBrandFilter);
  }, [portfolio, photoBrandFilter]);

  // Keyboard navigation in Photo Lightbox
  useEffect(() => {
    if (lightboxIndex == null || filteredPhotos.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setLightboxIndex((i) =>
          i == null ? null : (i + 1) % filteredPhotos.length,
        );
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setLightboxIndex((i) =>
          i == null
            ? null
            : (i - 1 + filteredPhotos.length) % filteredPhotos.length,
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxIndex, filteredPhotos.length]);

  const handleExportCsv = () => {
    if (!portfolio) return;
    const csv = buildPortfolioCsv(portfolio);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const slug = portfolio.groupName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const stamp = iso(new Date());
    const a = document.createElement("a");
    a.href = url;
    a.download = `spark-portfolio-${slug || "group"}-${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showAlert("Portfolio CSV downloaded.", "success");
  };

  const handlePrintQbr = () => {
    window.print();
  };

  const handleCopyQbrBrief = async () => {
    if (!portfolio) return;
    const text = formatPortfolioQbrBrief(portfolio);
    try {
      await navigator.clipboard.writeText(text);
      setQbrBriefCopied(true);
      window.setTimeout(() => setQbrBriefCopied(false), 2000);
      showAlert("Portfolio QBR brief copied.", "success");
    } catch {
      showAlert("Could not copy Portfolio QBR brief.", "warning");
    }
  };

  const handleBrandSort = (nextKey: PortfolioBrandSortKey) => {
    if (brandSortKey === nextKey) {
      setBrandSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setBrandSortKey(nextKey);
      setBrandSortDir(nextKey === "name" ? "asc" : "desc");
    }
  };

  const handleStoreSort = (nextKey: PortfolioStoreSortKey) => {
    if (storeSortKey === nextKey) {
      setStoreSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setStoreSortKey(nextKey);
      setStoreSortDir(nextKey === "storeName" ? "asc" : "desc");
    }
  };

  const tabOptions = useMemo<readonly LeafTabOption<PortfolioTab>[]>(
    () => [
      {
        key: "overview",
        label: (
          <span className="inline-flex items-center gap-1.5">
            <Layers size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Overview &amp; Brand Compare</span>
          </span>
        ),
      },
      {
        key: "schedule",
        label: (
          <span className="inline-flex items-center gap-1.5">
            <Calendar size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Unified Schedule &amp; Map</span>
          </span>
        ),
        count:
          portfolio && portfolio.upcomingEvents.length > 0
            ? portfolio.upcomingEvents.length
            : undefined,
      },
      {
        key: "photos",
        label: (
          <span className="inline-flex items-center gap-1.5">
            <ImageIcon size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Photo Proof Wall</span>
          </span>
        ),
        count:
          portfolio && portfolio.recentPhotos.length > 0
            ? portfolio.recentPhotos.length
            : undefined,
      },
      {
        key: "billing",
        label: (
          <span className="inline-flex items-center gap-1.5">
            <Receipt size={13} strokeWidth={1.75} aria-hidden="true" />
            <span>Billing Overview</span>
          </span>
        ),
      },
    ],
    [portfolio],
  );

  const photoBrandTabOptions = useMemo<readonly LeafTabOption<string>[]>(
    () => [
      {
        key: "",
        label: "All brands",
        count: portfolio?.recentPhotos.length ?? 0,
      },
      ...photoBrands.map((brand) => ({ key: brand, label: brand })),
    ],
    [photoBrands, portfolio?.recentPhotos.length],
  );

  const activePhoto =
    lightboxIndex != null ? filteredPhotos[lightboxIndex] ?? null : null;

  return (
    <div className="space-y-4">
      {/* Executive Header & Filter Bar */}
      <div className="spark-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <p className="mono text-[10px] uppercase tracking-[0.16em]" style={META}>
              EXECUTIVE PORTFOLIO PORTAL
              {portfolio?.startDate && portfolio?.endDate
                ? ` · ${portfolio.startDate} TO ${portfolio.endDate}`
                : period === "all"
                  ? " · ALL TIME"
                  : ""}
            </p>
            <h2
              className="display text-xl font-bold"
              style={{ letterSpacing: "-0.02em" }}
            >
              {portfolio?.groupName || "Portfolio Rollup"}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              data-testid="portfolio-copy-qbr-brief-btn"
              onClick={() => void handleCopyQbrBrief()}
              disabled={!portfolio}
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              {qbrBriefCopied ? (
                <>
                  <Check size={13} strokeWidth={1.75} aria-hidden="true" />
                  Copied QBR Brief
                </>
              ) : (
                <>
                  <Copy size={13} strokeWidth={1.75} aria-hidden="true" />
                  Copy Portfolio QBR Brief
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!portfolio}
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Download size={13} strokeWidth={1.75} aria-hidden="true" />
              Export Portfolio CSV
            </button>
            <button
              type="button"
              onClick={handlePrintQbr}
              disabled={!portfolio}
              className="spark-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Printer size={13} strokeWidth={1.75} aria-hidden="true" />
              Print / Save QBR PDF
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <LeafTabs<Period>
              size="sm"
              options={PERIOD_TAB_OPTIONS}
              value={period}
              onChange={(next) => {
                if (next === "custom" && (!customStart || !customEnd)) {
                  const fallback = periodRange("90", "", "");
                  setCustomStart(fallback.startDate ?? "");
                  setCustomEnd(fallback.endDate ?? "");
                }
                setPeriod(next);
              }}
              ariaLabel="Portfolio date window"
            />

            {period === "custom" ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  aria-label="Portfolio start date"
                  className="spark-input px-2.5 py-1 rounded-lg text-xs mono outline-none"
                />
                <span className="text-xs" style={META}>
                  to
                </span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  aria-label="Portfolio end date"
                  className="spark-input px-2.5 py-1 rounded-lg text-xs mono outline-none"
                />
              </div>
            ) : null}

            <div className="ml-1">
              <InkSwitch
                size="sm"
                checked={coOnly}
                onChange={setCoOnly}
                label={
                  <span className="text-xs font-medium" style={SECONDARY}>
                    Co-activations only
                  </span>
                }
                ariaLabel="Co-activations only"
              />
            </div>
          </div>
        </div>

        {/* 4-Tab Bar */}
        <div
          className="pt-2.5 overflow-x-auto print:hidden"
          style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
        >
          <LeafTabs<PortfolioTab>
            size="sm"
            options={tabOptions}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="Portfolio Portal sections"
          />
        </div>
      </div>

      {/* Body States */}
      {loading && !portfolio ? (
        <div className="spark-card p-6 space-y-3" aria-busy="true">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton-block h-20 rounded-xl" />
            ))}
          </div>
          <div className="skeleton-block h-44 rounded-xl" />
        </div>
      ) : error ? (
        <div className="spark-card p-6 text-sm space-y-3" style={SECONDARY}>
          <p className="m-0">{error}</p>
          <button
            type="button"
            onClick={() => void fetchPortfolio(true)}
            className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold cursor-pointer"
          >
            Try again
          </button>
        </div>
      ) : !portfolio || !rollup ? (
        <div className="spark-card p-6 text-sm" style={META}>
          Portfolio portal isn&apos;t available for this brand.
        </div>
      ) : (
        <>
          {/* QBR Highlights Strip — shown on Overview and always included in Print QBR PDF */}
          {portfolio.qbrHighlights.length > 0 && activeTab === "overview" ? (
            <section
              aria-label="QBR executive highlights"
              className="spark-card p-4 sm:p-5 space-y-2.5"
              style={{
                background: "var(--spark-surface)",
              }}
            >
              <div className="flex items-center gap-1.5">
                <TrendingUp size={13.5} strokeWidth={1.65} style={{ color: "var(--spark-ok-ink)" }} />
                <p
                  className="text-xs font-semibold m-0"
                  style={{ color: "var(--spark-ok-ink)" }}
                >
                  QBR executive highlights
                </p>
              </div>
              <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 m-0 pl-4 list-disc text-xs sm:text-sm">
                {portfolio.qbrHighlights.map((hl) => (
                  <li key={hl} style={{ color: "var(--spark-text)" }}>
                    {hl}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* TAB 1: Overview & Brand Compare */}
          {activeTab === "overview" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                <KpiCard
                  label="Total activations"
                  value={fmt(rollup.totalActivations)}
                  sub={`${fmt(rollup.coActivations)} co-activations`}
                />
                <KpiCard
                  label="Units sold"
                  value={fmt(rollup.totalUnitsSold)}
                  sub={`${fmt(rollup.totalSampled)} consumers sampled`}
                />
                <KpiCard
                  label="Portfolio conversion"
                  value={
                    rollup.portfolioConversionPct == null
                      ? "—"
                      : `${rollup.portfolioConversionPct.toFixed(1)}%`
                  }
                  sub="Retail & on-premise"
                  tone={
                    rollup.portfolioConversionPct != null &&
                    rollup.portfolioConversionPct >= 20
                      ? "ok"
                      : "default"
                  }
                />
                <KpiCard
                  label="Upcoming shifts"
                  value={fmt(rollup.totalUpcomingShifts)}
                  sub={`${fmt(rollup.totalOpenRequests)} open request${
                    rollup.totalOpenRequests === 1 ? "" : "s"
                  }`}
                />
                <KpiCard
                  label="Outstanding balance"
                  value={formatUsdFromCents(rollup.totalOutstandingCents)}
                  sub={
                    rollup.totalOverdueCents > 0
                      ? `${formatUsdFromCents(rollup.totalOverdueCents)} overdue`
                      : `${formatUsdFromCents(rollup.totalInvoicedCents)} invoiced`
                  }
                  tone={rollup.totalOverdueCents > 0 ? "warn" : "default"}
                />
              </div>

              <div className="spark-card p-4 sm:p-5">
                <p
                  className="mono text-[10px] mb-3"
                  style={{ letterSpacing: "0.18em", ...META }}
                >
                  {portfolio.groupName.toUpperCase()} · SIDE-BY-SIDE BRAND PERFORMANCE &amp; PIPELINE
                </p>

                {/* Mobile stacked brand cards */}
                <div
                  data-testid="brand-compare-mobile-cards"
                  className="md:hidden space-y-3"
                >
                  {sortedBrands.map((b) => {
                    const beatsUnitBaseline =
                      b.unitsPerDemo != null &&
                      velocityBaseline.unitsPerDemo != null &&
                      b.unitsPerDemo >= velocityBaseline.unitsPerDemo;
                    return (
                      <article
                        key={b.tenantPk}
                        className="rounded-xl p-3.5 space-y-2.5"
                        style={{
                          background: "var(--spark-surface-2)",
                          border:
                            "1px solid var(--spark-hairline, var(--spark-border))",
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate m-0">
                              {b.name}
                            </p>
                            <p className="text-[11px] tab-num m-0" style={META}>
                              {fmt(b.recaps)} recaps ({fmt(b.retailRecaps)}{" "}
                              retail · {fmt(b.otherRecaps)} event)
                              {b.recapsSharePct > 0
                                ? ` · ${b.recapsSharePct.toFixed(0)}% of demos`
                                : ""}
                            </p>
                          </div>
                          {b.overdueCents > 0 ? (
                            <span
                              className="shrink-0 px-2 py-0.5 rounded-full text-[10.5px] font-semibold tab-num whitespace-nowrap"
                              style={{
                                background:
                                  "var(--spark-danger-bg, rgba(239, 90, 42, 0.14))",
                                color:
                                  "var(--spark-danger-ink, var(--spark-orange))",
                                border:
                                  "1px solid var(--spark-danger-border, rgba(239, 90, 42, 0.3))",
                              }}
                            >
                              {formatUsdFromCents(b.overdueCents)} overdue
                            </span>
                          ) : null}
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-xs">
                          <div
                            className="rounded-lg px-2.5 py-1.5"
                            style={{
                              background: "var(--spark-surface)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            <span className="block text-[10.5px]" style={META}>
                              Sampled
                            </span>
                            <span className="font-semibold tab-num">
                              {fmt(b.consumersSampled)}
                            </span>
                            <span
                              className="block text-[10px] tab-num"
                              style={META}
                            >
                              {b.sampledPerDemo == null
                                ? "—"
                                : `${b.sampledPerDemo.toFixed(1)}/demo`}
                            </span>
                          </div>
                          <div
                            className="rounded-lg px-2.5 py-1.5"
                            style={{
                              background: "var(--spark-surface)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            <span className="block text-[10.5px]" style={META}>
                              Units sold
                            </span>
                            <span className="font-semibold tab-num">
                              {fmt(b.unitsSold)}
                            </span>
                            <span
                              className="block text-[10px] tab-num font-medium"
                              style={
                                beatsUnitBaseline
                                  ? { color: "var(--spark-ok-ink)" }
                                  : META
                              }
                            >
                              {b.unitsPerDemo == null
                                ? "—"
                                : `${b.unitsPerDemo.toFixed(1)}/demo`}
                            </span>
                          </div>
                          <div
                            className="rounded-lg px-2.5 py-1.5"
                            style={{
                              background: "var(--spark-surface)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            <span className="block text-[10.5px]" style={META}>
                              Conversion
                            </span>
                            <span className="font-semibold tab-num">
                              {b.conversionPct == null
                                ? "—"
                                : `${b.conversionPct.toFixed(1)}%`}
                            </span>
                            <span
                              className="block text-[10px] tab-num"
                              style={META}
                            >
                              {b.unitsSharePct > 0
                                ? `${b.unitsSharePct.toFixed(0)}% share`
                                : "—"}
                            </span>
                          </div>
                        </div>

                        <div
                          className="flex items-center justify-between gap-2 text-[11px] tab-num pt-0.5 flex-wrap"
                          style={SECONDARY}
                        >
                          <span>
                            {fmt(b.openRequests)} open reqs ·{" "}
                            {fmt(b.upcomingEvents)} upcoming
                          </span>
                          <span className="font-semibold">
                            {formatUsdFromCents(b.outstandingCents)} open
                          </span>
                        </div>
                      </article>
                    );
                  })}

                  {sortedBrands.length > 0 ? (
                    <div
                      className="rounded-xl p-3.5 text-xs space-y-1 tab-num"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      <p className="font-semibold m-0">
                        Portfolio Total &amp; Baseline
                      </p>
                      <p className="m-0" style={SECONDARY}>
                        {fmt(rollup.totalRecaps)} recaps ·{" "}
                        {fmt(rollup.totalSampled)} sampled ·{" "}
                        {fmt(rollup.totalUnitsSold)} units sold
                        {rollup.portfolioConversionPct != null
                          ? ` (${rollup.portfolioConversionPct.toFixed(1)}% conv)`
                          : ""}
                      </p>
                      <p className="m-0" style={META}>
                        {fmt(rollup.totalOpenRequests)} open reqs ·{" "}
                        {fmt(rollup.totalUpcomingShifts)} upcoming ·{" "}
                        {formatUsdFromCents(rollup.totalOutstandingCents)}{" "}
                        outstanding
                      </p>
                    </div>
                  ) : null}
                </div>

                {/* Desktop comparison table */}
                <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs" style={META}>
                      {(
                        [
                          { key: "name", label: "Brand", align: "left" },
                          { key: "recaps", label: "Recaps", align: "right" },
                          {
                            key: "consumersSampled",
                            label: "Sampled",
                            align: "right",
                          },
                          {
                            key: "sampledPerDemo",
                            label: "Sampled / demo",
                            align: "right",
                          },
                          {
                            key: "unitsSold",
                            label: "Units sold",
                            align: "right",
                          },
                          {
                            key: "unitsPerDemo",
                            label: "Units / demo",
                            align: "right",
                          },
                          {
                            key: "conversionPct",
                            label: "Conversion",
                            align: "right",
                          },
                          {
                            key: "openRequests",
                            label: "Open reqs",
                            align: "right",
                          },
                          {
                            key: "upcomingEvents",
                            label: "Upcoming",
                            align: "right",
                          },
                          {
                            key: "outstandingCents",
                            label: "Outstanding",
                            align: "right",
                          },
                        ] as const
                      ).map((col, idx, arr) => {
                        const active = brandSortKey === col.key;
                        return (
                          <th
                            key={col.key}
                            scope="col"
                            aria-sort={
                              active
                                ? brandSortDir === "asc"
                                  ? "ascending"
                                  : "descending"
                                : "none"
                            }
                            className={`py-2 ${
                              idx < arr.length - 1 ? "pr-3" : ""
                            } font-medium whitespace-nowrap ${
                              col.align === "right" ? "text-right" : "text-left"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleBrandSort(col.key)}
                              className={`inline-flex items-center gap-1 cursor-pointer hover:underline bg-transparent border-0 p-0 text-xs font-semibold ${
                                col.align === "right" ? "flex-row-reverse" : ""
                              }`}
                              style={{
                                color: active
                                  ? "var(--spark-text)"
                                  : "var(--spark-text-meta)",
                              }}
                            >
                              <span>{col.label}</span>
                              <ArrowDownUp
                                size={10.5}
                                strokeWidth={1.85}
                                aria-hidden
                              />
                            </button>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedBrands.map((b) => {
                      const beatsUnitBaseline =
                        b.unitsPerDemo != null &&
                        velocityBaseline.unitsPerDemo != null &&
                        b.unitsPerDemo >= velocityBaseline.unitsPerDemo;
                      return (
                        <tr
                          key={b.tenantPk}
                          style={{ borderTop: "1px solid var(--spark-border)" }}
                        >
                          <td className="py-2.5 pr-3 min-w-[150px]">
                            <div className="font-semibold">{b.name}</div>
                            {b.recapsSharePct > 0 ? (
                              <div
                                className="text-[11px] tab-num"
                                style={META}
                              >
                                {b.recapsSharePct.toFixed(0)}% of demos
                              </div>
                            ) : null}
                          </td>
                          <td className="py-2.5 pr-3 text-right tab-num whitespace-nowrap">
                            {fmt(b.recaps)}
                            <div className="text-[11px]" style={META}>
                              {fmt(b.retailRecaps)} retail · {fmt(b.otherRecaps)}{" "}
                              event
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 text-right tab-num whitespace-nowrap">
                            <div>{fmt(b.consumersSampled)}</div>
                            {b.sampledSharePct > 0 ? (
                              <div
                                data-portfolio-share-bar="true"
                                className="mt-1 flex items-center justify-end gap-1.5"
                                title={`${b.sampledSharePct.toFixed(1)}% of portfolio consumers sampled`}
                              >
                                <div
                                  className="h-1.5 w-14 rounded-full overflow-hidden"
                                  style={{
                                    background:
                                      "rgba(var(--spark-ink-rgb), 0.08)",
                                  }}
                                >
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${Math.min(100, Math.max(4, b.sampledSharePct))}%`,
                                      background: "var(--spark-text-secondary)",
                                    }}
                                  />
                                </div>
                                <span className="text-[10.5px]" style={META}>
                                  {b.sampledSharePct.toFixed(0)}%
                                </span>
                              </div>
                            ) : null}
                          </td>
                          <td className="py-2.5 pr-3 text-right tab-num whitespace-nowrap">
                            {b.sampledPerDemo == null
                              ? "—"
                              : b.sampledPerDemo.toFixed(1)}
                          </td>
                          <td className="py-2.5 pr-3 text-right tab-num font-semibold whitespace-nowrap">
                            <div>{fmt(b.unitsSold)}</div>
                            {b.unitsSharePct > 0 ? (
                              <div
                                data-portfolio-share-bar="true"
                                className="mt-1 flex items-center justify-end gap-1.5 font-normal"
                                title={`${b.unitsSharePct.toFixed(1)}% of portfolio units sold`}
                              >
                                <div
                                  className="h-1.5 w-14 rounded-full overflow-hidden"
                                  style={{
                                    background:
                                      "rgba(var(--spark-ink-rgb), 0.08)",
                                  }}
                                >
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${Math.min(100, Math.max(4, b.unitsSharePct))}%`,
                                      background: "var(--spark-ok-ink)",
                                    }}
                                  />
                                </div>
                                <span className="text-[10.5px]" style={META}>
                                  {b.unitsSharePct.toFixed(0)}%
                                </span>
                              </div>
                            ) : null}
                          </td>
                          <td
                            className="py-2.5 pr-3 text-right tab-num font-semibold whitespace-nowrap"
                            style={
                              beatsUnitBaseline
                                ? { color: "var(--spark-ok-ink)" }
                                : undefined
                            }
                            title={
                              b.retailRecaps > 0 && b.otherRecaps > 0
                                ? `${fmt(b.unitsSold)} units across ${fmt(b.retailRecaps)} retail demos`
                                : undefined
                            }
                          >
                            {b.unitsPerDemo == null
                              ? "—"
                              : b.unitsPerDemo.toFixed(1)}
                          </td>
                          <td className="py-2.5 pr-3 text-right tab-num whitespace-nowrap">
                            {b.conversionPct == null
                              ? "—"
                              : `${b.conversionPct.toFixed(1)}%`}
                          </td>
                          <td className="py-2.5 pr-3 text-right tab-num">
                            {fmt(b.openRequests)}
                          </td>
                          <td className="py-2.5 pr-3 text-right tab-num">
                            {fmt(b.upcomingEvents)}
                          </td>
                          <td className="py-2.5 text-right tab-num whitespace-nowrap">
                            <div>{formatUsdFromCents(b.outstandingCents)}</div>
                            {b.overdueCents > 0 ? (
                              <div
                                className="text-[11px] font-semibold"
                                style={{
                                  color:
                                    "var(--spark-danger-ink, var(--spark-orange))",
                                }}
                              >
                                {formatUsdFromCents(b.overdueCents)} overdue
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {sortedBrands.length > 0 ? (
                    <tfoot data-testid="portfolio-brand-totals-footer">
                      <tr
                        className="font-semibold text-xs sm:text-sm tab-num"
                        style={{
                          background: "var(--spark-surface-2)",
                          borderTop: "2px solid var(--spark-border)",
                          color: "var(--spark-text)",
                        }}
                      >
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          Portfolio Total &amp; Baseline
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {fmt(rollup.totalRecaps)}
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {fmt(rollup.totalSampled)}
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {velocityBaseline.sampledPerDemo == null
                            ? "—"
                            : velocityBaseline.sampledPerDemo.toFixed(1)}
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {fmt(rollup.totalUnitsSold)}
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {velocityBaseline.unitsPerDemo == null
                            ? "—"
                            : velocityBaseline.unitsPerDemo.toFixed(1)}
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {rollup.portfolioConversionPct == null
                            ? "—"
                            : `${rollup.portfolioConversionPct.toFixed(1)}%`}
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {fmt(rollup.totalOpenRequests)}
                        </td>
                        <td className="py-2.5 pr-3 text-right">
                          {fmt(rollup.totalUpcomingShifts)}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          {formatUsdFromCents(rollup.totalOutstandingCents)}
                        </td>
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
                </div>
              </div>

              {portfolio.compare.notes.length > 0 ? (
                <ul className="text-[12px] space-y-1 pl-4 list-disc" style={META}>
                  {portfolio.compare.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {/* TAB 2: Unified Schedule & Map */}
          {activeTab === "schedule" ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <select
                  value={scheduleBrandFilter}
                  onChange={(e) => setScheduleBrandFilter(e.target.value)}
                  aria-label="Filter schedule by brand"
                  className="spark-input px-3 py-1.5 rounded-lg text-xs font-medium outline-none"
                >
                  <option value="">All portfolio brands</option>
                  {availableScheduleBrands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                {availableStates.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setScheduleStateFilter("")}
                      className={`pill-btn ${scheduleStateFilter === "" ? "on" : ""}`}
                    >
                      All states
                    </button>
                    {availableStates.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() =>
                          setScheduleStateFilter((cur) => (cur === st ? "" : st))
                        }
                        className={`pill-btn ${scheduleStateFilter === st ? "on" : ""}`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                {/* Upcoming Shifts Timeline */}
                <section className="spark-card p-5 xl:col-span-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className="text-xs font-semibold m-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      Upcoming shifts timeline
                    </h3>
                    <span className="text-xs tab-num" style={META}>
                      {filteredUpcomingEvents.length} scheduled
                    </span>
                  </div>
                  {filteredUpcomingEvents.length === 0 ? (
                    <p className="text-xs py-4 m-0" style={META}>
                      No upcoming shifts match the selected filters.
                    </p>
                  ) : (
                    <ul
                      className="divide-y m-0 p-0 list-none max-h-[540px] overflow-y-auto"
                      style={{ borderColor: "var(--spark-border)" }}
                    >
                      {filteredUpcomingEvents.map((ev) => (
                        <li
                          key={ev.eventUuid}
                          className="py-3 first:pt-1 last:pb-1 space-y-1"
                          style={{ borderColor: "var(--spark-border)" }}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span
                                className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold mb-1"
                                style={{
                                  background: "var(--spark-surface-2)",
                                  border: "1px solid var(--spark-border)",
                                  color: "var(--spark-text)",
                                }}
                              >
                                {ev.brandName}
                              </span>
                              <p className="text-sm font-semibold m-0 truncate">
                                {ev.name}
                              </p>
                            </div>
                            <span
                              className="mono text-[10px] uppercase px-2 py-0.5 rounded-md shrink-0"
                              style={{
                                background: "var(--spark-surface-2)",
                                color: "var(--spark-text-secondary)",
                              }}
                            >
                              {ev.status || "Scheduled"}
                            </span>
                          </div>
                          <p className="text-xs m-0 tab-num" style={SECONDARY}>
                            {formatPortfolioDateTime(ev.startsAt)}
                          </p>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate" style={META}>
                              {[ev.address, ev.city, ev.state]
                                .filter(Boolean)
                                .join(", ")}
                            </span>
                            <Link
                              to={`/event/view/${ev.eventUuid}`}
                              className="shrink-0 font-semibold underline underline-offset-2"
                              style={{ color: "var(--spark-text)" }}
                            >
                              View
                            </Link>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Store Footprint Table */}
                <section className="spark-card p-5 xl:col-span-7 overflow-x-auto space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3
                      className="text-xs font-semibold m-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      Store footprint &amp; map pins
                    </h3>
                    <span className="text-xs tab-num" style={META}>
                      {filteredStores.length} door{filteredStores.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  {filteredStores.length === 0 ? (
                    <p className="text-xs py-4 m-0" style={META}>
                      No store footprint records match the selected filters.
                    </p>
                  ) : (
                    <table className="w-full text-xs sm:text-sm">
                      <thead>
                        <tr className="text-left text-xs" style={META}>
                          {(
                            [
                              { key: "storeName", label: "Store", align: "left" },
                              { key: "brandCount", label: "Brands", align: "left" },
                              { key: "eventsCount", label: "Events", align: "right" },
                              {
                                key: "consumersSampled",
                                label: "Sampled",
                                align: "right",
                              },
                              { key: "unitsSold", label: "Units", align: "right" },
                              {
                                key: "unitsPerDemo",
                                label: "Units / demo",
                                align: "right",
                              },
                              {
                                key: "conversionPct",
                                label: "Conv %",
                                align: "right",
                              },
                            ] as const
                          ).map((col) => {
                            const active = storeSortKey === col.key;
                            return (
                              <th
                                key={col.key}
                                scope="col"
                                aria-sort={
                                  active
                                    ? storeSortDir === "asc"
                                      ? "ascending"
                                      : "descending"
                                    : "none"
                                }
                                className={`py-2 pr-3 font-medium whitespace-nowrap ${
                                  col.align === "right"
                                    ? "text-right"
                                    : "text-left"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleStoreSort(col.key)}
                                  className={`inline-flex items-center gap-1 cursor-pointer hover:underline bg-transparent border-0 p-0 text-xs font-semibold ${
                                    col.align === "right"
                                      ? "flex-row-reverse"
                                      : ""
                                  }`}
                                  style={{
                                    color: active
                                      ? "var(--spark-text)"
                                      : "var(--spark-text-meta)",
                                  }}
                                >
                                  <span>{col.label}</span>
                                  <ArrowDownUp
                                    size={10.5}
                                    strokeWidth={1.85}
                                    aria-hidden
                                  />
                                </button>
                              </th>
                            );
                          })}
                          <th className="py-2 font-medium text-right">Map</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredStores.map((st, idx) => (
                          <tr
                            key={`${st.storeName}-${st.address}-${idx}`}
                            style={{ borderTop: "1px solid var(--spark-border)" }}
                          >
                            <td className="py-2.5 pr-3">
                              <div className="font-semibold">{st.storeName}</div>
                              <div className="text-[11px]" style={META}>
                                {[st.city, st.state].filter(Boolean).join(", ") || st.address}
                              </div>
                              {st.latitude != null && st.longitude != null ? (
                                <span
                                  className="mono text-[10px] inline-flex items-center gap-1 mt-0.5"
                                  style={META}
                                >
                                  <MapPin size={10} />
                                  {st.latitude.toFixed(3)}, {st.longitude.toFixed(3)}
                                </span>
                              ) : null}
                            </td>
                            <td className="py-2.5 pr-3">
                              <div className="flex flex-wrap gap-1">
                                {st.brandNames.map((bn) => (
                                  <span
                                    key={bn}
                                    className="px-2 py-0.5 rounded-full text-[10px] font-medium"
                                    style={{
                                      background: "var(--spark-surface-2)",
                                      border: "1px solid var(--spark-border)",
                                    }}
                                  >
                                    {bn}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="py-2.5 pr-3 text-right tab-num">
                              {fmt(st.eventsCount)}
                            </td>
                            <td className="py-2.5 pr-3 text-right tab-num">
                              {fmt(st.consumersSampled)}
                            </td>
                            <td className="py-2.5 pr-3 text-right tab-num font-semibold">
                              {fmt(st.unitsSold)}
                            </td>
                            <td className="py-2.5 pr-3 text-right tab-num font-semibold">
                              {st.unitsPerDemo == null
                                ? "—"
                                : st.unitsPerDemo.toFixed(1)}
                            </td>
                            <td className="py-2.5 pr-3 text-right tab-num">
                              {st.conversionPct == null
                                ? "—"
                                : `${st.conversionPct.toFixed(1)}%`}
                            </td>
                            <td className="py-2.5 text-right">
                              <a
                                href={buildGoogleMapsStoreUrl(st)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2"
                                style={{ color: "var(--spark-text)" }}
                              >
                                Maps
                                <ExternalLink size={11} />
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </section>
              </div>
            </div>
          ) : null}

          {/* TAB 3: Photo Proof Wall */}
          {activeTab === "photos" ? (
            <div className="space-y-4">
              {photoBrands.length > 1 ? (
                <div className="overflow-x-auto print:hidden">
                  <LeafTabs<string>
                    size="sm"
                    options={photoBrandTabOptions}
                    value={photoBrandFilter}
                    onChange={(brand) => {
                      setPhotoBrandFilter(brand);
                      setLightboxIndex(null);
                    }}
                    ariaLabel="Filter photos by brand"
                  />
                </div>
              ) : null}

              {filteredPhotos.length === 0 ? (
                <div className="spark-card p-6 text-sm" style={META}>
                  No approved field proof photos available in this date window yet.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
                  {filteredPhotos.map((photo, idx) => (
                    <button
                      key={`${photo.url}-${idx}`}
                      type="button"
                      onClick={() => setLightboxIndex(idx)}
                      className="spark-card overflow-hidden text-left cursor-pointer group transition hover:opacity-95 p-0"
                    >
                      <div
                        className="aspect-[4/3] w-full overflow-hidden relative"
                        style={{ background: "var(--spark-surface-2)" }}
                      >
                        <RecapPhotoImg
                          displayUrl={photo.thumbUrl || photo.url}
                          rawUrl={photo.url}
                          width={400}
                          alt={`${photo.brandName} at ${photo.storeName}`}
                          className="w-full h-full"
                        />
                        <span
                          className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                          style={{
                            background: "rgba(10, 11, 13, 0.78)",
                            color: "#ffffff",
                          }}
                        >
                          {photo.brandName}
                        </span>
                      </div>
                      <div className="p-3 space-y-0.5">
                        <p className="text-xs font-semibold truncate m-0">
                          {photo.storeName || "Field activation"}
                        </p>
                        <p className="text-[11px] tab-num m-0" style={META}>
                          {photo.eventDate}
                        </p>
                        {photo.caption ? (
                          <p className="text-[11px] line-clamp-1 m-0" style={SECONDARY}>
                            {photo.caption}
                          </p>
                        ) : null}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* TAB 4: Billing Overview */}
          {activeTab === "billing" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <KpiCard
                  label="Total invoiced"
                  value={formatUsdFromCents(rollup.totalInvoicedCents)}
                  sub={`Across ${portfolio.brandFinancials.length} brand${
                    portfolio.brandFinancials.length === 1 ? "" : "s"
                  }`}
                />
                <KpiCard
                  label="Total outstanding"
                  value={formatUsdFromCents(rollup.totalOutstandingCents)}
                  sub="Open invoice balance"
                />
                <KpiCard
                  label="Total overdue"
                  value={formatUsdFromCents(rollup.totalOverdueCents)}
                  sub={
                    rollup.totalOverdueCents > 0
                      ? "Past due balance requires attention"
                      : "All portfolio accounts current"
                  }
                  tone={rollup.totalOverdueCents > 0 ? "warn" : "ok"}
                />
              </div>

              <div className="spark-card p-5 overflow-x-auto">
                <p
                  className="mono text-[10px] mb-3"
                  style={{ letterSpacing: "0.18em", ...META }}
                >
                  PER-BRAND BILLING &amp; ACTIVITY SUMMARY
                </p>
                {portfolio.brandFinancials.length === 0 ? (
                  <p className="text-sm m-0" style={META}>
                    No billing rows available for this brand group yet.
                  </p>
                ) : (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs" style={META}>
                        <th className="py-2 pr-3 font-medium">Brand</th>
                        <th className="py-2 pr-3 font-medium text-right">Open requests</th>
                        <th className="py-2 pr-3 font-medium text-right">Upcoming shifts</th>
                        <th className="py-2 pr-3 font-medium text-right">Invoiced</th>
                        <th className="py-2 pr-3 font-medium text-right">Outstanding</th>
                        <th className="py-2 pr-3 font-medium text-right">Overdue</th>
                        <th className="py-2 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {portfolio.brandFinancials.map((row) => {
                        const statusPill =
                          row.overdueCents > 0
                            ? {
                                label: "Overdue",
                                style: {
                                  background:
                                    "var(--spark-danger-bg, rgba(239, 90, 42, 0.14))",
                                  color:
                                    "var(--spark-danger-ink, var(--spark-orange))",
                                  border:
                                    "1px solid var(--spark-danger-border, rgba(239, 90, 42, 0.3))",
                                },
                              }
                            : row.outstandingCents > 0
                              ? {
                                  label: "Open balance",
                                  style: {
                                    background: "var(--spark-warn-bg, var(--spark-surface-2))",
                                    color: "var(--spark-warn-ink, var(--spark-text-secondary))",
                                    border: "1px solid var(--spark-warn-border, var(--spark-border))",
                                  },
                                }
                              : {
                                  label: "Current",
                                  style: {
                                    background: "var(--spark-ok-bg)",
                                    color: "var(--spark-ok-ink)",
                                    border: "1px solid var(--spark-ok-border)",
                                  },
                                };
                        return (
                          <tr
                            key={row.tenantPk}
                            style={{ borderTop: "1px solid var(--spark-border)" }}
                          >
                            <td className="py-2.5 pr-3 font-semibold">{row.name}</td>
                            <td className="py-2.5 pr-3 text-right tab-num">
                              {fmt(row.openRequests)}
                            </td>
                            <td className="py-2.5 pr-3 text-right tab-num">
                              {fmt(row.upcomingEvents)}
                            </td>
                            <td className="py-2.5 pr-3 text-right tab-num">
                              {formatUsdFromCents(row.invoicedCents)}
                            </td>
                            <td className="py-2.5 pr-3 text-right tab-num font-semibold">
                              {formatUsdFromCents(row.outstandingCents)}
                            </td>
                            <td
                              className="py-2.5 pr-3 text-right tab-num"
                              style={
                                row.overdueCents > 0
                                  ? {
                                      color:
                                        "var(--spark-danger-ink, var(--spark-orange))",
                                      fontWeight: 600,
                                    }
                                  : undefined
                              }
                            >
                              {formatUsdFromCents(row.overdueCents)}
                            </td>
                            <td className="py-2.5 text-right">
                              <span
                                className="px-2 py-0.5 rounded-full text-[10px] font-semibold"
                                style={statusPill.style}
                              >
                                {statusPill.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : null}
        </>
      )}

      {/* Photo Lightbox Overlay */}
      {activePhoto ? (
        <Suspense fallback={null}>
          <LazySparkOverlay
            open
            onClose={() => setLightboxIndex(null)}
            size="lg"
            label={`${activePhoto.brandName} field proof photo`}
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium m-0" style={META}>
                    {activePhoto.brandName} · {activePhoto.eventDate}
                  </p>
                  <h3 className="text-base font-bold m-0">{activePhoto.storeName}</h3>
                </div>
                <div className="flex items-center gap-1.5">
                  {filteredPhotos.length > 1 ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxIndex((i) =>
                            i == null
                              ? 0
                              : (i - 1 + filteredPhotos.length) % filteredPhotos.length,
                          )
                        }
                        aria-label="Previous photo"
                        className="spark-btn-ghost !p-0 w-8 h-8 rounded-lg grid place-items-center cursor-pointer"
                      >
                        <ChevronLeft size={15} strokeWidth={1.75} />
                      </button>
                      <span className="mono text-[11px] px-1 tab-num" style={META}>
                        {(lightboxIndex ?? 0) + 1} / {filteredPhotos.length}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxIndex((i) =>
                            i == null ? 0 : (i + 1) % filteredPhotos.length,
                          )
                        }
                        aria-label="Next photo"
                        className="spark-btn-ghost !p-0 w-8 h-8 rounded-lg grid place-items-center cursor-pointer"
                      >
                        <ChevronRight size={15} strokeWidth={1.75} />
                      </button>
                    </>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(null)}
                    aria-label="Close photo preview"
                    className="spark-btn-ghost !p-0 w-8 h-8 rounded-lg grid place-items-center cursor-pointer"
                  >
                    <X size={15} strokeWidth={1.75} />
                  </button>
                </div>
              </div>

              <div
                className="rounded-xl overflow-hidden flex items-center justify-center max-h-[65vh]"
                style={{ background: "var(--spark-surface-2)" }}
              >
                <RecapPhotoImg
                  displayUrl={activePhoto.url}
                  rawUrl={activePhoto.url}
                  width="full"
                  fit="contain"
                  alt={`${activePhoto.brandName} at ${activePhoto.storeName}`}
                  className="max-h-[65vh] w-full"
                  imgClassName="max-h-[65vh] w-auto max-w-full mx-auto"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span style={SECONDARY}>
                  {activePhoto.caption || "Approved field proof"}
                </span>
                <a
                  href={activePhoto.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline"
                  style={{ color: "var(--spark-text)" }}
                >
                  Open original
                  <ExternalLink size={12} />
                </a>
              </div>
            </div>
          </LazySparkOverlay>
        </Suspense>
      ) : null}

      {canManageAccess ? (
        <Suspense fallback={null}>
          <AccessManager tenantId={tenantId} />
        </Suspense>
      ) : null}
    </div>
  );
}

export default BrandComparePanel;
