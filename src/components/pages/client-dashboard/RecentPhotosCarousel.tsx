import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ChevronLeft, ChevronRight, MoreHorizontal, Pin } from "lucide-react";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import { UprightPhoto } from "@/shared/UprightPhoto";
import { RECENT_PHOTO_CARDS } from "./clientProofHelpers";
import { NO_PHOTOS_LINE } from "@/shared/emptyLine";

const TITLE = "Recent photos";

export interface RecentPhoto {
  key: string;
  url: string;
  store: string;
  /** "Austin, TX" and "Dec 21, 2026" */
  place: string[];
  pinned?: boolean;
}

/** The ⋯ menu on a card. Portaled: the row scrolls and clips. */
const CardMenu = ({
  name,
  children,
}: {
  name: string;
  children: (close: () => void) => ReactNode;
}) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const open = anchor !== null;
  const close = () => {
    setAnchor(null);
    triggerRef.current?.focus({ preventScroll: true });
  };

  useDismissableLayer(open, close, menuRef, {
    priority: LAYER_PRIORITY.MENU,
    ignoreRefs: [triggerRef],
  });

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const drop = () => setAnchor(null);
    window.addEventListener("scroll", drop, { capture: true, passive: true });
    window.addEventListener("resize", drop);
    return () => {
      window.removeEventListener("scroll", drop, { capture: true });
      window.removeEventListener("resize", drop);
    };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      close();
      return;
    }
    moveFocus(e, '[role="menuitem"]', "ArrowUp", "ArrowDown");
  };

  // Near the foot of the window the menu opens upward.
  const up = anchor !== null && anchor.bottom + 260 > window.innerHeight;
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Photo actions for ${name}`}
        onClick={() =>
          setAnchor(open ? null : (triggerRef.current?.getBoundingClientRect() ?? null))
        }
        className="spark-photo-menu-btn h-11 w-11 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100 print:hidden"
      >
        <span>
          <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
        </span>
      </button>
      {anchor
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label={`Actions for ${name}`}
              onKeyDown={onKeyDown}
              className="spark-row-overflow-menu fixed z-[90] w-48"
              style={{
                left: Math.max(12, anchor.right - 192),
                ...(up
                  ? { bottom: window.innerHeight - anchor.top + 4 }
                  : { top: anchor.bottom + 4 }),
              }}
            >
              {children(close)}
            </div>,
            document.body,
          )
        : null}
    </>
  );
};

/** Moves the keyboard among the parts of `e.currentTarget` that match. */
function moveFocus(
  e: KeyboardEvent<HTMLElement>,
  selector: string,
  back: "ArrowUp" | "ArrowLeft",
  on: "ArrowDown" | "ArrowRight",
) {
  const stops = [...e.currentTarget.querySelectorAll<HTMLElement>(selector)];
  const at = stops.indexOf(e.target as HTMLElement);
  if (at === -1) return;
  const next = { [back]: at - 1, [on]: at + 1, Home: 0, End: stops.length - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault();
  stops[next]?.focus();
}

const Frame: React.FC<{ buttons?: ReactNode; note?: ReactNode; children: ReactNode }> = ({
  buttons,
  note,
  children,
}) => (
  <section aria-label={TITLE} className="spark-photo-row">
    {/* As tall as its buttons, so nothing moves when they come and go. */}
    <div className="flex min-h-11 items-center gap-3">
      <h3 className="spark-section-subtitle">{TITLE}</h3>
      {note}
      {buttons}
    </div>
    {children}
  </section>
);

/** Holds the row's place while it loads: the same cards, without their pictures. */
export const RecentPhotosSkeleton: React.FC = () => (
  <Frame>
    <ul aria-busy="true" aria-label="Loading recent photos" data-still-loading="" className="is-loading">
      {Array.from({ length: RECENT_PHOTO_CARDS }, (_, i) => (
        <li key={i} aria-hidden="true">
          <span className="spark-photo-frame skeleton-block" />
          <span className="spark-photo-caption">
            <span className="spark-photo-store">&nbsp;</span>
            <span className="spark-photo-place">&nbsp;</span>
          </span>
        </li>
      ))}
    </ul>
  </Frame>
);

/**
 * One upright photo per demo, newest first, in a row that scrolls sideways. It
 * never moves by itself. The last card leads to the page's Photos section.
 */
export const RecentPhotosCarousel: React.FC<{
  photos: ReadonlyArray<RecentPhoto>;
  /** Every photo in these dates, as the Photos section counts them. */
  total: number;
  note?: ReactNode;
  onOpen: (index: number) => void;
  /** A press is likely, so the viewer can start loading. */
  onNear?: () => void;
  onSeeAll?: () => void;
  /** A photo did not load; `photos` comes back without it. */
  onFailed: (url: string) => void;
  noneLoaded?: boolean;
  menu: (index: number, close: () => void) => ReactNode;
}> = ({ photos, total, note, onOpen, onNear, onSeeAll, onFailed, noneLoaded, menu }) => {
  const rowRef = useRef<HTMLUListElement | null>(null);
  const [more, setMore] = useState({ before: false, after: false });
  const cards = photos.length + (total > photos.length ? 1 : 0);

  const look = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    const before = row.scrollLeft > 4;
    const after = row.scrollWidth - row.clientWidth - row.scrollLeft > 4;
    setMore((was) => (was.before === before && was.after === after ? was : { before, after }));
  }, []);

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;
    look();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(look);
    observer.observe(row);
    return () => observer.disconnect();
  }, [look, cards]);

  /** Moves on by the cards that are fully in view. */
  const turn = (direction: -1 | 1) => {
    const row = rowRef.current;
    const [first, second] = row?.children ?? [];
    if (!row || !first || !second) return;
    const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
    row.scrollBy({ left: direction * step * Math.max(1, Math.floor(row.clientWidth / step)) });
  };

  if (cards === 0 || noneLoaded) {
    return (
      <section aria-label={TITLE} data-recent-photos="none">
        <p className="spark-section-line m-0">
          {noneLoaded
            ? "The demo photos from these dates did not load."
            : NO_PHOTOS_LINE}
        </p>
      </section>
    );
  }

  const arrow =
    "inline-flex h-11 w-11 items-center justify-center border-0 bg-transparent text-spark-text cursor-pointer rounded-[var(--spark-radius-control)] hover:bg-spark-surface-2 aria-disabled:opacity-35 aria-disabled:cursor-default aria-disabled:hover:bg-transparent";
  return (
    <Frame
      note={note}
      buttons={
        more.before || more.after ? (
          <div role="group" aria-label="Scroll recent photos" className="ml-auto -mr-3 flex print:hidden">
            {/* Not `disabled`: at the end of the row the keyboard would lose its place. */}
            <button
              type="button"
              aria-label="Previous photos"
              aria-disabled={!more.before}
              onClick={() => turn(-1)}
              className={arrow}
            >
              <ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Next photos"
              aria-disabled={!more.after}
              onClick={() => turn(1)}
              className={arrow}
            >
              <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        ) : null
      }
    >
      <ul
        ref={rowRef}
        data-cards={cards}
        onScroll={look}
        onKeyDown={(e) => moveFocus(e, "[data-photo-card]", "ArrowLeft", "ArrowRight")}
      >
        {photos.map((photo, index) => (
          <li key={photo.key} className="group">
            <UprightPhoto
              url={photo.url}
              store={photo.store}
              place={photo.place}
              badge={
                photo.pinned ? (
                  <Pin size={12} strokeWidth={1.75} role="img" aria-label="Pinned" />
                ) : null
              }
              onOpen={() => onOpen(index)}
              onNear={onNear}
              onFailed={onFailed}
            />
            <CardMenu name={photo.store}>{(close) => menu(index, close)}</CardMenu>
          </li>
        ))}
        {cards > photos.length ? (
          <li>
            <a
              href="#report-photos"
              onClick={onSeeAll}
              data-photo-card=""
              className="spark-photo-card spark-photo-all"
            >
              <span className="spark-photo-frame">
                See all {total.toLocaleString("en-US")} photos
                <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </span>
            </a>
          </li>
        ) : null}
      </ul>
    </Frame>
  );
};

export default RecentPhotosCarousel;
