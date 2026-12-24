/**
 * Knows when the page has finished its own reads.
 *
 * Warming the pages a person may open next costs the server as much as the
 * page they are waiting for, so it starts only once nothing is in flight.
 * Kept free of imports, so it adds nothing to the first load.
 */

/** A section can end one read and start the next, so a short gap is not the end. */
const QUIET_FOR_MS = 1_200;
/** A page that has only just opened has not asked for anything yet. */
const NOT_BEFORE_MS = 1_500;
const LOOK_AGAIN_MS = 250;

let inFlight = 0;
let lastFinishedAt = 0;

/** Counts a request until it is answered or fails. The answer passes through untouched. */
export function trackRequest<T>(request: Promise<T>): Promise<T> {
  inFlight += 1;
  const done = () => {
    inFlight -= 1;
    lastFinishedAt = Date.now();
  };
  request.then(done, done);
  return request;
}

/** Runs once, when no request has been in flight for a moment. Returns how to call it off. */
export function whenNetworkQuiet(run: () => void): () => void {
  const notBefore = Date.now() + NOT_BEFORE_MS;
  let timer: ReturnType<typeof setTimeout>;
  const look = () => {
    const wait =
      inFlight > 0
        ? LOOK_AGAIN_MS
        : Math.max(notBefore, lastFinishedAt + QUIET_FOR_MS) - Date.now();
    if (wait > 0) timer = setTimeout(look, wait);
    else run();
  };
  look();
  return () => clearTimeout(timer);
}
