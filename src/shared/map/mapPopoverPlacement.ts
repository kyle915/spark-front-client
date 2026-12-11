import type { LatLng } from "./mapFit";

export interface MapPopoverPlacement {
  left: number;
  top: number;
  placement: "above" | "below";
  arrowOffsetX: number;
  visible: boolean;
}

/**
 * Compute clamped container pixel coordinates for a `.spark-card`
 * map popover so it tracks its pin without clipping against map edges.
 */
export function computeMapPopoverPlacement({
  pinX,
  pinY,
  containerWidth,
  containerHeight,
  cardWidth = 316,
  cardHeight = 256,
  pinOffset = 22,
  margin = 12,
}: {
  pinX: number;
  pinY: number;
  containerWidth: number;
  containerHeight: number;
  cardWidth?: number;
  cardHeight?: number;
  pinOffset?: number;
  margin?: number;
}): MapPopoverPlacement {
  const visible =
    Number.isFinite(pinX) &&
    Number.isFinite(pinY) &&
    pinX >= -48 &&
    pinX <= containerWidth + 48 &&
    pinY >= -48 &&
    pinY <= containerHeight + 48;

  const maxLeft = Math.max(margin, containerWidth - cardWidth - margin);
  const left = Math.min(maxLeft, Math.max(margin, pinX - cardWidth / 2));

  const roomAbove = pinY - pinOffset - margin;
  const placement: "above" | "below" =
    roomAbove >= cardHeight || pinY > containerHeight * 0.58 ? "above" : "below";

  const rawTop =
    placement === "above"
      ? pinY - cardHeight - pinOffset
      : pinY + pinOffset;
  const maxTop = Math.max(margin, containerHeight - cardHeight - margin);
  const top = Math.min(maxTop, Math.max(margin, rawTop));

  const arrowOffsetX = Math.min(
    Math.max(20, pinX - left),
    Math.max(20, cardWidth - 20),
  );

  return {
    left: Math.round(left),
    top: Math.round(top),
    placement,
    arrowOffsetX: Math.round(arrowOffsetX),
    visible,
  };
}

export function mapDirectionsHref(pos: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${pos.lat},${pos.lng}`)}`;
}
