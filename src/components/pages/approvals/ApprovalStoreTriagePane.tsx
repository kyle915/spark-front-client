import { lazy, Suspense, useMemo, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import {
  ArrowUpRight,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  Package,
  Store,
} from "lucide-react";
import ErrorBoundary from "@/components/ErrorBoundary";

const PhotoLightbox = lazy(() =>
  import("@/shared/PhotoLightbox").then((m) => ({ default: m.PhotoLightbox })),
);
import { ResolveStoreKeyQuery } from "@/api/queries/ResolveStoreKeyQuery";
import type { ResolveStoreKeyQuery as ResolveStoreKeyQueryType } from "@api/queries/__generated__/ResolveStoreKeyQuery.graphql";
import { StoreProfileQuery } from "@/api/queries/StoreProfileQuery";
import type { StoreProfileQuery as StoreProfileQueryType } from "@api/queries/__generated__/StoreProfileQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import {
  extractRetailerBannerName,
  useBuyerPackStore,
} from "@/store/buyerPackStore";
import {
  activationLabel,
  count,
  dayLabel,
  isStoreKey,
  percent,
  recapHref,
  storeHref,
  visitStatusLabel,
} from "@/lib/storeProfile";
import { countedForConversion } from "@/lib/resultLabels";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { approvalNumberParts, type ApprovalNumbers } from "./approvalNumbers";
import { CanEdit } from "@/shared/ViewOnly";

const LazyLocationMap = lazy(() => import("@/shared/LocationMap"));

export interface TriagePaneItem {
  kind: "request" | "recap";
  recapKind?: "legacy" | "custom";
  tenantId?: string | null;
  id: string;
  uuid: string;
  codeLabel?: string;
  title: string;
  venue: string | null;
  where: string;
  address?: string | null;
  coordinates?: readonly (number | string | null | undefined)[] | null;
  dateLabel?: string | null;
  timeLabel?: string | null;
  typeLabel?: string | null;
  requester?: string | null;
  products?: readonly string[];
  heroImage?: string | null;
  fileCount?: number;
  numbers?: ApprovalNumbers;
}

const RULE = "1px solid var(--spark-border)";

function hasCoords(
  coords: readonly (number | string | null | undefined)[] | null | undefined,
): coords is readonly [number | string, number | string] {
  if (!coords || coords.length < 2) return false;
  if (
    coords[0] == null ||
    coords[1] == null ||
    coords[0] === "" ||
    coords[1] === ""
  ) {
    return false;
  }
  const lat = Number(coords[0]);
  const lng = Number(coords[1]);
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat !== 0 &&
    lng !== 0 &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

const StoreTriageSkeleton: React.FC = () => (
  <div
    className="divide-y"
    style={{ borderColor: "var(--spark-border)" }}
    aria-busy="true"
    aria-label="Loading store performance"
  >
    <div className="p-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="rounded-xl p-3 space-y-2"
          style={{
            background: "rgba(var(--spark-ink-rgb), 0.03)",
            border: RULE,
          }}
        >
          <div className="skeleton-block" style={{ height: 10, width: 64 }} />
          <div className="skeleton-block" style={{ height: 22, width: 44 }} />
        </div>
      ))}
    </div>
    <div className="p-4">
      <div className="skeleton-block rounded-xl" style={{ height: 180 }} />
    </div>
    <div className="p-4 space-y-2.5">
      <div className="skeleton-block" style={{ height: 14, width: 140 }} />
      <div className="skeleton-block" style={{ height: 44 }} />
      <div className="skeleton-block" style={{ height: 44 }} />
    </div>
  </div>
);

const MapCard: React.FC<{
  coordinates: readonly (number | string | null | undefined)[] | null | undefined;
  venue: string;
  address: string;
}> = ({ coordinates, venue, address }) => {
  const mapQuery = encodeURIComponent([venue, address].filter(Boolean).join(" "));
  const googleMapsHref = mapQuery
    ? `https://www.google.com/maps/search/?api=1&query=${mapQuery}`
    : null;
  const accountMapHref = `/account-map?q=${encodeURIComponent(venue || address)}`;

  return (
    <section aria-label="Store location">
      <div
        className="px-4 py-2.5 flex items-center justify-between gap-2"
        style={{ borderBottom: RULE }}
      >
        <span
          className="inline-flex items-center gap-1.5 text-xs font-semibold"
          style={{ color: "var(--spark-text)" }}
        >
          <MapPin size={13.5} style={{ color: "var(--spark-text-secondary)" }} />
          Store location
        </span>
        <div className="flex items-center gap-3 text-xs">
          {googleMapsHref ? (
            <a
              href={googleMapsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:underline"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Google Maps
              <ExternalLink size={11} />
            </a>
          ) : null}
          <Link
            to={accountMapHref}
            className="hover:underline"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Account Map
          </Link>
        </div>
      </div>

      {hasCoords(coordinates) ? (
        <div className="h-[200px] w-full relative overflow-hidden">
          <Suspense
            fallback={
              <div className="skeleton-block w-full h-full" aria-label="Loading map" />
            }
          >
            <LazyLocationMap
              coordinates={coordinates}
              label={venue}
              address={address || undefined}
              zoom={14}
              heightClassName="h-full"
            />
          </Suspense>
        </div>
      ) : (
        <div className="px-4 py-5 text-xs space-y-1" style={{ color: "var(--spark-text-meta)" }}>
          <p className="font-medium m-0" style={{ color: "var(--spark-text)" }}>
            {address || venue || "Address pending"}
          </p>
          <p className="m-0">
            Map pin will appear once this address is geocoded.
          </p>
        </div>
      )}

      {address ? (
        <div
          className="px-4 py-2 text-xs truncate"
          style={{
            borderTop: RULE,
            color: "var(--spark-text-meta)",
            background: "rgba(var(--spark-ink-rgb), 0.02)",
          }}
          title={address}
        >
          {address}
        </div>
      ) : null}
    </section>
  );
};

const FirstTimeDoorFallback: React.FC<{
  item: TriagePaneItem;
  tenantId: string;
}> = ({ item, tenantId }) => {
  const venue = item.venue || item.title;
  const address = item.address || (item.where !== "—" ? item.where : "");
  const banner = extractRetailerBannerName(venue);

  return (
    <div className="divide-y" style={{ borderColor: "var(--spark-border)" }}>
      <div className="p-4 space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span
            className="inline-flex items-center gap-1.5 text-xs font-semibold"
            style={{ color: "var(--spark-text)" }}
          >
            <Store size={14} style={{ color: "var(--spark-text-secondary)" }} />
            First-time door
          </span>
          {banner ? (
            <CanEdit>
            <button
              type="button"
              onClick={() =>
                useBuyerPackStore.getState().openBuyerPack({
                  retailer: banner,
                  tenantId,
                  autoGenerate: true,
                })
              }
              className="text-xs font-medium underline underline-offset-4 cursor-pointer"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Build {banner} Buyer Pack
            </button>
            </CanEdit>
          ) : null}
        </div>
        <p className="text-xs leading-relaxed m-0" style={{ color: "var(--spark-text-meta)" }}>
          No prior completed recaps are on file for this specific store yet.
          <CanEdit> Check the map and requested SKUs below before approving.</CanEdit>
        </p>
      </div>

      <MapCard
        coordinates={item.coordinates}
        venue={venue}
        address={address}
      />
    </div>
  );
};

const ResolvedStoreProfilePanel: React.FC<{
  tenantId: string;
  storeKey: string;
  item: TriagePaneItem;
  isClient?: boolean;
}> = ({ tenantId, storeKey, item, isClient = true }) => {
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const data = useLazyLoadQuery<StoreProfileQueryType>(
    StoreProfileQuery,
    { tenantId, storeKey, isClient },
    { fetchPolicy: "store-or-network" },
  );
  const store = data.storeProfile;

  const mapCoords = useMemo(() => {
    if (store?.lat != null && store?.lng != null) {
      return [store.lat, store.lng] as const;
    }
    return item.coordinates;
  }, [store?.lat, store?.lng, item.coordinates]);

  if (!store) {
    return <FirstTimeDoorFallback item={item} tenantId={tenantId} />;
  }

  const { totals } = store;
  const fullProfileHref = storeHref(store.storeKey);
  const displayAddress =
    store.address ||
    [store.city, store.state].filter(Boolean).join(", ") ||
    item.address ||
    "";
  const banner = extractRetailerBannerName(store.name || item.venue || "");
  const recentVisits = store.visits.slice(0, 6);
  const previewPhotos = store.photos.slice(0, 4);

  return (
    <div className="divide-y" style={{ borderColor: "var(--spark-border)" }}>
      {/* Live Store Performance KPIs */}
      <section className="p-4 space-y-3" aria-label="Live store performance">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="min-w-0">
            <h3
              className="text-xs font-semibold uppercase tracking-wider m-0"
              style={{ color: "var(--spark-text-meta)", letterSpacing: "0.08em" }}
            >
              Live store performance
            </h3>
            <p className="text-xs mt-0.5 m-0" style={{ color: "var(--spark-text-secondary)" }}>
              {totals.approvedRecaps > 0
                ? `Across ${count(totals.approvedRecaps)} approved ${
                    totals.approvedRecaps === 1 ? "recap" : "recaps"
                  } at ${store.name}`
                : `New door — ${count(totals.upcoming)} upcoming, no approved recaps yet`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {banner ? (
              <CanEdit>
              <button
                type="button"
                onClick={() =>
                  useBuyerPackStore.getState().openBuyerPack({
                    retailer: banner,
                    market: store.state || "",
                    tenantId,
                    autoGenerate: true,
                  })
                }
                className="spark-btn-ghost text-xs px-2.5 py-1 rounded-lg cursor-pointer"
              >
                Buyer Pack
              </button>
              </CanEdit>
            ) : null}
            {fullProfileHref ? (
              <Link
                to={fullProfileHref}
                className="spark-btn-ghost text-xs px-2.5 py-1 rounded-lg no-underline inline-flex items-center gap-1"
              >
                Full store
                <ArrowUpRight size={11} />
              </Link>
            ) : null}
          </div>
        </div>

        <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            {
              label: "Past visits",
              value: count(totals.visits),
              note: totals.upcoming ? `${count(totals.upcoming)} upcoming` : "Recorded",
            },
            {
              label: "Sampled",
              value: count(totals.consumers),
              note:
                totals.averageConsumers != null
                  ? `${count(totals.averageConsumers)} / visit`
                  : "No data",
            },
            {
              label: "Units sold",
              value: count(totals.unitsSold),
              note:
                totals.averageUnitsSold != null
                  ? `${count(totals.averageUnitsSold)} / visit`
                  : "No data",
            },
            {
              label: "Conversion",
              value: percent(totals.conversion),
              note: totals.lastVisit ? `Last ${dayLabel(totals.lastVisit)}` : "First visit",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl px-3 py-2.5"
              style={{
                background: "rgba(var(--spark-ink-rgb), 0.03)",
                border: RULE,
              }}
            >
              <dt className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                {stat.label}
              </dt>
              <dd
                className="m-0 text-lg font-bold tab-num mt-0.5"
                style={{ color: "var(--spark-text)" }}
              >
                {stat.value}
              </dd>
              <dd
                className="m-0 text-xs truncate"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {stat.note}
              </dd>
            </div>
          ))}
        </dl>

        {store.summary ? (
          <p
            className="text-xs leading-relaxed m-0 pt-1"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {store.summary}
          </p>
        ) : null}

        {store.products.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              Top SKUs:
            </span>
            {store.products.slice(0, 3).map((p) => (
              <span
                key={p.label}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs tab-num"
                style={{
                  background: "rgba(var(--spark-ink-rgb), 0.04)",
                  border: RULE,
                  color: "var(--spark-text-secondary)",
                }}
              >
                {p.label}
                {p.sold != null && p.sold > 0 ? ` · ${count(p.sold)} sold` : ""}
              </span>
            ))}
          </div>
        ) : null}
      </section>

      {/* Interactive Store Map */}
      <MapCard
        coordinates={mapCoords}
        venue={store.name || item.venue || item.title}
        address={displayAddress}
      />

      {/* Shelf & Setup Photos */}
      {previewPhotos.length > 0 ? (
        <section className="p-4 space-y-2.5" aria-label="Recent store photos">
          <div className="flex items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold"
              style={{ color: "var(--spark-text)" }}
            >
              <Camera size={13.5} style={{ color: "var(--spark-text-secondary)" }} />
              Recent shelf &amp; table photos
            </span>
            <span className="text-xs tab-num" style={{ color: "var(--spark-text-meta)" }}>
              {store.photos.length} on file
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {previewPhotos.map((p, idx) => (
              <button
                key={`${p.url}-${idx}`}
                type="button"
                onClick={() => setLightboxIdx(idx)}
                className="rounded-lg overflow-hidden block cursor-zoom-in"
                style={{ border: RULE }}
                aria-label={`Inspect photo ${idx + 1}`}
              >
                <RecapPhotoImg
                  displayUrl={p.url}
                  rawUrl={p.url}
                  width={400}
                  preferDirectThumb
                  eager
                  alt={p.category || "Store photo"}
                  className="w-full aspect-[4/3]"
                />
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {/* Past Recap History */}
      <section aria-label="Past recap history">
        <div
          className="px-4 py-3 flex items-center justify-between gap-2"
          style={{ borderBottom: RULE }}
        >
          <h3 className="text-xs font-semibold m-0" style={{ color: "var(--spark-text)" }}>
            Past recap history
          </h3>
          <span className="text-xs tab-num" style={{ color: "var(--spark-text-meta)" }}>
            {store.visitTotal} {store.visitTotal === 1 ? "visit" : "visits"}
          </span>
        </div>

        {recentVisits.length === 0 ? (
          <p className="px-4 py-4 text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
            No past recaps at this location yet.
          </p>
        ) : (
          <ul className="m-0 p-0 list-none">
            {recentVisits.map((v, idx) => {
              const href = v.recapUuid
                ? recapHref(v.recapKind, v.recapUuid)
                : null;
              const metrics = [
                v.consumers != null ? `${count(v.consumers)} sampled` : null,
                v.unitsSold != null ? `${count(v.unitsSold)} sold` : null,
                v.conversion != null
                  ? [`${v.conversion}% conversion`, countedForConversion(v.conversionBase)]
                      .filter(Boolean)
                      .join(" ")
                  : null,
              ].filter(Boolean);
              return (
                <li
                  key={v.eventUuid}
                  className="px-4 py-3 flex items-center justify-between gap-3"
                  style={idx > 0 ? { borderTop: RULE } : undefined}
                >
                  <div className="min-w-0">
                    <p
                      className="text-xs font-semibold m-0 truncate"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {dayLabel(v.date) || "Date TBD"}
                      {activationLabel(v.activationType) ? (
                        <span
                          className="font-normal"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {" "}
                          · {activationLabel(v.activationType)}
                        </span>
                      ) : null}
                    </p>
                    <p
                      className="text-xs tab-num mt-0.5 m-0 truncate"
                      style={{ color: "var(--spark-text-secondary)" }}
                    >
                      {metrics.length > 0
                        ? metrics.join(" · ")
                        : visitStatusLabel(v.status, false)}
                    </p>
                  </div>
                  {href ? (
                    <Link
                      to={href}
                      className="text-xs font-medium hover:underline shrink-0"
                      style={{ color: "var(--spark-text)" }}
                    >
                      Open recap
                    </Link>
                  ) : (
                    <span
                      className="text-xs shrink-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {visitStatusLabel(v.status, false)}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {lightboxIdx !== null ? (
        <Suspense fallback={null}>
          <PhotoLightbox
            photos={store.photos.map((p) => ({
              url: p.url,
              caption: [p.category, dayLabel(p.eventDate)].filter(Boolean).join(" · "),
            }))}
            index={lightboxIdx}
            onClose={() => setLightboxIdx(null)}
            onStep={(next) => setLightboxIdx(next)}
          />
        </Suspense>
      ) : null}
    </div>
  );
};

const StoreKeyResolver: React.FC<{
  tenantId: string;
  item: TriagePaneItem;
  isClient?: boolean;
}> = ({ tenantId, item, isClient = true }) => {
  const data = useLazyLoadQuery<ResolveStoreKeyQueryType>(
    ResolveStoreKeyQuery,
    {
      tenantId,
      storeKey: null,
      requestId: item.kind === "request" ? item.id : null,
      recapId: item.kind === "recap" ? item.uuid : null,
      storeName: item.venue || item.title || null,
      address: item.address || null,
    },
    { fetchPolicy: "store-or-network" },
  );

  const key = isStoreKey(data.resolveStoreKey) ? data.resolveStoreKey : null;
  if (!key) {
    return <FirstTimeDoorFallback item={item} tenantId={tenantId} />;
  }

  return (
    <ResolvedStoreProfilePanel
      tenantId={tenantId}
      storeKey={key}
      item={item}
      isClient={isClient}
    />
  );
};

export const ApprovalStoreTriagePane: React.FC<{
  item: TriagePaneItem | null;
  index: number;
  total: number;
  onStep: (delta: -1 | 1) => void;
  onQuickPeek?: () => void;
  isClient?: boolean;
}> = ({ item, index, total, onStep, onQuickPeek, isClient = true }) => {
  const { tenantId } = useAuthStore();
  const effectiveTenantId = item?.tenantId || tenantId;

  if (!item) {
    return (
      <aside
        className="spark-card p-6 text-sm lg:sticky lg:top-4 self-start"
        style={{ color: "var(--spark-text-meta)" }}
        aria-label="Store triage details"
      >
        Select an item from the queue to inspect live store performance, map location, and
        past recap history.
      </aside>
    );
  }

  const fullHref =
    item.kind === "request"
      ? `/request/view/${item.uuid}`
      : item.recapKind === "custom"
        ? `/recap/view-custom/${item.uuid}`
        : `/recap/view/${item.uuid}`;
  const recapNumbers = item.numbers ? approvalNumberParts(item.numbers) : [];

  return (
    <aside
      className="spark-card divide-y lg:sticky lg:top-4 lg:max-h-[calc(100vh-5.5rem)] lg:overflow-y-auto spark-scroll-thin self-start"
      style={{ borderColor: "var(--spark-border)" }}
      aria-label="Store triage context"
    >
      {/* Focused Queue Item Header */}
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-xs font-semibold tab-num"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {item.codeLabel ? `${item.codeLabel} · ` : ""}
            Item {index + 1} of {total}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onStep(-1)}
              disabled={total <= 1}
              aria-label="Previous item (k)"
              title="Previous item (k)"
              className="w-7 h-7 rounded-lg grid place-items-center transition disabled:opacity-40 cursor-pointer"
              style={{
                border: RULE,
                color: "var(--spark-text)",
                background: "transparent",
              }}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => onStep(1)}
              disabled={total <= 1}
              aria-label="Next item (j)"
              title="Next item (j)"
              className="w-7 h-7 rounded-lg grid place-items-center transition disabled:opacity-40 cursor-pointer"
              style={{
                border: RULE,
                color: "var(--spark-text)",
                background: "transparent",
              }}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="flex items-start gap-3">
          {item.heroImage ? (
            <RecapPhotoImg
              displayUrl={item.heroImage}
              rawUrl={item.heroImage}
              width={400}
              preferDirectThumb
              eager
              unavailableLabel=""
              alt={item.venue || item.title || "Recap photo"}
              className="w-16 h-16 rounded-xl shrink-0 overflow-hidden"
              style={{ border: RULE }}
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <h2
              className="text-base font-bold m-0 truncate"
              style={{ color: "var(--spark-text)" }}
            >
              {item.venue || item.title}
            </h2>
            <div
              className="flex items-center gap-2 flex-wrap text-xs mt-1"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              {item.dateLabel ? (
                <span className="inline-flex items-center gap-1 tab-num">
                  <Calendar size={12} />
                  {item.dateLabel}
                </span>
              ) : null}
              {item.timeLabel ? (
                <span className="inline-flex items-center gap-1 tab-num">
                  <Clock size={12} />
                  {item.timeLabel}
                </span>
              ) : null}
              {item.typeLabel ? <span>· {item.typeLabel}</span> : null}
            </div>
            {item.requester ? (
              <p className="text-xs mt-1 m-0" style={{ color: "var(--spark-text-meta)" }}>
                Requested by {item.requester}
              </p>
            ) : null}
          </div>
        </div>

        {recapNumbers.length > 0 ? (
          <div
            className="flex items-center gap-4 flex-wrap pt-2 text-xs"
            style={{ borderTop: RULE }}
          >
            {recapNumbers.map((part) => (
              <span key={part.label}>
                <span className="font-bold tab-num" style={{ color: "var(--spark-text)" }}>
                  {part.value}
                </span>{" "}
                <span style={{ color: "var(--spark-text-meta)" }}>{part.label}</span>
              </span>
            ))}
          </div>
        ) : null}

        {item.products && item.products.length > 0 ? (
          <div
            className="flex items-center gap-1.5 flex-wrap pt-2"
            style={{ borderTop: RULE }}
          >
            <Package size={12.5} style={{ color: "var(--spark-text-meta)" }} />
            {item.products.map((prod) => (
              <span
                key={prod}
                className="px-2 py-0.5 rounded-full text-xs"
                style={{
                  background: "rgba(var(--spark-ink-rgb), 0.05)",
                  color: "var(--spark-text-secondary)",
                }}
              >
                {prod}
              </span>
            ))}
          </div>
        ) : null}

        <div className="flex items-center gap-2 flex-wrap pt-1">
          {onQuickPeek ? (
            <button
              type="button"
              onClick={onQuickPeek}
              className="spark-btn-ghost text-xs px-3 py-1.5 rounded-lg cursor-pointer"
            >
              Quick peek photos
            </button>
          ) : null}
          <Link
            to={fullHref}
            className="spark-btn-ghost text-xs px-3 py-1.5 rounded-lg no-underline inline-flex items-center gap-1"
          >
            {item.kind === "request" ? "Open full request" : "Open full recap"}
            <ArrowUpRight size={12} />
          </Link>
        </div>
      </div>

      {/* Live Store Performance + Map + Past Recap History */}
      {effectiveTenantId ? (
        <ErrorBoundary
          key={`${effectiveTenantId}:${item.kind}:${item.id}`}
          fallback={
            <FirstTimeDoorFallback item={item} tenantId={String(effectiveTenantId)} />
          }
        >
          <Suspense fallback={<StoreTriageSkeleton />}>
            <StoreKeyResolver
              tenantId={String(effectiveTenantId)}
              item={item}
              isClient={isClient}
            />
          </Suspense>
        </ErrorBoundary>
      ) : null}
    </aside>
  );
};

export default ApprovalStoreTriagePane;
