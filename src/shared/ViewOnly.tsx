import type { ReactNode } from "react";
import { Eye } from "lucide-react";
import { useViewOnly, useViewOnlyPending } from "@/hooks/useViewOnly";

/** Buttons and forms that change something. Not rendered for view-only logins. */
export function CanEdit({ children }: { children: ReactNode }) {
  return useViewOnly() ? null : <>{children}</>;
}

/** The same for a panel that loads its own data: it waits until the login is
 *  known, because the server turns a view-only login's request down. */
export function CanEditPanel({ children }: { children: ReactNode }) {
  const pending = useViewOnlyPending();
  return pending ? null : <CanEdit>{children}</CanEdit>;
}

/** One plain line for a page whose buttons are gone. Nothing for anyone else. */
export function ViewOnlyNote({ className = "" }: { className?: string }) {
  if (!useViewOnly()) return null;
  return (
    <p
      data-testid="view-only-note"
      className={`flex items-center gap-1.5 text-sm text-spark-secondary ${className}`}
    >
      <Eye size={14} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
      Your login is view only.
    </p>
  );
}
