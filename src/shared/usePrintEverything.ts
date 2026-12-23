import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { useAlertStore } from "@/store/alertStore";

const BUSY = ".spark-skeleton-bar, [aria-busy='true']";
const LOADING = `${BUSY}, [data-deferred-report-band='pending'], [data-still-loading]`;
/** A phone keeps its sections folded, and loads each as its row is reached. */
const WIDE = "(min-width: 640px)";

/** A photo further down loads when it is reached, so it does not count as still loading. */
const isLazyPhoto = (el: Element) =>
  el.nextElementSibling instanceof HTMLImageElement && el.nextElementSibling.loading === "lazy";

const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));

const isLoading = (root: HTMLElement | null) =>
  !root || [...root.querySelectorAll(LOADING)].some((el) => !el.closest(".print\\:hidden"));

/** A section can end one load and start the next, so one quiet look is not enough. */
const LOOK_EVERY_MS = 200;
const QUIET_LOOKS = 5;
const GIVE_UP_AFTER_MS = 45_000;

/** Waits until nothing in the page is loading. False when it gave up. */
export async function waitUntilLoaded(
  root: () => HTMLElement | null,
  giveUpAfterMs = GIVE_UP_AFTER_MS,
): Promise<boolean> {
  const giveUpAt = Date.now() + giveUpAfterMs;
  for (let quiet = 0; quiet < QUIET_LOOKS; ) {
    if (Date.now() >= giveUpAt) return false;
    await wait(LOOK_EVERY_MS);
    quiet = isLoading(root()) ? 0 : quiet + 1;
  }
  return true;
}

export const PRINT_WAITING =
  "Loading every section. The print window opens when they are ready.";
export const PRINT_STILL_LOADING =
  "Some sections are still loading. Close the print window: it opens again when they are all here.";
export const PRINT_GAVE_UP =
  "Some sections did not load in time. Reload the page and print it again.";

const isPrintKey = (e: KeyboardEvent) =>
  (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "p";

let pagesThatPrint = 0;
let askedEarly = false;

/**
 * For the placeholder of a whole page. Cmd+P pressed while it shows is kept
 * until the page is there, instead of printing the placeholder. The browser's
 * own Print cannot be held back, so the print window opens again then.
 */
export function useKeepEarlyPrint(): string | null {
  const [printNote, setPrintNote] = useState<string | null>(null);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (pagesThatPrint > 0 || !isPrintKey(e)) return;
      e.preventDefault();
      askedEarly = true;
    };
    // Inside a page that prints itself, that page says so.
    const onBeforePrint = () => {
      if (pagesThatPrint === 0) flushSync(() => setPrintNote(PRINT_STILL_LOADING));
    };
    const onAfterPrint = () => {
      if (pagesThatPrint === 0) askedEarly = true;
      setPrintNote(null);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
      // A page that prints itself takes the request over when it arrives. Any other page just prints.
      window.setTimeout(() => {
        if (!askedEarly || pagesThatPrint > 0) return;
        void waitUntilLoaded(() => document.body).then(() => {
          if (!askedEarly || pagesThatPrint > 0) return;
          askedEarly = false;
          window.print();
        });
      }, 0);
    };
  }, []);
  return printNote;
}

/**
 * Paper cannot scroll, so a page that loads as it is read loads all of it to
 * print. `printing` is true from Cmd+P, or the browser's own Print, until the
 * print window closes: mount every section while it is.
 *
 * The browser's own Print cannot wait for a section to load. So on a wide
 * screen `loadAll` turns true once the page has gone quiet, and the sections
 * further down load then. It is also true while printing. Printed before that,
 * the paper says so in `printNote`, and the print window opens again when
 * every section is there.
 */
export function usePrintEverything(
  rootRef: RefObject<HTMLElement | null>,
  enabled = true,
): {
  printing: boolean;
  loadAll: boolean;
  printNote: string | null;
  print: () => Promise<void>;
} {
  const [printing, setPrinting] = useState(false);
  const [printNote, setPrintNote] = useState<string | null>(null);
  const waiting = useRef(false);
  const gaveUp = useRef(false);
  const [quiet, setQuiet] = useState(false);

  useEffect(() => {
    if (!enabled || quiet || !window.matchMedia?.(WIDE).matches) return;
    let still = 0;
    let looks = 0;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      looks += 1;
      const busy = [...(rootRef.current?.querySelectorAll(BUSY) ?? [])].some(
        (el) => !isLazyPhoto(el),
      );
      still = rootRef.current && !busy ? still + 1 : 0;
      if (still >= 3 || looks >= 20) setQuiet(true);
    }, 500);
    return () => window.clearInterval(timer);
  }, [enabled, quiet, rootRef]);

  const loadAll = printing || quiet;

  // Paper needs the photos too, and the sections that hold them arrive one at a time.
  useEffect(() => {
    const root = rootRef.current;
    if (!enabled || !loadAll || !root) return;
    const loadPhotos = () =>
      root.querySelectorAll<HTMLImageElement>("img[loading='lazy']").forEach((img) => {
        img.loading = "eager";
      });
    loadPhotos();
    const arrivals = new MutationObserver(loadPhotos);
    arrivals.observe(root, { childList: true, subtree: true });
    return () => arrivals.disconnect();
  }, [enabled, loadAll, rootRef]);

  /** Loads the sections further down first, so the PDF is not a page of placeholders. */
  const print = useCallback(async () => {
    if (waiting.current) return;
    waiting.current = true;
    setPrinting(true);
    await wait(LOOK_EVERY_MS);
    if (isLoading(rootRef.current)) {
      useAlertStore.getState().showAlert(PRINT_WAITING, "info", 6000);
    }
    gaveUp.current = !(await waitUntilLoaded(() => rootRef.current));
    waiting.current = false;
    window.print();
  }, [rootRef]);

  useEffect(() => {
    if (!enabled) return;
    // Printed from part way down, a page that scrolls inside its frame comes out blank.
    let scroller: Element | null = null;
    let readerWasAt = 0;
    let tooEarly = false;
    const onBeforePrint = () => {
      flushSync(() => setPrinting(true));
      const missing = isLoading(rootRef.current);
      tooEarly = missing && !gaveUp.current;
      if (missing) flushSync(() => setPrintNote(tooEarly ? PRINT_STILL_LOADING : PRINT_GAVE_UP));
      scroller = document.querySelector(".spark-main-scroll");
      readerWasAt = scroller?.scrollTop ?? 0;
      scroller?.scrollTo({ top: 0, behavior: "instant" });
    };
    const onAfterPrint = () => {
      scroller?.scrollTo({ top: readerWasAt, behavior: "instant" });
      setPrintNote(null);
      gaveUp.current = false;
      if (tooEarly) void print();
      else setPrinting(waiting.current);
    };
    window.addEventListener("beforeprint", onBeforePrint);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      window.removeEventListener("beforeprint", onBeforePrint);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, [enabled, print, rootRef]);

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isPrintKey(e)) return;
      e.preventDefault();
      if (!e.repeat) void print();
    };
    pagesThatPrint += 1;
    window.addEventListener("keydown", onKeyDown);
    if (askedEarly) {
      askedEarly = false;
      void print();
    }
    return () => {
      pagesThatPrint -= 1;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [enabled, print]);

  return { printing, loadAll, printNote, print };
}
