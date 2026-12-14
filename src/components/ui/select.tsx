import type {
  ChangeEvent,
  ComponentPropsWithoutRef,
  ReactNode,
} from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "../../lib/utils";

type Option = { value: string; label: string };

type SelectProps = Omit<
  ComponentPropsWithoutRef<"select">,
  "onChange" | "value"
> & {
  value?: string;
  placeholder?: string;
  options: Option[];
  onChange?: (value: string) => void;
  className?: string;
};

export function Select({
  value,
  placeholder = "Select an option",
  options,
  onChange,
  className,
  ...rest
}: SelectProps) {
  const handleChange = (event: ChangeEvent<HTMLSelectElement>) => {
    onChange?.(event.target.value);
  };

  return (
    <select
      data-slot="select"
      value={value}
      onChange={handleChange}
      className={cn(
        "w-full h-10 px-3 py-2 text-sm bg-spark-surface border border-spark-border text-spark-text rounded-lg transition-colors hover:bg-spark-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(var(--spark-accent-rgb),0.45)] disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...rest}
    >
      {placeholder ? (
        <option value="" className="bg-spark-surface text-spark-meta">
          {placeholder}
        </option>
      ) : null}
      {options.map((opt) => (
        <option
          key={opt.value}
          value={opt.value}
          className="bg-spark-surface text-spark-text"
        >
          {opt.label}
        </option>
      ))}
    </select>
  );
}

export type SelectTriggerProps = SelectProps;
export const SelectTrigger = Select;

export function SelectValue({
  children,
  placeholder,
  className,
}: {
  children?: ReactNode;
  placeholder?: string;
  className?: string;
}) {
  const content = children ?? placeholder;
  if (!content) return null;
  return (
    <span
      data-slot="select-value"
      className={cn(
        children ? "text-spark-text" : "text-spark-meta",
        className,
      )}
    >
      {content}
    </span>
  );
}

export function SelectContent({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="select-content"
      className={cn(
        "bg-spark-surface text-spark-text border border-spark-border rounded-lg p-1 shadow-lg",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function SelectItem({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<"option">) {
  return (
    <option
      data-slot="select-item"
      className={cn("bg-spark-surface text-spark-text", className)}
      {...props}
    >
      {children}
    </option>
  );
}

export function SelectGroup({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<"optgroup">) {
  return (
    <optgroup
      data-slot="select-group"
      className={cn("bg-spark-surface-2 text-spark-meta", className)}
      {...props}
    >
      {children}
    </optgroup>
  );
}

export function SelectLabel({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<"span">) {
  return (
    <span
      data-slot="select-label"
      className={cn("px-2 py-1.5 text-xs font-medium text-spark-meta", className)}
      {...props}
    >
      {children}
    </span>
  );
}

export function SelectScrollDownButton({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="select-scroll-down-button"
      aria-hidden="true"
      className={cn(
        "flex items-center justify-center py-1 text-spark-meta",
        className,
      )}
      {...props}
    >
      {children ?? (
        <ChevronDown className="size-4" strokeWidth={1.75} aria-hidden="true" />
      )}
    </div>
  );
}

export function SelectScrollUpButton({
  children,
  className,
  ...props
}: ComponentPropsWithoutRef<"div">) {
  return (
    <div
      data-slot="select-scroll-up-button"
      aria-hidden="true"
      className={cn(
        "flex items-center justify-center py-1 text-spark-meta",
        className,
      )}
      {...props}
    >
      {children ?? (
        <ChevronUp className="size-4" strokeWidth={1.75} aria-hidden="true" />
      )}
    </div>
  );
}

export function SelectSeparator({
  className,
  ...props
}: ComponentPropsWithoutRef<"hr">) {
  return (
    <hr
      data-slot="select-separator"
      className={cn("my-1 border-spark-hairline", className)}
      {...props}
    />
  );
}
