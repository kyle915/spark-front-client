export type RecapDetailTab = "overview" | "details" | "photos";

/** True when the full recap body should render (everything except Photos). */
export function isRecapBodyTab(tab: RecapDetailTab): boolean {
  return tab !== "photos";
}
