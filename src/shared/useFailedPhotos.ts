import { useCallback, useState } from "react";

/** The photos that did not load, so the caller can leave them out. */
export function useFailedPhotos() {
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const noteFailed = useCallback(
    (url: string) => setFailed((prev) => (prev.has(url) ? prev : new Set(prev).add(url))),
    [],
  );
  const tryAgain = useCallback(() => setFailed(new Set()), []);
  return { failed, noteFailed, tryAgain };
}
