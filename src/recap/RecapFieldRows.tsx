import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  formatRecapFieldLabel,
  formatRecapProductName,
  recapLabelsMatch,
} from "./recapFieldLabel";
import { isCompactRecapMetricRow } from "./recapFieldLayout";
import { DropOffLocationsReadout } from "./DropOffLocationsReadout";
import { isDropOffLocationsField } from "./dropOffLocations";
import RecapPhotoImg from "./RecapPhotoImg";

const rowBorder = "1px solid var(--recap-border, var(--spark-border, #e2e4d8))";
const labelInk = "var(--recap-muted, #5c6154)";

/** Grouped inset stack — Apple-settings rows on dark/light recap chrome. */
export function RecapFieldStack({ children }: { children: ReactNode }) {
  return (
    <div
      className="rounded-xl overflow-hidden divide-y"
      style={{
        border: rowBorder,
        background: "rgba(20, 22, 15, 0.03)",
        borderColor: "var(--recap-border, var(--spark-border, #e2e4d8))",
      }}
    >
      {children}
    </div>
  );
}

export function RecapFieldRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3"
      style={{ borderColor: "var(--recap-border, var(--spark-border, #e2e4d8))" }}
    >
      <span
        className="text-sm leading-snug flex-1 basis-[9.5rem] min-w-0 break-words"
        style={{ color: labelInk }}
      >
        {formatRecapFieldLabel(label)}
      </span>
      <div
        className="min-w-0 max-w-full ml-auto text-right tabular-nums font-semibold text-base leading-snug break-words"
        style={{ color: "var(--recap-text, #14160f)" }}
      >
        {children}
      </div>
    </div>
  );
}

export function RecapFieldBlockLabel({ label }: { label: string }) {
  return (
    <p className="text-sm leading-snug mb-1.5 break-words" style={{ color: labelInk }}>
      {formatRecapFieldLabel(label)}
    </p>
  );
}

/** Chosen Sample format / Product / SKU values, as plain text. */
export function RecapChoiceList({ labels }: { labels: readonly string[] }) {
  return (
    <ul
      className="list-none m-0 p-0 space-y-0.5 text-sm font-medium leading-snug break-words"
      style={{ color: "var(--recap-text, #14160f)" }}
    >
      {labels.map((label) => (
        <li key={label}>{formatRecapProductName(label)}</li>
      ))}
    </ul>
  );
}

export type RecapShareField = {
  name: string;
  value?: string | null;
  imageUrl?: string | null;
};

function shareImageSrc(field: RecapShareField): string | null {
  if (field.imageUrl) return field.imageUrl;
  const value = (field.value ?? "").trim();
  return value.startsWith("data:image/") ? value : null;
}

/** Public / client recap: section cards with grouped metric & prose rows. */
export function RecapShareFieldSections({
  sections,
  className,
  cardClassName,
}: {
  sections: { name: string; fields: RecapShareField[] }[];
  /** Wrapper — use `contents` so cards participate in a parent CSS grid. */
  className?: string;
  cardClassName?: string;
}) {
  return (
    <div className={cn(className)}>
      {sections.map((section) => {
        const withValue = section.fields.filter(
          (f) => shareImageSrc(f) || Boolean((f.value ?? "").trim()),
        );
        const dropOffs = withValue.filter((f) => isDropOffLocationsField(f));
        const structuredItems = withValue.filter(
          (f) => !shareImageSrc(f) && !isDropOffLocationsField(f),
        );
        const images = withValue.filter((f) => shareImageSrc(f));
        if (
          structuredItems.length === 0 &&
          images.length === 0 &&
          dropOffs.length === 0
        ) {
          return null;
        }
        return (
          <div
            key={section.name}
            className={cn("spark-card p-5 sm:p-6 min-w-0", cardClassName)}
          >
            <p
              className="text-sm font-semibold mb-4"
              style={{ color: "var(--recap-heading, #3f5c12)" }}
            >
              {formatRecapFieldLabel(section.name)}
            </p>
            {dropOffs.map((f) => (
              <div
                key={f.name}
                className={structuredItems.length > 0 ? "mb-4" : undefined}
              >
                {!recapLabelsMatch(f.name, section.name) && (
                  <RecapFieldBlockLabel label={f.name} />
                )}
                <DropOffLocationsReadout value={f.value} />
              </div>
            ))}
            {structuredItems.length > 0 && (
              <RecapFieldStack>
                {structuredItems.map((f) => {
                  const choices = parseChoiceValue(f.value);
                  const hideLabel = recapLabelsMatch(f.name, section.name);
                  if (choices) {
                    return (
                      <div
                        key={f.name}
                        className="flex flex-wrap gap-2 px-4 py-3"
                        style={{
                          borderColor:
                            "var(--recap-border, var(--spark-border, #e2e4d8))",
                        }}
                      >
                        {!hideLabel && (
                          <span
                            className="w-full text-sm break-words"
                            style={{ color: labelInk }}
                          >
                            {formatRecapFieldLabel(f.name)}
                          </span>
                        )}
                        <RecapChoiceList labels={choices} />
                      </div>
                    );
                  }

                  const compact = isCompactRecapMetricRow(f.value, {
                    label: f.name,
                    sectionName: section.name,
                  });
                  if (compact) {
                    if (hideLabel) {
                      return (
                        <div
                          key={f.name}
                          className="px-4 py-3 tabular-nums font-semibold text-base leading-snug break-words"
                          style={{
                            color: "var(--recap-text, #14160f)",
                            borderColor:
                              "var(--recap-border, var(--spark-border, #e2e4d8))",
                          }}
                        >
                          {formatRecapProductName(f.value || "—")}
                        </div>
                      );
                    }
                    return (
                      <RecapFieldRow key={f.name} label={f.name}>
                        {formatRecapProductName(f.value || "—")}
                      </RecapFieldRow>
                    );
                  }

                  return (
                    <div
                      key={f.name}
                      className="px-4 py-3.5 space-y-1 min-w-0"
                      style={{
                        borderColor:
                          "var(--recap-border, var(--spark-border, #e2e4d8))",
                      }}
                    >
                      {!hideLabel && (
                        <p
                          className="text-xs sm:text-sm leading-snug break-words m-0"
                          style={{ color: labelInk }}
                        >
                          {formatRecapFieldLabel(f.name)}
                        </p>
                      )}
                      <p
                        className="text-sm leading-relaxed whitespace-pre-wrap break-words m-0 font-medium"
                        style={{ color: "var(--recap-text, #14160f)" }}
                      >
                        {f.value}
                      </p>
                    </div>
                  );
                })}
              </RecapFieldStack>
            )}
            {images.map((f) => {
              const src = shareImageSrc(f);
              if (!src) return null;
              return (
                <div key={f.name} className="mt-4">
                  {!recapLabelsMatch(f.name, section.name) && (
                    <RecapFieldBlockLabel label={f.name} />
                  )}
                  {src.startsWith("data:image/") ? (
                    <img
                      src={src}
                      alt={formatRecapFieldLabel(f.name)}
                      className="max-h-64 w-auto rounded-lg object-contain"
                      style={{ background: "#ffffff", border: "1px solid #1c1917" }}
                    />
                  ) : (
                    <RecapPhotoImg
                      displayUrl={src}
                      rawUrl={src}
                      width={800}
                      fit="contain"
                      alt={formatRecapFieldLabel(f.name)}
                      className="max-h-64 w-auto rounded-lg overflow-hidden"
                    />
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function parseChoiceValue(value: string | null | undefined): string[] | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((v) => typeof v === "string")) {
      return parsed.map((v) => String(v));
    }
  } catch {
    /* not a choice list */
  }
  return null;
}
