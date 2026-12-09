import React, { Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Building, Check, Pencil, Plus, X } from "lucide-react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { BillingEntitiesQuery } from "@/api/queries/BillingEntitiesQuery";
import type { BillingEntitiesQuery as BillingEntitiesQueryType } from "@api/queries/__generated__/BillingEntitiesQuery.graphql";
import { StatesQuery } from "@/api/queries/StatesQuery";
import type { StatesQuery as StatesQueryType } from "@api/queries/__generated__/StatesQuery.graphql";
import {
  CreateBillingEntityMutation,
  UpdateBillingEntityMutation,
} from "@/api/mutations/BillingEntityMutations";
import type { BillingEntityMutationsCreateMutation as CreateBillingEntityType } from "@api/mutations/__generated__/BillingEntityMutationsCreateMutation.graphql";
import type { BillingEntityMutationsUpdateMutation as UpdateBillingEntityType } from "@api/mutations/__generated__/BillingEntityMutationsUpdateMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import SparkEmptyState from "@/shared/SparkEmptyState";

const FIELD_STYLE: React.CSSProperties = {
  border: "1px solid var(--spark-border)",
  background: "var(--spark-field-bg, var(--spark-bg))",
  color: "var(--spark-text)",
};

interface BillingEntityItem {
  id: string;
  uuid: string;
  name: string;
  stateId: string;
  stateLabel: string;
}

const BillingEntitiesInner: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [fetchKey, setFetchKey] = useState(0);
  const [newName, setNewName] = useState("");
  const [newStateId, setNewStateId] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editStateId, setEditStateId] = useState("");

  const data = useLazyLoadQuery<BillingEntitiesQueryType>(
    BillingEntitiesQuery,
    { filters: { tenantId }, first: 100 },
    {
      fetchPolicy: fetchKey > 0 ? "network-only" : "store-and-network",
      fetchKey: `billing-entities:${tenantId}:${fetchKey}`,
    },
  );
  const statesData = useLazyLoadQuery<StatesQueryType>(
    StatesQuery,
    { first: 100 },
    { fetchPolicy: "store-or-network" },
  );

  const [commitCreate, creating] = useMutation<CreateBillingEntityType>(
    CreateBillingEntityMutation,
  );
  const [commitUpdate, updating] = useMutation<UpdateBillingEntityType>(
    UpdateBillingEntityMutation,
  );

  const stateOptions = useMemo(
    () =>
      (statesData.states?.edges ?? []).flatMap((edge) => {
        const node = edge?.node;
        if (!node) return [];
        return [
          {
            id: node.id,
            label: node.code ? `${node.name} (${node.code})` : node.name,
          },
        ];
      }),
    [statesData.states?.edges],
  );

  const entities = useMemo<BillingEntityItem[]>(
    () =>
      (data.billingEntities?.edges ?? []).flatMap((edge) => {
        const node = edge?.node;
        if (!node) return [];
        return [
          {
            id: node.id,
            uuid: node.uuid,
            name: node.name,
            stateId: node.state?.id ?? "",
            stateLabel: node.state
              ? node.state.code
                ? `${node.state.name} (${node.state.code})`
                : node.state.name
              : "",
          },
        ];
      }),
    [data.billingEntities?.edges],
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || creating) return;
    commitCreate({
      variables: {
        input: {
          tenantId,
          name: trimmed,
          stateId: newStateId || null,
        },
      },
      onCompleted: (res, errors) => {
        const out = res?.createBillingEntity;
        if (errors?.length || !out?.success) {
          showAlert(
            out?.message ||
              errors?.[0]?.message ||
              "Could not create billing entity.",
            "error",
          );
          return;
        }
        setNewName("");
        setNewStateId("");
        showAlert(out.message || `Added billing entity “${trimmed}”.`, "success");
        setFetchKey((k) => k + 1);
      },
      onError: (err) => {
        showAlert(err.message || "Could not create billing entity.", "error");
      },
    });
  };

  const handleUpdate = (entityId: string) => {
    const trimmed = editName.trim();
    if (!trimmed || updating) return;
    commitUpdate({
      variables: {
        input: {
          id: entityId,
          tenantId,
          name: trimmed,
          stateId: editStateId || null,
        },
      },
      onCompleted: (res, errors) => {
        const out = res?.updateBillingEntity;
        if (errors?.length || !out?.success) {
          showAlert(
            out?.message ||
              errors?.[0]?.message ||
              "Could not update billing entity.",
            "error",
          );
          return;
        }
        setEditingId(null);
        showAlert(out.message || "Billing entity updated.", "success");
        setFetchKey((k) => k + 1);
      },
      onError: (err) => {
        showAlert(err.message || "Could not update billing entity.", "error");
      },
    });
  };

  return (
    <section
      className="spark-card p-5 space-y-4"
      aria-label="Client billing entities"
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p
            className="mono text-[10px]"
            style={{ letterSpacing: "0.16em", color: "var(--spark-text-meta)" }}
          >
            BILLING ENTITIES · {entities.length}
          </p>
          <h2
            className="display text-lg font-bold mt-1 flex items-center gap-2"
            style={{ letterSpacing: "-0.02em" }}
          >
            <Building size={16} aria-hidden="true" />
            <span>Client billing entities</span>
          </h2>
          <p
            className="text-xs mt-1 m-0"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Manage bill-to legal entities and regional divisions used on sampling
            requests and invoices without leaving Spark.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleCreate}
        className="flex flex-wrap items-center gap-2 text-xs"
      >
        <input
          type="text"
          required
          maxLength={180}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Billing entity name (e.g. Brand Holdings LLC — West)"
          aria-label="New billing entity name"
          className="flex-1 min-w-[220px] rounded-lg px-3 py-2 text-xs"
          style={FIELD_STYLE}
        />
        <select
          aria-label="Billing entity state"
          value={newStateId}
          onChange={(e) => setNewStateId(e.target.value)}
          className="rounded-lg px-3 py-2 text-xs min-w-[160px]"
          style={FIELD_STYLE}
        >
          <option value="">All / No state</option>
          {stateOptions.map((st) => (
            <option key={st.id} value={st.id}>
              {st.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={creating || !newName.trim()}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          style={{
            background: "var(--spark-lime)",
            color: "var(--spark-on-accent)",
          }}
        >
          <Plus size={13.5} strokeWidth={2} aria-hidden="true" />
          <span>{creating ? "Adding…" : "Add billing entity"}</span>
        </button>
      </form>

      {entities.length === 0 ? (
        <SparkEmptyState
          title="No billing entities configured yet"
          body="Add a billing entity above so request forms and invoicing can route charges cleanly."
        />
      ) : (
        <ul className="space-y-2 list-none p-0 m-0">
          {entities.map((entity) => {
            const isEditing = editingId === entity.id;
            return (
              <li
                key={entity.id}
                className="rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                style={{
                  background: "var(--spark-bg)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                {isEditing ? (
                  <div className="flex flex-wrap items-center gap-2 w-full">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      aria-label="Edit billing entity name"
                      className="flex-1 min-w-[180px] rounded-lg px-2.5 py-1.5 text-xs"
                      style={FIELD_STYLE}
                    />
                    <select
                      aria-label="Edit billing entity state"
                      value={editStateId}
                      onChange={(e) => setEditStateId(e.target.value)}
                      className="rounded-lg px-2.5 py-1.5 text-xs min-w-[140px]"
                      style={FIELD_STYLE}
                    >
                      <option value="">All / No state</option>
                      {stateOptions.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={updating || !editName.trim()}
                      onClick={() => handleUpdate(entity.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                      }}
                    >
                      <Check size={12.5} aria-hidden="true" />
                      <span>{updating ? "Saving…" : "Save"}</span>
                    </button>
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => setEditingId(null)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer"
                      style={FIELD_STYLE}
                    >
                      <X size={12.5} aria-hidden="true" />
                      <span>Cancel</span>
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm m-0 truncate">
                        {entity.name}
                      </p>
                      <p
                        className="text-[11px] m-0 mt-0.5"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {entity.stateLabel || "National / All states"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(entity.id);
                        setEditName(entity.name);
                        setEditStateId(entity.stateId);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
                      style={FIELD_STYLE}
                    >
                      <Pencil size={12} aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export const BillingEntitiesPanel: React.FC<{ tenantId: string }> = ({
  tenantId,
}) => (
  <ErrorBoundary fallback={null}>
    <Suspense
      fallback={
        <div
          className="spark-card p-6 text-center text-sm"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Loading billing entities…
        </div>
      }
    >
      <BillingEntitiesInner tenantId={tenantId} />
    </Suspense>
  </ErrorBoundary>
);

export default BillingEntitiesPanel;
