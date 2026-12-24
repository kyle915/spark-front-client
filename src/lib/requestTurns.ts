/**
 * How many reads one page has open at once.
 *
 * Every open read holds database connections on the server, and the server has
 * few to share between everyone. The dashboard asks for all its sections
 * together, so the ones past the limit wait here for a place, in the order
 * they were asked. Kept free of imports, so it adds nothing to the first load.
 */
export const MOST_AT_ONCE = 14;
/** A read that is never answered gives its place up, so it cannot stop the page. */
const LONGEST_HOLD_MS = 20_000;

let open = 0;
/** Goes up each time the person does something. Older reads then hold no place. */
let turn = 0;
const waiting: Array<() => void> = [];

/** Resolves when there is a place, with the function that gives the place back. */
export function takeTurn(): Promise<() => void> {
  return new Promise((resolve) => {
    const start = () => {
      open += 1;
      const mine = turn;
      let held = true;
      const leave = () => {
        if (!held) return;
        held = false;
        clearTimeout(timer);
        if (mine !== turn) return;
        open -= 1;
        waiting.shift()?.();
      };
      const timer = setTimeout(leave, LONGEST_HOLD_MS);
      resolve(leave);
    };
    if (open < MOST_AT_ONCE) start();
    else waiting.push(start);
  });
}

/**
 * The person did something: another page, another brand, other dates, a search.
 * What they ask for next must not stand behind the reads of the page before,
 * so those stop counting and the ones still waiting are sent.
 */
export function personActed(): void {
  for (const start of waiting.splice(0)) start();
  turn += 1;
  open = 0;
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  for (const act of ["pointerdown", "keydown", "popstate"]) {
    window.addEventListener(act, personActed, { capture: true, passive: true });
  }
}
