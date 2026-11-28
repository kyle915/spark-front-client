/**
 * Contextual progressive loading copy for Spark Suspense & analytics surfaces.
 *
 * Keeps fast loads (<280ms) quiet while giving slower rollups, maps, and queues
 * reassuring, domain-specific status lines that advance smoothly over time.
 */

export type LoadingPhraseTriplet = readonly [string, string, string];

const PROGRAM_NUMBERS_PHRASES: LoadingPhraseTriplet = [
  "One second — crunching the numbers…",
  "Tallying store activations and conversion…",
  "Lining up period-over-period trends…",
];

const CHART_PHRASES: LoadingPhraseTriplet = [
  "One second — crunching the numbers…",
  "Plotting weekly store and sampling trends…",
  "Aggregating verified field totals…",
];

const MAP_PHRASES: LoadingPhraseTriplet = [
  "One second — plotting store locations…",
  "Mapping active markets and retail coverage…",
  "Syncing store pin activity…",
];

const APPROVALS_RECAPS_PHRASES: LoadingPhraseTriplet = [
  "One second — pulling field recaps…",
  "Checking store photos, metrics, and sign-offs…",
  "Organizing your review queue…",
];

const SCHEDULE_PHRASES: LoadingPhraseTriplet = [
  "One second — lining up your schedule…",
  "Syncing shift dates and staffing coverage…",
  "Grouping upcoming retail activations…",
];

const PHOTOS_PHRASES: LoadingPhraseTriplet = [
  "One second — gathering field photos…",
  "Curating approved in-store shots…",
  "Preparing gallery thumbnails…",
];

const VOICE_SHELF_PHRASES: LoadingPhraseTriplet = [
  "One second — reading field notes…",
  "Grouping shopper feedback and shelf checks…",
  "Calculating on-shelf availability…",
];

export function resolveLoadingPhrases(
  label?: string | null,
  pathname?: string | null,
): LoadingPhraseTriplet {
  const haystack = `${label ?? ""} ${pathname ?? ""}`.toLowerCase();

  if (
    haystack.includes("map") ||
    haystack.includes("location") ||
    haystack.includes("market") ||
    haystack.includes("where we activated") ||
    haystack.includes("wave")
  ) {
    return MAP_PHRASES;
  }

  if (
    haystack.includes("approval") ||
    haystack.includes("recap")
  ) {
    return APPROVALS_RECAPS_PHRASES;
  }

  if (
    haystack.includes("photo") ||
    haystack.includes("gallery")
  ) {
    return PHOTOS_PHRASES;
  }

  if (
    haystack.includes("voice") ||
    haystack.includes("shelf") ||
    haystack.includes("theme") ||
    haystack.includes("mention") ||
    haystack.includes("note") ||
    haystack.includes("comment")
  ) {
    return VOICE_SHELF_PHRASES;
  }

  if (
    haystack.includes("month ahead") ||
    haystack.includes("schedule") ||
    haystack.includes("tracker") ||
    haystack.includes("requests/list") ||
    haystack.includes("calendar") ||
    haystack.includes("upcoming") ||
    haystack.includes("attendance")
  ) {
    return SCHEDULE_PHRASES;
  }

  if (
    haystack.includes("chart") ||
    haystack.includes("consumer") ||
    haystack.includes("sample") ||
    haystack.includes("store")
  ) {
    return CHART_PHRASES;
  }

  return PROGRAM_NUMBERS_PHRASES;
}
