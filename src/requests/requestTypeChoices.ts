/** The activation types the request form offers, by the names the server uses. */
const OFFERED_REQUEST_TYPES = new Set([
  "retail sampling",
  "event activation",
  "on-premise sampling",
  "on-premise",
]);

export const isOfferedRequestType = (name: string | null | undefined): boolean =>
  OFFERED_REQUEST_TYPES.has((name ?? "").toLowerCase());

/**
 * The types the form lists, the only ones it may fill in for someone. A brand
 * with none of the offered ones picks from its own.
 */
export const listedRequestTypes = <T extends { name?: string | null }>(
  types: readonly T[],
): readonly T[] => {
  const offered = types.filter((t) => isOfferedRequestType(t.name));
  return offered.length > 0 ? offered : types;
};
