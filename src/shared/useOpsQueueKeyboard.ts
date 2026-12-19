import { useEffect, useRef } from "react";

export interface UseOpsQueueKeyboardOptions {
  /** Number of visible rows in the active queue list. */
  itemCount: number;
  /** Current focused row index (`-1` means no row is focused). */
  focusedIndex: number;
  /** Update the focused row index. */
  onFocusIndex: (next: number) => void;
  /** Enable/disable global key listener (e.g., disable when modal is open). */
  enabled?: boolean;
  /** Triggered when Enter is pressed on a focused row. */
  onEnter?: (index: number, e: KeyboardEvent) => void;
  /** Triggered when Space is pressed on a focused row. */
  onSpace?: (index: number, e: KeyboardEvent) => void;
  /** Triggered when `x` is pressed on a focused row (toggle selection). */
  onToggleSelect?: (index: number, e: KeyboardEvent) => void;
  /** Triggered when `/` is pressed to focus search input. */
  onFocusSearch?: () => void;
  /** Triggered when `?` is pressed to toggle shortcuts help overlay. */
  onToggleHelp?: () => void;
  /** Triggered when `Escape` is pressed with no editable field focused. */
  onEscape?: () => void;
  /**
   * Queue-specific verb handler (e.g. `a`/`d`/`z` for approvals, `c`/`r` for walk-ups).
   * Return `true` when the key was handled and `preventDefault()` should be invoked.
   */
  onAction?: (key: string, index: number, e: KeyboardEvent) => boolean | void;
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = (el.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(el.isContentEditable);
}

/**
 * Shared keyboard triage grammar for Spark ops queues (`j`/`k`/arrows, `Enter`,
 * `Space`, `x`, `/`, `?`, `Escape`, plus queue-specific verbs via `onAction`).
 */
export function useOpsQueueKeyboard(options: UseOpsQueueKeyboardOptions): void {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const enabled = options.enabled ?? true;
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const opts = optionsRef.current;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableKeyboardTarget(e.target)) return;

      const rawKey = e.key;
      const lower = rawKey.toLowerCase();

      if (rawKey === "?" && opts.onToggleHelp) {
        e.preventDefault();
        opts.onToggleHelp();
        return;
      }

      if (rawKey === "/" && opts.onFocusSearch) {
        e.preventDefault();
        opts.onFocusSearch();
        return;
      }

      if (rawKey === "Escape" && opts.onEscape) {
        opts.onEscape();
        return;
      }

      if (opts.onAction) {
        const handled = opts.onAction(lower, opts.focusedIndex, e);
        if (handled) {
          e.preventDefault();
          return;
        }
      }

      if (opts.itemCount <= 0) return;

      if (lower === "j" || rawKey === "ArrowDown") {
        e.preventDefault();
        const next =
          opts.focusedIndex < 0
            ? 0
            : Math.min(opts.itemCount - 1, opts.focusedIndex + 1);
        opts.onFocusIndex(next);
        return;
      }

      if (lower === "k" || rawKey === "ArrowUp") {
        e.preventDefault();
        const next =
          opts.focusedIndex <= 0 ? 0 : opts.focusedIndex - 1;
        opts.onFocusIndex(next);
        return;
      }

      if (opts.focusedIndex < 0 || opts.focusedIndex >= opts.itemCount) return;

      if (rawKey === "Enter" && opts.onEnter) {
        opts.onEnter(opts.focusedIndex, e);
        return;
      }

      if (rawKey === " " && opts.onSpace) {
        e.preventDefault();
        opts.onSpace(opts.focusedIndex, e);
        return;
      }

      if (lower === "x" && opts.onToggleSelect) {
        e.preventDefault();
        opts.onToggleSelect(opts.focusedIndex, e);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [options.enabled]);
}

export default useOpsQueueKeyboard;
