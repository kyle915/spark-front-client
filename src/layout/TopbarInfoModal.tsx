import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import SparkOverlay from "@/shared/SparkOverlay";
import { TOPBAR_SHORTCUTS } from "./topbarShortcuts";
import type { WhatsNewEntry } from "./whatsNewClient";

export interface TopbarInfoModalProps {
  panel: "whatsNew" | "shortcuts";
  isClient: boolean;
  onClose: () => void;
}

const WhatsNewContent: React.FC<{ isClient: boolean }> = ({ isClient }) => {
  const [entries, setEntries] = useState<WhatsNewEntry[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loader = isClient
      ? import("./whatsNewClient").then((mod) => mod.CLIENT_WHATS_NEW)
      : import("./whatsNew").then((mod) => mod.whatsNewFor(false));
    void loader
      .then((list) => {
        if (!cancelled) setEntries(list);
      })
      .catch(() => {
        if (!cancelled) setEntries([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isClient]);

  if (entries === null) {
    return (
      <div className="mt-4 space-y-3" aria-busy="true" aria-label="Loading release notes">
        <div className="skeleton-block h-4 w-32" />
        <div className="skeleton-block h-16 w-full" />
        <div className="skeleton-block h-16 w-full" />
      </div>
    );
  }

  return (
    <>
      {entries.map((entry) => (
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
  );
};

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
            <WhatsNewContent isClient={isClient} />
          </>
        ) : (
          <>
            <h2 className="text-xl font-semibold">Keyboard shortcuts</h2>
            {TOPBAR_SHORTCUTS.map((group) => (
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
