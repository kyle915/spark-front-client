/** One yes or no that a part of the page can follow without drawing the whole page again. */
export interface Flag {
  get: () => boolean;
  set: (next: boolean) => void;
  subscribe: (onChange: () => void) => () => void;
}

export function createFlag(): Flag {
  let on = false;
  const followers = new Set<() => void>();
  return {
    get: () => on,
    set: (next) => {
      if (next === on) return;
      on = next;
      followers.forEach((tell) => tell());
    },
    subscribe: (onChange) => {
      followers.add(onChange);
      return () => followers.delete(onChange);
    },
  };
}
