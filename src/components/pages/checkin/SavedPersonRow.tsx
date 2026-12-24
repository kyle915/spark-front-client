import { h2 } from "./checkinStyles";
import { shortPersonName } from "./checkinHelpers";

/** Who this phone last checked in as, on one line. Change opens the fields. */
export function SavedPersonRow({
  firstName,
  lastName,
  phone,
  onChange,
}: {
  firstName: string;
  lastName: string;
  /** Last four digits show, so "this number" in the texting notice is clear. */
  phone: string;
  onChange: () => void;
}) {
  const lastFour = phone.replace(/\D/g, "").slice(-4);
  return (
    <div
      data-testid="checkin-saved-person"
      style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}
    >
      <h2
        style={{
          ...h2,
          margin: 0,
          minWidth: 0,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {shortPersonName(firstName, lastName)}
      </h2>
      {lastFour.length === 4 ? (
        <span style={{ flexShrink: 0, fontSize: 14, color: "#5b6469" }}>phone ending {lastFour}</span>
      ) : null}
      <span aria-hidden style={{ color: "#5b6469" }}>
        ·
      </span>
      <button
        type="button"
        onClick={onChange}
        aria-label="Change who is checking in"
        style={{
          flexShrink: 0,
          minHeight: 44,
          minWidth: 44,
          padding: "0 4px",
          background: "transparent",
          border: "none",
          fontSize: 14,
          fontWeight: 600,
          color: "#171a1c",
          textDecoration: "underline",
          textUnderlineOffset: 2,
          cursor: "pointer",
        }}
      >
        Change
      </button>
    </div>
  );
}

/** Forgets the saved person, for a phone that is passed around a crew. */
export function ClearSavedInfoButton({ onClear }: { onClear: () => void }) {
  return (
    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 2 }}>
      <button
        type="button"
        onClick={onClear}
        style={{
          minHeight: 44,
          background: "transparent",
          border: "none",
          padding: "6px 2px",
          fontSize: 12,
          fontWeight: 600,
          color: "#5b6469",
          textDecoration: "underline",
          cursor: "pointer",
        }}
      >
        Clear saved info
      </button>
    </div>
  );
}

export default SavedPersonRow;
