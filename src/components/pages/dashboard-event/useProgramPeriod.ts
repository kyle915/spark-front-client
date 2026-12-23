import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  periodToClientHorizon,
  useReportingPeriodStore,
} from "@/store/reportingPeriodStore";
import {
  computeProgramWindow,
  parseHorizon,
  parsePreset,
  periodFromKey,
  periodKey,
  presetToHorizon,
  type PeriodKey,
  type PeriodPreset,
  type ProgramPeriod,
  type ProgramWindow,
} from "./programPeriod";

function readUrl(staff: boolean): ProgramPeriod | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const preset = parsePreset(params.get("preset"), staff);
  if (preset) return { horizon: presetToHorizon(preset), preset };
  const horizon = parseHorizon(params.get("horizon"));
  return horizon ? { horizon, preset: null } : null;
}

function readSaved(storageKey: string, staff: boolean): PeriodPreset | null {
  try {
    return parsePreset(window.localStorage.getItem(storageKey), staff);
  } catch {
    return null;
  }
}

function writeSaved(storageKey: string, preset: PeriodPreset | null): void {
  try {
    if (preset) window.localStorage.setItem(storageKey, preset);
    else window.localStorage.removeItem(storageKey);
  } catch {
    /* storage unavailable */
  }
}

function withPeriod(url: URL, period: ProgramPeriod): URL {
  url.searchParams.set("horizon", period.horizon);
  if (period.preset) url.searchParams.set("preset", period.preset);
  else url.searchParams.delete("preset");
  return url;
}

function writeUrl(period: ProgramPeriod): void {
  try {
    const url = withPeriod(new URL(window.location.href), period);
    window.history.replaceState(null, "", url.toString());
  } catch {
    /* no history in this environment */
  }
}

/** A link first, then this person's saved range for this brand, then the range shared across reports. */
function startingPeriod(storageKey: string, staff: boolean): ProgramPeriod {
  const fromUrl = readUrl(staff);
  if (fromUrl) return fromUrl;
  const saved = readSaved(storageKey, staff);
  if (saved) return { horizon: presetToHorizon(saved), preset: saved };
  const shared = useReportingPeriodStore.getState().period;
  return { horizon: shared ? periodToClientHorizon(shared) : "30d", preset: null };
}

/**
 * The page's one date range: kept in the URL, remembered per person and brand,
 * and shared with the other reporting pages when it is a shared horizon.
 */
export function useProgramPeriod({
  staff,
  userKey,
  tenantKey,
}: {
  staff: boolean;
  userKey: string;
  tenantKey: string;
}): {
  /** What the date menu shows. */
  selected: PeriodKey;
  /** What the results show; it follows `selected` once the new numbers are ready. */
  period: ProgramPeriod;
  window: ProgramWindow;
  pending: boolean;
  choose: (key: PeriodKey) => void;
  shareUrl: () => string;
} {
  const storageKey = `spark:client-exec-preset:${userKey}:${tenantKey}`;
  const storedPeriod = useReportingPeriodStore((s) => s.period);
  const [picked, setPicked] = useState<ProgramPeriod>(() =>
    startingPeriod(storageKey, staff),
  );
  const period = useDeferredValue(picked);

  // A new brand starts from its own saved range.
  const loadedKey = useRef(storageKey);
  useEffect(() => {
    if (loadedKey.current === storageKey) return;
    loadedKey.current = storageKey;
    setPicked(startingPeriod(storageKey, staff));
  }, [storageKey, staff]);

  // A linked horizon also becomes the range of the other reports.
  const lastStored = useRef(storedPeriod);
  useEffect(() => {
    const linked = readUrl(staff);
    if (!linked || linked.preset === "7d") return;
    if (useReportingPeriodStore.getState().period === linked.horizon) return;
    lastStored.current = linked.horizon;
    useReportingPeriodStore.getState().setPeriod(linked.horizon);
  }, [staff]);

  // The range was changed on another part of the page or in another report.
  useEffect(() => {
    // Read now, not from this render: the effect above may just have set it.
    const stored = useReportingPeriodStore.getState().period;
    if (stored === lastStored.current) return;
    lastStored.current = stored;
    const horizon = parseHorizon(stored);
    if (!horizon) return;
    const next: ProgramPeriod = { horizon, preset: null };
    setPicked(next);
    writeSaved(storageKey, null);
    writeUrl(next);
  }, [storedPeriod, storageKey]);

  // Reports and Photos open on these exact dates when a shared period only comes close.
  useEffect(() => {
    const { startDate, endDate } = computeProgramWindow(picked);
    useReportingPeriodStore
      .getState()
      .setDates(picked.preset && picked.preset !== "ytd" ? { startDate, endDate } : null);
  }, [picked]);

  const choose = useCallback(
    (key: PeriodKey) => {
      const next = periodFromKey(key);
      // Seven days is not a period the other reports know, so theirs is left alone.
      // Reports and Photos take its exact dates.
      if (next.preset !== "7d") {
        lastStored.current = next.horizon;
        useReportingPeriodStore.getState().setPeriod(next.horizon);
      }
      setPicked(next);
      writeSaved(storageKey, next.preset);
      writeUrl(next);
    },
    [storageKey],
  );

  const shareUrl = useCallback(
    () => withPeriod(new URL(window.location.href), picked).toString(),
    [picked],
  );

  return {
    selected: periodKey(picked),
    period,
    window: useMemo(() => computeProgramWindow(period), [period]),
    pending: picked !== period,
    choose,
    shareUrl,
  };
}
