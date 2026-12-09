import { parseDropOffLocations } from "./dropOffLocations";

/** Read-only list for ops / share when the value is structured JSON. */
export function DropOffLocationsReadout({
  value,
}: {
  value: string | null | undefined;
}) {
  const locs = parseDropOffLocations(value);
  if (locs.length === 0) {
    return <span>—</span>;
  }
  return (
    <div className="space-y-3 text-left">
      {locs.map((loc, i) => {
        const cases = (loc.skus ?? []).reduce(
          (s, row) =>
            s + (Number(row.cases) > 0 ? Math.round(Number(row.cases)) : 0),
          0,
        );
        return (
          <div key={`${loc.placeName}-${i}`} className="space-y-1">
            <p className="font-semibold text-sm">
              {loc.placeName || `Location ${i + 1}`}
              {cases > 0
                ? ` · ${cases} case${cases === 1 ? "" : "s"}`
                : null}
            </p>
            {loc.address ? (
              <p className="text-xs opacity-70">{loc.address}</p>
            ) : loc.lat != null && loc.lng != null ? (
              <p className="text-xs opacity-70">
                {Number(loc.lat).toFixed(5)}, {Number(loc.lng).toFixed(5)}
              </p>
            ) : null}
            {(loc.skus ?? []).filter((s) => s.cases > 0).length > 0 ? (
              <ul className="text-xs opacity-80 list-disc pl-4">
                {loc.skus
                  .filter((s) => s.cases > 0)
                  .map((s) => (
                    <li key={s.productId}>
                      {s.productName || s.productId}: {s.cases}
                    </li>
                  ))}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
