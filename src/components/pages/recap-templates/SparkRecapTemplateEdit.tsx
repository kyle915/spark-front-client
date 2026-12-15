/**
 * Custom Recap Template EDITOR — admin-only. (/recap-templates/:uuid/edit)
 *
 * The companion to SparkRecapTemplateCreate: this edits an EXISTING
 * template in place. You can add / rename / retype / require-toggle /
 * delete fields, reorder them with ↑/↓, and move a field to a different
 * section — with a live mobile BA phone preview updating in real time —
 * then Save once.
 *
 * Save goes through the single `updateCustomRecapTemplate` sync mutation:
 * every field is sent with its id (existing) or no id (new) plus its
 * `order` = row index. The backend creates new rows, updates existing,
 * reorders by `order`, and deletes any field omitted from the list —
 * EXCEPT a field that already has submitted recap values (the backend
 * refuses with a clear error; nothing is lost).
 */

import { Suspense, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Copy,
  Minus,
  Plus,
  Smartphone,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { InkSwitch } from "@/motion/InkSwitch";
import SparkPageHeader from "@/shared/SparkPageHeader";
import useSparkRole from "@/hooks/useSparkRole";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { CustomRecapTemplateBuilderQuery } from "@/api/queries/CustomRecapTemplateBuilderQuery";
import type { CustomRecapTemplateBuilderQuery as CustomRecapTemplateBuilderQueryType } from "@api/queries/__generated__/CustomRecapTemplateBuilderQuery.graphql";
import { UpdateCustomRecapTemplateMutation } from "@/api/mutations/UpdateCustomRecapTemplateMutation";
import type { UpdateCustomRecapTemplateMutation as UpdateCustomRecapTemplateMutationType } from "@api/mutations/__generated__/UpdateCustomRecapTemplateMutation.graphql";
import { CreateRecapSectionMutation } from "@/api/mutations/CreateRecapSectionMutation";
import type { CreateRecapSectionMutation as CreateRecapSectionMutationType } from "@api/mutations/__generated__/CreateRecapSectionMutation.graphql";
import RecapMetricMappingCard from "./RecapMetricMappingCard";
import { TemplateNumbersCheckPanel } from "./TemplateNumbersCheck";
import {
  openMappingReview,
  useTemplateNumbersCheck,
} from "./useTemplateNumbersCheck";

type DraftField = {
  key: string;
  // Existing field's Relay id, or null for a newly-added row.
  id: string | null;
  name: string;
  fieldTypeId: string;
  sectionId: string;
  required: boolean;
  // Allowed choices (one per line) for dropdown / multi-select fields.
  options: string;
};

type SectionOption = {
  id: string;
  name: string;
  order: number;
};

type PreviewControlKind =
  | "photo"
  | "number"
  | "select"
  | "multiselect"
  | "textarea"
  | "text";

let _rowCounter = 0;
const nextKey = () => `erow-${++_rowCounter}`;

const parseOptions = (raw: string) =>
  raw
    .split("\n")
    .map((o) => o.trim())
    .filter(Boolean);

function classifyPreviewControl(
  typeName: string | null | undefined,
  fieldName: string,
): PreviewControlKind {
  const t = (typeName ?? "").trim().toLowerCase();
  if (/photo|image|pic|media|file|upload|video|receipt/.test(t)) {
    return "photo";
  }
  if (/multi[\s_-]?select|checkbox/.test(t)) {
    return "multiselect";
  }
  if (/select|dropdown|choice|radio|bool|yes[\s/_-]?no/.test(t)) {
    return "select";
  }
  if (
    /num|int|dec|curr|money|price|spend|count|percent|rating|qty|quantity/.test(
      t,
    )
  ) {
    return "number";
  }
  if (
    /textarea|long[\s_-]?text|multiline|paragraph|note|comment/.test(t) ||
    ((!t || /text|string/.test(t)) &&
      /\b(notes?|feedback|comments?|summary|highlights?|takeaways?|observations?)\b/i.test(
        fieldName,
      ))
  ) {
    return "textarea";
  }
  return "text";
}

const LiveTemplatePhonePreview: React.FC<{
  templateName: string;
  eventTypeName: string | null;
  fields: DraftField[];
  sections: SectionOption[];
  typeNameById: Record<string, string>;
  productSamples: boolean;
  salesPerformance: boolean;
  productSales: boolean;
}> = ({
  templateName,
  eventTypeName,
  fields,
  sections,
  typeNameById,
  productSamples,
  salesPerformance,
  productSales,
}) => {
  const sectionGroups = useMemo(() => {
    const orderMap = new Map(sections.map((s, idx) => [s.id, s.order ?? idx]));
    const nameMap = new Map(sections.map((s) => [s.id, s.name]));
    const grouped = new Map<
      string,
      {
        id: string;
        name: string;
        order: number;
        items: { field: DraftField; index: number }[];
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

      {/* Mobile device frame */}
      <div
        className="max-w-[400px] mx-auto lg:mx-0 lg:max-w-none rounded-[28px] overflow-hidden"
        style={{
          background: "var(--spark-bg)",
          border: "1px solid var(--spark-border)",
          boxShadow: "var(--spark-elev-2)",
        }}
      >
        {/* Phone header bar */}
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

        {/* Form body */}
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
                      const parsed = parseOptions(field.options);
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

        {/* Mock submit bar */}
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
};

const Inner: React.FC<{ tenantId: string; uuid: string }> = ({
  tenantId,
  uuid,
}) => {
  const navigate = useNavigate();
  const { showAlert } = useAlertStore();
  const data = useLazyLoadQuery<CustomRecapTemplateBuilderQueryType>(
    CustomRecapTemplateBuilderQuery,
    { tenantId },
    // network-only so a fresh edit always reflects the latest saved state.
    { fetchPolicy: "network-only" },
  );

  const fieldTypes = useMemo(
    () =>
      (data.customRecapFieldTypes?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [data],
  );
  const sectionsFromServer = useMemo(
    () =>
      (data.recapSections?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [data],
  );
  const template = useMemo(
    () =>
      (data.customRecapTemplates?.edges ?? [])
        .map((e) => e?.node)
        .find((n) => n && String(n.uuid) === uuid) ?? null,
    [data, uuid],
  );
  // Event types for the (now editable) type selector — same source the
  // create form uses.
  const eventTypes = useMemo(
    () =>
      (data.eventTypes?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [data],
  );

  const [localSections, setLocalSections] = useState<SectionOption[]>([]);
  const sections = useMemo<SectionOption[]>(
    () => [
      ...sectionsFromServer.map((s, idx) => ({
        id: String(s.id),
        name: s.name,
        order: typeof s.order === "number" ? s.order : idx,
      })),
      ...localSections,
    ],
    [sectionsFromServer, localSections],
  );

  // Choice (dropdown / multi-select) types need an admin-defined option list.
  const typeNameById = useMemo(() => {
    const m: Record<string, string> = {};
    fieldTypes.forEach((ft) => {
      m[String(ft.id)] = (ft.name ?? "").toLowerCase();
    });
    return m;
  }, [fieldTypes]);
  const isChoiceType = (fieldTypeId: string) => {
    const n = typeNameById[String(fieldTypeId)] ?? "";
    return n === "select" || n === "multiselect";
  };
  const typeLabel = (name: string) => {
    const n = (name ?? "").toLowerCase();
    if (n === "multiselect") return "Multi-select (choose any)";
    if (n === "select") return "Dropdown (choose one)";
    return name;
  };

  // ---- form state, seeded once from the loaded template ---------------
  const [name, setName] = useState(template?.name ?? "");
  const [eventTypeId, setEventTypeId] = useState(
    String(template?.eventType?.id ?? ""),
  );
  const [productSamples, setProductSamples] = useState(
    Boolean(template?.productSamples),
  );
  const [salesPerformance, setSalesPerformance] = useState(
    Boolean(template?.salesPerformance),
  );
  const existingLayout = useMemo<Record<string, unknown>>(
    () =>
      template?.layout &&
      typeof template.layout === "object" &&
      !Array.isArray(template.layout)
        ? (template.layout as Record<string, unknown>)
        : {},
    [template?.layout],
  );
  const [productSales, setProductSales] = useState(
    Boolean(existingLayout.productSales),
  );
  const [fields, setFields] = useState<DraftField[]>(() =>
    [...(template?.customField ?? [])]
      // Backend returns these order-sorted; sort again defensively.
      .sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0))
      .map((f) => ({
        key: nextKey(),
        id: f?.id ? String(f.id) : null,
        name: f?.name ?? "",
        fieldTypeId: f?.customFieldType?.id
          ? String(f.customFieldType.id)
          : "",
        sectionId: f?.recapSectionId ? String(f.recapSectionId) : "",
        required: Boolean(f?.required),
        options: ((f?.options ?? []) as readonly string[]).join("\n"),
      })),
  );

  const [submitAttempted, setSubmitAttempted] = useState(false);
  // The numbers check before saving: when the draft leaves a standard number
  // without a field, or a count-like field uncounted, saving needs an
  // explicit "Save anyway". It never blocks an edit.
  const numbersCheck = useTemplateNumbersCheck();
  const [newSectionName, setNewSectionName] = useState("");

  const [commitUpdate, isUpdating] =
    useMutation<UpdateCustomRecapTemplateMutationType>(
      UpdateCustomRecapTemplateMutation,
    );
  const [commitSection, isCreatingSection] =
    useMutation<CreateRecapSectionMutationType>(CreateRecapSectionMutation);

  const selectedEventTypeName = useMemo(() => {
    if (!eventTypeId) return template?.eventType?.name ?? null;
    return (
      eventTypes.find((et) => String(et.id) === eventTypeId)?.name ??
      template?.eventType?.name ??
      null
    );
  }, [eventTypeId, eventTypes, template?.eventType?.name]);

  const addField = () =>
    setFields((rows) => [
      ...rows,
      {
        key: nextKey(),
        id: null,
        name: "",
        fieldTypeId: rows.at(-1)?.fieldTypeId ?? "",
        sectionId: rows.at(-1)?.sectionId ?? "",
        required: false,
        options: "",
      },
    ]);
  const removeField = (key: string) =>
    setFields((rows) => rows.filter((r) => r.key !== key));
  const updateField = (key: string, patch: Partial<DraftField>) =>
    setFields((rows) =>
      rows.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    );
  const moveField = (idx: number, dir: -1 | 1) =>
    setFields((rows) => {
      const j = idx + dir;
      if (j < 0 || j >= rows.length) return rows;
      const next = [...rows];
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });

  const createSection = () => {
    const trimmed = newSectionName.trim();
    if (!trimmed) return;
    commitSection({
      variables: { input: { name: trimmed, tenantId } },
      onCompleted: (resp) => {
        const r = resp.createRecapSection;
        if (r?.success && r.recapSection) {
          setLocalSections((prev) => [
            ...prev,
            {
              id: String(r.recapSection!.id),
              name: r.recapSection!.name,
              order: sectionsFromServer.length + prev.length,
            },
          ]);
          setNewSectionName("");
          showAlert(`Section "${trimmed}" added.`, "success");
        } else {
          showAlert(r?.message || "Couldn't create section.", "error");
        }
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  const validate = (): string | null => {
    if (!name.trim()) return "Give the template a name.";
    if (!eventTypeId) return "Pick an event type.";
    if (fields.length === 0) return "A template needs at least one field.";
    for (const f of fields) {
      if (!f.name.trim()) return "Every field needs a name.";
      if (!f.fieldTypeId) return "Pick a type for every field.";
      if (!f.sectionId) return "Pick a section for every field.";
      if (isChoiceType(f.fieldTypeId) && parseOptions(f.options).length === 0)
        return `Add at least one option for "${f.name.trim() || "the multi-select field"}".`;
    }
    return null;
  };

  const handleSave = () => {
    setSubmitAttempted(true);
    const msg = validate();
    if (msg) {
      showAlert(msg, "error");
      return;
    }
    if (!template) return;
    numbersCheck.check(
      {
        templateId: String(template.id),
        productSamples,
        fields: fields.map((f) => ({
          fieldId: f.id,
          name: f.name.trim(),
          fieldType: typeNameById[String(f.fieldTypeId)] ?? null,
        })),
      },
      () => commitSave(),
    );
  };

  const commitSave = (reviewMappingAfter = false) => {
    if (!template) return;
    numbersCheck.clear();
    commitUpdate({
      variables: {
        input: {
          id: String(template.id),
          name: name.trim(),
          eventTypeId,
          productSamples,
          salesPerformance,
          layout: {
            ...existingLayout,
            productSales,
          },
          // order = row index → the form renders fields top-to-bottom in this
          // order. id present → update; absent → create; omitted existing →
          // deleted (backend blocks delete if the field has submitted values).
          customFields: fields.map((f, idx) => ({
            ...(f.id ? { id: f.id } : {}),
            name: f.name.trim(),
            customFieldTypeId: f.fieldTypeId,
            recapSectionId: f.sectionId,
            required: f.required,
            order: idx,
            options: isChoiceType(f.fieldTypeId) ? parseOptions(f.options) : [],
          })),
        },
      },
      onCompleted: (resp) => {
        const r = resp.updateCustomRecapTemplate;
        if (r?.success) {
          showAlert("Template saved.", "success");
          if (reviewMappingAfter) {
            // A full load, so the saved fields (with their new ids) are what
            // the editor and the mapping card read.
            openMappingReview(uuid);
            return;
          }
          navigate("/recaps/templates");
        } else {
          showAlert(r?.message || "Couldn't save the template.", "error");
        }
      },
      onError: (err) => showAlert(err.message, "error"),
    });
  };

  if (!template) {
    return (
      <div className="max-w-2xl space-y-3">
        <SparkPageHeader
          title="Template not found"
          support="It may belong to a different client."
          action={
            <button
              type="button"
              onClick={() => navigate("/recaps/templates")}
              className="spark-btn-ghost !text-xs font-semibold"
            >
              <ArrowLeft size={13} strokeWidth={1.75} />
              Back to templates
            </button>
          }
        />
      </div>
    );
  }

  const saveDisabled = isUpdating || numbersCheck.checking || !!validate();

  return (
    <div className="space-y-5 w-full max-w-[1440px]">
      <SparkPageHeader
        eyebrow="Admin · Edit recap template"
        title={`Edit “${template.name}”`}
        support={`Used by the “${template.eventType?.name ?? "selected"}” recap form — changes apply to every recap on it.`}
        action={
          <>
            <button
              type="button"
              onClick={() =>
                navigate(
                  `/recaps/templates/new?clone=${encodeURIComponent(uuid)}`,
                )
              }
              className="spark-btn-ghost !text-xs font-semibold"
              title="Duplicate this template into a new draft"
            >
              <Copy size={13} strokeWidth={1.75} />
              Duplicate
            </button>
            <button
              type="button"
              onClick={() => navigate("/recaps/templates")}
              className="spark-btn-ghost !text-xs font-semibold"
            >
              <ArrowLeft size={13} strokeWidth={1.75} />
              Back to templates
            </button>
          </>
        }
      />

      <div
        role="note"
        className="spark-card px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm"
        style={{
          borderColor: "rgba(239, 90, 42, 0.35)",
          color: "var(--spark-flag-ink, var(--spark-orange, #ef5a2a))",
        }}
      >
        <AlertTriangle size={15} strokeWidth={1.8} className="shrink-0" />
        <span>
          This template is used by the &ldquo;{template.eventType?.name}&rdquo;
          recap form — changes apply to every recap on it.
        </span>
      </div>

      <div className="space-y-6 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 items-start">
        {/* Left 7-col builder */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          {/* Basics */}
          <div className="spark-card p-5 space-y-4">
            <label className="block">
              <span
                className="label-mini block mb-1.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Template name
              </span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="spark-input w-full rounded-lg px-3 py-2 text-sm"
                style={
                  submitAttempted && !name.trim()
                    ? { borderColor: "var(--spark-orange, #ef5a2a)" }
                    : undefined
                }
              />
            </label>

            <label className="block">
              <span
                className="label-mini block mb-1.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Event type
              </span>
              <select
                value={eventTypeId}
                onChange={(e) => setEventTypeId(e.target.value)}
                className="spark-input w-full rounded-lg px-3 py-2 text-sm"
                style={
                  submitAttempted && !eventTypeId
                    ? { borderColor: "var(--spark-orange, #ef5a2a)" }
                    : undefined
                }
              >
                <option value="">Select…</option>
                {eventTypes.map((et) => (
                  <option key={String(et.id)} value={String(et.id)}>
                    {et.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-2">
              <span
                className="label-mini block"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Bookkeeping
              </span>
              <div
                className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <InkSwitch
                  checked={productSamples}
                  onChange={setProductSamples}
                  label="Track sampled products"
                  title="When on, BAs see the per-SKU products-sampled section on this template's recap form."
                  className="text-sm font-medium"
                />
                <span
                  className={`chip chip-sm ${productSamples ? "chip-lime" : "chip-muted"}`}
                >
                  {productSamples ? "On" : "Off"}
                </span>
              </div>
              <div
                className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <InkSwitch
                  checked={salesPerformance}
                  onChange={setSalesPerformance}
                  label="Track sales performance (cans / packs)"
                  title="When on, BAs record cans and packs sold during the activation."
                  className="text-sm font-medium"
                />
                <span
                  className={`chip chip-sm ${salesPerformance ? "chip-lime" : "chip-muted"}`}
                >
                  {salesPerformance ? "On" : "Off"}
                </span>
              </div>
              <div
                className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <InkSwitch
                  checked={productSales}
                  onChange={setProductSales}
                  label="Log units sold per sampled product (Check-In)"
                  title="On Check-In, show a compact units-sold input for each sampled product so sales attribute 100% per SKU."
                  className="text-sm font-medium"
                />
                <span
                  className={`chip chip-sm ${productSales ? "chip-lime" : "chip-muted"}`}
                >
                  {productSales ? "On" : "Off"}
                </span>
              </div>
            </div>
          </div>

          {/* Add-a-section */}
          <div className="spark-card p-5">
            <p
              className="mono text-[10px] mb-2"
              style={{
                letterSpacing: "0.18em",
                color: "var(--spark-text-meta)",
              }}
            >
              SECTIONS · {sections.length}
            </p>
            <div className="flex flex-wrap gap-2 mb-3">
              {sections.map((s) => (
                <span
                  key={s.id}
                  className="mono text-[10px] px-2.5 py-1 rounded-full"
                  style={{
                    letterSpacing: "0.12em",
                    color: "var(--spark-ok-ink, var(--spark-lime))",
                    background: "rgba(var(--spark-accent-rgb), 0.08)",
                    border: "1px solid rgba(var(--spark-accent-rgb), 0.25)",
                  }}
                >
                  {s.name.toUpperCase()}
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={newSectionName}
                onChange={(e) => setNewSectionName(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    newSectionName.trim() &&
                    !isCreatingSection
                  )
                    createSection();
                }}
                placeholder="New section name (e.g. Sampling)"
                className="spark-input flex-1 min-w-0 rounded-lg px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={createSection}
                disabled={!newSectionName.trim() || isCreatingSection}
                className="spark-btn-ghost whitespace-nowrap font-semibold disabled:opacity-40"
              >
                {isCreatingSection ? "Adding…" : "+ Add section"}
              </button>
            </div>
          </div>

          {/* Fields */}
          <div className="spark-card p-5">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <p
                  className="mono text-[10px]"
                  style={{
                    letterSpacing: "0.18em",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  FIELDS · {fields.length}
                </p>
                <p
                  className="text-xs mt-1 m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Use ↑/↓ to reorder. Order top-to-bottom within a section is
                  the order BAs see them.
                </p>
              </div>
              <button
                type="button"
                onClick={addField}
                className="spark-btn-ghost whitespace-nowrap font-semibold !text-xs"
              >
                <Plus size={13} strokeWidth={2} />
                Add field
              </button>
            </div>
            <div className="space-y-2.5">
              {fields.map((f, idx) => {
                const showError =
                  submitAttempted &&
                  (!f.name.trim() || !f.fieldTypeId || !f.sectionId);
                return (
                  <div
                    key={f.key}
                    className="rounded-xl p-3 space-y-2.5"
                    style={{
                      border: `1px solid ${showError ? "var(--spark-orange, #ef5a2a)" : "var(--spark-border)"}`,
                      background: "var(--spark-surface-2)",
                    }}
                  >
                    <div className="flex items-center gap-2">
                      {/* Reorder arrows + row number */}
                      <div className="flex items-center gap-1 shrink-0">
                        <div className="flex flex-col">
                          <button
                            type="button"
                            onClick={() => moveField(idx, -1)}
                            disabled={idx === 0}
                            className="text-[10px] leading-none disabled:opacity-25 cursor-pointer"
                            style={{
                              color: "var(--spark-text-secondary)",
                              padding: "1px 2px",
                            }}
                            title="Move up"
                            aria-label="Move field up"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            onClick={() => moveField(idx, 1)}
                            disabled={idx === fields.length - 1}
                            className="text-[10px] leading-none disabled:opacity-25 cursor-pointer"
                            style={{
                              color: "var(--spark-text-secondary)",
                              padding: "1px 2px",
                            }}
                            title="Move down"
                            aria-label="Move field down"
                          >
                            ▼
                          </button>
                        </div>
                        <span
                          className="mono text-[10px] tab-num w-5 text-center"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                      </div>
                      <input
                        value={f.name}
                        onChange={(e) =>
                          updateField(f.key, { name: e.target.value })
                        }
                        placeholder="Field name"
                        aria-label={`Field ${idx + 1} name`}
                        className="spark-input flex-1 min-w-0 rounded-lg px-3 py-2 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => removeField(f.key)}
                        className="spark-btn-ghost !p-2 shrink-0"
                        title="Remove field"
                        aria-label="Remove field"
                      >
                        <X size={14} strokeWidth={1.75} />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center sm:pl-9">
                      <select
                        value={f.fieldTypeId}
                        onChange={(e) =>
                          updateField(f.key, { fieldTypeId: e.target.value })
                        }
                        aria-label={`Field ${idx + 1} type`}
                        className="spark-input w-full rounded-lg px-2.5 py-2 text-xs"
                      >
                        <option value="">Type…</option>
                        {fieldTypes.map((ft) => (
                          <option key={String(ft.id)} value={String(ft.id)}>
                            {typeLabel(ft.name)}
                          </option>
                        ))}
                      </select>
                      <select
                        value={f.sectionId}
                        onChange={(e) =>
                          updateField(f.key, { sectionId: e.target.value })
                        }
                        aria-label={`Field ${idx + 1} section`}
                        className="spark-input w-full rounded-lg px-2.5 py-2 text-xs"
                      >
                        <option value="">Section…</option>
                        {sections.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center sm:justify-end px-1">
                        <InkSwitch
                          checked={f.required}
                          onChange={(next) =>
                            updateField(f.key, { required: next })
                          }
                          label="Required"
                          size="sm"
                          title="Required: BAs can't submit a recap if this is blank."
                          className="text-xs font-medium"
                        />
                      </div>
                    </div>

                    {isChoiceType(f.fieldTypeId) && (
                      <div className="sm:pl-9">
                        <textarea
                          value={f.options}
                          onChange={(e) =>
                            updateField(f.key, { options: e.target.value })
                          }
                          placeholder={
                            "Options — one per line\nDetroit\nGrand Rapids\nLansing"
                          }
                          rows={3}
                          className="spark-input w-full rounded-lg px-3 py-2 text-xs min-h-[64px] resize-y"
                        />
                        <p
                          className="text-[11px] mt-1 m-0"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          One choice per line — BAs pick from these when filling
                          the recap.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {numbersCheck.guard && (
            <TemplateNumbersCheckPanel
              preview={numbersCheck.guard}
              busy={isUpdating}
              saveLabel="Save anyway"
              onKeepEditing={numbersCheck.clear}
              onSaveAndReview={() => commitSave(true)}
              onSaveAnyway={() => commitSave(false)}
            />
          )}

          {/* Footer / save */}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => navigate("/recaps/templates")}
              disabled={isUpdating}
              className="spark-btn-ghost font-semibold disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saveDisabled}
              className="spark-btn-primary"
            >
              {isUpdating
                ? "Saving…"
                : numbersCheck.checking
                  ? "Checking…"
                  : "Save changes"}
            </button>
          </div>
        </div>

        {/* Right 5-col sticky live BA phone preview rail */}
        <LiveTemplatePhonePreview
          templateName={name}
          eventTypeName={selectedEventTypeName}
          fields={fields}
          sections={sections}
          typeNameById={typeNameById}
          productSamples={productSamples}
          salesPerformance={salesPerformance}
          productSales={productSales}
        />
      </div>

      {/* What Spark counts from this form: its own load and its own save,
          separate from the template's fields above. */}
      <RecapMetricMappingCard
        templateId={String(template.id)}
        tracksProductSamples={Boolean(template.productSamples)}
      />
    </div>
  );
};

export default function SparkRecapTemplateEdit() {
  const { isAdmin } = useSparkRole();
  const { tenantId } = useAuthStore();
  const { uuid } = useParams<{ uuid: string }>();
  const navigate = useNavigate();

  if (!isAdmin) {
    return (
      <Layout>
        <div className="max-w-2xl space-y-3">
          <SparkPageHeader
            title="Admin only"
            support="Recap templates are a Spark Admin feature."
            action={
              <button
                type="button"
                onClick={() => navigate("/recaps")}
                className="spark-btn-ghost !text-xs font-semibold"
              >
                Back to recaps
              </button>
            }
          />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <Suspense fallback={<PanelSkeleton label="Loading recap template" />}>
        {tenantId && uuid ? (
          <Inner tenantId={tenantId} uuid={uuid} />
        ) : (
          <div className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
            No tenant selected.
          </div>
        )}
      </Suspense>
    </Layout>
  );
}
