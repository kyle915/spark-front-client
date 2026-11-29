import { commitLocalUpdate, commitMutation, fetchQuery } from "relay-runtime";
import type { Environment, MutationParameters } from "relay-runtime";
import { ApproveRequestMutation } from "@/api/mutations/ApproveRequestMutation";
import type { ApproveRequestMutation as ApproveRequestMutationType } from "@api/mutations/__generated__/ApproveRequestMutation.graphql";
import { DeclineRequestMutation } from "@/api/mutations/DeclineRequestMutation";
import type { DeclineRequestMutation as DeclineRequestMutationType } from "@api/mutations/__generated__/DeclineRequestMutation.graphql";
import { RescheduleEventMutation } from "@/api/mutations/RescheduleEventMutation";
import type { RescheduleEventMutation as RescheduleEventMutationType } from "@api/mutations/__generated__/RescheduleEventMutation.graphql";
import { UpdateRequestMutation } from "@/api/mutations/UpdateRequestMutation";
import type { UpdateRequestMutation as UpdateRequestMutationType } from "@api/mutations/__generated__/UpdateRequestMutation.graphql";
import { RequestUuidQuery } from "@/api/queries/RequestUuidQuery";
import type { RequestUuidQuery as RequestUuidQueryType } from "@api/queries/__generated__/RequestUuidQuery.graphql";
import { refreshSidebarCounts } from "@/hooks/useSidebarCounts";
import { useAlertStore } from "@/store/alertStore";
import { ianaForVenueTz, venueLocalToUtcIso } from "@/utils/venueTimezone";
import { notifyRequestApprovalChanged } from "./requestApprovalSync";
import {
  formatQuickEditTimeRange,
  patchRequestAndEventInStore,
} from "./trackerKeyboardNav";

export interface TrackerQuickEditRow {
  uuid: string;
  id: string;
  venue: string;
  date: string;
  startTime: string;
  endTime: string;
  statusSlug: string;
  eventUuid: string | null;
  eventId: string | null;
}

export interface TrackerQuickEditPatch {
  date?: string;
  dateLabel?: string;
  startTime?: string;
  endTime?: string;
  timeLabel?: string;
  statusSlug?: string;
  eventUuid?: string | null;
  eventId?: string | null;
  eventDate?: string | null;
}

function runCommitMutation<TMutation extends MutationParameters>(
  environment: Environment,
  config: {
    mutation: Parameters<typeof commitMutation<TMutation>>[1]["mutation"];
    variables: TMutation["variables"];
  },
): Promise<TMutation["response"]> {
  return new Promise((resolve, reject) => {
    commitMutation<TMutation>(environment, {
      mutation: config.mutation,
      variables: config.variables,
      onCompleted: (response, errors) => {
        if (errors && errors.length > 0) {
          reject(new Error(errors[0]?.message || "Request failed"));
          return;
        }
        resolve(response);
      },
      onError: (err) => {
        reject(err instanceof Error ? err : new Error("Request failed"));
      },
    });
  });
}

export interface SubmitTrackerQuickEditArgs {
  environment: Environment;
  tenantId: string | null;
  row: TrackerQuickEditRow;
  draft: {
    date: string;
    startTime: string;
    endTime: string;
    status: string;
    declineReason: string;
  };
  formatDateLabel: (ymd: string) => string;
  onPatched: (uuid: string, patch: TrackerQuickEditPatch) => void;
}

export interface SubmitTrackerQuickEditResult {
  ok: boolean;
  noOp?: boolean;
  error?: string;
}

export async function submitTrackerQuickEdit({
  environment,
  tenantId,
  row,
  draft,
  formatDateLabel,
  onPatched,
}: SubmitTrackerQuickEditArgs): Promise<SubmitTrackerQuickEditResult> {
  const initialDate = row.date ? row.date.slice(0, 10) : "";
  const initialStart = row.startTime || "11:00";
  const initialEnd = row.endTime || "15:00";
  const initialStatus = (row.statusSlug || "pending").toLowerCase();

  const statusChanged = draft.status !== initialStatus;
  const scheduleChanged =
    draft.date !== initialDate ||
    draft.startTime !== initialStart ||
    draft.endTime !== initialEnd;

  if (!statusChanged && !scheduleChanged) {
    return { ok: true, noOp: true };
  }

  if (scheduleChanged) {
    if (!draft.date) {
      return { ok: false, error: "Choose a date." };
    }
    if (!draft.startTime || !draft.endTime) {
      return { ok: false, error: "Choose both start and end times." };
    }
    if (draft.endTime <= draft.startTime) {
      return { ok: false, error: "End time must be after start time." };
    }
  }

  let effectiveEventUuid = row.eventUuid;
  let effectiveEventId = row.eventId;
  const appliedPatch: TrackerQuickEditPatch = {};

  try {
    if (statusChanged) {
      if (draft.status === "approved") {
        const res = await runCommitMutation<ApproveRequestMutationType>(
          environment,
          {
            mutation: ApproveRequestMutation,
            variables: { input: { id: row.id } },
          },
        );
        const payload = res.approveRequest;
        if (!payload?.success) {
          throw new Error(payload?.message || "Couldn't approve request.");
        }
        if (payload.event?.uuid) effectiveEventUuid = String(payload.event.uuid);
        if (payload.event?.id) effectiveEventId = String(payload.event.id);
        appliedPatch.statusSlug = "approved";
        appliedPatch.eventUuid = effectiveEventUuid;
        appliedPatch.eventId = effectiveEventId;
      } else if (draft.status === "declined") {
        const res = await runCommitMutation<DeclineRequestMutationType>(
          environment,
          {
            mutation: DeclineRequestMutation,
            variables: {
              input: {
                id: row.id,
                declineReason: draft.declineReason.trim() || null,
              },
            },
          },
        );
        const payload = res.declineRequest;
        if (!payload?.success) {
          throw new Error(payload?.message || "Couldn't decline request.");
        }
        appliedPatch.statusSlug = "declined";
      }
    }

    if (scheduleChanged) {
      if (effectiveEventUuid) {
        const res = await runCommitMutation<RescheduleEventMutationType>(
          environment,
          {
            mutation: RescheduleEventMutation,
            variables: {
              input: {
                eventId: effectiveEventUuid,
                date: draft.date,
                startTime: draft.startTime,
                endTime: draft.endTime,
              },
            },
          },
        );
        const payload = res.rescheduleEvent;
        if (!payload?.success) {
          throw new Error(payload?.message || "Couldn't reschedule event.");
        }
      } else {
        const reqData = await fetchQuery<RequestUuidQueryType>(
          environment,
          RequestUuidQuery,
          { uuid: row.uuid },
          { fetchPolicy: "network-only" },
        ).toPromise();
        const req = reqData?.request;
        if (!req) {
          throw new Error("Request details could not be loaded for update.");
        }
        const ianaTz = ianaForVenueTz(req.timezone);
        const dateUtc = venueLocalToUtcIso(draft.date, "00:00", ianaTz);
        const startUtc = venueLocalToUtcIso(draft.date, draft.startTime, ianaTz);
        const endUtc = venueLocalToUtcIso(draft.date, draft.endTime, ianaTz);
        const res = await runCommitMutation<UpdateRequestMutationType>(
          environment,
          {
            mutation: UpdateRequestMutation,
            variables: {
              input: {
                id: req.id,
                name: req.name,
                date: dateUtc,
                startTime: startUtc,
                endTime: endUtc,
                address: req.address ?? "",
                notes: req.notes ?? "",
                coordinates: req.coordinates ? [...req.coordinates] : [0, 0],
                timezoneId: req.timezone?.id ?? "",
                requestTypeId: req.requestType?.id ?? "",
                distributorId: req.distributor?.id ?? null,
                retailerId: req.retailer?.id ?? null,
                billingEntityId: req.billingEntity?.id ?? null,
                locationId: req.retailer?.location?.id ?? null,
                stateId: req.retailer?.location?.state?.id ?? null,
                rmmAsignedId: req.rmmAsigned?.id ?? null,
                requestorEmail: req.requestorEmail ?? null,
                storeNumber: req.storeNumber ?? null,
                storeManagerName: req.storeManagerName ?? null,
                storeManagerPhone: req.storeManagerPhone ?? null,
                details: [],
                products: (req.products ?? []).map((p) => ({
                  productId: p.id,
                })),
              },
            },
          },
        );
        const payload = res.updateRequest;
        if (!payload?.success) {
          throw new Error(payload?.message || "Couldn't update request.");
        }
      }

      appliedPatch.date = draft.date;
      appliedPatch.dateLabel = formatDateLabel(draft.date);
      appliedPatch.startTime = draft.startTime;
      appliedPatch.endTime = draft.endTime;
      appliedPatch.timeLabel = formatQuickEditTimeRange(
        draft.startTime,
        draft.endTime,
      );
      appliedPatch.eventDate = draft.date;
    }

    commitLocalUpdate(environment, (store) => {
      patchRequestAndEventInStore(store, {
        requestId: row.id,
        eventId: effectiveEventId,
        ...(scheduleChanged
          ? { date: draft.date, startTime: draft.startTime, endTime: draft.endTime }
          : {}),
        ...(appliedPatch.statusSlug
          ? { statusSlug: appliedPatch.statusSlug }
          : {}),
        declineReason:
          appliedPatch.statusSlug === "declined" ? draft.declineReason : null,
      });
    });

    onPatched(row.uuid, appliedPatch);

    if (
      appliedPatch.statusSlug === "approved" ||
      appliedPatch.statusSlug === "declined"
    ) {
      notifyRequestApprovalChanged({
        ids: [row.id],
        uuids: [row.uuid],
        decision: appliedPatch.statusSlug,
        source: "tracker-quick-edit",
      });
      void refreshSidebarCounts(environment, tenantId);
    }

    useAlertStore.getState().showAlert(`Updated ${row.venue}.`, "success");
    return { ok: true };
  } catch (err) {
    if (appliedPatch.statusSlug) {
      commitLocalUpdate(environment, (store) => {
        patchRequestAndEventInStore(store, {
          requestId: row.id,
          eventId: effectiveEventId,
          statusSlug: appliedPatch.statusSlug,
          declineReason:
            appliedPatch.statusSlug === "declined" ? draft.declineReason : null,
        });
      });
      onPatched(row.uuid, appliedPatch);
    }
    const message =
      err instanceof Error ? err.message : "Could not save quick edit.";
    useAlertStore.getState().showAlert(message, "error");
    return { ok: false, error: message };
  }
}
