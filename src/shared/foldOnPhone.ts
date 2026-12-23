import { createContext, useContext, useLayoutEffect, useSyncExternalStore } from "react";

/** The width below which the results page folds its sections. */
const PHONE = "(max-width: 639.98px)";
const OPEN_EVENT = "spark:open-fold";

const media = () =>
  typeof window === "undefined" || typeof window.matchMedia !== "function"
    ? null
    : window.matchMedia(PHONE);

const watch = (onChange: () => void) => {
  const query = media();
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
};

const isPhone = () => media()?.matches ?? false;

/** Turned on by the results page. Anywhere else a fold is only its content. */
export const PhoneFoldPage = createContext(false);

/** True on a phone, inside the results page. */
export function useFoldsOnPhone(): boolean {
  const phone = useSyncExternalStore(watch, isPhone, () => false);
  return useContext(PhoneFoldPage) && phone;
}

export interface PhoneFoldState {
  /** The section's content should load now, even while it is folded away. */
  loadNow: boolean;
  setNumber: (text: string | null) => void;
}

/** Null outside a fold, and on anything wider than a phone. */
export const PhoneFoldContext = createContext<PhoneFoldState | null>(null);

/** True inside a phone fold, where a card needs no show and hide of its own. */
export const useInPhoneFold = (): boolean => useContext(PhoneFoldContext) !== null;

/**
 * The one figure a folded section shows under its title, with what it counts.
 * It is a figure the section already shows. While the section loads other
 * dates it says nothing, so an old figure never sits under new dates.
 */
export function useFoldNumber(text: string | null | undefined): void {
  const setNumber = useContext(PhoneFoldContext)?.setNumber;
  useLayoutEffect(() => {
    setNumber?.(text || null);
    return () => setNumber?.(null);
  }, [setNumber, text]);
}

/** Opens the folded section that holds this element. False while there is no such section on the page. */
export function openFoldAt(element: Element | null): boolean {
  const fold = element?.closest("[data-phone-fold]");
  fold?.dispatchEvent(new Event(OPEN_EVENT));
  return Boolean(fold);
}

export function onOpenFold(fold: HTMLElement, open: () => void): () => void {
  fold.addEventListener(OPEN_EVENT, open);
  return () => fold.removeEventListener(OPEN_EVENT, open);
}
