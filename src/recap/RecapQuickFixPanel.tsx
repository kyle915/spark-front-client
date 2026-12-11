import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SlidersHorizontal, Trash2 } from "lucide-react";
import { fetchQuery } from "relay-runtime";
import { useMutation, useRelayEnvironment } from "react-relay/hooks";
import { GetCustomRecapQuery } from "@/api/queries/CustomRecapsQuery";
import type { CustomRecapsQueryDetailsQuery as CustomRecapDetailQueryType } from "@api/queries/__generated__/CustomRecapsQueryDetailsQuery.graphql";
import { ProductsQuery } from "@/api/queries/ProductsQuery";
import type { ProductsQuery as ProductsQueryType } from "@/api/queries/__generated__/ProductsQuery.graphql";
import { UpdateCustomRecapMutation } from "@/api/mutations/UpdateCustomRecapMutation";
import type { UpdateCustomRecapMutation as UpdateCustomRecapMutationType } from "@api/mutations/__generated__/UpdateCustomRecapMutation.graphql";
import { PRODUCT_PICKER_MAX } from "@/hooks/useTenantProducts";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import {
  buildCustomFieldValuesPayload,
  invalidNumberFieldEdit,
  totalEngagementsToSend,
} from "./customRecapSave";
import {
  extractProductsSampledTypes,
  filterProductsByAllowedTypes,
} from "./productsSampledQty";
import {
  detectUnlistedRecapSelections,
  extractQuickEditableCountFields,
} from "./recapQuickFixHelpers";

type DetailNode = NonNullable<
  CustomRecapDetailQueryType["response"]["customRecap"]
>;

export interface RecapQuickFixPanelProps {
  recapUuid: string;
  recapId: string;
  hasUnlistedFlag: boolean;
  hasSalesMathFlag: boolean;
  onSaved?: () => void;
}

export const RecapQuickFixPanel: React.FC<RecapQuickFixPanelProps> = ({
  recapUuid,
  recapId,
  hasUnlistedFlag,
  hasSalesMathFlag,
  onSaved,
}) => {
  const environment = useRelayEnvironment();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [commitUpdate, saving] = useMutation<UpdateCustomRecapMutationType>(
    UpdateCustomRecapMutation,
  );

  const [expanded, setExpanded] = useState(
    () => hasUnlistedFlag || hasSalesMathFlag,
  );
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<DetailNode | null>(null);
  const [allowedProductIds, setAllowedProductIds] =
    useState<ReadonlySet<string> | null>(null);
  const [editedCounts, setEditedCounts] = useState<Record<string, string>>({});
  const [editedTotalEng, setEditedTotalEng] = useState<string>("");
  const [totalEngTouched, setTotalEngTouched] = useState(false);
  const loadSeqRef = useRef(0);

  // Reset local editor state whenever the inspected recap changes.
  useEffect(() => {
    loadSeqRef.current += 1;
    setDetail(null);
    setAllowedProductIds(null);
    setEditedCounts({});
    setEditedTotalEng("");
    setTotalEngTouched(false);
    setExpanded(hasUnlistedFlag || hasSalesMathFlag);
  }, [recapUuid, hasUnlistedFlag, hasSalesMathFlag]);

  const loadDetail = useCallback(async () => {
    if (!recapUuid) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      const res = await fetchQuery<CustomRecapDetailQueryType>(
        environment,
        GetCustomRecapQuery,
        { uuid: recapUuid },
        { fetchPolicy: "network-only" },
      ).toPromise();
      if (loadSeqRef.current !== seq) return;
      const node = res?.customRecap ?? null;
      setDetail(node);
      if (node) {
        const countFields = extractQuickEditableCountFields(node.customField);
        const initial: Record<string, string> = {};
        for (const f of countFields) {
          initial[String(f.id)] = f.value ?? "";
        }
        setEditedCounts(initial);
        setEditedTotalEng(
          node.totalEngagements != null ? String(node.totalEngagements) : "",
        );
        setTotalEngTouched(false);

        const hasPositiveSamples = (node.customRecapProductSample ?? []).some(
          (s) => Boolean(s?.product?.id) && Number(s?.quantity ?? 0) > 0,
        );
        const recapTenantId =
          node.customRecapTemplate?.tenant?.id ??
          node.event?.tenant?.id ??
          useAuthStore.getState().tenantId ??
          null;
        if (hasPositiveSamples && recapTenantId) {
          try {
            const activeProducts: Array<{ id: string; category: string | null }> = [];
            let cursor: string | null = null;
            for (let page = 0; page < 5; page += 1) {
              const prodRes: ProductsQueryType["response"] | undefined =
                await fetchQuery<ProductsQueryType>(
                environment,
                ProductsQuery,
                {
                  first: PRODUCT_PICKER_MAX,
                  after: cursor,
                  filters: { tenantId: recapTenantId, isArchived: false },
                },
                { fetchPolicy: "store-or-network" },
              ).toPromise();
              if (loadSeqRef.current !== seq) return;
              for (const edge of prodRes?.products?.edges ?? []) {
                const p = edge?.node;
                if (!p || p.isArchived) continue;
                activeProducts.push({
                  id: String(p.id),
                  category: p.productType?.name ?? null,
                });
              }
              const nextCursor: string | null =
                prodRes?.products?.pageInfo?.hasNextPage &&
                prodRes.products.pageInfo.endCursor
                  ? prodRes.products.pageInfo.endCursor
                  : null;
              if (!nextCursor) break;
              cursor = nextCursor;
            }
            if (loadSeqRef.current !== seq) return;
            const allowedTypes = extractProductsSampledTypes(
              node.customRecapTemplate?.layout,
            );
            const scoped = filterProductsByAllowedTypes(
              activeProducts,
              allowedTypes,
            );
            setAllowedProductIds(
              scoped.length > 0 ? new Set(scoped.map((p) => p.id)) : null,
            );
          } catch {
            if (loadSeqRef.current === seq) {
              setAllowedProductIds(null);
            }
          }
        } else {
          setAllowedProductIds(null);
        }
      }
    } catch {
      /* quiet fail — full recap link remains available */
    } finally {
      if (loadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [environment, recapUuid]);

  useEffect(() => {
    if (expanded && !detail && !loading) {
      void loadDetail();
    }
  }, [expanded, detail, loading, loadDetail]);

  const unlistedCleanup = useMemo(
    () => detectUnlistedRecapSelections(detail, { allowedProductIds }),
    [detail, allowedProductIds],
  );
  const countFields = useMemo(
    () => extractQuickEditableCountFields(detail?.customField),
    [detail],
  );

  const handleRemoveUnlisted = useCallback(() => {
    if (!detail || saving || unlistedCleanup.unlistedLabels.length === 0) return;
    const templateId = detail.customRecapTemplate?.id;
    const eventId = detail.event?.id;
    if (!templateId || !eventId) {
      showAlert("Open full recap to edit this entry.", "warning");
      return;
    }
    const fields = detail.customField ?? [];
    const customFieldValues = buildCustomFieldValuesPayload(
      fields,
      unlistedCleanup.cleanedFieldEdits,
    );
    const input = {
      id: detail.id || recapId,
      customRecapTemplateId: templateId,
      eventId,
      name: detail.name || "Recap",
      customFieldValues,
      ...(unlistedCleanup.cleanedSampleQuantities !== null
        ? { productSamples: unlistedCleanup.cleanedSampleQuantities }
        : {}),
      editReason: "Removed unlisted out-of-template SKUs in Quick Peek",
    };
    commitUpdate({
      variables: { input },
      onCompleted: (res) => {
        if (res.updateCustomRecap?.success) {
          showAlert(
            `Removed ${unlistedCleanup.unlistedLabels.length} unlisted SKU${
              unlistedCleanup.unlistedLabels.length === 1 ? "" : "s"
            }.`,
            "success",
          );
          setDetail(null);
          onSaved?.();
          void loadDetail();
        } else {
          showAlert(
            res.updateCustomRecap?.message || "Could not remove unlisted SKUs.",
            "error",
          );
        }
      },
      onError: (err) => {
        showAlert(err.message || "Could not remove unlisted SKUs.", "error");
      },
    });
  }, [
    detail,
    saving,
    unlistedCleanup,
    recapId,
    commitUpdate,
    showAlert,
    onSaved,
    loadDetail,
  ]);

  const handleSaveCounts = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!detail || saving) return;
      const templateId = detail.customRecapTemplate?.id;
      const eventId = detail.event?.id;
      if (!templateId || !eventId) {
        showAlert("Open full recap to edit this entry.", "warning");
        return;
      }
      const fields = detail.customField ?? [];
      const bad = invalidNumberFieldEdit(fields, editedCounts);
      if (bad) {
        showAlert(`${bad.name} must be a non-negative number.`, "warning");
        return;
      }
      const customFieldValues = buildCustomFieldValuesPayload(
        fields,
        editedCounts,
      );
      const nextTotalEng = totalEngagementsToSend({
        edited: editedTotalEng,
        touched: totalEngTouched,
        storedTotal: detail.totalEngagements,
        storedConsumersSampled: detail.consumersSampled,
      });
      commitUpdate({
        variables: {
          input: {
            id: detail.id || recapId,
            customRecapTemplateId: templateId,
            eventId,
            name: detail.name || "Recap",
            customFieldValues,
            totalEngagements: nextTotalEng,
            editReason: "Quick-edited KPI counts in Quick Peek",
          },
        },
        onCompleted: (res) => {
          if (res.updateCustomRecap?.success) {
            showAlert("Recap counts updated.", "success");
            setDetail(null);
            onSaved?.();
            void loadDetail();
          } else {
            showAlert(
              res.updateCustomRecap?.message || "Could not save recap counts.",
              "error",
            );
          }
        },
        onError: (err) => {
          showAlert(err.message || "Could not save recap counts.", "error");
        },
      });
    },
    [
      detail,
      saving,
      editedCounts,
      editedTotalEng,
      totalEngTouched,
      recapId,
      commitUpdate,
      showAlert,
      onSaved,
      loadDetail,
    ],
  );

  return (
    <div
      data-testid="recap-quick-fix-panel"
      className="rounded-xl p-3 space-y-2.5"
      style={{
        border: `1px solid ${
          hasUnlistedFlag || unlistedCleanup.unlistedLabels.length > 0
            ? "rgba(239, 90, 42, 0.4)"
            : "var(--spark-border)"
        }`,
        background:
          hasUnlistedFlag || unlistedCleanup.unlistedLabels.length > 0
            ? "rgba(239, 90, 42, 0.06)"
            : "var(--spark-surface-2)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 min-w-0">
          <SlidersHorizontal
            size={13}
            strokeWidth={2}
            style={{ color: "var(--spark-text-secondary)" }}
            aria-hidden="true"
          />
          <span
            className="text-xs font-semibold truncate"
            style={{ color: "var(--spark-text)" }}
          >
            {unlistedCleanup.unlistedLabels.length > 0
              ? `${unlistedCleanup.unlistedLabels.length} unlisted SKU${
                  unlistedCleanup.unlistedLabels.length === 1 ? "" : "s"
                } found`
              : "Quick-fix counts & SKUs"}
          </span>
        </div>
        <button
          type="button"
          data-testid="quick-peek-toggle-fix-btn"
          onClick={() => setExpanded((v) => !v)}
          className="text-[11px] font-semibold underline cursor-pointer bg-transparent border-0 p-0"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          {expanded ? "Hide" : "Quick edit"}
        </button>
      </div>

      {expanded ? (
        loading && !detail ? (
          <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
            Loading recap fields…
          </p>
        ) : !detail ? (
          <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
            Open full recap to edit this entry.
          </p>
        ) : (
          <div className="space-y-3">
            {unlistedCleanup.unlistedLabels.length > 0 ? (
              <div
                className="rounded-lg p-2.5 space-y-2"
                style={{
                  border: "1px solid rgba(239, 90, 42, 0.35)",
                  background: "var(--spark-surface)",
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-semibold"
                    style={{ color: "var(--spark-flag-ink, var(--spark-orange))" }}
                  >
                    Outside template product list
                  </span>
                  <button
                    type="button"
                    data-testid="quick-peek-remove-unlisted-btn"
                    disabled={saving}
                    onClick={handleRemoveUnlisted}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    style={{
                      background: "var(--spark-orange)",
                      color: "#ffffff",
                      border: "none",
                    }}
                  >
                    <Trash2 size={11} strokeWidth={2.1} aria-hidden="true" />
                    <span>
                      {saving
                        ? "Removing…"
                        : `Remove unlisted (${unlistedCleanup.unlistedLabels.length})`}
                    </span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {unlistedCleanup.unlistedLabels.map((lbl) => (
                    <span
                      key={lbl}
                      className="px-2 py-0.5 rounded-full text-[11px]"
                      style={{
                        border: "1px solid rgba(239, 90, 42, 0.32)",
                        background: "rgba(239, 90, 42, 0.08)",
                        color: "var(--spark-text)",
                      }}
                    >
                      {lbl}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <form
              data-testid="quick-peek-counts-form"
              onSubmit={handleSaveCounts}
              className="space-y-2"
            >
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px]">
                  <span
                    className="block truncate"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Total engagements
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={editedTotalEng}
                    onChange={(e) => {
                      setEditedTotalEng(e.target.value);
                      setTotalEngTouched(true);
                    }}
                    className="w-full rounded-lg px-2.5 py-1.5 text-xs tab-num"
                    style={{
                      background: "var(--spark-surface)",
                      border: "1px solid var(--spark-border)",
                      color: "var(--spark-text)",
                    }}
                  />
                </label>
                {countFields.slice(0, 5).map((f) => (
                  <label key={f.id} className="space-y-1 text-[11px]">
                    <span
                      className="block truncate"
                      title={f.name ?? undefined}
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {f.name}
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={editedCounts[String(f.id)] ?? ""}
                      onChange={(e) =>
                        setEditedCounts((prev) => ({
                          ...prev,
                          [String(f.id)]: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg px-2.5 py-1.5 text-xs tab-num"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    />
                  </label>
                ))}
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  data-testid="quick-peek-save-counts-btn"
                  disabled={saving}
                  className="px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{
                    background: "var(--spark-text)",
                    color: "var(--spark-surface)",
                    border: "none",
                  }}
                >
                  {saving ? "Saving…" : "Save counts"}
                </button>
              </div>
            </form>
          </div>
        )
      ) : null}
    </div>
  );
};

export default RecapQuickFixPanel;
