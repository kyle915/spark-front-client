import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useLocation } from "react-router";
import useSparkRole from "@/hooks/useSparkRole";
import { prefetchRouteChunk } from "@/routes/routeChunkPrefetch";
import { useAuthStore } from "@/store/authStore";
import type { HubTabItem } from "./sparkHubNav";

/** Tabs folded by ``group`` in first-seen order; null when they have none. */
function groupHubTabs(
  tabs: readonly HubTabItem[],
): { name: string; tabs: HubTabItem[] }[] | null {
  if (!tabs.some((t) => t.group)) return null;
  const out: { name: string; tabs: HubTabItem[] }[] = [];
  for (const tab of tabs) {
    const name = tab.group ?? tab.label;
    const found = out.find((g) => g.name === name);
    if (found) found.tabs.push(tab);
    else out.push({ name, tabs: [tab] });
  }
  return out;
}

export const SparkHubTabs: React.FC<{
  tabs: readonly HubTabItem[];
  ariaLabel: string;
}> = ({ tabs, ariaLabel }) => {
  const { pathname, search } = useLocation();
  const { isClient } = useSparkRole();
  const visible = useMemo(
    () => tabs.filter((t) => !t.adminOnly || !isClient),
    [tabs, isClient],
  );
  const navRef = useRef<HTMLElement | null>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [indicator, setIndicator] = useState<{
    left: number;
    width: number;
    visible: boolean;
  }>({ left: 0, width: 0, visible: false });

  const fullUrl = `${pathname}${search}`;

  const tabMatchScore = useCallback(
    (tab: HubTabItem): number => {
      if (tab.to.includes("?")) {
        return fullUrl === tab.to ? tab.to.length + 1000 : -1;
      }
      if (tab.to === "/photo-wall" && search.includes("pinned=1")) {
        return -1;
      }
      const candidates = tab.matchPaths ?? [tab.to];
      let best = -1;
      for (const p of candidates) {
        if (pathname === p) {
          best = Math.max(best, p.length + 500);
        } else if (!tab.exact && pathname.startsWith(`${p}/`)) {
          best = Math.max(best, p.length);
        }
      }
      return best;
    },
    [fullUrl, pathname, search],
  );

  const activeKey = useMemo(() => {
    let bestTo: string | null = null;
    let bestScore = -1;
    for (const tab of visible) {
      const score = tabMatchScore(tab);
      if (score > bestScore) {
        bestScore = score;
        bestTo = tab.to;
      }
    }
    return bestTo;
  }, [visible, tabMatchScore]);

  const isTabActive = useCallback(
    (tab: HubTabItem): boolean => activeKey !== null && tab.to === activeKey,
    [activeKey],
  );

  const warmTab = useCallback(
    (to: string, active: boolean) => {
      if (active) return;
      prefetchRouteChunk(to);
      if (import.meta.env.VITEST) return;
      const tenantId = useAuthStore.getState().tenantId;
      if (!tenantId) return;
      void Promise.all([
        import("@/api/relay/environment"),
        import("@/lib/prefetchHotRelayData"),
      ])
        .then(([envMod, prefetchMod]) => {
          prefetchMod.prefetchRouteDataOnIntent(
            envMod.default,
            tenantId,
            to,
            { isClient },
          );
        })
        .catch(() => {});
    },
    [isClient],
  );

  const measure = useCallback(() => {
    const el = activeKey ? linkRefs.current[activeKey] : null;
    if (!el || el.offsetWidth <= 0) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    setIndicator({
      left: el.offsetLeft,
      width: el.offsetWidth,
      visible: true,
    });
  }, [activeKey]);

  useLayoutEffect(() => {
    measure();
  }, [measure, visible]);

  useEffect(() => {
    const el = navRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  // On a phone the row is wider than the screen: show the page you are on in it.
  const boxRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const rows = [navRef.current, ...(boxRef.current?.querySelectorAll("nav") ?? [])];
    for (const row of rows) {
      if (!row || !(row.scrollWidth > row.clientWidth)) continue;
      const current = row.querySelector<HTMLElement>("[aria-current]");
      if (!current) continue;
      const { left, width } = current.getBoundingClientRect();
      row.scrollLeft += left - row.getBoundingClientRect().left - (row.clientWidth - width) / 2;
    }
  }, [activeKey, visible]);

  if (visible.length <= 1) return null;

  const groups = groupHubTabs(visible);
  if (groups) {
    const current =
      groups.find((g) => g.tabs.some((t) => t.to === activeKey)) ?? null;
    return (
      <div ref={boxRef} className="space-y-2 max-w-full print:hidden">
        <nav
          aria-label={ariaLabel}
          className="spark-hub-tabs max-w-full overflow-x-auto spark-scroll-fade"
        >
          {groups.map((g) => {
            const active = g === current;
            const to = g.tabs[0].to;
            return (
              <Link
                key={g.name}
                to={to}
                onMouseEnter={() => warmTab(to, active)}
                onFocus={() => warmTab(to, active)}
                aria-current={active ? "true" : undefined}
                className={`spark-hub-tab whitespace-nowrap no-underline ${active ? "is-active" : ""}`}
              >
                {g.name}
              </Link>
            );
          })}
        </nav>
        {current && current.tabs.length > 1 ? (
          <nav
            aria-label={`${current.name} reports`}
            className="pill-group max-w-full overflow-x-auto"
          >
            {current.tabs.map((tab) => {
              const active = isTabActive(tab);
              return (
                <Link
                  key={tab.to}
                  to={tab.to}
                  onMouseEnter={() => warmTab(tab.to, active)}
                  onFocus={() => warmTab(tab.to, active)}
                  aria-current={active ? "page" : undefined}
                  className={`pill-btn whitespace-nowrap no-underline ${active ? "on" : ""}`}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>
        ) : null}
      </div>
    );
  }

  return (
    <nav
      ref={navRef}
      aria-label={ariaLabel}
      className={`spark-hub-tabs ${indicator.visible ? "has-hub-indicator " : ""}max-w-full overflow-x-auto spark-scroll-fade print:hidden`}
    >
      {indicator.visible ? (
        <span
          aria-hidden="true"
          className="spark-hub-indicator"
          style={{
            width: indicator.width,
            transform: `translateX(${indicator.left}px)`,
          }}
        />
      ) : null}
      {visible.map((tab) => {
        const active = isTabActive(tab);
        return (
          <Link
            key={tab.to}
            ref={(node) => {
              linkRefs.current[tab.to] = node;
            }}
            to={tab.to}
            onMouseEnter={() => warmTab(tab.to, active)}
            onFocus={() => warmTab(tab.to, active)}
            aria-current={active ? "page" : undefined}
            className={`spark-hub-tab whitespace-nowrap no-underline ${active ? "is-active" : ""}`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
};

export default SparkHubTabs;
