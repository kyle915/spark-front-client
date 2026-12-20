import { useEffect } from "react";

export default function RecapsKeyboardHelpModal({
  onClose,
}: {
  onClose: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center px-4"
      style={{
        background: "rgba(var(--spark-bg-rgb),0.62)",
        backdropFilter: "blur(8px)",
      }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        className="spark-card p-5 w-full max-w-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="spark-inset-label">Recaps keys</p>
        <div className="spark-inset-group">
          {[
            ["/", "Focus search"],
            ["n", "Review next"],
            ["j / k", "Move focus / next recap"],
            ["Space", "Quick-peek recap"],
            ["a", "Approve in quick peek"],
            ["s", "Copy share link in quick peek"],
            ["Enter", "Open full recap"],
            ["?", "This help"],
            ["Esc", "Close / clear focus"],
          ].map(([key, label]) => (
            <div key={key} className="spark-inset-row justify-between">
              <span className="text-sm">{label}</span>
              <span
                className="mono text-[11px]"
                style={{
                  letterSpacing: "0.08em",
                  color: "var(--spark-text-secondary)",
                }}
              >
                {key}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
