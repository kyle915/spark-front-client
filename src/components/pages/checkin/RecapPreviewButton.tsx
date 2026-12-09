import type { CSSProperties } from "react";
import { secondaryBtn } from "./checkinStyles";

export const PREVIEW_BUTTON_LABEL = "Preview the recap";
export const PREVIEW_BUTTON_HINT =
  "See the questions and photos before you start. You won't be checked in.";

/** Secondary button that opens the read-only recap preview sheet. */
export function RecapPreviewButton({
  onClick,
  style,
}: {
  onClick: () => void;
  style?: CSSProperties;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        ...secondaryBtn,
        width: "100%",
        minHeight: 48,
        background: "#fff",
        ...style,
      }}
    >
      {PREVIEW_BUTTON_LABEL}
    </button>
  );
}
