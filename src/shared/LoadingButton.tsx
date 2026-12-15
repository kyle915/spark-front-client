import React from "react";
import { Loader2 } from "lucide-react";
import { useFormContext } from "react-hook-form";

interface LoadingButtonProps {
  name?: string;
  startIcon?: React.ReactNode;
  onClick?: () => void;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  className?: string;
  text?: string;
  type?: "button" | "submit";
}

const LoadingButton: React.FC<LoadingButtonProps> = ({
  name,
  startIcon = null,
  onClick,
  loading = false,
  disabled = false,
  fullWidth = false,
  className = "",
  text = "",
  type = "button",
}) => {
  const methods = useFormContext();
  const isSubmitting = methods?.formState?.isSubmitting;
  const isBusy = Boolean(loading || isSubmitting);
  const isDisabled = isBusy || disabled;

  return (
    <button
      type={type}
      name={name}
      onClick={onClick}
      disabled={isDisabled}
      aria-busy={isBusy || undefined}
      className={`spark-btn-primary inline-flex items-center justify-center gap-2 min-h-10 px-4 text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
        fullWidth ? "w-full" : ""
      } ${className}`.trim()}
    >
      {isBusy ? (
        <>
          <Loader2
            size={15}
            strokeWidth={1.75}
            className="animate-spin shrink-0"
            aria-hidden="true"
          />
          {text ? <span>{text}</span> : null}
        </>
      ) : (
        <>
          {startIcon ? (
            <span className="inline-flex items-center shrink-0">
              {startIcon}
            </span>
          ) : null}
          {text}
        </>
      )}
    </button>
  );
};

export default LoadingButton;
