import { useMemo } from "react";
import { Route as RouteIcon } from "lucide-react";
import {
  multiStopDirectionsUrl,
  type OptimizedRoute,
} from "./accountMapIntelApi";
import type { Store } from "./accountStores";

export interface AccountMapBlitzRoutePanelProps {
  activeRoute: OptimizedRoute;
  stores: ReadonlyArray<Store>;
  onShowOnMap: (key: string) => void;
  onDismiss: () => void;
}

export default function AccountMapBlitzRoutePanel({
  activeRoute,
  stores,
  onShowOnMap,
  onDismiss,
}: AccountMapBlitzRoutePanelProps) {
  const routeMapsHref = useMemo(() => {
    if (!activeRoute.ok) return null;
    const pts = activeRoute.orderedKeys
      .map((k) => stores.find((s) => s.key === k)?.position)
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    return multiStopDirectionsUrl(pts);
  }, [activeRoute, stores]);

  if (!activeRoute.ok) return null;

  return (
    <div
      role="region"
      aria-label="Optimized market blitz route"
      className="spark-card p-4 space-y-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <RouteIcon size={14} style={{ color: "var(--spark-text)" }} />
          <span
            className="font-bold text-sm"
            style={{ color: "var(--spark-text)" }}
          >
            Optimized {activeRoute.orderedKeys.length}-stop blitz route
          </span>
          <span className="chip chip-sm chip-muted tab-num">
            {activeRoute.totalMiles} mi · ~{activeRoute.totalMinutes} min drive
          </span>
        </div>
        <div className="flex items-center gap-3">
          {routeMapsHref ? (
            <a
              href={routeMapsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline"
              style={{ color: "var(--spark-text)" }}
            >
              Open route in Google Maps ↗
            </a>
          ) : null}
          <button
            type="button"
            onClick={onDismiss}
            className="underline cursor-pointer"
            style={{
              color: "var(--spark-text-meta)",
              background: "none",
              border: 0,
            }}
          >
            Hide route
          </button>
        </div>
      </div>
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 m-0 p-0 list-none">
        {activeRoute.orderedKeys.map((k, idx) => {
          const s = stores.find((item) => item.key === k);
          const leg = activeRoute.legs[idx];
          return (
            <li key={k} className="inline-flex items-center gap-1.5">
              <span
                className="inline-grid place-items-center rounded-full font-bold tab-num"
                style={{
                  width: 18,
                  height: 18,
                  fontSize: 10,
                  background: "var(--spark-text)",
                  color: "var(--spark-surface)",
                }}
              >
                {idx + 1}
              </span>
              <button
                type="button"
                onClick={() => onShowOnMap(k)}
                className="font-medium hover:underline cursor-pointer"
                style={{
                  color: "var(--spark-text)",
                  background: "none",
                  border: 0,
                  padding: 0,
                }}
              >
                {s?.name ?? k}
              </button>
              {leg ? (
                <span style={{ color: "var(--spark-text-meta)" }}>
                  → {leg.minutes}m
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
