import { graphql } from "react-relay";

export const CreateAmbassadorGroupMutation = graphql`
  mutation TalentPoolsAndNotesMutationsCreateGroupMutation(
    $input: CreateAmbassadorGroupInput!
  ) {
    createAmbassadorGroup(input: $input) {
      success
      message
      ambassadorGroup {
        id
        uuid
        name
      }
    }
  }
`;

export const DeleteAmbassadorGroupMutation = graphql`
  mutation TalentPoolsAndNotesMutationsDeleteGroupMutation(
    $input: DeleteAmbassadorGroupInput!
  ) {
    deleteAmbassadorGroup(input: $input) {
      success
      message
    }
  }
`;

export const AddAmbassadorsToGroupMutation = graphql`
  mutation TalentPoolsAndNotesMutationsAddMembersMutation(
    $input: AddAmbassadorsToGroupInput!
  ) {
    addAmbassadorsToGroup(input: $input) {
      success
      message
    }
  }
`;

export const RemoveAmbassadorsFromGroupMutation = graphql`
  mutation TalentPoolsAndNotesMutationsRemoveMembersMutation(
    $input: RemoveAmbassadorsFromGroupInput!
  ) {
    removeAmbassadorsFromGroup(input: $input) {
      success
      message
    }
  }
`;

export const AssignGroupToJobMutation = graphql`
  mutation TalentPoolsAndNotesMutationsAssignGroupToJobMutation(
    $input: AssignGroupToJobInput!
  ) {
    assignGroupToJob(input: $input) {
      success
      message
      ambassadorGroup {
        id
        name
      }
    }
  }
`;

export const CreateAmbassadorNoteMutation = graphql`
  mutation TalentPoolsAndNotesMutationsCreateNoteMutation(
    $input: CreateAmbassadorNoteInput!
  ) {
    createAmbassadorNote(input: $input) {
      success
      message
      ambassadorNote {
        id
        uuid
        note
        createdAt
      }
    }
  }
`;

export const DeleteAmbassadorNoteMutation = graphql`
  mutation TalentPoolsAndNotesMutationsDeleteNoteMutation(
    $input: DeleteAmbassadorNoteInput!
  ) {
    deleteAmbassadorNote(input: $input) {
      success
      message
    }
  }
`;

export const CreateAmbassadorReviewMutation = graphql`
  mutation TalentPoolsAndNotesMutationsCreateReviewMutation(
    $input: CreateAmbassadorReviewInput!
  ) {
    createAmbassadorReview(input: $input) {
      success
      message
      ambassadorReview {
        id
        uuid
        score
        review
        createdAt
      }
    }
  }
`;

export const DeleteAmbassadorReviewMutation = graphql`
  mutation TalentPoolsAndNotesMutationsDeleteReviewMutation(
    $input: DeleteAmbassadorReviewInput!
  ) {
    deleteAmbassadorReview(input: $input) {
      success
      message
    }
  }
`;

export const SetAmbassadorWeeklyAvailabilityMutation = graphql`
  mutation TalentPoolsAndNotesMutationsSetWeeklyAvailabilityMutation(
    $ambassadorId: ID!
    $slots: [WeeklyAvailabilitySlotInput!]!
  ) {
    setAmbassadorWeeklyAvailability(ambassadorId: $ambassadorId, slots: $slots) {
      success
      message
      slots {
        id
        uuid
        isRecurring
        weekday
        weekdayLabel
        date
        startTime
        endTime
        isBlackout
        note
      }
    }
  }
`;

export const UpsertAmbassadorDateOverrideMutation = graphql`
  mutation TalentPoolsAndNotesMutationsUpsertDateOverrideMutation(
    $ambassadorId: ID!
    $dateStr: String!
    $startTime: String
    $endTime: String
    $isBlackout: Boolean!
    $note: String
  ) {
    upsertAmbassadorDateOverride(
      ambassadorId: $ambassadorId
      dateStr: $dateStr
      startTime: $startTime
      endTime: $endTime
      isBlackout: $isBlackout
      note: $note
    ) {
      success
      message
      slots {
        id
        uuid
        isRecurring
        weekday
        weekdayLabel
        date
        startTime
        endTime
        isBlackout
        note
      }
    }
  }
`;

export const DeleteAmbassadorAvailabilitySlotMutation = graphql`
  mutation TalentPoolsAndNotesMutationsDeleteAvailabilitySlotMutation(
    $slotId: ID!
  ) {
    deleteAmbassadorAvailabilitySlot(slotId: $slotId) {
      success
      message
    }
  }
`;

export const ApplyBriefingTemplateMutation = graphql`
  mutation TalentPoolsAndNotesMutationsApplyBriefingTemplateMutation(
    $input: ApplyBriefingTemplateInput!
  ) {
    applyBriefingTemplate(input: $input) {
      success
      message
      jobUuid
      title
    }
  }
`;
