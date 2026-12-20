import React, { lazy, useCallback, useMemo } from "react";
import { useTenantProducts } from "@/hooks/useTenantProducts";
import { formatRecapFieldLabel } from "@/recap/recapFieldLabel";
import { parseLocaleNumber } from "@/utils";

const DropOffLocationsField = lazy(() =>
  import("./DropOffLocationsField").then((m) => ({
    default: m.DropOffLocationsField,
  })),
);

const dangerBtn: React.CSSProperties = {
  background: "transparent",
  color: "var(--spark-orange)",
  border: "1px solid rgba(239,90,42,0.4)",
};
const muted: React.CSSProperties = { color: "var(--recap-muted, #5c6154)" };
const faint: React.CSSProperties = { color: "var(--recap-faint, #7a7f70)" };
const lime: React.CSSProperties = { color: "var(--recap-heading, #3f5c12)" };
const inset: React.CSSProperties = {
  border: "1px solid var(--recap-border, var(--spark-border))",
  background: "rgba(20, 22, 15, 0.03)",
};

export const KpiCardContainer = ({
  title,
  icon,
  children,
  className,
}: {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) => (
  <div className={`spark-card p-6 ${className ?? ""}`}>
    <p
      className="text-sm font-semibold mb-4 flex items-center gap-2"
      style={{ color: "var(--recap-heading, #3f5c12)" }}
    >
      {icon}
      {formatRecapFieldLabel(title)}
    </p>
    {children}
  </div>
);

export const DropOffLocationsEditBridge = ({
  tenantId,
  value,
  onChange,
  required,
  label,
}: {
  tenantId: string | null;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  label: string;
}) => {
  const productNodes = useTenantProducts(tenantId);
  const products = useMemo(
    () =>
      productNodes.map((p) => ({
        id: String(p.id),
        name: p.name,
        category: p.productType?.name ?? null,
        imageUrl: p.image ?? null,
      })),
    [productNodes],
  );
  return (
    <DropOffLocationsField
      label={label}
      required={required}
      value={value}
      onChange={onChange}
      products={products}
      theme="ops"
      accent="var(--spark-lime)"
    />
  );
};

export type ExistingSampleRow = {
  readonly id?: string | null;
  readonly quantity?: number | null;
  readonly product?: {
    readonly id?: string | null;
    readonly name?: string | null;
    readonly image?: string | null;
  } | null;
};

export type EditableSampleProduct = {
  id: string;
  name: string;
  image: string | null;
  productTypeName: string | null;
  isArchived: boolean;
  isOrphan: boolean;
  isOutsideTemplate: boolean;
};

// Edit-mode editor for "Products Sampled" units on the custom-recap view.
// Loads the recap tenant's product catalog (same ProductsQuery the create
// form's picker + the read-only Product Samples card use) and renders one
// numeric units-sampled input per SKU. The parent owns the quantities map
// (keyed by Product global id) and turns it into the productSamples payload
// on save. Synthesizes orphan/cross-brand rows for any positive-qty productId
// absent from the tenant's catalog so admins can inspect and zero them in one
// click alongside archived or out-of-template SKUs.
export const ProductSamplesEditor = ({
  tenantId,
  quantities,
  onChange,
  allowedProductTypes,
  existingSamples,
}: {
  tenantId: string | null;
  quantities: Record<string, string>;
  onChange: (productId: string, v: string) => void;
  allowedProductTypes?: readonly string[] | null;
  existingSamples?: ReadonlyArray<ExistingSampleRow | null | undefined> | null;
}) => {
  const productNodes = useTenantProducts(tenantId, { includeArchived: true });
  const allowedTypeSet = useMemo(() => {
    if (!allowedProductTypes || allowedProductTypes.length === 0) return null;
    const set = new Set(
      allowedProductTypes.map((t) => t.trim().toLowerCase()).filter(Boolean),
    );
    return set.size > 0 ? set : null;
  }, [allowedProductTypes]);

  const hasMatchingAllowedType = useMemo(() => {
    if (!allowedTypeSet) return false;
    return productNodes.some(
      (p) =>
        !p.isArchived &&
        allowedTypeSet.has((p.productType?.name ?? "").trim().toLowerCase()),
    );
  }, [productNodes, allowedTypeSet]);

  const isOutsideTemplate = useCallback(
    (p: (typeof productNodes)[number]) =>
      Boolean(
        allowedTypeSet &&
          hasMatchingAllowedType &&
          !allowedTypeSet.has((p.productType?.name ?? "").trim().toLowerCase()),
      ),
    [allowedTypeSet, hasMatchingAllowedType],
  );

  const existingByProductId = useMemo(() => {
    const map = new Map<string, { name: string; image: string | null }>();
    for (const s of existingSamples ?? []) {
      if (!s?.product?.id) continue;
      map.set(String(s.product.id), {
        name: (s.product.name ?? "").trim() || "Unlisted product",
        image: s.product.image ?? null,
      });
    }
    return map;
  }, [existingSamples]);

  const products = useMemo<EditableSampleProduct[]>(() => {
    const knownIds = new Set<string>();
    const catalogRows: EditableSampleProduct[] = [];
    for (const p of productNodes) {
      const id = String(p.id);
      knownIds.add(id);
      const n = parseLocaleNumber(quantities[id] ?? "");
      const hasPositiveQty = n != null && Number.isFinite(n) && n > 0;
      const outside = isOutsideTemplate(p);
      if (!hasPositiveQty && (p.isArchived || outside)) continue;
      catalogRows.push({
        id,
        name: p.name,
        image: p.image ?? null,
        productTypeName: p.productType?.name ?? null,
        isArchived: Boolean(p.isArchived),
        isOrphan: false,
        isOutsideTemplate: outside,
      });
    }
    const orphanRows: EditableSampleProduct[] = [];
    for (const [pid, raw] of Object.entries(quantities)) {
      if (!pid || knownIds.has(pid)) continue;
      const n = parseLocaleNumber(raw ?? "");
      if (n == null || !Number.isFinite(n) || n <= 0) continue;
      const meta = existingByProductId.get(pid);
      orphanRows.push({
        id: pid,
        name: meta?.name ?? `Product ${pid}`,
        image: meta?.image ?? null,
        productTypeName: null,
        isArchived: false,
        isOrphan: true,
        isOutsideTemplate: true,
      });
    }
    return [...orphanRows, ...catalogRows];
  }, [productNodes, quantities, isOutsideTemplate, existingByProductId]);

  const outOfTemplateIdsWithQty = useMemo(
    () =>
      products
        .filter((p) => {
          if (!p.isOutsideTemplate && !p.isArchived && !p.isOrphan) return false;
          const n = parseLocaleNumber(quantities[p.id] ?? "");
          return n != null && Number.isFinite(n) && n > 0;
        })
        .map((p) => p.id),
    [products, quantities],
  );
  const totalUnits = useMemo(
    () =>
      products.reduce((sum, p) => {
        const n = parseLocaleNumber(quantities[p.id] ?? "");
        return (
          sum + (n != null && Number.isFinite(n) && n > 0 ? Math.round(n) : 0)
        );
      }, 0),
    [products, quantities],
  );

  if (products.length === 0) {
    return (
      <p className="text-sm" style={muted}>
        No products are set up for this client yet. Add SKUs under Products
        to track units sampled.
      </p>
    );
  }

  return (
    <>
      {outOfTemplateIdsWithQty.length > 0 && (
        <div
          className="mb-3 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{
            background: "var(--spark-warn-bg, rgba(239, 90, 42, 0.08))",
            border: "1px solid var(--spark-warn-border, rgba(239, 90, 42, 0.28))",
            color: "var(--spark-warn-ink, var(--spark-text))",
          }}
        >
          <span>
            {outOfTemplateIdsWithQty.length} unlisted or archived product sample
            {outOfTemplateIdsWithQty.length === 1 ? "" : "s"} with positive
            quantities
          </span>
          <button
            type="button"
            data-testid="recap-clear-unlisted-samples-btn"
            onClick={() => {
              for (const pid of outOfTemplateIdsWithQty) {
                onChange(pid, "");
              }
            }}
            className="px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer"
            style={dangerBtn}
          >
            Clear unlisted / archived quantities ({outOfTemplateIdsWithQty.length})
          </button>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {products.map((p) => {
          const id = p.id;
          return (
            <div
              key={id}
              className="rounded-xl p-4 flex items-center gap-3"
              style={
                p.isOrphan || p.isArchived
                  ? {
                      ...inset,
                      borderColor:
                        "var(--spark-warn-border, rgba(239, 90, 42, 0.35))",
                    }
                  : inset
              }
            >
              <div className="w-12 h-12 rounded-lg p-1 shrink-0 grid place-items-center overflow-hidden bg-white">
                {p.image ? (
                  <img
                    src={p.image}
                    alt={p.name}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                ) : (
                  <span
                    className="text-[11px] font-bold tracking-wider"
                    style={faint}
                  >
                    SKU
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold truncate" title={p.name}>
                  {p.name}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  {p.isOrphan ? (
                    <span
                      className="mono text-[11px] font-semibold px-1.5 py-0.5 rounded"
                      style={{
                        background:
                          "var(--spark-warn-bg, rgba(239, 90, 42, 0.12))",
                        color:
                          "var(--spark-warn-badge-ink, var(--spark-orange))",
                        border:
                          "1px solid var(--spark-warn-border, rgba(239, 90, 42, 0.35))",
                      }}
                    >
                      Cross-brand / Unlisted
                    </span>
                  ) : null}
                  {p.isArchived ? (
                    <span
                      className="mono text-[11px] font-semibold px-1.5 py-0.5 rounded"
                      style={{
                        background:
                          "var(--spark-warn-bg, rgba(239, 90, 42, 0.10))",
                        color:
                          "var(--spark-warn-badge-ink, var(--spark-orange))",
                        border:
                          "1px solid var(--spark-warn-border, rgba(239, 90, 42, 0.32))",
                      }}
                    >
                      Archived
                    </span>
                  ) : null}
                  {p.productTypeName ? (
                    <p
                      className="text-[11px] uppercase tracking-wider truncate m-0"
                      style={muted}
                    >
                      {p.productTypeName}
                      {!p.isOrphan && p.isOutsideTemplate
                        ? " · not in template"
                        : ""}
                    </p>
                  ) : null}
                </div>
              </div>
              <input
                value={quantities[id] ?? ""}
                onChange={(e) => onChange(id, e.target.value)}
                inputMode="numeric"
                placeholder="0"
                aria-label={`Units sampled for ${p.name}`}
                className="spark-input w-20 text-right shrink-0 text-sm"
              />
            </div>
          );
        })}
      </div>
      <p className="mono text-[11px] mt-3" style={{ ...lime, letterSpacing: "0.14em" }}>
        {totalUnits} UNIT{totalUnits === 1 ? "" : "S"} SAMPLED
      </p>
    </>
  );
};
