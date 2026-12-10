import React, { useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Plus, Trash2, UserPlus, Users, X } from "lucide-react";
import SparkConfirm from "@/shared/SparkConfirm";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { TalentPoolsQuery } from "@/api/queries/TalentPoolsAndNotesQueries";
import type { TalentPoolsAndNotesQueriesPoolsQuery as PoolsQueryType } from "@api/queries/__generated__/TalentPoolsAndNotesQueriesPoolsQuery.graphql";
import {
  AddAmbassadorsToGroupMutation,
  CreateAmbassadorGroupMutation,
  DeleteAmbassadorGroupMutation,
  RemoveAmbassadorsFromGroupMutation,
} from "@/api/mutations/TalentPoolsAndNotesMutations";
import type { TalentPoolsAndNotesMutationsCreateGroupMutation as CreateGroupType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsCreateGroupMutation.graphql";
import type { TalentPoolsAndNotesMutationsDeleteGroupMutation as DeleteGroupType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsDeleteGroupMutation.graphql";
import type { TalentPoolsAndNotesMutationsAddMembersMutation as AddMembersType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsAddMembersMutation.graphql";
import type { TalentPoolsAndNotesMutationsRemoveMembersMutation as RemoveMembersType } from "@api/mutations/__generated__/TalentPoolsAndNotesMutationsRemoveMembersMutation.graphql";

export interface PoolRosterOption {
  id: string;
  uuid: string;
  name: string;
  location?: string;
}

export const TalentPoolsSection: React.FC<{
  rosterOptions: readonly PoolRosterOption[];
  onOpenBa?: (ba: { uuid: string; name: string }) => void;
}> = ({ rosterOptions, onOpenBa }) => {
  const { tenantId } = useAuthStore();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [fetchKey, setFetchKey] = useState(0);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [addingGroupId, setAddingGroupId] = useState<string | null>(null);
  const [selectedBaId, setSelectedBaId] = useState("");
  const [deletingPool, setDeletingPool] = useState<{ id: string; name: string } | null>(
    null,
  );

  const data = useLazyLoadQuery<PoolsQueryType>(
    TalentPoolsQuery,
    { tenantId: tenantId || null, search: null },
    {
      fetchPolicy: fetchKey === 0 ? "store-and-network" : "network-only",
      fetchKey,
    },
  );

  const [commitCreate, creating] = useMutation<CreateGroupType>(
    CreateAmbassadorGroupMutation,
  );
  const [commitDelete, deleting] = useMutation<DeleteGroupType>(
    DeleteAmbassadorGroupMutation,
  );
  const [commitAddMembers, addingMember] = useMutation<AddMembersType>(
    AddAmbassadorsToGroupMutation,
  );
  const [commitRemoveMembers, removingMember] = useMutation<RemoveMembersType>(
    RemoveAmbassadorsFromGroupMutation,
  );

  const defaultGroupTypeId = useMemo(() => {
    const types = (data.groupTypes?.edges ?? [])
      .map((e) => e?.node)
      .filter((n): n is NonNullable<typeof n> => Boolean(n));
    return types[0]?.id ?? "";
  }, [data.groupTypes]);

  const pools = useMemo(
    () =>
      (data.ambassadorGroups?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [data.ambassadorGroups],
  );

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !defaultGroupTypeId) {
      showAlert(
        defaultGroupTypeId
          ? "Enter a pool name first."
          : "No group type configured for this workspace.",
        "warning",
      );
      return;
    }
    commitCreate({
      variables: {
        input: {
          tenantId: tenantId || null,
          name: name.trim(),
          description: description.trim() || null,
          groupTypeId: defaultGroupTypeId,
          private: false,
        },
      },
      onCompleted: (res) => {
        const out = res.createAmbassadorGroup;
        if (!out?.success) {
          showAlert(out?.message || "Could not create talent pool.", "error");
          return;
        }
        setName("");
        setDescription("");
        setCreatingOpen(false);
        setFetchKey((k) => k + 1);
        showAlert(`Created pool "${out.ambassadorGroup?.name || name.trim()}".`, "success");
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const handleAddMember = (groupId: string) => {
    if (!selectedBaId) return;
    commitAddMembers({
      variables: {
        input: {
          tenantId: tenantId || null,
          groupId,
          ambassadorIds: [selectedBaId],
        },
      },
      onCompleted: (res) => {
        const out = res.addAmbassadorsToGroup;
        if (!out?.success) {
          showAlert(out?.message || "Could not add ambassador to pool.", "error");
          return;
        }
        setSelectedBaId("");
        setAddingGroupId(null);
        setFetchKey((k) => k + 1);
        showAlert(out.message || "Ambassador added to pool.", "success");
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const handleRemoveMember = (groupId: string, userGroupId: string) => {
    commitRemoveMembers({
      variables: {
        input: {
          tenantId: tenantId || null,
          groupId,
          userGroupIds: [userGroupId],
        },
      },
      onCompleted: (res) => {
        const out = res.removeAmbassadorsFromGroup;
        if (!out?.success) {
          showAlert(out?.message || "Could not remove member.", "error");
          return;
        }
        setFetchKey((k) => k + 1);
        showAlert("Removed from pool.", "success");
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const confirmDelete = () => {
    if (!deletingPool) return;
    commitDelete({
      variables: { input: { id: deletingPool.id } },
      onCompleted: (res) => {
        const out = res.deleteAmbassadorGroup;
        setDeletingPool(null);
        if (!out?.success) {
          showAlert(out?.message || "Could not delete pool.", "error");
          return;
        }
        setFetchKey((k) => k + 1);
        showAlert(`Deleted pool "${deletingPool.name}".`, "success");
      },
      onError: (err) => {
        setDeletingPool(null);
        showAlert(err.message, "error");
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">
            Named BA Talent Pools · {pools.length}
          </p>
          <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            Group top regional or certified ambassadors (e.g., &quot;SoCal Beer Pros&quot;, &quot;Austin TABC Certified&quot;) and invite a whole pool to any job in 1 click.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreatingOpen((v) => !v)}
          className="px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          style={{
            background: "var(--spark-lime)",
            color: "var(--spark-on-accent)",
          }}
        >
          <Plus size={14} />
          New Talent Pool
        </button>
      </div>

      {creatingOpen ? (
        <form
          onSubmit={handleCreate}
          className="spark-card p-4 space-y-3"
          style={{ border: "1px solid var(--spark-border)" }}
        >
          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Pool name (e.g. Austin TABC Certified)…"
              className="rounded-xl px-3 py-2 text-sm"
              style={{
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
              required
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short notes (optional)…"
              className="rounded-xl px-3 py-2 text-sm"
              style={{
                background: "var(--spark-bg)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreatingOpen(false)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text-secondary)",
                background: "transparent",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating || !name.trim()}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
              }}
            >
              {creating ? "Creating…" : "Create pool"}
            </button>
          </div>
        </form>
      ) : null}

      {pools.length === 0 ? (
        <SparkEmptyState
          illustration="talent"
          title="No talent pools yet"
          body="Create your first regional or certified BA pool to speed up job invitations."
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {pools.map((pool) => {
            const memberAmbIds = new Set(
              pool.members
                .map((m) => m.ambassador?.id)
                .filter((id): id is string => Boolean(id)),
            );
            const availableToAdd = rosterOptions.filter(
              (r) => !memberAmbIds.has(r.id),
            );
            const isAdding = addingGroupId === pool.id;

            return (
              <div
                key={pool.id}
                className="spark-card p-4 space-y-3"
                style={{ border: "1px solid var(--spark-border)" }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Users size={15} style={{ color: "var(--spark-lime)" }} />
                      <h3 className="font-bold text-sm truncate m-0">{pool.name}</h3>
                      <span className="chip chip-sm chip-muted tab-num">
                        {pool.members.length} BA{pool.members.length === 1 ? "" : "s"}
                      </span>
                    </div>
                    {pool.description ? (
                      <p
                        className="text-xs mt-1 m-0"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {pool.description}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setAddingGroupId(isAdding ? null : pool.id);
                        setSelectedBaId("");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer"
                      style={{
                        background: "var(--spark-surface-2)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    >
                      <UserPlus size={12} /> Add BA
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingPool({ id: pool.id, name: pool.name })}
                      aria-label={`Delete ${pool.name}`}
                      className="inline-flex items-center rounded-lg p-1.5 cursor-pointer"
                      style={{
                        background: "transparent",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-orange)",
                      }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>

                {isAdding ? (
                  <div className="flex items-center gap-2 pt-1">
                    <select
                      value={selectedBaId}
                      onChange={(e) => setSelectedBaId(e.target.value)}
                      className="flex-1 rounded-lg px-2.5 py-1.5 text-xs"
                      style={{
                        background: "var(--spark-bg)",
                        border: "1px solid var(--spark-border)",
                        color: "var(--spark-text)",
                      }}
                    >
                      <option value="">Select ambassador from loaded roster…</option>
                      {availableToAdd.map((ba) => (
                        <option key={ba.id} value={ba.id}>
                          {ba.name}
                          {ba.location ? ` · ${ba.location}` : ""}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={addingMember || !selectedBaId}
                      onClick={() => handleAddMember(pool.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                      }}
                    >
                      {addingMember ? "Adding…" : "Add"}
                    </button>
                  </div>
                ) : null}

                {pool.members.length === 0 ? (
                  <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
                    No ambassadors in this pool yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {pool.members.map((m) => {
                      const memberName =
                        `${m.user.firstName ?? ""} ${m.user.lastName ?? ""}`.trim() ||
                        m.user.email ||
                        "Ambassador";
                      return (
                        <span
                          key={m.id}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs"
                          style={{
                            background: "var(--spark-surface-2)",
                            border: "1px solid var(--spark-border)",
                          }}
                        >
                          {m.ambassador?.uuid && onOpenBa ? (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenBa({
                                  uuid: m.ambassador!.uuid,
                                  name: memberName,
                                })
                              }
                              className="font-medium hover:underline cursor-pointer"
                              style={{
                                background: "none",
                                border: "none",
                                padding: 0,
                                color: "var(--spark-text)",
                              }}
                            >
                              {memberName}
                            </button>
                          ) : (
                            <span className="font-medium">{memberName}</span>
                          )}
                          <button
                            type="button"
                            disabled={removingMember}
                            onClick={() => handleRemoveMember(pool.id, m.id)}
                            aria-label={`Remove ${memberName}`}
                            className="opacity-65 hover:opacity-100 cursor-pointer"
                            style={{
                              background: "none",
                              border: "none",
                              padding: 0,
                              color: "var(--spark-text-meta)",
                            }}
                          >
                            <X size={11} />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {deletingPool ? (
        <SparkConfirm
          title={`Delete talent pool "${deletingPool.name}"?`}
          body="Ambassadors remain in your roster, but this pool will no longer be available for 1-click job invites."
          confirmLabel="Delete pool"
          tone="danger"
          busy={deleting}
          onConfirm={confirmDelete}
          onCancel={() => setDeletingPool(null)}
        />
      ) : null}
    </div>
  );
};

export default TalentPoolsSection;
