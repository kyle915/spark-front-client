import React from "react";
import { XIcon } from "lucide-react";
import { cn } from "../../lib/utils";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";

const DialogContext = React.createContext<{
  onOpenChange: (open: boolean) => void;
} | null>(null);

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
}

export function Dialog({ open, onOpenChange, children }: DialogProps) {
  useEscapeClose(open, () => onOpenChange(false), {
    priority: LAYER_PRIORITY.SHEET,
  });

  const ctxValue = React.useMemo(() => ({ onOpenChange }), [onOpenChange]);

  return (
    <DialogContext.Provider value={ctxValue}>
      {open && (
        <div
          className="spark-overlay-scrim spark-overlay-scrim-enter"
          onClick={() => onOpenChange(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            className="spark-scale relative w-full max-w-lg bg-spark-surface text-spark-text border border-spark-border rounded-xl p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {children}
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
}

export function DialogContent({
  className,
  children,
  showCloseButton = true,
  onClose,
}: {
  className?: string;
  children: React.ReactNode;
  showCloseButton?: boolean;
  onClose?: () => void;
}) {
  const ctx = React.useContext(DialogContext);

  return (
    <div className={cn("relative", className)}>
      {showCloseButton && (
        <button
          type="button"
          aria-label="Close dialog"
          onClick={() => (onClose ? onClose() : ctx?.onOpenChange(false))}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-spark-hairline bg-spark-surface-2 text-spark-meta hover:text-spark-text transition-colors absolute right-0 top-0 cursor-pointer"
        >
          <XIcon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
      {children}
    </div>
  );
}

export function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mb-4 pr-10", className)} {...props} />;
}

export function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("mt-4 flex justify-end gap-2", className)} {...props} />;
}

export function DialogTitle({
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("text-lg font-bold text-spark-text", className)}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={cn("text-spark-meta text-sm", className)} {...props} />
  );
}

export function DialogTrigger({
  children,
  onClick,
  className,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  const ctx = React.useContext(DialogContext);

  return (
    <button
      type="button"
      className={cn("cursor-pointer", className)}
      onClick={() => {
        if (onClick) onClick();
        else ctx?.onOpenChange(true);
      }}
    >
      {children}
    </button>
  );
}
