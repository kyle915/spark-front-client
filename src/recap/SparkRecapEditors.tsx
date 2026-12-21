import React, { useEffect, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { AmbassadorSearchQuery } from "@/api/queries/AmbassadorSearchQuery";
import type { AmbassadorSearchQuery as AmbassadorSearchQueryType } from "@/api/queries/__generated__/AmbassadorSearchQuery.graphql";
import { ProductsQuery } from "@/api/queries/ProductsQuery";
import type { ProductsQuery as ProductsQueryType } from "@/api/queries/__generated__/ProductsQuery.graphql";
import { CreateProductMutation } from "@/api/mutations/CreateProductMutation";
import type { CreateProductMutation as CreateProductMutationType } from "@/api/mutations/__generated__/CreateProductMutation.graphql";
import { FileRecapCategoriesQuery } from "@/api/queries/FileRecapCategoriesQuery";
import type { FileRecapCategoriesQuery as FileRecapCategoriesQueryType } from "@/api/queries/__generated__/FileRecapCategoriesQuery.graphql";
import { buildFileRecapCategoryOptions } from "@/recap/fileRecapCategoryOptions";
import { useAlertStore } from "@/store/alertStore";
import {
  EXTERNAL_BA_ID_PREFIX,
  type SampleRow,
} from "./sparkRecapViewHelpers";

/**
 * Editor for "products sampled" on a recap: pick products from the client's
 * catalog and enter the units sampled for each. Admin can also add a brand-new
 * product inline (name only — the backend files it under the tenant's default
 * type, no product-type setup required). Mirrors the BaSearch pattern: runs its
 * own tenant-scoped ProductsQuery, so the caller wraps it in <Suspense>.
 */
export const ProductSampleEditor: React.FC<{
  tenantId: string;
  rows: SampleRow[];
  onChange: (rows: SampleRow[]) => void;
}> = ({ tenantId, rows, onChange }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [catalogKey, setCatalogKey] = useState(0);
  const data = useLazyLoadQuery<ProductsQueryType>(
    ProductsQuery,
    { filters: { tenantId }, first: 200 },
    {
      fetchPolicy: catalogKey > 0 ? "network-only" : "store-or-network",
      fetchKey: catalogKey,
    },
  );
  const [commitCreate, creating] =
    useMutation<CreateProductMutationType>(CreateProductMutation);
  const [newName, setNewName] = useState("");

  const catalog = (data?.products?.edges ?? [])
    .map((e) => e?.node)
    .filter((n): n is NonNullable<typeof n> => Boolean(n))
    .map((n) => ({ id: String(n.id), name: n.name ?? "Product" }));

  const setRow = (i: number, patch: Partial<SampleRow>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addRow = () => onChange([...rows, { productId: "", quantity: "" }]);
  const removeRow = (i: number) => onChange(rows.filter((_, j) => j !== i));

  const addNewProduct = () => {
    const name = newName.trim();
    if (!name || creating) return;
    commitCreate({
      variables: { input: { name, tenantId } },
      onCompleted: (res) => {
        const p = res.createProduct?.product;
        if (res.createProduct?.success && p) {
          setNewName("");
          setCatalogKey((k) => k + 1); // refresh the dropdown options
          onChange([...rows, { productId: String(p.id), quantity: "" }]);
        } else {
          showAlert(
            res.createProduct?.message ?? "Couldn't add product.",
            "error",
          );
        }
      },
      onError: (err) =>
        showAlert(`Add product failed: ${err.message}`, "error"),
    });
  };

  const inputStyle = {
    background: "var(--spark-bg)",
    border: "1px solid var(--spark-border)",
    color: "var(--spark-text)",
  } as const;

  return (
    <div className="mt-5">
      <label
        className="mono text-[11px] block mb-2"
        style={{ letterSpacing: "0.14em", color: "var(--recap-muted, #5c6154)" }}
      >
        Products sampled
      </label>
      <div className="space-y-2">
        {rows.length === 0 && (
          <p className="text-xs" style={{ color: "var(--recap-faint, #7a7f70)" }}>
            No products added yet — add a line below.
          </p>
        )}
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2 items-center">
            <select
              value={r.productId}
              onChange={(e) => setRow(i, { productId: e.target.value })}
              className="flex-1 rounded-lg px-3 py-2 text-[15px]"
              style={inputStyle}
            >
              <option value="">Select product…</option>
              {catalog.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              {r.productId &&
                !catalog.some((p) => p.id === r.productId) && (
                  <option value={r.productId}>(selected product)</option>
                )}
            </select>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="Units"
              value={r.quantity}
              onChange={(e) => setRow(i, { quantity: e.target.value })}
              className="w-24 rounded-lg px-3 py-2 text-[15px]"
              style={inputStyle}
            />
            <button
              type="button"
              onClick={() => removeRow(i)}
              className="mono text-[11px]"
              style={{ color: "var(--spark-orange)" }}
            >
              REMOVE
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={addRow}
        className="mono text-[11px] mt-2"
        style={{ color: "var(--spark-lime)" }}
      >
        + ADD PRODUCT LINE
      </button>

      {/* Inline add-a-product (admin): name only; the backend files it under
          the tenant's default product type. */}
      <div
        className="flex gap-2 items-center mt-3 pt-3"
        style={{ borderTop: "1px solid var(--spark-border)" }}
      >
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New product name…"
          className="flex-1 rounded-lg px-3 py-2 text-[15px]"
          style={inputStyle}
        />
        <button
          type="button"
          onClick={addNewProduct}
          disabled={creating || !newName.trim()}
          className="mono text-[11px] px-3 py-2 rounded-lg"
          style={{
            color: "var(--spark-bg)",
            background: "var(--spark-lime)",
            opacity: creating || !newName.trim() ? 0.5 : 1,
          }}
        >
          {creating ? "ADDING…" : "+ ADD NEW PRODUCT"}
        </button>
      </div>
    </div>
  );
};

/**
 * Type-ahead BA picker for the recap editor. Searches activeAmbassadors
 * (tenant-scoped) and calls onPick with the BA's Relay id (which
 * updateRecap's ambassador_id runs through resolve_id_to_int). Mirrors
 * the picker on the recap-create form. Suspends on the search query, so
 * the caller wraps it in <Suspense>.
 */
export const BaSearch: React.FC<{
  onPick: (id: string, name: string) => void;
}> = ({ onPick }) => {
  const [q, setQ] = useState("");
  const data = useLazyLoadQuery<AmbassadorSearchQueryType>(
    AmbassadorSearchQuery,
    { q, first: 8 },
    { fetchPolicy: "store-or-network" },
  );
  const matches = (data?.activeAmbassadors?.edges ?? [])
    .map((e) => e?.node)
    .filter((n): n is NonNullable<typeof n> => Boolean(n));
  const trimmedQ = q.trim();
  return (
    <div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Type a BA's name or email…"
        className="w-full rounded-lg px-3 py-2 text-[15px]"
        style={{
          background: "var(--spark-bg)",
          border: "1px solid var(--spark-border)",
          color: "var(--spark-text)",
        }}
      />
      {q && (
        <div className="mt-2 max-h-48 overflow-y-auto space-y-1">
          {matches.length === 0 ? (
            <div>
              <p
                className="mono text-[11px] py-1"
                style={{
                  letterSpacing: "0.16em",
                  color: "var(--recap-muted, #5c6154)",
                }}
              >
                NO MATCHES
              </p>
              {/* Reconciliation fallback: let the admin save the typed
                  name as a free-text "external BA" when the worker
                  isn't in Spark yet. Saves to recap.externalBaName so
                  the recap is properly attributed without polluting
                  the Ambassador table with stub accounts. */}
              {trimmedQ.length >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    onPick(`${EXTERNAL_BA_ID_PREFIX}${trimmedQ}`, trimmedQ)
                  }
                  className="mt-2 w-full text-left rounded-lg px-3 py-2 text-sm"
                  style={{
                    background:
                      "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
                    border: "1px dashed var(--spark-border)",
                  }}
                >
                  + Save{" "}
                  <span style={{ color: "var(--spark-lime)" }}>
                    “{trimmedQ}”
                  </span>{" "}
                  as external BA
                  <span
                    className="mono text-[11px] block mt-1"
                    style={{
                      letterSpacing: "0.14em",
                      color: "var(--recap-muted, #5c6154)",
                    }}
                  >
                    USE WHEN THE WORKER ISN'T IN SPARK YET
                  </span>
                </button>
              )}
            </div>
          ) : (
            matches.map((amb) => {
              const full = [amb.user?.firstName, amb.user?.lastName]
                .filter(Boolean)
                .join(" ")
                .trim();
              const display = full || amb.user?.email || "(unnamed BA)";
              return (
                <button
                  key={String(amb.id)}
                  type="button"
                  onClick={() => onPick(String(amb.id), display)}
                  className="w-full text-left rounded-lg px-3 py-2 text-sm"
                  style={{
                    background:
                      "var(--spark-surface-2, rgba(var(--spark-ink-rgb),0.04))",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  {display}
                  {full && amb.user?.email && (
                    <span
                      className="mono text-[11px] ml-2"
                      style={{ color: "var(--recap-muted, #5c6154)" }}
                    >
                      {amb.user.email}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

export const FileRecapCategoriesLoader: React.FC<{
  tenantId: string;
  onLoaded: (
    options: ReturnType<typeof buildFileRecapCategoryOptions>,
  ) => void;
}> = ({ tenantId, onLoaded }) => {
  const categoriesData = useLazyLoadQuery<FileRecapCategoriesQueryType>(
    FileRecapCategoriesQuery,
    { filters: { tenantId } },
    { fetchPolicy: "store-or-network" },
  );
  const options = useMemo(
    () =>
      buildFileRecapCategoryOptions(
        categoriesData.fileRecapCategories.edges.map((e) => e?.node),
      ),
    [categoriesData],
  );
  useEffect(() => {
    onLoaded(options);
  }, [options, onLoaded]);
  return null;
};
