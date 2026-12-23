import React, { useMemo } from "react";
import { Link } from "react-router";
import { CalendarPlus, Repeat } from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { isTorchTenant } from "@/field/torch";
import {
  buildRebookWaveHref,
  buildTopStoresPlanHref,
  computeNextMonthWindow,
} from "./rebookTopStores";

export interface RebookTopStoresBarProps {
  /** Exact-location keys by store name, so the map picks the right branch. */
  storeKeys?: Readonly<Record<string, string>>;
  storeNames: ReadonlyArray<string>;
  /** Optional descriptor such as "top-converting stores" or "top retailers". */
  noun?: string;
  compact?: boolean;
}

/**
 * Analytics -> Action bar turning Top Stores / Top Retailers directly into
 * next month's pre-filled request wave (Account Map Wave Builder) or campaign plan.
 */
export const RebookTopStoresBar: React.FC<RebookTopStoresBarProps> = ({
  storeNames,
  storeKeys,
  noun = "top stores",
  compact = false,
}) => {
  const { tenantSlug, tenantMeta } = useAuthStore();
  const torch = isTorchTenant(tenantSlug, tenantMeta?.requestUrlName);
  const nextMonth = useMemo(() => computeNextMonthWindow(), []);
  const cleanNames = useMemo(
    () => storeNames.map((s) => s.trim()).filter(Boolean),
    [storeNames],
  );

  if (cleanNames.length === 0) return null;

  const waveHref = buildRebookWaveHref(cleanNames, nextMonth, storeKeys);
  const planHref = torch
    ? "/field-marketing"
    : buildTopStoresPlanHref({
        storeNames: cleanNames,
        window: nextMonth,
      });

  return (
    <div
      data-testid="rebook-top-stores-bar"
      className={`print:hidden flex flex-wrap items-center justify-between gap-3 rounded-[12px] ${
        compact ? "px-3.5 py-2.5" : "px-4 py-3"
      }`}
      style={{
        background: "var(--spark-surface-2)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <div className="min-w-0 flex-1 basis-60">
        <p
          className="text-xs font-semibold m-0"
          style={{ color: "var(--spark-text)" }}
        >
          Turn{" "}
          {cleanNames.length === 1
            ? cleanNames[0]
            : `your ${cleanNames.length} ${noun}`}{" "}
          into {nextMonth.monthLabel}&rsquo;s wave
        </p>
        {cleanNames.length > 1 ? (
          <p
            className="text-xs m-0 mt-0.5 break-words"
            style={{ color: "var(--spark-text-meta)" }}
            title={cleanNames.join(", ")}
          >
            {cleanNames.slice(0, 4).join(" · ")}
            {cleanNames.length > 4 ? ` and ${cleanNames.length - 4} more` : ""}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
        <Link
          to={planHref}
          className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 no-underline whitespace-nowrap"
          title={
            torch
              ? "Open Field Marketing plans"
              : `Pre-fill a new ${nextMonth.monthLabel} campaign plan with these doors`
          }
        >
          <CalendarPlus size={13} strokeWidth={1.9} aria-hidden="true" />
          <span>{torch ? "Field marketing plans" : "Draft campaign plan"}</span>
        </Link>
        <Link
          to={waveHref}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-semibold no-underline whitespace-nowrap transition hover:opacity-90"
          style={{
            background: "var(--spark-lime)",
            color: "var(--spark-on-accent)",
            border: "1px solid var(--spark-lime)",
          }}
          title={`Open Account Map Wave Builder pre-loaded with these doors for ${nextMonth.monthLabel}`}
        >
          <Repeat size={13} strokeWidth={2} aria-hidden="true" />
          <span>
            {cleanNames.length === 1 ? "Re-book this store" : "Re-book top stores"}
          </span>
        </Link>
      </div>
    </div>
  );
};

export default RebookTopStoresBar;
