import React, { useMemo, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import { ShelfOosRadarQuery } from "@/api/queries/ShelfOosRadarQuery";
import type { ShelfOosRadarQuery as ShelfOosRadarQueryType } from "@/api/queries/__generated__/ShelfOosRadarQuery.graphql";
import { CopyMorphButton } from "@/motion/CopyMorphButton";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import SparkThumb from "@/shared/SparkThumb";
import { directThumbUrl, thumbSources } from "@/utils/thumb";
import { formatEventDate } from "@/utils/eventLabel";
import { useStoreSheetStore } from "@/store/storeSheetStore";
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
}> = ({
  tenantId,
  brandName,
  startDate,
  endDate,
  retailerFilter,
  marketFilter,
  maxVisible = 6,
}) => {
  const openStoreSheet = useStoreSheetStore((s) => s.openStoreSheet);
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

  if (items.length === 0) return null;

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

  return (
    <section
      aria-label="Shelf out-of-stock radar"
      className="spark-card p-5 sm:p-6 space-y-4"
      style={{
        borderLeft:
          oosCount > 0
            ? "3px solid var(--spark-orange)"
            : "3px solid var(--spark-gold, #eab308)",
      }}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="mono text-[10px] font-semibold uppercase"
              style={{
                letterSpacing: "0.16em",
                color:
                  oosCount > 0 ? "var(--spark-orange)" : "var(--spark-text-meta)",
              }}
            >
              SHELF OOS RADAR
            </span>
            {oosCount > 0 ? (
              <span
                className="mono text-[10px] px-2 py-0.5 rounded-full font-semibold"
                style={{
                  background: "rgba(239, 90, 42, 0.14)",
                  border: "1px solid rgba(239, 90, 42, 0.38)",
                  color: "var(--spark-orange)",
                }}
              >
                {oosCount} OUT OF STOCK
              </span>
            ) : null}
            {lowCount > 0 ? (
              <span
                className="mono text-[10px] px-2 py-0.5 rounded-full font-semibold"
                style={{
                  background: "rgba(234, 179, 8, 0.12)",
                  border: "1px solid rgba(234, 179, 8, 0.34)",
                  color: "var(--spark-gold, #d97706)",
                }}
              >
                {lowCount} LOW SHELF
              </span>
            ) : null}
          </div>
          <h2
            className="display text-base sm:text-lg font-bold mt-1"
            style={{ letterSpacing: "-0.02em" }}
          >
            Doors needing restock follow-up
          </h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
            Timestamped BA shelf audits from approved recaps — copy any door&apos;s
            proof note for your distributor rep or retail buyer.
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
            to="/reports/shelf-voice"
            className="px-3 py-1.5 rounded-lg text-xs font-semibold no-underline"
            style={{
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text-secondary)",
            }}
          >
            Full shelf audit →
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
                    className="mono text-[10px] shrink-0 font-semibold"
                    style={{
                      color: isOos
                        ? "var(--spark-orange)"
                        : "var(--spark-gold, #d97706)",
                    }}
                  >
                    {isOos ? "OOS" : "LOW"}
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
        <PhotoLightbox
          photos={lightboxPhotos}
          index={0}
          onClose={() => setLightboxUrl(null)}
          onStep={() => {}}
        />
      ) : null}
    </section>
  );
};

export default ShelfOosRadarCard;
