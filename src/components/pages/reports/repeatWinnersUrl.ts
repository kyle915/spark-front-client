export interface OneVisitWinnerInput {
  storeKey: string;
  storeName: string;
}

export function buildRebookOneVisitWinnersUrl(
  winners: ReadonlyArray<OneVisitWinnerInput>,
): string {
  const canonicalKeys = winners
    .map((w) => w.storeKey.trim())
    .filter((k) => /^[se]\d{1,18}$/.test(k));
  const names = winners
    .map((w) => w.storeName.replace(/\|/g, " ").trim())
    .filter(Boolean);

  const params = new URLSearchParams();
  params.set("wave", "1");
  if (canonicalKeys.length > 0) {
    params.set("waveStores", canonicalKeys.join(","));
  }
  if (names.length > 0) {
    params.set("waveNames", names.join("|"));
  }
  return `/account-map?${params.toString()}`;
}
