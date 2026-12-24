import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { sectionIdForHash } from "@/components/pages/dashboard-event/programAnchors";
import { onOpenFold, PhoneFoldContext, useFoldsOnPhone } from "./foldOnPhone";

/** A row passed in a quick scroll never starts a load. */
const SETTLE_MS = 250;

/** Rows already in view when the page opens wait for the first scroll, so the first screen loads first. */
const onceScrolled = (run: () => void): (() => void) => {
  if (window.scrollY > 0) {
    run();
    return () => {};
  }
  window.addEventListener("scroll", run, { once: true, passive: true });
  return () => window.removeEventListener("scroll", run);
};

export interface PhoneFoldProps {
  title: string;
  /** What the section holds, in a few words, for when it has no figure to show. */
  note: string;
  id?: string;
  className?: string;
  /** For a section the page loads at once anyway. The others load when their row stays on screen. */
  eager?: boolean;
  /** Loads the section now, for paper and for a jump down the page. */
  force?: boolean;
  "data-present-hide"?: "true";
  children: ReactNode;
}

/**
 * One section of the results page. On a phone it folds to its title and one
 * figure of its own, or a line on what is in it. On anything wider, and on paper, it is just the section.
 */
export const PhoneFold: React.FC<PhoneFoldProps> = ({
  title,
  note,
  id,
  className = "",
  eager = false,
  force = false,
  children,
  ...rest
}) => {
  const folds = useFoldsOnPhone();
  const root = useRef<HTMLDivElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(
    () => Boolean(id) && typeof window !== "undefined" && sectionIdForHash(window.location.hash) === id,
  );
  const [reached, setReached] = useState(eager);
  const [number, setNumber] = useState<string | null>(null);
  const loadNow = reached || open || force;
  // What a wide screen drew stays when the phone is turned back.
  const [drawn, setDrawn] = useState(!folds);
  if (!folds && !drawn) setDrawn(true);

  useEffect(() => {
    if (loadNow) setReached(true);
  }, [loadNow]);

  useEffect(() => (root.current ? onOpenFold(root.current, () => setOpen(true)) : undefined), []);

  // Hidden this way, the browser's own "find on page" still looks inside and opens the section.
  const folded = folds && !open;
  useLayoutEffect(() => {
    const element = body.current;
    if (!folded || !element) return;
    const found = () => setOpen(true);
    element.setAttribute("hidden", "until-found");
    element.addEventListener("beforematch", found);
    return () => {
      element.removeAttribute("hidden");
      element.removeEventListener("beforematch", found);
    };
  }, [folded]);

  useEffect(() => {
    const row = root.current?.firstElementChild;
    if (!folds || loadNow || !row) return;
    if (typeof IntersectionObserver === "undefined") {
      setReached(true);
      return;
    }
    let timer = 0;
    let forget = () => {};
    const observer = new IntersectionObserver((entries) => {
      window.clearTimeout(timer);
      forget();
      if (entries[entries.length - 1]?.isIntersecting) {
        timer = window.setTimeout(() => {
          forget = onceScrolled(() => setReached(true));
        }, SETTLE_MS);
      }
    });
    observer.observe(row);
    return () => {
      window.clearTimeout(timer);
      forget();
      observer.disconnect();
    };
  }, [folds, loadNow]);

  const state = useMemo(() => (folds ? { loadNow, setNumber } : null), [folds, loadNow]);

  return (
    <div
      ref={root}
      id={id}
      data-phone-fold={folds ? (open ? "open" : "folded") : ""}
      className={`phone-fold ${folds ? "is-row" : ""} ${className}`.trim()}
      {...rest}
    >
      {folds ? (
        <h2 className="phone-fold-bar">
          <button type="button" aria-expanded={open} onClick={() => setOpen((was) => !was)}>
            <span className="min-w-0">
              <span className="phone-fold-title">{title}</span>
              <span className="phone-fold-number tab-num">{number ?? note}</span>
            </span>
            <ChevronDown size={18} strokeWidth={1.9} aria-hidden="true" />
          </button>
        </h2>
      ) : null}
      <PhoneFoldContext.Provider value={state}>
        <div ref={body} className="phone-fold-body">
          {loadNow || drawn ? (
            children
          ) : (
            <div data-deferred-report-band="pending" aria-hidden="true" />
          )}
        </div>
      </PhoneFoldContext.Provider>
    </div>
  );
};

export default PhoneFold;
