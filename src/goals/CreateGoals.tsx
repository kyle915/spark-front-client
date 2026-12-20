import { Suspense, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";

import Layout from "@/layout/Layout";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import LoadingButton from "@/shared/LoadingButton";
import FormAutocomplete from "@/shared/FormAutocomplete";
import FormInputText from "@/shared/FormInputText";
import { parseLocaleNumber } from "@/utils";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import {
  SetGoalsMutation,
  type SetGoalsMutationType,
} from "@/api/mutations/SetGoalsMutation";

import type { RmmClientsQuery as RmmClientsQueryType } from "@/api/queries/__generated__/RmmClientsQuery.graphql";

type GoalFormValues = {
  userId: string | null;
  year: string;
  eventTargetGoal: string;
  consumerSamplingGoal: string;
  brandAwarenessGoal: string;
  purchaseIntentGoal: string;
  femaleParticipationGoal: string;
  firstTimeBuyersGoal: string;
};

const parseOptionalInt = (value: string) => {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

const parseOptionalFloat = (value: string) => parseLocaleNumber(value);

const CreateGoalsForm = ({ tenantId }: { tenantId: string }) => {
  const { showAlert } = useAlertStore();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [commitSetGoals, isMutationInFlight] =
    useMutation<SetGoalsMutationType>(SetGoalsMutation);

  const rmmClientsData = useLazyLoadQuery<RmmClientsQueryType>(
    RmmClientsQuery,
    { tenantId },
    { fetchPolicy: "store-and-network" },
  );

  const defaultYear = String(new Date().getFullYear());

  const { control, handleSubmit } = useForm<GoalFormValues>({
    defaultValues: {
      userId: null,
      year: defaultYear,
      eventTargetGoal: "",
      consumerSamplingGoal: "",
      brandAwarenessGoal: "",
      purchaseIntentGoal: "",
      femaleParticipationGoal: "",
      firstTimeBuyersGoal: "",
    },
  });

  const rmmOptions = useMemo(
    () =>
      (rmmClientsData.rmmClients ?? []).map((rmm) => ({
        value: rmm.id,
        label:
          [rmm.firstName, rmm.lastName].filter(Boolean).join(" ") ||
          rmm.username ||
          rmm.id,
      })),
    [rmmClientsData.rmmClients],
  );

  const onSubmit = async (values: GoalFormValues) => {
    const userId = values.userId;

    if (!userId) {
      showAlert("Please select an RMM", "error");
      return;
    }

    const year = Number.parseInt(values.year, 10);
    if (Number.isNaN(year)) {
      showAlert("Year must be a valid number", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      await new Promise<void>((resolve) => {
        commitSetGoals({
          variables: {
            input: {
              tenantId,
              userId,
              year,
              eventTargetGoal: parseOptionalInt(values.eventTargetGoal),
              consumerSamplingGoal: parseOptionalInt(values.consumerSamplingGoal),
              brandAwarenessGoal: parseOptionalFloat(values.brandAwarenessGoal),
              purchaseIntentGoal: parseOptionalFloat(values.purchaseIntentGoal),
              femaleParticipationGoal: parseOptionalFloat(
                values.femaleParticipationGoal,
              ),
              firstTimeBuyersGoal: parseOptionalInt(values.firstTimeBuyersGoal),
            },
          },
          onCompleted: (_response, errors) => {
            if (errors?.length) {
              showAlert(errors[0]?.message ?? "Error creating goals", "error");
            } else {
              showAlert("Goals created successfully", "success");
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
        error instanceof Error ? error.message : "Unexpected error creating goals";
      showAlert(message, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="w-full max-w-4xl space-y-5">
      <div>
        <Link
          to="/goals/list"
          className="inline-flex items-center gap-1.5 text-xs font-medium transition hover:opacity-100"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          Back to Goals
        </Link>
      </div>

      <SparkPageHeader
        eyebrow="Performance"
        title="Create Goals"
        support="Set annual event, sampling, awareness, and conversion targets for an RMM."
      />

      <div className="spark-card p-6 sm:p-8 space-y-6">
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-base">Goal Setup</p>
              <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                Required fields *
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <FormAutocomplete
                control={control}
                name="userId"
                label="RMM *"
                options={rmmOptions}
                placeholder="Select RMM"
                rules={{ required: "RMM is required" }}
              />

              <FormInputText
                control={control}
                name="year"
                label="Year *"
                placeholder="e.g. 2026"
                type="number"
                rules={{
                  required: "Year is required",
                  validate: (value) => {
                    const parsed = Number.parseInt(value ?? "", 10);
                    if (Number.isNaN(parsed)) return "Year must be a valid number";
                    if (parsed < 2000) return "Year must be 2000 or later";
                    if (parsed > 2100) return "Year must be 2100 or earlier";
                    return true;
                  },
                }}
              />

              <FormInputText
                control={control}
                name="eventTargetGoal"
                label="Event Target Goal"
                placeholder="e.g. 120"
                type="number"
              />

              <FormInputText
                control={control}
                name="consumerSamplingGoal"
                label="Consumer Sampling Goal"
                placeholder="e.g. 500"
                type="number"
              />

              <FormInputText
                control={control}
                name="brandAwarenessGoal"
                label="Brand Awareness Goal"
                placeholder="e.g. 75.5"
                type="text"
                inputMode="decimal"
              />

              <FormInputText
                control={control}
                name="purchaseIntentGoal"
                label="Purchase Intent Goal"
                placeholder="e.g. 64.2"
                type="text"
                inputMode="decimal"
              />

              <FormInputText
                control={control}
                name="femaleParticipationGoal"
                label="Female Participation Goal"
                placeholder="e.g. 48.0"
                type="text"
                inputMode="decimal"
              />

              <FormInputText
                control={control}
                name="firstTimeBuyersGoal"
                label="First-Time Buyers Goal"
                placeholder="e.g. 80"
                type="number"
              />
            </div>
          </section>

          <div className="pt-2 flex items-center justify-end">
            <LoadingButton
              type="submit"
              loading={isSubmitting || isMutationInFlight}
              text="Save Goals"
            />
          </div>
      </div>
    </form>
  );
};

const CreateGoalsContent = () => {
  const { tenantId } = useAuthStore();

  if (!tenantId) {
    return (
      <div className="spark-studio-banner is-warn">
        <span>Select a workspace to create goals.</span>
      </div>
    );
  }

  return (
    <Suspense fallback={<PanelSkeleton label="Loading goals" />}>
      <CreateGoalsForm tenantId={tenantId} />
    </Suspense>
  );
};

const CreateGoals = () => {
  return (
    <Layout>
      <CreateGoalsContent />
    </Layout>
  );
};

export default CreateGoals;
