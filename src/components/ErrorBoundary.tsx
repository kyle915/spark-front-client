import { Component, useEffect, type ErrorInfo, type ReactNode } from "react";
import { Navigate, useInRouterContext } from "react-router";
import { isGuardrailError } from "@/api/relay/guardrailErrors";
import { isAuthErrorMessage } from "@/api/relay/environment";
import { useAuthStore } from "@/store/authStore";

interface Props {
  children: ReactNode;
  // Optional replacement UI rendered on error instead of the default
  // full-page card. Used e.g. to keep the sidebar nav usable (without
  // badge counts) if the counts query fails, rather than blanking it.
  fallback?: ReactNode;
  // A change here clears an error, so new dates get a fresh try. Unlike a
  // changed `key`, it leaves content that did load in place.
  resetKey?: string;
  /** Told once for each error, while the props are still the ones that failed. */
  onCaught?: () => void;
}

interface State {
  error: Error | null;
}

/**
 * App-wide error boundary for the page content area.
 *
 * Without this, a single failed query (e.g. a permission error on a
 * sub-query like UsersQuery) throws during render and — with no boundary
 * above it — React unmounts the whole tree, so the screen goes black.
 *
 * This catches the throw, keeps the Spark chrome (sidebar + topbar) up,
 * and shows a readable panel with Try-again / Reload. Layout remounts it
 * per route via `key={pathname}`, so navigating to a working page clears
 * a stuck error automatically.
 */
function SafeLoginRedirect() {
  const inRouter = useInRouterContext();
  useEffect(() => {
    if (
      !inRouter &&
      typeof window !== "undefined" &&
      window.location.pathname !== "/login"
    ) {
      window.location.replace("/login");
    }
  }, [inRouter]);
  return inRouter ? <Navigate to="/login" replace /> : null;
}

class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  /** The `resetKey` the error on screen belongs to. */
  private failedFor?: string;

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.failedFor = this.props.resetKey;
    this.props.onCaught?.();
    if (isAuthErrorMessage(error.message)) {
      useAuthStore.getState().logout();
      return;
    }
    // The page no longer black-screens, so the console is the only signal
    // we'd otherwise keep. Log it for debugging.
    console.error("[ErrorBoundary] caught render error:", error, info);
  }

  /**
   * React also calls this, and not componentDidUpdate, when content that was
   * hidden behind a loading state comes back. A change made while it was
   * hidden would go unseen, and the old failure would stay.
   */
  componentDidMount() {
    if (this.state.error && this.failedFor !== undefined && this.failedFor !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  componentDidUpdate(prevProps: Props, prevState: State) {
    // Only an error from before the change: one the change itself caused stays.
    if (
      this.state.error &&
      prevState.error &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ error: null });
    }
  }

  private handleRetry = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    if (isAuthErrorMessage(error.message)) {
      return <SafeLoginRedirect />;
    }

    // Caller-supplied degraded UI (e.g. sidebar nav without counts).
    if (this.props.fallback !== undefined) return this.props.fallback;

    const message = error.message || "Unknown error";
    // A rate limit or "too large" refusal: the page is fine, it just has to
    // wait. Say so in the server's words, without the debug line.
    const isGuardrail = isGuardrailError(error);
    const isPermission = !isGuardrail && /permission/i.test(message);

    return (
      <div
        className="spark-card p-10 max-w-2xl mx-auto text-center"
        style={{ marginTop: "4vh" }}
      >
        <p
          className="mono text-xs"
          style={{ letterSpacing: "0.18em", color: "var(--spark-orange)" }}
        >
          SOMETHING WENT WRONG
        </p>
        <h1
          className="display text-3xl font-bold mt-3"
          style={{ letterSpacing: "-0.03em" }}
        >
          {isGuardrail
            ? "Spark needs a moment."
            : isPermission
              ? "You don't have access to this section."
              : "This section couldn't load."}
        </h1>
        <p className="mt-3 text-sm" style={{ color: "var(--spark-text-secondary)" }}>
          {isGuardrail
            ? message
            : isPermission
              ? "If you think this is a mistake, ping the Ignite team — the rest of the app still works."
              : "We couldn't load this section right now. The rest of the app is still up — try again or reload the page."}
        </p>
        {isGuardrail ? null : (
          <details
            className="mt-5 text-left mx-auto max-w-lg rounded-lg px-3.5 py-2.5"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <summary
              className="text-xs font-medium cursor-pointer select-none"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Technical details
            </summary>
            <p
              className="mono text-xs mt-2 break-words whitespace-pre-wrap"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              {(message.split("\n")[0] ?? message).trim().slice(0, 240)}
            </p>
          </details>
        )}
        <div className="flex items-center justify-center gap-2 mt-6">
          <button
            type="button"
            onClick={this.handleRetry}
            className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl text-sm"
            style={{
              background: "transparent",
              color: "var(--spark-text)",
              border: "1px solid var(--spark-border)",
            }}
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
