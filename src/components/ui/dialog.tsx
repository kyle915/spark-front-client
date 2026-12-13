"use client";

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
          className="modal modal-open"
          onClick={() => onOpenChange(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="modal-box relative bg-spark-surface text-spark-text border border-spark-border rounded-xl shadow-lg"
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
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-spark-hairline bg-spark-surface-2 text-spark-secondary hover:text-spark-text transition-colors absolute right-4 top-4 cursor-pointer"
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
  return <div className={cn("mb-4", className)} {...props} />;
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
  return <h3 className={cn("text-lg font-bold", className)} {...props} />;
}

export function DialogDescription({
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-spark-secondary text-sm", className)} {...props} />;
}

export function DialogTrigger({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <span className="cursor-pointer" onClick={onClick}>
      {children}
    </span>
  );
}
