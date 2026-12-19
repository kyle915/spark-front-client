import { useMemo } from "react";
import { Camera, Minus, Plus, Smartphone } from "lucide-react";
import {
  classifyPreviewControl,
  parseStudioOptions,
  type StudioDraftField,
  type StudioSectionOption,
} from "./recapTemplateStudioHelpers";

export interface RecapTemplateStudioProps {
  templateName: string;
  eventTypeName: string | null;
  fields: StudioDraftField[];
  sections: StudioSectionOption[];
  typeNameById: Record<string, string>;
  productSamples: boolean;
  salesPerformance: boolean;
  productSales: boolean;
}

/**
 * Shared mobile Brand Ambassador live preview used by both
 * `SparkRecapTemplateCreate` and `SparkRecapTemplateEdit`.
 */
export function RecapTemplateStudio({
  templateName,
  eventTypeName,
  fields,
  sections,
  typeNameById,
  productSamples,
  salesPerformance,
  productSales,
}: RecapTemplateStudioProps) {
  const sectionGroups = useMemo(() => {
    const orderMap = new Map(sections.map((s, idx) => [s.id, s.order ?? idx]));
    const nameMap = new Map(sections.map((s) => [s.id, s.name]));
    const grouped = new Map<
      string,
      {
        id: string;
        name: string;
        order: number;
        items: { field: StudioDraftField; index: number }[];
      }
    >();

    fields.forEach((field, index) => {
      const sid = field.sectionId || "__unassigned__";
      const existing = grouped.get(sid);
      if (existing) {
        existing.items.push({ field, index });
      } else {
        grouped.set(sid, {
          id: sid,
          name: field.sectionId
            ? (nameMap.get(sid) ?? "Section")
            : "Unassigned section",
          order: field.sectionId
            ? (orderMap.get(sid) ?? Number.MAX_SAFE_INTEGER - 1)
            : Number.MAX_SAFE_INTEGER,
          items: [{ field, index }],
        });
      }
    });

    return Array.from(grouped.values()).sort((a, b) => a.order - b.order);
  }, [fields, sections]);

  const requiredCount = useMemo(
    () => fields.filter((f) => f.required).length,
    [fields],
  );

  const displayName = templateName.trim() || "Untitled recap template";

  return (
    <aside
      data-testid="template-builder-live-preview"
      aria-label="Live Brand Ambassador mobile preview"
      className="lg:col-span-5 lg:sticky lg:top-6 self-start space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs px-1">
        <span
          className="inline-flex items-center gap-1.5 font-semibold"
          style={{ color: "var(--spark-text)" }}
        >
          <Smartphone size={14} strokeWidth={1.75} />
          <span>Live BA phone preview</span>
        </span>
        <span className="tab-num" style={{ color: "var(--spark-text-meta)" }}>
          {sectionGroups.length} section{sectionGroups.length === 1 ? "" : "s"}{" "}
          · {fields.length} field{fields.length === 1 ? "" : "s"} ·{" "}
          {requiredCount} required
        </span>
      </div>

      <div
        className="max-w-[400px] mx-auto lg:mx-0 lg:max-w-none rounded-[28px] overflow-hidden"
        style={{
          background: "var(--spark-bg)",
          border: "1px solid var(--spark-border)",
          boxShadow: "var(--spark-elev-2)",
        }}
      >
        <div
          className="px-4 pt-3 pb-3 space-y-2"
          style={{
            background: "var(--spark-surface)",
            borderBottom: "1px solid var(--spark-border)",
          }}
        >
          <div className="flex justify-center" aria-hidden="true">
            <span
              className="w-16 h-1 rounded-full"
              style={{ background: "var(--spark-border)" }}
            />
          </div>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p
                className="text-[11px] font-medium m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {eventTypeName ? `${eventTypeName} · Recap form` : "Shift recap form"}
              </p>
              <h2 className="display text-sm font-bold truncate m-0">
                {displayName}
              </h2>
            </div>
            <span className="chip chip-sm chip-sky shrink-0">Live preview</span>
          </div>
        </div>

        <div className="p-3.5 space-y-3.5 max-h-[68vh] overflow-y-auto">
          {sectionGroups.length === 0 && !productSamples && !salesPerformance ? (
            <div className="spark-card p-5 text-center">
              <p
                className="text-xs m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Add fields or toggle bookkeeping sections on the left to preview
                the mobile BA form.
              </p>
            </div>
          ) : (
            <>
              {sectionGroups.map((group, groupIdx) => (
                <section
                  key={group.id}
                  className="spark-card p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold m-0">
                      {groupIdx + 1}. {group.name}
                    </h3>
                    <span
                      className="text-xs tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {group.items.length}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {group.items.map(({ field, index }) => {
                      const typeName =
                        typeNameById[String(field.fieldTypeId)] ?? "";
                      const fieldLabel =
                        field.name.trim() || `Untitled field #${index + 1}`;
                      const kind = classifyPreviewControl(typeName, fieldLabel);
                      const parsed = parseStudioOptions(field.options);
                      const sampleChoices =
                        parsed.length > 0
                          ? parsed
                          : /bool|yes/i.test(typeName)
                            ? ["Yes", "No"]
                            : ["Option A", "Option B", "Option C"];

                      return (
                        <div key={field.key} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="text-xs font-medium leading-snug"
                              style={{
                                color: field.name.trim()
                                  ? "var(--spark-text)"
                                  : "var(--spark-text-meta)",
                              }}
                            >
                              {fieldLabel}
                            </span>
                            {field.required ? (
                              <span className="chip chip-sm chip-orange shrink-0">
                                Required
                              </span>
                            ) : null}
                          </div>

                          {kind === "number" ? (
                            <div
                              className="inline-flex items-center justify-between w-full rounded-lg px-2 py-1.5"
                              style={{
                                background: "var(--spark-surface-2)",
                                border: "1px solid var(--spark-border)",
                              }}
                              aria-label={`${fieldLabel} numeric stepper preview`}
                            >
                              <span
                                className="w-7 h-7 rounded-md inline-flex items-center justify-center"
                                style={{
                                  background: "var(--spark-surface)",
                                  border: "1px solid var(--spark-border)",
                                  color: "var(--spark-text-secondary)",
                                }}
                                aria-hidden="true"
                              >
                                <Minus size={12} strokeWidth={2} />
                              </span>
                              <span className="mono tab-num text-sm font-semibold">
                                0
                              </span>
                              <span
                                className="w-7 h-7 rounded-md inline-flex items-center justify-center"
                                style={{
                                  background: "var(--spark-surface)",
                                  border: "1px solid var(--spark-border)",
                                  color: "var(--spark-text-secondary)",
                                }}
                                aria-hidden="true"
                              >
                                <Plus size={12} strokeWidth={2} />
                              </span>
                            </div>
                          ) : kind === "select" || kind === "multiselect" ? (
                            <div className="space-y-1">
                              <div className="flex flex-wrap gap-1.5">
                                {sampleChoices.slice(0, 6).map((opt, idx) => (
                                  <span
                                    key={`${field.key}-${opt}-${idx}`}
                                    className="px-2.5 py-1 rounded-full text-xs font-medium"
                                    style={{
                                      background:
                                        idx === 0
                                          ? "var(--spark-selected-bg)"
                                          : "var(--spark-surface-2)",
                                      color:
                                        idx === 0
                                          ? "var(--spark-selected-ink)"
                                          : "var(--spark-text-secondary)",
                                      border: "1px solid var(--spark-border)",
                                    }}
                                  >
                                    {opt}
                                  </span>
                                ))}
                                {sampleChoices.length > 6 ? (
                                  <span
                                    className="px-2 py-1 text-xs"
                                    style={{ color: "var(--spark-text-meta)" }}
                                  >
                                    +{sampleChoices.length - 6} more
                                  </span>
                                ) : null}
                              </div>
                              <p
                                className="text-[11px] m-0"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                {kind === "multiselect"
                                  ? "Select all that apply"
                                  : "Choose one"}
                              </p>
                            </div>
                          ) : kind === "photo" ? (
                            <div
                              className="rounded-xl p-3 text-center space-y-1"
                              style={{
                                background: "var(--spark-surface-2)",
                                border: "1px dashed var(--spark-border)",
                              }}
                            >
                              <Camera
                                size={16}
                                strokeWidth={1.75}
                                className="mx-auto"
                                style={{ color: "var(--spark-text-meta)" }}
                              />
                              <p className="text-xs font-medium m-0">
                                Tap to upload photos from library or camera
                              </p>
                              <p
                                className="text-[11px] m-0"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                Multiple photos supported
                              </p>
                            </div>
                          ) : kind === "textarea" ? (
                            <div
                              className="spark-input rounded-lg px-2.5 py-2 text-xs min-h-[64px]"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              Share shopper reactions, shelf notes, or
                              highlights…
                            </div>
                          ) : (
                            <div
                              className="spark-input rounded-lg px-2.5 py-2 text-xs"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              Type response…
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}

              {productSamples ? (
                <section className="spark-card p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold m-0">
                      Product samples
                    </h3>
                    <span className="chip chip-sm chip-lime">Enabled</span>
                  </div>
                  <p
                    className="text-xs m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    BAs log sample counts per brand SKU from the workspace
                    catalog
                    {productSales ? " plus per-SKU units sold" : ""}.
                  </p>
                  <div className="space-y-2">
                    {["Catalog SKU 1", "Catalog SKU 2"].map((sku) => (
                      <div
                        key={sku}
                        className="rounded-lg px-2.5 py-2 flex items-center justify-between gap-2"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium m-0 truncate">
                            {sku}
                          </p>
                          {productSales ? (
                            <p
                              className="text-[11px] m-0"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              Units sold: 0
                            </p>
                          ) : null}
                        </div>
                        <div className="inline-flex items-center gap-2 shrink-0">
                          <span
                            className="w-6 h-6 rounded inline-flex items-center justify-center"
                            style={{
                              background: "var(--spark-surface)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            <Minus size={11} />
                          </span>
                          <span className="mono tab-num text-xs font-semibold">
                            0
                          </span>
                          <span
                            className="w-6 h-6 rounded inline-flex items-center justify-center"
                            style={{
                              background: "var(--spark-surface)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            <Plus size={11} />
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              {salesPerformance ? (
                <section className="spark-card p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold m-0">
                      Sales performance
                    </h3>
                    <span className="chip chip-sm chip-lime">Enabled</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {["Cans sold", "Packs sold"].map((metric) => (
                      <div
                        key={metric}
                        className="rounded-lg px-2.5 py-2 space-y-1.5"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                        }}
                      >
                        <p
                          className="text-[11px] font-medium m-0"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          {metric}
                        </p>
                        <div className="flex items-center justify-between">
                          <span
                            className="w-6 h-6 rounded inline-flex items-center justify-center"
                            style={{
                              background: "var(--spark-surface)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            <Minus size={11} />
                          </span>
                          <span className="mono tab-num text-xs font-semibold">
                            0
                          </span>
                          <span
                            className="w-6 h-6 rounded inline-flex items-center justify-center"
                            style={{
                              background: "var(--spark-surface)",
                              border: "1px solid var(--spark-border)",
                            }}
                          >
                            <Plus size={11} />
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}
            </>
          )}
        </div>

        <div
          className="px-3.5 py-3"
          style={{
            background: "var(--spark-surface)",
            borderTop: "1px solid var(--spark-border)",
          }}
        >
          <button
            type="button"
            disabled
            className="spark-btn-primary w-full !text-xs"
          >
            Submit recap (preview only)
          </button>
        </div>
      </div>
    </aside>
  );
}

export default RecapTemplateStudio;
