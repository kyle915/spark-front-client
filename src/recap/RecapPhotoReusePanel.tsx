import { useState } from "react";
import { fetchQuery } from "react-relay";
import environment from "@/api/relay/environment";
import { RecapPhotoReuseQuery } from "@/api/queries/RecapPhotoReuseQuery";
import type { RecapPhotoReuseQuery as RecapPhotoReuseQueryType } from "@/api/queries/__generated__/RecapPhotoReuseQuery.graphql";

/**
 * Admin review aid: same stored photo hash or path on another recap.
 * The check runs when the reviewer asks, not on page load. It does not
 * approve or reject.
 */

type ReuseStatus = "clear" | "reused";

type ReuseItem = {
  fileId: string;
  fileUrl: string;
  status: string;
  label: string;
};

function statusWord(status: ReuseStatus): string {
  switch (status) {
    case "clear":
      return "Clear";
    case "reused":
      return "Reused";
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function asStatus(value: string): ReuseStatus | null {
  if (value === "clear" || value === "reused") return value;
  return null;
}

export function RecapPhotoReusePanel({
  recapId,
  isCustom,
}: {
  recapId: string;
  isCustom: boolean;
}) {
  const [items, setItems] = useState<ReuseItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = () => {
    if (busy) return;
    setBusy(true);
    setError("");
    fetchQuery<RecapPhotoReuseQueryType>(environment, RecapPhotoReuseQuery, {
      recapId,
      isCustom,
    })
      .toPromise()
      .then((data) => {
        setItems(data?.recapPhotoReuse?.items ? [...data.recapPhotoReuse.items] : []);
      })
      .catch(() => {
        setError("Couldn't check photos. Try again.");
      })
      .finally(() => setBusy(false));
  };

  return (
    <div
      className="spark-card p-5"
      style={{
        borderRadius: "var(--spark-radius-control)",
        background: "var(--spark-surface)",
        border: "1px solid var(--spark-border)",
      }}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p
          className="text-sm font-semibold m-0"
          style={{ color: "var(--spark-text)" }}
        >
          Photo reuse
        </p>
        <button
          type="button"
          className="text-xs font-semibold px-2.5 py-1 rounded-lg cursor-pointer transition hover:opacity-85 disabled:opacity-50"
          style={{
            color: "var(--spark-text)",
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
          }}
          onClick={run}
          disabled={busy}
        >
          {busy ? "Checking…" : "Check photos"}
        </button>
      </div>
      <p className="text-[13px] mt-1.5 mb-0" style={{ color: "var(--spark-muted)" }}>
        Same stored photo on another recap or date. This does not approve or reject.
      </p>
      {error ? (
        <p className="text-[13px] mt-3 mb-0" style={{ color: "var(--spark-danger-ink, var(--spark-orange))" }}>
          {error}
        </p>
      ) : null}
      {items && items.length === 0 ? (
        <p className="text-[13px] mt-3 mb-0" style={{ color: "var(--spark-muted)" }}>
          No photos to check.
        </p>
      ) : null}
      {items && items.length > 0 ? (
        <ul className="mt-3 flex flex-col gap-2 list-none p-0 mb-0">
          {items.map((item) => {
            const status = asStatus(item.status);
            const word = status ? statusWord(status) : item.status;
            const reused = status === "reused";
            return (
              <li
                key={item.fileId}
                className="text-xs font-medium px-2.5 py-1 rounded-lg inline-flex w-fit"
                style={{
                  color: reused
                    ? "var(--spark-flag-ink, var(--spark-orange))"
                    : "var(--spark-ok-ink)",
                  background: reused
                    ? "var(--spark-danger-bg)"
                    : "var(--spark-ok-bg)",
                  border: `1px solid ${
                    reused
                      ? "var(--spark-danger-border)"
                      : "var(--spark-ok-border)"
                  }`,
                }}
              >
                {word}
                {item.label ? ` — ${item.label}` : ""}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
