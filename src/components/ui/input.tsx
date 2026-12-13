import * as React from "react"

import { cn } from "../../lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "bg-spark-surface text-spark-text file:text-spark-text placeholder:text-spark-meta border-spark-border selection:bg-[rgba(239,90,42,0.55)] selection:text-[#f2f3ee] flex h-9 w-full min-w-0 rounded-md border px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        "focus-visible:border-[rgba(var(--spark-accent-rgb),0.7)] focus-visible:ring-[rgba(var(--spark-accent-rgb),0.28)] focus-visible:ring-[3px]",
        "aria-invalid:ring-[rgba(239,90,42,0.25)] aria-invalid:border-spark-orange",
        className
      )}
      {...props}
    />
  )
}

export { Input }
