import { useEffect } from "react";
import { fetchQuery } from "react-relay";
import { create } from "zustand";
import environment from "@/api/relay/environment";
import { RetailerRenamesQuery } from "@/api/queries/RetailerRenamesQuery";
import type { RetailerRenamesQuery as RetailerRenamesQueryType } from "@api/queries/__generated__/RetailerRenamesQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import { toRetailerRenames, type RetailerRenames } from "@/shared/chainNames";

/** A page opened later asks again: staff may have combined names since. */
const FRESH_MS = 60_000;

interface RetailerRenamesState {
  tenantId: string | null;
  renames: RetailerRenames | undefined;
  /** The answer as text, so the same answer again redraws nothing. */
  answer: string;
  askedAt: number;
  load: (tenantId: string, options?: { force?: boolean }) => Promise<void>;
  resetForTests: () => void;
}

const EMPTY = { tenantId: null, renames: undefined, answer: "[]", askedAt: 0 };

/** The names staff combined for the brand on screen. */
export const useRetailerRenamesStore = create<RetailerRenamesState>((set, get) => ({
  ...EMPTY,

  load: async (tenantId, { force = false } = {}) => {
    const held = get();
    if (held.tenantId !== tenantId) set({ ...EMPTY, tenantId });
    else if (!force && Date.now() - held.askedAt < FRESH_MS) return;
    const askedAt = Date.now();
    set({ askedAt });
    try {
      const res = await fetchQuery<RetailerRenamesQueryType>(
        environment,
        RetailerRenamesQuery,
        { tenantId },
        { networkCacheConfig: { force: true } },
      ).toPromise();
      const rows = res?.retailerRenames ?? [];
      const answer = JSON.stringify(rows);
      // Another brand is on screen now, or a later question was answered.
      if (get().tenantId !== tenantId || get().askedAt !== askedAt) return;
      if (answer !== get().answer) set({ answer, renames: toRetailerRenames(rows) });
    } catch {
      // The filter then works by the names as typed, as it did before.
    }
  },

  resetForTests: () => set(EMPTY),
}));

/** The combined names of the brand on screen, asked for only when `needed`. */
export function useRetailerRenames(needed: boolean): RetailerRenames | undefined {
  const tenantId = useAuthStore((s) => s.tenantId);
  const token = useAuthStore((s) => s.token);
  const load = useRetailerRenamesStore((s) => s.load);
  const renames = useRetailerRenamesStore((s) =>
    s.tenantId === String(tenantId) ? s.renames : undefined,
  );
  useEffect(() => {
    if (needed && token && tenantId) void load(String(tenantId));
  }, [needed, token, tenantId, load]);
  return needed ? renames : undefined;
}

/** Ask again after names were combined or put back, if a filter uses them. */
export async function refreshRetailerRenames(): Promise<void> {
  const { tenantId, load } = useRetailerRenamesStore.getState();
  if (tenantId) await load(tenantId, { force: true });
}
