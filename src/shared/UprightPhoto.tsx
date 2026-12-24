import type { ReactNode } from "react";
import { SparkThumb } from "@/shared/SparkThumb";
import { thumbSources } from "@/utils/thumb";

/** One upright photo with its words under it. The whole card is one button. */
export const UprightPhoto: React.FC<{
  url: string;
  /** The store, or the caption when that is all there is. */
  store: string;
  /** "Austin, TX" and "Dec 21, 2026": on one line when both fit, else one under the other. */
  place?: ReadonlyArray<string>;
  /** What the photo shows, when Spark has a line on it. */
  about?: string;
  /** Stands before the store's name. */
  badge?: ReactNode;
  /** Said when the photo has no words of its own. */
  unnamed?: string;
  onOpen: () => void;
  /** A press is likely, so the viewer can start loading. */
  onNear?: () => void;
  /** The photo did not load. The caller drops the card and the next one moves up. */
  onFailed: (url: string) => void;
}> = ({ url, store, place = [], about, badge, unnamed = "", onOpen, onNear, onFailed }) => {
  const parts = place.filter(Boolean);
  const name = [store, parts.join(" \u00b7 "), about].filter(Boolean).join(", ") || unnamed;
  return (
    <button
      type="button"
      data-print-keep
      data-photo-card=""
      aria-label={`Enlarge photo: ${name}`}
      title={name}
      onClick={onOpen}
      onPointerEnter={onNear}
      onFocus={onNear}
      className="spark-photo-card"
    >
      <span className="spark-photo-frame">
        <SparkThumb
          sources={thumbSources(url, 800)}
          alt=""
          unavailableLabel=""
          onUnavailable={() => onFailed(url)}
        />
      </span>
      {store || parts.length > 0 || about ? (
        <span className="spark-photo-caption">
          {store ? (
            <span className="spark-photo-store">
              <span>
                {badge}
                {store}
              </span>
            </span>
          ) : null}
          {parts.length > 0 ? (
            <span className="spark-photo-place">
              <span>
                {parts.map((part) => (
                  <span key={part}>{part}</span>
                ))}
              </span>
            </span>
          ) : null}
          {about ? <span className="spark-photo-about">{about}</span> : null}
        </span>
      ) : null}
    </button>
  );
};

export default UprightPhoto;
