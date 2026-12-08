import React, { useEffect, useState } from "react";
import { useParams } from "react-router";
import { Printer } from "lucide-react";
import { PhotoLightbox, type PhotoLightboxItem } from "@/shared/PhotoLightbox";
import { directThumbUrl, handleThumbError } from "@/utils/thumb";
import { BeforeAfterPhotoSlider } from "@/components/reports/BeforeAfterPhotoSlider";
import {
  StoreFieldSignalsStrip,
  type StoreFieldSignalsData,
} from "@/components/reports/StoreFieldSignalsStrip";

interface StoreDossierStoreData {
  storeKey: string;
  name: string;
  address: string;
  city: string;
  state: string;
  summary?: string | null;
  visitTotal?: number;
  totals: {
    visits: number;
    upcoming: number;
    approvedRecaps: number;
    consumers: number;
    unitsSold: number;
    conversion?: number | null;
    averageConsumers?: number | null;
    averageUnitsSold?: number | null;
    firstVisit?: string | null;
    lastVisit?: string | null;
  };
  benchmark?: {
    brandAvgConversion?: number | null;
    chainName?: string | null;
    chainAvgConversion?: number | null;
    conversionVsBrandPp?: number | null;
    conversionVsChainPp?: number | null;
  } | null;
  shelfAudit?: {
    auditedVisits: number;
    osaRatePct?: number | null;
    priceTagRatePct?: number | null;
    oosGapVisits: number;
    avgFacings?: number | null;
    latestPrice?: string | null;
    targetMsrp?: string | null;
    priceDriftPct?: number | null;
  } | null;
  shelfBeforeAfter?: {
    beforePhotoUrl: string;
    afterPhotoUrl: string;
    beforeDate: string;
    afterDate: string;
    firstFacings?: number | null;
    latestFacings?: number | null;
    facingsDelta?: number | null;
    visitCount?: number;
  } | null;
  fieldSignals?: StoreFieldSignalsData | null;
  posHalo?: {
    available: boolean;
    note?: string;
    baselineAvgUnits?: number | null;
    demoWeekLiftPct?: number | null;
    postDemoHaloPct?: number | null;
    weeks?: Array<{ label: string; avgUnits: number; liftPct?: number | null }>;
  } | null;
  visits: Array<{
    date?: string | null;
    activationType?: string;
    status: string;
    consumers?: number | null;
    unitsSold?: number | null;
    conversion?: number | null;
  }>;
  products: Array<{ label: string; samples: number; sold?: number | null }>;
  comments: Array<{ text: string; kind?: string }>;
  photos: Array<{ url: string; category?: string; eventDate?: string | null }>;
}

interface StoreDossierPayload {
  ok?: boolean;
  brand?: {
    name?: string;
    logoUrl?: string | null;
  };
  brandName?: string;
  brandLogoUrl?: string | null;
  profile?: StoreDossierStoreData;
  store?: StoreDossierStoreData;
}

function apiOrigin(): string {
  const graphql = import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined;
  if (!graphql) return "";
  try {
    return new URL(graphql).origin;
  } catch {
    return "";
  }
}

export const PublicStoreDossier: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<StoreDossierPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    if (!token) {
      setError("Missing store dossier token.");
      setLoading(false);
      return;
    }
    const base = apiOrigin();
    fetch(`${base}/api/public/store-dossier/${encodeURIComponent(token)}`, {
      credentials: "omit",
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error("This store dossier link has expired or is invalid.");
        }
        return (await res.json()) as StoreDossierPayload;
      })
      .then((json) => {
        if (active) {
          setData(json);
          setError(null);
        }
      })
      .catch((e: Error) => {
        if (active) setError(e.message || "Could not load store dossier.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <main className="min-h-screen p-6 sm:p-10 max-w-5xl mx-auto">
        <div className="spark-card p-8 text-sm" style={{ color: "var(--spark-text-meta)" }}>
          Loading store dossier…
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="min-h-screen p-6 sm:p-10 max-w-3xl mx-auto">
        <div className="spark-card p-8 space-y-2">
          <h1 className="display text-xl font-bold">Store Dossier Unavailable</h1>
          <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
            {error || "This link may have expired."}
          </p>
        </div>
      </main>
    );
  }

  const store = data.profile ?? data.store;
  const brandName = data.brand?.name || data.brandName || "Brand";
  if (!store) {
    return (
      <main className="min-h-screen p-6 sm:p-10 max-w-3xl mx-auto">
        <div className="spark-card p-8 space-y-2">
          <h1 className="display text-xl font-bold">Store Dossier Unavailable</h1>
          <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
            This link may have expired.
          </p>
        </div>
      </main>
    );
  }
  const location = store.address || [store.city, store.state].filter(Boolean).join(", ");
  const lightboxPhotos: PhotoLightboxItem[] = (store.photos ?? []).map((p) => ({
    url: p.url,
    thumb: directThumbUrl(p.url, 400) || p.url,
    caption: [p.category, p.eventDate].filter(Boolean).join(" · "),
    name: store.name,
  }));

  return (
    <main className="min-h-screen p-5 sm:p-10 max-w-5xl mx-auto space-y-6">
      <header className="spark-card p-6 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="label-mini" style={{ color: "var(--spark-text-meta)" }}>
            {brandName} · Store Dossier
          </p>
          <h1 className="display text-2xl sm:text-3xl font-bold m-0">{store.name}</h1>
          {location ? (
            <p className="text-sm m-0" style={{ color: "var(--spark-text-secondary)" }}>
              {location}
            </p>
          ) : null}
          {store.summary ? (
            <p className="text-sm pt-2 max-w-3xl leading-relaxed m-0">{store.summary}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="spark-btn-ghost text-xs px-3 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer print:hidden"
        >
          <Printer size={13.5} aria-hidden="true" />
          <span>Print / Save PDF</span>
        </button>
      </header>

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Approved visits", value: store.totals.visits.toLocaleString("en-US") },
          { label: "Consumers sampled", value: store.totals.consumers.toLocaleString("en-US") },
          { label: "Units sold", value: store.totals.unitsSold.toLocaleString("en-US") },
          {
            label: "Conversion",
            value: store.totals.conversion != null ? `${store.totals.conversion}%` : "—",
          },
        ].map((kpi) => (
          <div key={kpi.label} className="spark-card p-4">
            <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
              {kpi.label}
            </p>
            <p className="display text-2xl font-bold tab-num mt-1 m-0">{kpi.value}</p>
          </div>
        ))}
      </section>

      {store.benchmark &&
      (store.benchmark.brandAvgConversion != null || store.benchmark.chainAvgConversion != null) ? (
        <section className="spark-card p-4 flex flex-wrap gap-2 text-xs tab-num">
          {store.benchmark.chainName && store.benchmark.chainAvgConversion != null ? (
            <span
              className="px-2.5 py-1 rounded-lg font-medium"
              style={{
                background: "var(--spark-ok-bg)",
                color: "var(--spark-ok-ink)",
                border: "1px solid var(--spark-ok-border)",
              }}
            >
              vs {store.benchmark.chainName} avg ({store.benchmark.chainAvgConversion}%):{" "}
              {store.benchmark.conversionVsChainPp != null
                ? `${store.benchmark.conversionVsChainPp > 0 ? "+" : ""}${store.benchmark.conversionVsChainPp}pp`
                : "—"}
            </span>
          ) : null}
          {store.benchmark.brandAvgConversion != null ? (
            <span
              className="px-2.5 py-1 rounded-lg font-medium"
              style={{
                background: "var(--spark-surface-2)",
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
              }}
            >
              vs Brand avg ({store.benchmark.brandAvgConversion}%):{" "}
              {store.benchmark.conversionVsBrandPp != null
                ? `${store.benchmark.conversionVsBrandPp > 0 ? "+" : ""}${store.benchmark.conversionVsBrandPp}pp`
                : "—"}
            </span>
          ) : null}
        </section>
      ) : null}

      {store.fieldSignals?.hasSignals ? (
        <section className="spark-card p-5">
          <StoreFieldSignalsStrip signals={store.fieldSignals} />
        </section>
      ) : null}

      {store.shelfBeforeAfter?.beforePhotoUrl &&
      store.shelfBeforeAfter?.afterPhotoUrl ? (
        <section className="spark-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="display text-base font-bold m-0">
              Before / After Shelf Progression
            </h2>
            <span
              className="text-xs tab-num"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {store.shelfBeforeAfter.beforeDate} →{" "}
              {store.shelfBeforeAfter.afterDate}
            </span>
          </div>
          <BeforeAfterPhotoSlider
            beforeUrl={store.shelfBeforeAfter.beforePhotoUrl}
            afterUrl={store.shelfBeforeAfter.afterPhotoUrl}
            beforeDate={store.shelfBeforeAfter.beforeDate}
            afterDate={store.shelfBeforeAfter.afterDate}
            storeName={store.name}
            firstFacings={store.shelfBeforeAfter.firstFacings}
            latestFacings={store.shelfBeforeAfter.latestFacings}
            facingsDelta={store.shelfBeforeAfter.facingsDelta}
            visitCount={store.shelfBeforeAfter.visitCount}
          />
        </section>
      ) : null}

      {store.shelfAudit && store.shelfAudit.auditedVisits > 0 ? (
        <section className="spark-card p-5 space-y-2">
          <h2 className="display text-base font-bold m-0">Shelf Audit &amp; Pricing</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm tab-num">
            <div>
              <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>OSA %</p>
              <p className="font-bold m-0">{store.shelfAudit.osaRatePct != null ? `${store.shelfAudit.osaRatePct}%` : "—"}</p>
            </div>
            <div>
              <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>Price tag %</p>
              <p className="font-bold m-0">{store.shelfAudit.priceTagRatePct != null ? `${store.shelfAudit.priceTagRatePct}%` : "—"}</p>
            </div>
            <div>
              <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>Avg facings</p>
              <p className="font-bold m-0">{store.shelfAudit.avgFacings ?? "—"}</p>
            </div>
            <div>
              <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>Latest price</p>
              <p className="font-bold m-0">{store.shelfAudit.latestPrice ? `$${store.shelfAudit.latestPrice}` : "—"}</p>
            </div>
          </div>
        </section>
      ) : null}

      {store.posHalo?.available && (store.posHalo.weeks?.length ?? 0) > 0 ? (
        <section className="spark-card p-5 space-y-2">
          <h2 className="display text-base font-bold m-0">2–4 Week POS Halo</h2>
          <p className="text-xs m-0 tab-num" style={{ color: "var(--spark-text-meta)" }}>
            Baseline: {store.posHalo.baselineAvgUnits ?? "—"} u/wk
            {store.posHalo.demoWeekLiftPct != null ? ` · Demo week: ${store.posHalo.demoWeekLiftPct > 0 ? "+" : ""}${store.posHalo.demoWeekLiftPct}%` : ""}
            {store.posHalo.postDemoHaloPct != null ? ` · Weeks +1–+4 halo: ${store.posHalo.postDemoHaloPct > 0 ? "+" : ""}${store.posHalo.postDemoHaloPct}%` : ""}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-1 text-xs tab-num">
            {store.posHalo.weeks?.map((w) => (
              <div key={w.label} className="rounded-lg p-2.5" style={{ background: "var(--spark-surface-2)", border: "1px solid var(--spark-border)" }}>
                <div style={{ color: "var(--spark-text-meta)" }}>{w.label}</div>
                <div className="font-bold text-sm mt-0.5">{w.avgUnits} u</div>
                {w.liftPct != null ? (
                  <div style={{ color: w.liftPct > 0 ? "var(--spark-ok-ink)" : "var(--spark-text-meta)" }}>
                    {w.liftPct > 0 ? "+" : ""}{w.liftPct}%
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {store.photos.length > 0 ? (
        <section className="spark-card p-5 space-y-3">
          <h2 className="display text-base font-bold m-0">In-Store Proof ({store.photos.length})</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {store.photos.slice(0, 12).map((p, idx) => (
              <button
                key={`${p.url}-${idx}`}
                type="button"
                onClick={() => setLightboxIdx(idx)}
                className="rounded-xl overflow-hidden text-left cursor-zoom-in block"
                style={{ border: "1px solid var(--spark-border)", background: "var(--spark-surface-2)" }}
              >
                <img
                  src={directThumbUrl(p.url, 400)}
                  onError={(e) => handleThumbError(e.currentTarget, p.url, 400)}
                  alt={p.category || "Store photo"}
                  loading="lazy"
                  className="w-full aspect-[4/3] object-cover block"
                />
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {store.visits.length > 0 ? (
        <section className="spark-card p-5 space-y-3">
          <h2 className="display text-base font-bold m-0">Visit History</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr style={{ color: "var(--spark-text-meta)", borderBottom: "1px solid var(--spark-border)" }}>
                  <th className="text-left py-2 pr-3">Date</th>
                  <th className="text-right py-2 px-3">Sampled</th>
                  <th className="text-right py-2 px-3">Units sold</th>
                  <th className="text-right py-2 pl-3">Conv %</th>
                </tr>
              </thead>
              <tbody>
                {store.visits.slice(0, 20).map((v, i) => (
                  <tr key={`${v.date}-${i}`} style={i > 0 ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}>
                    <td className="py-2 pr-3 font-medium">{v.date || "—"}</td>
                    <td className="py-2 px-3 text-right tab-num">{v.consumers ?? "—"}</td>
                    <td className="py-2 px-3 text-right tab-num font-semibold">{v.unitsSold ?? "—"}</td>
                    <td className="py-2 pl-3 text-right tab-num">{v.conversion != null ? `${v.conversion}%` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {store.comments.length > 0 ? (
        <section className="spark-card p-5 space-y-2">
          <h2 className="display text-base font-bold m-0">Shopper Quotes</h2>
          <ul className="m-0 p-0 list-none space-y-2">
            {store.comments.slice(0, 8).map((c, idx) => (
              <li
                key={idx}
                className="text-sm rounded-xl p-3"
                style={{ background: "var(--spark-surface-2)", border: "1px solid var(--spark-border)" }}
              >
                “{c.text}”
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {lightboxIdx !== null && lightboxPhotos[lightboxIdx] ? (
        <PhotoLightbox
          photos={lightboxPhotos}
          index={lightboxIdx}
          onClose={() => setLightboxIdx(null)}
          onStep={setLightboxIdx}
        />
      ) : null}
    </main>
  );
};

export default PublicStoreDossier;
