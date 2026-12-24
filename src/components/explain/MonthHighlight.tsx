import { Suspense, type CSSProperties } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import ErrorBoundary from "@/components/ErrorBoundary";
import { MonthHighlightQuery } from "@/api/queries/MonthHighlightQuery";
import type { MonthHighlightQuery as MonthHighlightQueryType } from "@api/queries/__generated__/MonthHighlightQuery.graphql";
import { monthKey, previousMonth, recapHref, storeHref } from "@/lib/storeProfile";
import { countedForConversion } from "@/lib/resultLabels";
import RecapPhotoImg from "@/recap/RecapPhotoImg";
import { useFoldNumber } from "@/shared/foldOnPhone";

const count = (n: number): string => n.toLocaleString("en-US");

const rate = (n: number): string =>
  Number.isInteger(n) ? String(n) : n.toLocaleString("en-US", { maximumFractionDigits: 1 });

/** Store totals and the linked recap's own counts, from Spark's fields. */
function highlightSentence(store: {
  name: string;
  market: string;
  recaps: number;
  consumers: number;
  unitsSold: number;
  conversion: number;
  conversionBase: number;
  linkedConsumers: number;
  linkedUnitsSold: number;
} | null | undefined, fallback: string): string {
  if (!store) return fallback;
  const place = store.market
    ? `${store.name || "This store"} in ${store.market}`
    : store.name || "This store";
  const recaps = `${count(store.recaps)} approved ${store.recaps === 1 ? "recap" : "recaps"}`;
  return (
    `${place} had ${recaps}, ${count(store.consumers)} sampled and ${count(store.unitsSold)} sold, ` +
    `${[`${rate(store.conversion)}% conversion`, countedForConversion(store.conversionBase)]
      .filter(Boolean)
      .join(" ")}. The recap this opens sampled ${count(store.linkedConsumers)} ` +
    `and sold ${count(store.linkedUnitsSold)}.`
  );
}

const META: CSSProperties = { color: "var(--spark-text-meta)" };
const SECONDARY: CSSProperties = { color: "var(--spark-text-secondary)" };
const INK: CSSProperties = { color: "var(--spark-text)" };

type Props = {
  tenantId: string;
  /** "YYYY-MM". */
  month: string;
  /** Tried when `month` has too little to show. */
  fallbackMonth?: string;
  className?: string;
};

const Inner: React.FC<Props> = ({ tenantId, month, fallbackMonth, className }) => {
  const data = useLazyLoadQuery<MonthHighlightQueryType>(
    MonthHighlightQuery,
    { tenantId, month },
    { fetchPolicy: "store-or-network" },
  );
  const h = data.monthHighlight;
  useFoldNumber(
    h?.store?.name ? `${rate(h.store.conversion)}% conversion at ${h.store.name}` : null,
  );
  if (!h) {
    // Too little in this month: the month before, or nothing at all.
    return fallbackMonth ? (
      <Inner tenantId={tenantId} month={fallbackMonth} className={className} />
    ) : null;
  }
  const store = h.store ? storeHref(h.store.storeKey) : null;
  return (
    <section aria-label={`Highlight, ${h.label}`} className={className}>
      <h2 className="spark-section-title" data-fold-title>Highlight of the month</h2>
      <p className="spark-section-note mb-3">{h.label}</p>
      <div className="flex flex-col sm:flex-row gap-4 items-start">
        {h.photo ? (
          <Link to={recapHref("custom", h.photo.recapUuid)} className="shrink-0 block w-full sm:w-auto">
            <RecapPhotoImg
              displayUrl={h.photo.url}
              rawUrl={h.photo.url}
              width={400}
              preferDirectThumb
              alt={h.photo.category || "Photo from an approved recap"}
              className="w-full sm:w-40 aspect-[4/3] rounded-xl overflow-hidden"
              style={{ border: "1px solid var(--spark-border)" }}
            />
          </Link>
        ) : null}
        <div className="min-w-0">
          <p className="text-sm leading-relaxed max-w-3xl" style={INK}>
            {highlightSentence(h.store, h.caption)}
          </p>
          {h.quote ? (
            <blockquote className="m-0 mt-3 text-sm leading-relaxed max-w-3xl" style={INK}>
              “{h.quote.text}”
              <footer className="text-xs mt-1" style={META}>
                From{" "}
                {h.quote.recapUuid ? (
                  <Link
                    to={recapHref(h.quote.recapKind, h.quote.recapUuid)}
                    className="underline"
                    style={SECONDARY}
                  >
                    an approved recap
                  </Link>
                ) : (
                  "an approved recap"
                )}
              </footer>
            </blockquote>
          ) : null}
          <p className="text-xs mt-3 flex flex-wrap gap-x-4 gap-y-1">
            {store && h.store ? (
              <Link to={store} className="underline" style={SECONDARY}>
                {h.store.name ? `${h.store.name} store page` : "Store page"}
              </Link>
            ) : null}
            {h.store?.recapUuid ? (
              <Link
                to={recapHref(h.store.recapKind, h.store.recapUuid)}
                className="underline"
                style={SECONDARY}
              >
                Its best recap
              </Link>
            ) : null}
          </p>
        </div>
      </div>
    </section>
  );
};

/**
 * Highlight of the month: a best store, a comment from a recap and a photo, all
 * picked by rule from approved recaps. Renders nothing while it loads, if
 * it fails, or when the month has too little to show.
 */
const MonthHighlight: React.FC<Props> = (props) => {
  if (!props.tenantId || !props.month) return null;
  return (
    <ErrorBoundary key={`${props.tenantId}|${props.month}`} fallback={null}>
      <Suspense fallback={null}>
        <Inner {...props} />
      </Suspense>
    </ErrorBoundary>
  );
};

/** The current month's highlight; early in a month, when it has too little, last month's. */
export const LatestMonthHighlight: React.FC<{ tenantId: string; className?: string }> = ({
  tenantId,
  className,
}) => {
  const month = monthKey(new Date());
  return (
    <MonthHighlight
      tenantId={tenantId}
      month={month}
      fallbackMonth={previousMonth(month)}
      className={className}
    />
  );
};

export default MonthHighlight;
