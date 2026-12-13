import { create } from "zustand";

/**
 * Shared channel lens across Program Performance Stage and Ask Spark.
 *
 * Keeps URL `?channel=` synced via `window.history.replaceState` (omitting
 * `?channel` when `"all"`) so executive views and deep links preserve the
 * active activation channel without pushing noisy browser history entries.
 */
export type ChannelLens = "all" | "store" | "retail" | "onprem" | "field";

const CHANNEL_LENS_LABELS: Record<ChannelLens, string> = {
  all: "All channels",
  store: "In-Store & On-Premise",
  retail: "In-Store",
  onprem: "On-Premise",
  field: "Field Events",
};

export function normalizeChannelLens(
  raw: string | null | undefined,
): ChannelLens {
  const clean = (raw ?? "").trim().toLowerCase();
  if (
    clean === "store" ||
    clean === "retail" ||
    clean === "onprem" ||
    clean === "field"
  ) {
    return clean;
  }
  return "all";
}

export function channelLensLabel(lens: ChannelLens): string {
  return CHANNEL_LENS_LABELS[lens] ?? CHANNEL_LENS_LABELS.all;
}

function readChannelLensFromLocation(): ChannelLens {
  if (typeof window === "undefined") return "all";
  try {
    const search = window.location?.search;
    if (typeof search !== "string" || !search) return "all";
    const params = new URLSearchParams(search);
    return normalizeChannelLens(params.get("channel"));
  } catch {
    return "all";
  }
}

function syncChannelQueryParam(lens: ChannelLens): void {
  if (
    typeof window === "undefined" ||
    !window.location ||
    !window.history ||
    typeof window.history.replaceState !== "function"
  ) {
    return;
  }
  try {
    const currentSearch =
      typeof window.location.search === "string" ? window.location.search : "";
    const params = new URLSearchParams(currentSearch);
    if (lens === "all") {
      params.delete("channel");
    } else {
      params.set("channel", lens);
    }
    const nextSearch = params.toString();
    const pathname =
      typeof window.location.pathname === "string"
        ? window.location.pathname
        : "/";
    const hash =
      typeof window.location.hash === "string" ? window.location.hash : "";
    const nextUrl = `${pathname}${nextSearch ? `?${nextSearch}` : ""}${hash}`;
    const currentUrl = `${pathname}${currentSearch}${hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  } catch {
    /* ignore history errors in SSR/test or restricted origins */
  }
}

interface ChannelLensState {
  lens: ChannelLens;
  setLens: (next: ChannelLens) => void;
  resetLens: () => void;
}

export const useChannelLensStore = create<ChannelLensState>((set) => ({
  lens: readChannelLensFromLocation(),
  setLens: (next) => {
    const normalized = normalizeChannelLens(next);
    syncChannelQueryParam(normalized);
    set({ lens: normalized });
  },
  resetLens: () => {
    syncChannelQueryParam("all");
    set({ lens: "all" });
  },
}));
