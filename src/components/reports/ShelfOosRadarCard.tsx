import React, { lazy, Suspense, useMemo, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ShelfOosRadarQuery } from "@/api/queries/ShelfOosRadarQuery";
import type { ShelfOosRadarQuery as ShelfOosRadarQueryType } from "@/api/queries/__generated__/ShelfOosRadarQuery.graphql";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import { buildRepeatDemoHref } from "@/recap/repeatDemoUrl";
import type { PhotoLightboxItem } from "@/shared/PhotoLightbox";

const PhotoLightbox = lazy(() =>
  import("@/shared/PhotoLightbox").then((m) => ({ default: m.PhotoLightbox })),
);
import SparkThumb from "@/shared/SparkThumb";
import { directThumbUrl, thumbSources } from "@/utils/thumb";
import { formatEventDate } from "@/utils/eventLabel";
import { useStoreSheetStore } from "@/store/storeSheetStore";
import {
  territoryFilterArgs,
  useActiveTerritoryScope,
} from "@/store/territoryStore";
import {
  buildBulkBuyerRestockDigest,
  buildBuyerRestockNote,
  buildShelfOosRadarItems,
} from "./shelfOosRadar";

function defaultLast30Start(): string {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export const ShelfOosRadarCard: React.FC<{
  tenantId: string;
  brandName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  retailerFilter?: string;
  marketFilter?: string;
  maxVisible?: number;
  embedded?: boolean;
}> = ({
  tenantId,
  brandName,
  startDate,
  endDate,
  retailerFilter,
  marketFilter,
  maxVisible = 6,
  embedded = false,
}) => {
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
  const scope = useActiveTerritoryScope();
  const territoryArgs = useMemo(() => territoryFilterArgs(scope), [scope]);
  const effectiveStart = useMemo(
    () => startDate ?? defaultLast30Start(),
    [startDate],
  );
  const data = useLazyLoadQuery<ShelfOosRadarQueryType>(
    ShelfOosRadarQuery,
    {
      tenantId,
      startDate: effectiveStart,
      endDate: endDate ?? null,
      ...territoryArgs,
    },
    { fetchPolicy: "store-or-network" },
  );

  const hub = data.shelfVoiceHub;
  const items = useMemo(
    () =>
      hub?.status === "ready"
        ? buildShelfOosRadarItems(hub.stores, hub.shelfPhotos, {
            retailer: retailerFilter,
            market: marketFilter,
          })
        : [],
    [hub, retailerFilter, marketFilter],
  );

  const [expanded, setExpanded] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<{
    url: string;
    caption: string;
  } | null>(null);

  if (items.length === 0) {
    if (!embedded) return null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 py-1 text-xs" style={{ color: "var(--spark-text-meta)" }}>
        <span>No out-of-stock or low-stock alerts in this window.</span>
        <Link
          to="/shelf-voice"
          className="font-medium underline underline-offset-2"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          Open Shelf &amp; Voice
        </Link>
      </div>
    );
  }

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://client.igniteproductions.co";
  const oosCount = items.filter((i) => i.severity === "out_of_stock").length;
  const lowCount = items.length - oosCount;
  const shown = expanded ? items : items.slice(0, maxVisible);
  const bulkDigest = buildBulkBuyerRestockDigest(items, { brandName, origin });

  const lightboxPhotos: PhotoLightboxItem[] = lightboxUrl
    ? [
        {
          url: lightboxUrl.url,
          thumb: directThumbUrl(lightboxUrl.url, 400) || lightboxUrl.url,
          caption: lightboxUrl.caption,
          name: lightboxUrl.caption,
        },
      ]
    : [];

  const countSummary = [
    oosCount > 0 ? `${oosCount} out of stock` : "",
    lowCount > 0 ? `${lowCount} running low` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section
      aria-label="Shelf out-of-stock radar"
      className={embedded ? "space-y-4" : "spark-card p-5 sm:p-6 space-y-4"}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2
              className="text-base font-semibold m-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.015em" }}
            >
              Doors needing restock follow-up
            </h2>
            {countSummary ? (
              <span
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {countSummary}
              </span>
            ) : null}
          </div>
          <p className="text-xs mt-1 m-0" style={{ color: "var(--spark-text-meta)" }}>
            From approved BA shelf checks — copy any door&apos;s note for your
            distributor rep or retail buyer.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {items.length > 1 ? (
            <CopyMorphButton
              text={bulkDigest}
              label={`Copy all (${items.length})`}
              copiedLabel="Copied digest"
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface-2, transparent)",
                color: "var(--spark-text)",
              }}
            />
          ) : null}
          <Link
            to="/shelf-voice"
            className="px-3 py-1.5 rounded-lg text-xs font-medium no-underline hover:underline"
            style={{
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
            }}
          >
            Full shelf audit
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {shown.map((item) => {
          const isOos = item.severity === "out_of_stock";
          const noteText = buildBuyerRestockNote(item, { brandName, origin });
          return (
            <div
              key={`${item.storeKey || item.storeName}-${item.latestDate}`}
              className="rounded-xl p-3 flex items-start gap-3"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.02))",
              }}
            >
              {item.photoUrl ? (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxUrl({
                      url: item.photoUrl!,
                      caption: `${item.storeName} · ${item.statusLabel} (${formatEventDate(
                        item.photoDate || item.latestDate,
                      )})`,
                    })
                  }
                  className="shrink-0 w-16 h-16 rounded-lg overflow-hidden cursor-zoom-in"
                  style={{ border: "1px solid var(--spark-border)" }}
                  aria-label={`Inspect shelf photo at ${item.storeName}`}
                >
                  <SparkThumb
                    sources={thumbSources(item.photoUrl, 400)}
                    alt={`${item.storeName} shelf photo`}
                  />
                </button>
              ) : null}

              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      openStoreSheet({
                        storeKey: item.storeKey || undefined,
                        storeName: item.storeName,
                        fallbackTitle: item.storeName,
                      })
                    }
                    className="text-sm font-semibold truncate text-left hover:underline cursor-pointer"
                    style={{
                      background: "none",
                      border: 0,
                      padding: 0,
                      color: "var(--spark-text)",
                    }}
                  >
                    {item.storeName}
                  </button>
                  <span
                    className="text-xs shrink-0 font-medium"
                    style={{
                      color: isOos
                        ? "var(--spark-flag-ink, var(--spark-text))"
                        : "var(--spark-text-meta)",
                    }}
                  >
                    {isOos ? "Out of stock" : "Running low"}
                  </span>
                </div>

                <p
                  className="text-xs truncate tab-num"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {[
                    item.locationLabel,
                    item.latestDate ? formatEventDate(item.latestDate) : "",
                    item.statusLabel,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>

                {item.skus.length > 0 ? (
                  <p
                    className="text-xs line-clamp-1"
                    style={{ color: "var(--spark-text-secondary)" }}
                  >
                    <span style={{ color: "var(--spark-text-meta)" }}>SKUs: </span>
                    {item.skus.slice(0, 3).join(", ")}
                    {item.skus.length > 3 ? ` +${item.skus.length - 3}` : ""}
                  </p>
                ) : null}

                {item.stockoutSignal ? (
                  <p
                    className="text-xs line-clamp-1"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    &ldquo;{item.stockoutSignal}&rdquo;
                  </p>
                ) : null}

                <div className="flex items-center gap-2 pt-1 flex-wrap">
                  <CopyMorphButton
                    text={noteText}
                    label="Copy restock note"
                    copiedLabel="Copied note"
                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer"
                    style={{
                      background: "var(--spark-lime)",
                      color: "var(--spark-on-accent)",
                      border: "none",
                    }}
                  />
                  {(() => {
                    const visitHref = buildRepeatDemoHref({
                      isAuthenticated: true,
                      storeName: item.storeName,
                      address: item.locationLabel || null,
                      skuNames: item.skus,
                      sourceLabel: "out-of-stock alert",
                    });
                    return visitHref ? (
                      <Link
                        to={visitHref}
                        className="px-2.5 py-1 rounded-md text-[11px] font-semibold no-underline transition hover:opacity-85"
                        style={{
                          border: "1px solid var(--spark-border)",
                          background: "var(--spark-surface)",
                          color: "var(--spark-text)",
                        }}
                      >
                        Book visit
                      </Link>
                    ) : null;
                  })()}
                  {item.latestRecapUuid ? (
                    <Link
                      to={`/recap/view-custom/${item.latestRecapUuid}`}
                      className="text-[11px] font-medium underline"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Open recap
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {items.length > maxVisible ? (
        <div>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-xs font-semibold underline cursor-pointer"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {expanded
              ? "Show fewer doors"
              : `Show all ${items.length} flagged doors`}
          </button>
        </div>
      ) : null}

      {lightboxUrl ? (
        <Suspense fallback={null}>
          <PhotoLightbox
            photos={lightboxPhotos}
            index={0}
            onClose={() => setLightboxUrl(null)}
            onStep={() => {}}
          />
        </Suspense>
      ) : null}
    </section>
  );
};

export default ShelfOosRadarCard;
