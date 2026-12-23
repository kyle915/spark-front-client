import environment from "@/api/relay/environment";
import { refreshLiveQueries } from "@/api/relay/liveQueries";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { refreshRetailerRenames } from "@/store/retailerRenamesStore";
import { useTerritoryStore } from "@/store/territoryStore";
import { renamedChains } from "./retailerNames";
import { undoRetailerNames } from "./storeNamesApi";

/** The server's other copies can keep the old names for about five seconds. */
export const CATCH_UP_MS = 6_000;
/** Long enough to read the message and to reach Undo with the keyboard. */
export const NAMES_UNDO_MS = 12_000;

let catchUp: ReturnType<typeof setTimeout> | null = null;

/**
 * Show the new names everywhere on screen: ask for it all now, and once more
 * when every copy of the server has them. Resolves after the first round.
 */
export async function refreshReportNames(): Promise<void> {
  if (catchUp) clearTimeout(catchUp);
  catchUp = setTimeout(() => {
    catchUp = null;
    if (!useAuthStore.getState().token) return;
    void refreshRetailerRenames();
    void refreshLiveQueries(environment).then((all) => {
      if (all) return;
      useAlertStore
        .getState()
        .showAlert(
          "The names are saved, but part of this page could not refresh. Reload it to see them.",
          "warning",
        );
    });
  }, CATCH_UP_MS);
  void refreshRetailerRenames();
  await refreshLiveQueries(environment);
}

/**
 * Someone filtering by the retailer that moved keeps seeing its stores: the
 * filter gets the new name. Returns how to put it back.
 */
function moveChainFilter(from: string, to: string): () => void {
  const { territory, activeContextKey, setTerritory } = useTerritoryStore.getState();
  const chains = renamedChains(territory.chains, from, to);
  if (!chains) return () => {};
  setTerritory({ ...territory, chains });
  const moved = useTerritoryStore.getState().territory;
  return () => {
    const now = useTerritoryStore.getState();
    // Only when nobody changed the filter, or the brand, since.
    if (now.territory !== moved || now.activeContextKey !== activeContextKey) return;
    setTerritory(territory);
  };
}

/** Everything that follows a save of the Edit retailer panel. */
export function finishRetailerSave({
  tenantId,
  from,
  whole,
  saved,
  onChanged,
}: {
  tenantId: string;
  from: string;
  /** The whole retailer moved, so its old name is gone from reports. */
  whole: boolean;
  saved: { message: string; retailer: string; undoId: string };
  /** For a page that loads its own lists. Called after the save and after Undo. */
  onChanged?: () => void;
}): void {
  const { showAlert, showUndoable } = useAlertStore.getState();
  const putFilterBack = whole ? moveChainFilter(from, saved.retailer) : () => {};

  const undo = async () => {
    try {
      const undone = await undoRetailerNames(tenantId, saved.undoId);
      showAlert(undone.message, undone.ok ? "success" : "warning");
      if (undone.ok) putFilterBack();
    } catch (e) {
      showAlert(
        `That could not be undone: ${(e as Error).message} You can separate the names on the Store names page.`,
        "error",
      );
    }
    onChanged?.();
    void refreshReportNames();
  };

  if (saved.undoId) {
    // Already saved; the message only offers the way back.
    showUndoable(saved.message, () => {}, {
      durationMs: NAMES_UNDO_MS,
      onUndo: () => void undo(),
    });
  } else {
    showAlert(saved.message, "success");
  }
  onChanged?.();
  void refreshReportNames();
}
