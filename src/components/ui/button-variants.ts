import { cva, type VariantProps } from "class-variance-authority";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-[color,background-color,border-color,opacity,box-shadow] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-spark-text/25 aria-invalid:ring-spark-danger/25 aria-invalid:border-spark-danger",
  {
    variants: {
      variant: {
        calendar:
          "bg-transparent text-spark-text hover:bg-spark-surface-2 " +
          "data-[selected=true]:bg-spark-text data-[selected=true]:text-spark-bg " +
          "focus-visible:ring-2 focus-visible:ring-spark-text/25 transition-colors",
        default: "bg-spark-text text-spark-bg shadow-xs hover:opacity-90",
        destructive:
          "bg-spark-danger text-white shadow-xs hover:opacity-90 focus-visible:ring-2 focus-visible:ring-spark-danger/30",
        outline:
          "border border-spark-border bg-spark-surface text-spark-text shadow-xs hover:bg-spark-surface-2",
        secondary:
          "bg-spark-surface-2 text-spark-text border border-spark-border shadow-xs hover:opacity-90",
        ghost: "text-spark-text hover:bg-spark-surface-2",
        link: "text-spark-text underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 rounded-md gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 rounded-md px-6 has-[>svg]:px-4",
        icon: "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export type ButtonVariantProps = VariantProps<typeof buttonVariants>;
