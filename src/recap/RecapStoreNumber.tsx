import { Component, Suspense, useState, type CSSProperties, type ReactNode } from "react";
import { graphql } from "react-relay";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import type {
  RecapStoreNumberQuery as QueryType,
  RecapStoreNumberQuery$data,
} from "./__generated__/RecapStoreNumberQuery.graphql";
import type { RecapStoreNumberDecideMutation } from "./__generated__/RecapStoreNumberDecideMutation.graphql";
import useSparkRole from "@/hooks/useSparkRole";
import { useAlertStore } from "@/store/alertStore";

const Query = graphql`
  query RecapStoreNumberQuery($recapId: ID!) {
    recapStoreNumber(recapId: $recapId) {
      chain
      number
      sourceLabel
      sourceUrl
      note
      otherBlankRecaps
      suggestion {
        number
        reason
        sourceUrl
      }
    }
  }
`;

const DecideMutation = graphql`
  mutation RecapStoreNumberDecideMutation($input: DecideRecapStoreNumberInput!) {
    decideRecapStoreNumber(input: $input) {
      success
      message
      storeNumber {
        chain
        number
        sourceLabel
        sourceUrl
        note
        otherBlankRecaps
        suggestion {
          number
          reason
          sourceUrl
        }
      }
    }
  }
`;

export type StoreNumber = NonNullable<RecapStoreNumberQuery$data["recapStoreNumber"]>;
type Action = "accept" | "dismiss" | "set";

const muted: CSSProperties = { color: "var(--recap-muted, #5b6469)" };
const quietButton = "px-3 py-2 rounded-lg text-sm";
const outline: CSSProperties = { border: "1px solid var(--recap-border, var(--spark-border))" };
const primary: CSSProperties = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
};

const PageLink = ({ url }: { url: string }) =>
  url.startsWith("https://") ? (
    <a href={url} target="_blank" rel="noopener noreferrer" className="underline">
      See the page
    </a>
  ) : null;

/** The row itself: the number and where it came from, a suggestion to accept
 *  or dismiss, and a box to type or correct it. */
export function RecapStoreNumberRow({
  data,
  busy,
  onDecide,
}: {
  data: StoreNumber;
  busy: boolean;
  onDecide: (action: Action, number?: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const { number, suggestion } = data;
  const others = data.otherBlankRecaps;
  const visits = `${others} other visit${others === 1 ? "" : "s"} to this store`;

  return (
    <section
      className="py-2 space-y-3"
      aria-label="Store number"
      style={{ borderBottom: outline.border }}
      data-no-print=""
    >
      <div className="flex justify-between items-start gap-4">
        <span className="text-sm" style={muted}>
          Store number
        </span>
        <div className="text-right">
          <span className="font-medium tab-num">{number ? `#${number}` : "Not known"}</span>
          {draft === null ? (
            <button
              type="button"
              className="ml-3 text-sm underline"
              style={muted}
              disabled={busy}
              onClick={() => setDraft(number)}
              aria-label={number ? "Change store number" : "Add store number"}
            >
              {number ? "Change" : "Add"}
            </button>
          ) : null}
          {data.sourceLabel ? (
            <p className="text-[13px]" style={muted}>
              {data.sourceLabel} <PageLink url={data.sourceUrl} />
            </p>
          ) : null}
        </div>
      </div>

      {data.note ? (
        <p className="text-[13px]" style={muted}>
          {data.note}
        </p>
      ) : null}

      {suggestion && draft === null ? (
        <div className="rounded-lg p-3 space-y-3" style={outline}>
          <div>
            <p className="text-sm font-medium">
              Suggested: <span className="tab-num">#{suggestion.number}</span>
            </p>
            <p className="text-[13px]" style={muted}>
              {suggestion.reason} <PageLink url={suggestion.sourceUrl} />
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecide("accept")}
              className={`${quietButton} font-semibold disabled:opacity-50`}
              style={primary}
            >
              Accept
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDecide("dismiss")}
              className={`${quietButton} disabled:opacity-50`}
              style={outline}
            >
              Dismiss
            </button>
          </div>
          {others > 0 ? (
            <p className="text-[13px]" style={muted}>
              Accepting also fills {visits}.
            </p>
          ) : null}
        </div>
      ) : null}

      {draft !== null ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            onDecide("set", draft);
            setDraft(null);
          }}
        >
          <div className="flex items-center gap-2 flex-wrap">
            <input
              className="w-28 px-3 py-2 rounded-lg text-sm tab-num"
              style={{ ...outline, background: "transparent", color: "inherit" }}
              aria-label="Store number"
              inputMode="numeric"
              maxLength={6}
              placeholder="e.g. 1234"
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
            />
            <button
              type="submit"
              disabled={busy || draft === number}
              className={`${quietButton} font-semibold disabled:opacity-50`}
              style={primary}
            >
              {number && !draft ? "Remove" : "Save"}
            </button>
            <button
              type="button"
              className={quietButton}
              style={muted}
              onClick={() => setDraft(null)}
            >
              Cancel
            </button>
          </div>
          {others > 0 && draft ? (
            <p className="text-[13px]" style={muted}>
              Saving also fills {visits}.
            </p>
          ) : null}
        </form>
      ) : null}
    </section>
  );
}

function Body({ recapId }: { recapId: string }) {
  const { showAlert } = useAlertStore();
  const { recapStoreNumber } = useLazyLoadQuery<QueryType>(
    Query,
    { recapId },
    { fetchPolicy: "store-and-network" },
  );
  const [commit, busy] = useMutation<RecapStoreNumberDecideMutation>(DecideMutation);
  if (!recapStoreNumber) return null;

  const decide = (action: Action, number = "") =>
    commit({
      variables: { input: { recapId, action, number } },
      updater: (store) => {
        const next = store
          .getRootField("decideRecapStoreNumber")
          ?.getLinkedRecord("storeNumber");
        if (next) store.getRoot().setLinkedRecord(next, "recapStoreNumber", { recapId });
      },
      onCompleted: ({ decideRecapStoreNumber: done }) =>
        showAlert(done.message, done.success ? "success" : "error"),
      onError: () => showAlert("Could not save the store number. Try again.", "error"),
    });

  return <RecapStoreNumberRow data={recapStoreNumber} busy={busy} onDecide={decide} />;
}

/** A staff aid must never take the recap page down with it. */
class Quiet extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * The store number on a recap, for Ignite staff. The server answers null for
 * everyone else, and this is never mounted in client view: a suggested number
 * is not a fact yet.
 */
export default function RecapStoreNumber({ recapId }: { recapId: string }) {
  const { isAdmin, canToggleRole, isClient } = useSparkRole();
  if (!isAdmin || !canToggleRole || isClient) return null;
  return (
    <Quiet>
      <Suspense fallback={null}>
        <Body recapId={recapId} />
      </Suspense>
    </Quiet>
  );
}
