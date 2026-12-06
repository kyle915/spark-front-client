/**
 * Types for per-user saved filter presets backed by `myPreferences.prefs`
 * (`SetMyPreferencesMutation` shallow-merge upsert).
 */

export type SavedViewPrefsKey =
  | "trackerViews"
  | "photoViews"
  | "accountMapViews";

export type SavedViewRecord<T> = {
  name: string;
  v: T;
};

export type SavedFilterViewsProps<T> = {
  prefsKey: SavedViewPrefsKey;
  snapshot: T;
  onApply: (snapshot: T) => void;
  buildShareUrl?: (snapshot: T) => string;
  placeholder?: string;
};
