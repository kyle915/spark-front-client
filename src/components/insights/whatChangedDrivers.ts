export type ChangeDriverItem = {
  readonly dimension: string;
  readonly key: string;
  readonly label: string;
  readonly metric: string;
  readonly delta: number;
  readonly priorValue: number;
  readonly currentValue: number;
  readonly direction: string;
  readonly shareOfChangePct?: number | null;
};

export function driverDimensionTag(dimension: string): string {
  if (dimension === "state") return "State";
  if (dimension === "chain") return "Retailer";
  if (dimension === "sku") return "Product";
  return dimension;
}

/** "+400", "−88": a real minus sign, as wide as the plus. */
export function signedFigure(value: number, digits = 0): string {
  const size = Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  if (Number(value.toFixed(digits)) === 0) return size;
  return `${value > 0 ? "+" : "\u2212"}${size}`;
}

export function formatDriverDelta(driver: ChangeDriverItem): string {
  return driver.metric === "conversion"
    ? `${signedFigure(driver.delta, 1)} pts`
    : `${signedFigure(driver.delta)} sampled`;
}

/** What "62% of change" means. The server divides each row's move by the total's. */
export const CHANGE_SHARE_NOTE =
  "The share is how much of the total change this row makes up. A share with a minus sign moved against the total.";

/** The earlier value and this one, as the driver's own measure is written. */
export function driverValues(driver: ChangeDriverItem): { prior: string; current: string } {
  const say = (value: number) =>
    driver.metric === "conversion"
      ? `${value.toFixed(1)}%`
      : Math.round(value).toLocaleString("en-US");
  return { prior: say(driver.priorValue), current: say(driver.currentValue) };
}

/** "62% of change", or null when the server sent no share. */
export function driverShare({ shareOfChangePct: share }: ChangeDriverItem): string | null {
  return typeof share === "number" && Number.isFinite(share)
    ? `${Math.round(share) < 0 ? "\u2212" : ""}${Math.abs(Math.round(share))}% of change`
    : null;
}

/** "Retailer · 1,000 to 1,400 · 62% of change" */
export function driverFacts(driver: ChangeDriverItem): string {
  const { prior, current } = driverValues(driver);
  return [driverDimensionTag(driver.dimension), `${prior} to ${current}`, driverShare(driver)]
    .filter(Boolean)
    .join(" · ");
}

export interface DriverGroup {
  label: string;
  /** No bar for a measure with one row: with nothing beside it, it only repeats the figure. */
  rows: Array<{ driver: ChangeDriverItem; barPct: number | null }>;
}

/** People counted and percentage points never share a scale. Order within each is the server's. */
export function driverGroups(drivers: ReadonlyArray<ChangeDriverItem>): DriverGroup[] {
  const isRate = (driver: ChangeDriverItem) => driver.metric === "conversion";
  return [
    { label: "Consumers sampled", rows: drivers.filter((d) => !isRate(d)) },
    { label: "Conversion", rows: drivers.filter(isRate) },
  ]
    .filter((group) => group.rows.length > 0)
    .map(({ label, rows }) => {
      const most = Math.max(...rows.map((d) => Math.abs(d.delta || 0))) || 1;
      return {
        label,
        rows: rows.map((driver) => ({
          driver,
          barPct:
            rows.length === 1
              ? null
              : Math.max(2, Math.round((Math.abs(driver.delta || 0) / most) * 100)),
        })),
      };
    });
}
