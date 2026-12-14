import * as React from "react";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
} from "lucide-react";
import { DayButton, DayPicker, getDefaultClassNames } from "react-day-picker";
import { cn } from "../../lib/utils";
import { Button } from "../../components/ui/button";
import { buttonVariants } from "./button-variants";

function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  captionLayout = "label",
  buttonVariant = "ghost",
  formatters,
  components,
  ...props
}: React.ComponentProps<typeof DayPicker> & {
  buttonVariant?: React.ComponentProps<typeof Button>["variant"];
}) {
  const defaultClassNames = getDefaultClassNames();

  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn(
        "group/calendar p-3 bg-spark-surface text-spark-text border border-spark-border rounded-xl [--cell-size:var(--spacing-8,2rem)]",
        className
      )}
      captionLayout={captionLayout}
      formatters={{
        formatMonthDropdown: (date) =>
          date.toLocaleString("default", { month: "short" }),
        ...formatters,
      }}
      classNames={{
        root: cn("w-fit", defaultClassNames.root),
        months: cn(
          "flex gap-4 flex-col md:flex-row relative",
          defaultClassNames.months
        ),
        month: cn("flex flex-col w-full gap-4", defaultClassNames.month),
        nav: cn(
          "flex items-center gap-1 w-full absolute top-0 inset-x-0 justify-between",
          defaultClassNames.nav
        ),
        button_previous: cn(
          buttonVariants({ variant: buttonVariant }),
          "size-[var(--cell-size)] p-0",
          defaultClassNames.button_previous
        ),
        button_next: cn(
          buttonVariants({ variant: buttonVariant }),
          "size-[var(--cell-size)] p-0",
          defaultClassNames.button_next
        ),
        month_caption: cn(
          "flex items-center justify-center h-[var(--cell-size)] w-full px-[var(--cell-size)] font-semibold text-spark-text",
          defaultClassNames.month_caption
        ),
        weekdays: cn("flex", defaultClassNames.weekdays),
        weekday: cn(
          "text-spark-meta rounded-md flex-1 font-medium text-xs",
          defaultClassNames.weekday
        ),
        week: cn("flex w-full mt-2", defaultClassNames.week),
        day: cn(
          "relative w-full h-full p-0 text-center aspect-square group/day",
          defaultClassNames.day
        ),

        // RANGE COLORS (Spark semantic tokens)
        range_start: cn(
          "rounded-l-md bg-[var(--spark-accent)] text-[var(--spark-on-accent)]",
          defaultClassNames.range_start
        ),
        range_middle: cn(
          "rounded-none bg-spark-surface-2 text-spark-text",
          defaultClassNames.range_middle
        ),
        range_end: cn(
          "rounded-r-md bg-[var(--spark-accent)] text-[var(--spark-on-accent)]",
          defaultClassNames.range_end
        ),

        today: cn(
          "font-semibold text-[var(--spark-ok-ink)] underline underline-offset-2",
          defaultClassNames.today
        ),
        outside: cn(
          "text-spark-meta/60 aria-selected:text-spark-meta/60",
          defaultClassNames.outside
        ),
        disabled: cn(
          "text-spark-meta/40 opacity-50",
          defaultClassNames.disabled
        ),
        hidden: cn("invisible", defaultClassNames.hidden),

        ...classNames,
      }}
      components={{
        Root: ({ className, rootRef, ...props }) => (
          <div
            data-slot="calendar"
            ref={rootRef}
            className={cn(className)}
            {...props}
          />
        ),
        Chevron: ({ className, orientation, ...props }) => {
          if (orientation === "left")
            return (
              <ChevronLeftIcon
                className={cn("size-4", className)}
                strokeWidth={1.75}
                aria-hidden="true"
                {...props}
              />
            );
          if (orientation === "right")
            return (
              <ChevronRightIcon
                className={cn("size-4", className)}
                strokeWidth={1.75}
                aria-hidden="true"
                {...props}
              />
            );
          return (
            <ChevronDownIcon
              className={cn("size-4", className)}
              strokeWidth={1.75}
              aria-hidden="true"
              {...props}
            />
          );
        },
        DayButton: CalendarDayButton,
        WeekNumber: ({ children, ...props }) => (
          <td {...props}>
            <div className="flex size-[var(--cell-size)] items-center justify-center text-center text-xs text-spark-meta tab-num">
              {children}
            </div>
          </td>
        ),
        ...components,
      }}
      {...props}
    />
  );
}

function CalendarDayButton({
  className,
  day,
  modifiers,
  ...props
}: React.ComponentProps<typeof DayButton>) {
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);

  return (
    <Button
      ref={ref}
      variant="ghost"
      size="icon"
      data-day={day.date.toLocaleDateString()}
      data-selected-single={
        modifiers.selected &&
        !modifiers.range_start &&
        !modifiers.range_end &&
        !modifiers.range_middle
      }
      data-range-start={modifiers.range_start}
      data-range-end={modifiers.range_end}
      data-range-middle={modifiers.range_middle}
      className={cn(
        // SELECTED SINGLE DAY
        "data-[selected-single=true]:bg-[var(--spark-accent)] data-[selected-single=true]:text-[var(--spark-on-accent)]",

        // RANGE MIDDLE
        "data-[range-middle=true]:bg-spark-surface-2 data-[range-middle=true]:text-spark-text",

        // RANGE START & END
        "data-[range-start=true]:bg-[var(--spark-accent)] data-[range-start=true]:text-[var(--spark-on-accent)]",
        "data-[range-end=true]:bg-[var(--spark-accent)] data-[range-end=true]:text-[var(--spark-on-accent)]",

        // FOCUS RING
        "group-data-[focused=true]/day:ring-2 group-data-[focused=true]/day:ring-[rgba(var(--spark-accent-rgb),0.45)]",

        // BASE
        "flex aspect-square w-full min-w-[var(--cell-size)] items-center justify-center rounded-md font-medium text-sm text-spark-text",

        className
      )}
      {...props}
    >
      {day.date.getDate()}
    </Button>
  );
}

export { Calendar, CalendarDayButton };
