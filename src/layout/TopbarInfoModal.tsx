import React from "react";
import { createPortal } from "react-dom";
import SparkOverlay from "@/shared/SparkOverlay";
import { SHORTCUTS, whatsNewFor } from "./whatsNew";

export interface TopbarInfoModalProps {
  panel: "whatsNew" | "shortcuts";
  isClient: boolean;
  onClose: () => void;
}

export const TopbarInfoModal: React.FC<TopbarInfoModalProps> = ({
  panel,
  isClient,
  onClose,
}) => {
  if (typeof document === "undefined") return null;
  return createPortal(
    <SparkOverlay
      open={true}
      onClose={onClose}
      size="md"
      label={panel === "shortcuts" ? "Keyboard shortcuts" : "What's new"}
    >
      <div className="p-6 max-h-[75vh] overflow-y-auto">
        {panel === "whatsNew" ? (
          <>
            <h2 className="text-xl font-semibold">What's new in Spark</h2>
            {whatsNewFor(isClient).map((entry) => (
              <section key={entry.id} className="mt-4">
                <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                  {entry.date}
                </p>
                <p className="text-base font-semibold mt-0.5">{entry.title}</p>
                <ul className="mt-2 space-y-1.5 list-disc pl-5 text-sm">
                  {entry.items.map((item) => (
                    <li key={item} style={{ color: "var(--spark-text-secondary)" }}>
                      {item}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        ) : (
          <>
            <h2 className="text-xl font-semibold">Keyboard shortcuts</h2>
            {SHORTCUTS.map((group) => (
              <section key={group.scope} className="mt-4">
                <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
                  {group.scope}
                </p>
                <div className="mt-1.5 space-y-1.5">
                  {group.keys.map(([key, what]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-4 text-sm"
                    >
                      <span style={{ color: "var(--spark-text-secondary)" }}>
                        {what}
                      </span>
                      <kbd
                        className="text-xs px-2 py-1 rounded-md shrink-0"
                        style={{ border: "1px solid var(--spark-border)" }}
                      >
                        {key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
        <button
          type="button"
          onClick={onClose}
          className="mt-6 px-4 py-2 rounded-xl text-sm font-semibold"
          style={{
            background: "var(--spark-lime)",
            color: "var(--spark-on-accent)",
          }}
        >
          Close
        </button>
      </div>
    </SparkOverlay>,
    document.body,
  );
};

export default TopbarInfoModal;
