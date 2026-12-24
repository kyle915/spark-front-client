import type { CSSProperties, ReactNode } from "react";
import { sidebarStartsCollapsed } from "@/layout/MobileNavContext";
import { SparkWorkingIndicator } from "@/motion/SparkWorkingIndicator";
import { PrintNote } from "@/shared/PrintNote";
import { useKeepEarlyPrint } from "@/shared/usePrintEverything";

/**
 * Layout-shaped loading skeletons with quiet accessible status announcements.
 *
 * Skeletons render alone during normal loads; `SparkWorkingIndicator` announces
 * loading to screen readers immediately and only reveals a quiet 12px
 * "Still loading" label after 5 seconds.
 */

const Block = ({
  className,
  style,
  children,
}: {
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) => (
  <div className={`skeleton-block ${className ?? ""}`} style={style}>
    {children}
  </div>
);

/** Fake sidebar + topbar so the app shell never collapses to a black page. */
export function AppShellSkeleton({
  children,
}: {
  children?: ReactNode;
}) {
  return (
    <div
      className="spark-app-shell spark-scale flex min-h-[100dvh] md:h-[100dvh] md:overflow-hidden spark-mesh"
      aria-busy="true"
      aria-label="Loading"
    >
      <aside
        className={`spark-sidebar spark-dark-surface ${sidebarStartsCollapsed() ? "is-collapsed w-[4.5rem]" : "w-64"} shrink-0 hidden md:flex flex-col h-dvh`}
        style={{
          background: "#111415",
          color: "#f2f3ee",
          borderRight: "1px solid rgba(255, 255, 255, 0.08)",
          ["--spark-ink-rgb" as string]: "255, 255, 255",
        }}
      >
        <div
          className="h-[58px] px-5 shrink-0 flex items-center justify-between"
          style={{ borderBottom: "1px solid rgba(255, 255, 255, 0.08)" }}
        >
          <Block style={{ height: 24, width: 108 }} />
          <Block style={{ height: 24, width: 24, borderRadius: "var(--spark-radius-control)" }} />
        </div>
        <div
          className="px-3 py-2.5 shrink-0"
          style={{ borderBottom: "1px solid rgba(255, 255, 255, 0.08)" }}
        >
          <Block style={{ height: 36, width: "100%", borderRadius: "var(--spark-radius-control)" }} />
        </div>
        <div className="flex-1 px-3 py-3 space-y-2.5">
          <Block style={{ height: 34, width: "100%", borderRadius: "var(--spark-radius-control)" }} />
          <Block style={{ height: 12, width: 64, marginTop: 12 }} />
          {[0, 1, 2, 3, 4].map((i) => (
            <Block key={i} style={{ height: 32, width: "100%", borderRadius: "var(--spark-radius-control)" }} />
          ))}
          <Block style={{ height: 12, width: 84, marginTop: 14 }} />
          {[0, 1, 2].map((i) => (
            <Block key={`b${i}`} style={{ height: 32, width: "100%", borderRadius: "var(--spark-radius-control)" }} />
          ))}
        </div>
        <div
          className="px-3 py-3 shrink-0 flex items-center gap-3"
          style={{ borderTop: "1px solid rgba(255, 255, 255, 0.08)" }}
        >
          <Block style={{ height: 32, width: 32, borderRadius: 999 }} />
          <div className="flex-1 space-y-1.5">
            <Block style={{ height: 12, width: 92 }} />
            <Block style={{ height: 10, width: 68 }} />
          </div>
        </div>
      </aside>
      <div className="spark-studio-frame flex flex-col flex-1 min-w-0">
        <header
          className="min-h-[48px] md:min-h-[51px] shrink-0 flex items-center justify-between px-3 sm:px-6"
          style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}
        >
          <Block style={{ height: 14, width: 136 }} />
          <div className="flex items-center gap-2">
            <Block style={{ height: 32, width: 156, borderRadius: "var(--spark-radius-control)" }} />
            <Block style={{ height: 32, width: 32, borderRadius: "var(--spark-radius-control)" }} />
          </div>
        </header>
        <main className="spark-main-scroll flex-1 overflow-y-auto">
          <div className="p-5 sm:p-6 lg:p-9 min-h-full">
            {children ?? <DashboardSkeleton />}
          </div>
        </main>
      </div>
    </div>
  );
}

/**
 * Content-pane fallback for a lazy route inside the signed-in shell.
 * Hidden for the first ~150ms via `.spark-delayed-fallback`, then reveals the
 * page silhouette while keeping loading feedback quiet until 5 seconds.
 */
export function RouteContentSkeleton() {
  const printNote = useKeepEarlyPrint();
  return (
    <div
      className="spark-delayed-fallback space-y-6 w-full max-w-[1600px]"
      aria-busy="true"
      aria-label="Loading page"
    >
      <PrintNote text={printNote} />
      <div>
        <Block style={{ height: 32, width: "36%" }} />
        <Block style={{ height: 14, width: "24%", marginTop: 12 }} />
      </div>
      <Block
        className="flex items-center justify-center px-4"
        style={{ height: 56 }}
      >
        <SparkWorkingIndicator label="Loading page" />
      </Block>
      <div className="space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <Block key={i} style={{ height: 64 }} />
        ))}
      </div>
    </div>
  );
}

/** Compact card shimmer for a dashboard panel, map, or KPI slot. */
export function PanelSkeleton({ label = "Loading" }: { label?: string }) {
  return (
    <div
      className="spark-card p-5 space-y-3"
      aria-busy="true"
      aria-label={label}
    >
      <div className="skeleton-block" style={{ height: 12, width: 160 }} />
      <div
        className="skeleton-block flex items-center justify-center px-4"
        style={{ height: 96 }}
      >
        <SparkWorkingIndicator label={label} />
      </div>
      <div className="skeleton-block" style={{ height: 14, width: "55%" }} />
    </div>
  );
}

/** 3-row Recommended Actions & Signals workbench skeleton matching Client Home geometry. */
export function RecommendedActionsSkeleton({
  delayed = true,
}: {
  delayed?: boolean;
}) {
  return (
    <div
      className={`spark-card overflow-hidden${delayed ? " spark-delayed-fallback" : ""}`}
      aria-busy="true"
      aria-label="Loading recommended actions"
    >
      <div
        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}
      >
        <div className="space-y-1.5">
          <Block style={{ height: 16, width: 188 }} />
          <Block style={{ height: 12, width: 248 }} />
        </div>
        <Block style={{ height: 30, width: 264, borderRadius: "var(--spark-radius-control)" }} />
      </div>
      <div className="divide-y divide-spark-hairline">
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className="px-4 py-3.5 flex items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3 flex-1 min-w-0">
              <Block
                className="shrink-0 mt-0.5"
                style={{ height: 28, width: 28, borderRadius: "var(--spark-radius-control)" }}
              />
              <div className="space-y-1.5 flex-1 min-w-0">
                <Block style={{ height: 14, width: row === 0 ? "58%" : row === 1 ? "46%" : "52%" }} />
                <Block style={{ height: 12, width: row === 0 ? "78%" : row === 1 ? "66%" : "70%" }} />
              </div>
            </div>
            <Block
              className="shrink-0"
              style={{ height: 30, width: 96, borderRadius: "var(--spark-radius-control)" }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  const printNote = useKeepEarlyPrint();
  return (
    <div className="space-y-4 w-full" aria-busy="true" aria-label="Loading dashboard">
      <PrintNote text={printNote} />
      {/* Horizon bar matching Client Home sticky bar */}
      <div className="spark-sticky-horizon py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Block style={{ height: 24, width: 132 }} />
          <Block style={{ height: 14, width: 148 }} />
        </div>
        <div className="flex items-center gap-2">
          <Block style={{ height: 32, width: 184, borderRadius: "var(--spark-radius-control)" }} />
          <Block style={{ height: 32, width: 108, borderRadius: "var(--spark-radius-control)" }} />
        </div>
      </div>

      {/* Fused 5-KPI header band + interactive chart stage */}
      <div className="spark-card overflow-hidden">
        <div
          className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3"
          style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}
        >
          <Block style={{ height: 18, width: 184 }} />
          <div className="flex items-center gap-2">
            <Block style={{ height: 28, width: 112, borderRadius: "var(--spark-radius-control)" }} />
            <Block style={{ height: 28, width: 136, borderRadius: "var(--spark-radius-control)" }} />
          </div>
        </div>
        <div
          className="grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-spark-hairline"
          style={{ borderBottom: "1px solid var(--spark-hairline, var(--spark-border))" }}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className={`p-3.5 sm:p-4 space-y-2 ${i === 4 ? "col-span-2 lg:col-span-1" : ""}`}
            >
              <Block style={{ height: 12, width: "62%" }} />
              <Block style={{ height: 26, width: "48%" }} />
              <Block style={{ height: 14, width: "74%" }} />
            </div>
          ))}
        </div>
        <div className="p-4 lg:p-5">
          <Block
            className="flex items-center justify-center px-4"
            style={{ height: 256 }}
          >
            <SparkWorkingIndicator label="Loading program KPIs" />
          </Block>
        </div>
      </div>

      {/* 3-row Recommended Actions & Signals workbench skeleton */}
      <RecommendedActionsSkeleton delayed={false} />
    </div>
  );
}

export function RecapsListSkeleton() {
  return (
    <div className="space-y-4 w-full max-w-[1600px]" aria-busy="true" aria-label="Loading recaps">
      <div className="spark-card p-3 flex flex-wrap gap-2 items-center">
        <Block style={{ height: 40, width: 100 }} />
        <Block style={{ height: 40, flex: 1, minWidth: 180 }} />
        <Block style={{ height: 40, width: 140 }} />
        <Block style={{ height: 40, width: 160 }} />
      </div>
      <div className="flex justify-center py-1">
        <SparkWorkingIndicator label="Loading recaps" />
      </div>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div
          key={i}
          className="spark-card p-4 flex items-center gap-4"
        >
          <Block style={{ height: 56, width: 56, borderRadius: "var(--spark-radius-control)" }} />
          <div className="flex-1 space-y-2">
            <Block style={{ height: 16, width: "40%" }} />
            <Block style={{ height: 12, width: "24%" }} />
          </div>
          <Block style={{ height: 24, width: 72, borderRadius: 999 }} />
        </div>
      ))}
    </div>
  );
}

/**
 * Geometry-matched skeleton for `RecapsListInner` inside `SparkRecapsList`
 * (where the sticky toolbar and 4-tile KPI strip are already rendered above).
 * Matches the 3-column `RecapCard` grid (`h-32` photo banner + title/meta +
 * 3-column metrics footer) or compact row group so workspace switches and cold
 * loads produce zero layout shift.
 */
export function RecapsCardGridSkeleton({
  density = "cards",
}: {
  density?: "cards" | "comfortable" | "compact";
}) {
  if (density === "compact") {
    return (
      <div aria-busy="true" aria-label="Loading recaps">
        <div className="flex justify-center py-1 mb-2">
          <SparkWorkingIndicator label="Loading recaps" />
        </div>
        <div className="spark-inset-group">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="px-4 py-3 flex items-center gap-3"
              style={{
                borderBottom:
                  i < 5 ? "1px solid var(--spark-hairline)" : undefined,
              }}
            >
              <Block style={{ height: 40, width: 40, borderRadius: "var(--spark-radius-control)" }} />
              <div className="flex-1 space-y-1.5">
                <Block style={{ height: 14, width: "42%" }} />
                <Block style={{ height: 11, width: "26%" }} />
              </div>
              <Block style={{ height: 22, width: 68, borderRadius: 999 }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading recaps">
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="spark-card overflow-hidden">
            <Block
              className={i === 1 ? "flex items-center justify-center px-3" : ""}
              style={{ height: 128, borderRadius: 0 }}
            >
              {i === 1 ? <SparkWorkingIndicator label="Loading recaps" /> : null}
            </Block>
            <div className="p-4 space-y-3">
              <div className="space-y-2">
                <Block style={{ height: 16, width: "78%" }} />
                <Block style={{ height: 12, width: "48%" }} />
                <Block style={{ height: 11, width: "56%" }} />
              </div>
              <div
                className="pt-3 grid grid-cols-3 gap-2"
                style={{ borderTop: "1px solid var(--spark-hairline)" }}
              >
                <div className="space-y-1.5">
                  <Block style={{ height: 18, width: 36 }} />
                  <Block style={{ height: 10, width: 56 }} />
                </div>
                <div className="space-y-1.5">
                  <Block style={{ height: 18, width: 28 }} />
                  <Block style={{ height: 10, width: 36 }} />
                </div>
                <div className="space-y-1.5">
                  <Block style={{ height: 18, width: 40 }} />
                  <Block style={{ height: 10, width: 36 }} />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RecapDetailSkeleton() {
  return (
    <div className="max-w-7xl space-y-5" aria-busy="true" aria-label="Loading recap">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div className="space-y-2 flex-1">
          <Block style={{ height: 10, width: 120 }} />
          <Block style={{ height: 32, width: "50%" }} />
          <Block style={{ height: 14, width: "30%" }} />
        </div>
        <Block style={{ height: 40, width: 140, borderRadius: "var(--spark-radius-control)" }} />
      </div>
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <Block
            className="flex items-center justify-center px-4"
            style={{ height: 220 }}
          >
            <SparkWorkingIndicator label="Loading recap" />
          </Block>
          <div className="grid grid-cols-3 gap-3">
            <Block style={{ height: 120 }} />
            <Block style={{ height: 120 }} />
            <Block style={{ height: 120 }} />
          </div>
        </div>
        <Block style={{ height: 360 }} />
      </div>
    </div>
  );
}
