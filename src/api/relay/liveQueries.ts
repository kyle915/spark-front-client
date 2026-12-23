import { commitLocalUpdate, fetchQuery } from "relay-runtime";
import type { IEnvironment, OperationDescriptor } from "relay-runtime";
import { clearGraphQLQueryCache } from "./queryResponseCache";

/**
 * Refresh everything on screen without reloading the page.
 *
 * A change such as counting one retailer under another can show in any list,
 * chart or total. Relay keeps ("retains") the answer of every query on
 * screen, so those are the ones to ask again. New answers are written into
 * the store and each component redraws in place: nothing goes back to a
 * skeleton, and scroll position, open tabs and the open panel stay.
 */

type LiveQuery = { operation: OperationDescriptor; holders: number };

const liveByEnvironment = new WeakMap<IEnvironment, Map<string, LiveQuery>>();

/** Note which queries are on screen. Called once per environment. */
export function trackLiveQueries(environment: IEnvironment): void {
  if (liveByEnvironment.has(environment)) return;
  const live = new Map<string, LiveQuery>();
  liveByEnvironment.set(environment, live);
  const retain = environment.retain.bind(environment);
  environment.retain = (operation) => {
    const kept = retain(operation);
    const key = operation.request.identifier;
    const entry = live.get(key) ?? { operation, holders: 0 };
    entry.holders += 1;
    live.set(key, entry);
    let released = false;
    return {
      dispose: () => {
        kept.dispose();
        if (released) return;
        released = true;
        entry.holders -= 1;
        if (entry.holders === 0 && live.get(key) === entry) live.delete(key);
      },
    };
  };
}

/**
 * Ask again for every query on screen, and mark all saved answers old so a
 * page opened next asks too. False when a part that had an answer could not
 * be read again; it keeps showing the old one. A part that never loaded is
 * not counted: it already says so itself.
 */
export async function refreshLiveQueries(environment: IEnvironment): Promise<boolean> {
  const live = [...(liveByEnvironment.get(environment)?.values() ?? [])].map(({ operation }) => ({
    request: operation.request,
    hadAnswer: environment.check(operation).status !== "missing",
  }));
  clearGraphQLQueryCache();
  commitLocalUpdate(environment, (store) => store.invalidateStore());
  const answers = await Promise.allSettled(
    live.map(({ request }) =>
      fetchQuery(environment, request.node, request.variables, {
        fetchPolicy: "network-only",
      }).toPromise(),
    ),
  );
  return answers.every((answer, i) => answer.status === "fulfilled" || !live[i].hadAnswer);
}
