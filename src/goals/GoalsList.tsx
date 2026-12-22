import SparkOverlay from "@/shared/SparkOverlay";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { Pencil, RefreshCw } from "lucide-react";
import { useForm } from "react-hook-form";
import { useMutation } from "react-relay/hooks";

import { postGql } from "@/api/httpClient";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkEmptyState from "@/shared/SparkEmptyState";
import SparkPageHeader from "@/shared/SparkPageHeader";
import DataTableRelay from "@/shared/DataTableRelay";
import type { Column } from "@/types/columnsTypes";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import FormInputText from "@/shared/FormInputText";
import { parseLocaleNumber } from "@/utils";
import {
  SetGoalsMutation,
  type SetGoalsMutationType,
} from "@/api/mutations/SetGoalsMutation";
import { CanEdit } from "@/shared/ViewOnly";

type GoalRow = {
  id: string;
  uuid: string;
  userId: string;
  year: number;
  userName: string;
  eventTargetGoal: number | null;
  consumerSamplingGoal: number | null;
  brandAwarenessGoal: number | null;
  purchaseIntentGoal: number | null;
  femaleParticipationGoal: number | null;
  firstTimeBuyersGoal: number | null;
};

type GoalsListData = {
  goalsList?: Array<{
    id: string;
    uuid: string;
    userId: string;
    year: number;
    eventTargetGoal?: number | null;
    consumerSamplingGoal?: number | null;
    brandAwarenessGoal?: number | null;
    purchaseIntentGoal?: number | null;
    femaleParticipationGoal?: number | null;
    firstTimeBuyersGoal?: number | null;
    user?: {
      firstName?: string | null;
      lastName?: string | null;
      email?: string | null;
    } | null;
  }>;
};

const GOALS_LIST_QUERY = `
  query GoalsListInlineQuery($tenantId: ID!) {
    goalsList(tenantId: $tenantId) {
      id
      uuid
      userId
      year
      eventTargetGoal
      consumerSamplingGoal
      brandAwarenessGoal
      purchaseIntentGoal
      femaleParticipationGoal
      firstTimeBuyersGoal
      user {
        firstName
        lastName
        email
      }
    }
  }
`;

type GoalEditFormValues = {
  eventTargetGoal: string;
  consumerSamplingGoal: string;
  brandAwarenessGoal: string;
  purchaseIntentGoal: string;
  femaleParticipationGoal: string;
  firstTimeBuyersGoal: string;
};

const parseOptionalInt = (
  value: string,
): { value: number | null; error?: string } => {
  const trimmed = value.trim();
  if (!trimmed) return { value: null };
  const parsed = parseLocaleNumber(trimmed);
  if (parsed === null || !Number.isFinite(parsed)) {
    return { value: null, error: "must be a valid whole number." };
  }
  if (!Number.isInteger(parsed)) {
    return { value: null, error: "must be a whole number (no decimals)." };
  }
  return { value: parsed };
};

const parseOptionalFloat = (
  value: string,
): { value: number | null; error?: string } => {
  const trimmed = value.trim();
  if (!trimmed) return { value: null };
  const parsed = parseLocaleNumber(trimmed);
  if (parsed === null || !Number.isFinite(parsed)) {
    return { value: null, error: "must be a valid number." };
  }
  return { value: parsed };
};

const PAGE_SIZE = 10;

const goalsColumns: Column<GoalRow>[] = [
  {
    key: "userName",
    label: "RMM",
    render: (_value, row) => row.userName || "-",
  },
  {
    key: "year",
    label: "Year",
  },
  {
    key: "eventTargetGoal",
    label: "Event Target",
    render: (value) => (value ?? "-") as string | number,
  },
  {
    key: "consumerSamplingGoal",
    label: "Consumer Sampling",
    render: (value) => (value ?? "-") as string | number,
  },
  {
    key: "brandAwarenessGoal",
    label: "Brand Awareness",
    render: (value) => (value ?? "-") as string | number,
  },
  {
    key: "purchaseIntentGoal",
    label: "Purchase Intent",
    render: (value) => (value ?? "-") as string | number,
  },
  {
    key: "femaleParticipationGoal",
    label: "Female Participation",
    render: (value) => (value ?? "-") as string | number,
  },
  {
    key: "firstTimeBuyersGoal",
    label: "First-Time Buyers",
    render: (value) => (value ?? "-") as string | number,
  },
];

const GoalsList = () => {
  const { tenantId } = useAuthStore();
  const { showAlert } = useAlertStore();

  const [loading, setLoading] = useState(() => Boolean(tenantId));
  const [rows, setRows] = useState<GoalRow[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [editingGoal, setEditingGoal] = useState<GoalRow | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [commitSetGoals, isMutationInFlight] =
    useMutation<SetGoalsMutationType>(SetGoalsMutation);

  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting: isSaving },
  } = useForm<GoalEditFormValues>({
    defaultValues: {
      eventTargetGoal: "",
      consumerSamplingGoal: "",
      brandAwarenessGoal: "",
      purchaseIntentGoal: "",
      femaleParticipationGoal: "",
      firstTimeBuyersGoal: "",
    },
  });

  const fetchGoals = useCallback(async () => {
    if (!tenantId) return;

    setLoading(true);
    try {
      const data = await postGql<GoalsListData>(GOALS_LIST_QUERY, {
        tenantId,
      });

      const mappedRows =
        data?.goalsList?.map((goal) => ({
          id: goal.id,
          uuid: goal.uuid,
          userId: goal.userId,
          year: goal.year,
          userName:
            [goal.user?.firstName, goal.user?.lastName]
              .filter(Boolean)
              .join(" ") ||
            goal.user?.email ||
            "-",
          eventTargetGoal: goal.eventTargetGoal ?? null,
          consumerSamplingGoal: goal.consumerSamplingGoal ?? null,
          brandAwarenessGoal: goal.brandAwarenessGoal ?? null,
          purchaseIntentGoal: goal.purchaseIntentGoal ?? null,
          femaleParticipationGoal: goal.femaleParticipationGoal ?? null,
          firstTimeBuyersGoal: goal.firstTimeBuyersGoal ?? null,
        })) ?? [];

      setRows(mappedRows);
      setCurrentPage(1);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unexpected error loading goals";
      showAlert(message, "error");
    } finally {
      setLoading(false);
    }
  }, [showAlert, tenantId]);

  useEffect(() => {
    void fetchGoals();
  }, [fetchGoals]);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(rows.length / PAGE_SIZE)),
    [rows.length],
  );

  const clampedCurrentPage = Math.min(Math.max(currentPage, 1), totalPages);

  const paginatedRows = useMemo(() => {
    const start = (clampedCurrentPage - 1) * PAGE_SIZE;
    return rows.slice(start, start + PAGE_SIZE);
  }, [clampedCurrentPage, rows]);

  const edges = useMemo(
    () =>
      paginatedRows.map((row, index) => ({
        cursor: `goal-${clampedCurrentPage}-${index}`,
        node: row,
      })),
    [paginatedRows, clampedCurrentPage],
  );

  const openEditModal = (goal: GoalRow) => {
    setEditingGoal(goal);
    reset({
      eventTargetGoal:
        goal.eventTargetGoal === null ? "" : String(goal.eventTargetGoal),
      consumerSamplingGoal:
        goal.consumerSamplingGoal === null
          ? ""
          : String(goal.consumerSamplingGoal),
      brandAwarenessGoal:
        goal.brandAwarenessGoal === null ? "" : String(goal.brandAwarenessGoal),
      purchaseIntentGoal:
        goal.purchaseIntentGoal === null ? "" : String(goal.purchaseIntentGoal),
      femaleParticipationGoal:
        goal.femaleParticipationGoal === null
          ? ""
          : String(goal.femaleParticipationGoal),
      firstTimeBuyersGoal:
        goal.firstTimeBuyersGoal === null ? "" : String(goal.firstTimeBuyersGoal),
    });
    setIsEditModalOpen(true);
  };

  const closeEditModal = () => {
    if (isSaving || isMutationInFlight) return;
    setIsEditModalOpen(false);
    setEditingGoal(null);
  };

  const onSubmitEdit = async (values: GoalEditFormValues) => {
    if (!tenantId || !editingGoal) return;

    const eventTarget = parseOptionalInt(values.eventTargetGoal);
    const consumerSampling = parseOptionalInt(values.consumerSamplingGoal);
    const brandAwareness = parseOptionalFloat(values.brandAwarenessGoal);
    const purchaseIntent = parseOptionalFloat(values.purchaseIntentGoal);
    const femaleParticipation = parseOptionalFloat(values.femaleParticipationGoal);
    const firstTimeBuyers = parseOptionalInt(values.firstTimeBuyersGoal);

    const fieldError =
      (eventTarget.error && `Event Target Goal ${eventTarget.error}`) ||
      (consumerSampling.error && `Consumer Sampling Goal ${consumerSampling.error}`) ||
      (brandAwareness.error && `Brand Awareness Goal ${brandAwareness.error}`) ||
      (purchaseIntent.error && `Purchase Intent Goal ${purchaseIntent.error}`) ||
      (femaleParticipation.error && `Female Participation Goal ${femaleParticipation.error}`) ||
      (firstTimeBuyers.error && `First-Time Buyers Goal ${firstTimeBuyers.error}`) ||
      null;
    if (fieldError) {
      showAlert(fieldError, "error");
      return;
    }

    try {
      await new Promise<void>((resolve) => {
        commitSetGoals({
          variables: {
            input: {
              tenantId,
              userId: editingGoal.userId,
              year: editingGoal.year,
              eventTargetGoal: eventTarget.value,
              consumerSamplingGoal: consumerSampling.value,
              brandAwarenessGoal: brandAwareness.value,
              purchaseIntentGoal: purchaseIntent.value,
              femaleParticipationGoal: femaleParticipation.value,
              firstTimeBuyersGoal: firstTimeBuyers.value,
            },
          },
          onCompleted: (_response, errors) => {
            if (errors?.length) {
              showAlert(errors[0]?.message ?? "Error updating goal", "error");
            } else {
              showAlert("Goal updated successfully", "success");
              closeEditModal();
              void fetchGoals();
            }
            resolve();
          },
          onError: (error) => {
            showAlert(error.message, "error");
            resolve();
          },
        });
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unexpected error updating goal";
      showAlert(message, "error");
    }
  };

  if (!tenantId) {
    return (
      <Layout>
        <div className="spark-studio-banner is-warn">
          <span>Select a workspace to view goals.</span>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-4">
        <SparkPageHeader
          eyebrow="Performance"
          title="Goals"
          support="Annual RMM sampling, reach, and conversion targets for the active workspace."
          action={
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="spark-press px-3 py-1.5 rounded-[8px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                style={{
                  background: "var(--spark-surface)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
                onClick={() => void fetchGoals()}
                disabled={loading}
              >
                <RefreshCw
                  className={loading ? "w-3.5 h-3.5 animate-spin" : "w-3.5 h-3.5"}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                Reload
              </button>

              <Link
                className="spark-press px-3.5 py-1.5 rounded-[8px] text-xs font-semibold no-underline"
                style={{
                  background: "var(--spark-lime)",
                  color: "var(--spark-on-accent)",
                }}
                to="/goals/create"
              >
                Create Goal
              </Link>
            </div>
          }
        />

        {loading && rows.length === 0 ? (
          <PanelSkeleton label="Loading goals" />
        ) : (
          <DataTableRelay<GoalRow>
            columns={goalsColumns}
            edges={edges}
            totalCount={rows.length}
            pageInfo={{
              hasNextPage: clampedCurrentPage < totalPages,
              hasPreviousPage: clampedCurrentPage > 1,
              startCursor: edges[0]?.cursor ?? null,
              endCursor: edges[edges.length - 1]?.cursor ?? null,
            }}
            currentPage={clampedCurrentPage}
            totalPages={totalPages}
            pageSize={PAGE_SIZE}
            onNext={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
            onPrevious={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
            onGoToPage={(page) => setCurrentPage(page)}
            isNavigating={loading}
            customActions={{
              headerLabel: "Actions",
              render: (row) => {
                const editLabel = `Edit goal for ${row.userName || "RMM"} (${row.year})`;
                return (
                  <CanEdit>
                  <button
                    type="button"
                    className="spark-btn-ghost !p-1.5"
                    aria-label={editLabel}
                    title={editLabel}
                    onClick={() => openEditModal(row)}
                  >
                    <Pencil className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                  </CanEdit>
                );
              },
            }}
            emptyState={
              <SparkEmptyState
                title="No goals set for this workspace yet."
                action={
                  <Link
                    to="/goals/create"
                    className="spark-press px-3.5 py-1.5 rounded-[8px] text-xs font-semibold no-underline"
                    style={{
                      background: "var(--spark-lime)",
                      color: "var(--spark-on-accent)",
                    }}
                  >
                    Create Goal
                  </Link>
                }
              />
            }
          />
        )}
      </div>

      {isEditModalOpen && editingGoal ? (
        <SparkOverlay
          onClose={closeEditModal}
          saving={isSaving || isMutationInFlight}
          size="lg"
          label="Edit Goal"
        >
          <div>
            <h3 className="font-bold text-lg mb-2" style={{ color: "var(--spark-text)" }}>
              Edit Goal
            </h3>
            <p className="text-sm mb-2" style={{ color: "var(--spark-text-secondary)" }}>
              Update goals for <strong>{editingGoal.userName}</strong>.
            </p>
            <p className="text-xs tab-num mb-4" style={{ color: "var(--spark-text-meta)" }}>
              Year: {editingGoal.year}
            </p>

            <form className="space-y-4" onSubmit={handleSubmit(onSubmitEdit)}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormInputText
                  control={control}
                  name="eventTargetGoal"
                  label="Event Target Goal"
                  type="number"
                  step="1"
                />
                <FormInputText
                  control={control}
                  name="consumerSamplingGoal"
                  label="Consumer Sampling Goal"
                  type="number"
                  step="1"
                />
                <FormInputText
                  control={control}
                  name="brandAwarenessGoal"
                  label="Brand Awareness Goal"
                  type="text"
                  inputMode="decimal"
                />
                <FormInputText
                  control={control}
                  name="purchaseIntentGoal"
                  label="Purchase Intent Goal"
                  type="text"
                  inputMode="decimal"
                />
                <FormInputText
                  control={control}
                  name="femaleParticipationGoal"
                  label="Female Participation Goal"
                  type="text"
                  inputMode="decimal"
                />
                <FormInputText
                  control={control}
                  name="firstTimeBuyersGoal"
                  label="First-Time Buyers Goal"
                  type="number"
                  step="1"
                />
              </div>

              <div className="spark-overlay-actions">
                <button
                  type="submit"
                  className="spark-overlay-action spark-overlay-action-primary"
                  disabled={isSaving || isMutationInFlight}
                >
                  {isSaving ? "Saving…" : "Save changes"}
                </button>
                <button
                  type="button"
                  className="spark-overlay-action spark-overlay-action-cancel"
                  onClick={closeEditModal}
                  disabled={isSaving || isMutationInFlight}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </SparkOverlay>
      ) : null}
    </Layout>
  );
};

export default GoalsList;
