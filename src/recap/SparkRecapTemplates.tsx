import { Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { useNavigate } from "react-router";
import {
  Camera,
  Copy,
  Eye,
  Minus,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Smartphone,
  X,
} from "lucide-react";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { InkSwitch } from "@/motion/InkSwitch";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import { GetCustomRecapsQuery } from "@/api/queries/CustomRecapsQuery";
import type { CustomRecapsQuery as CustomRecapsQueryType } from "@api/queries/__generated__/CustomRecapsQuery.graphql";
import { CustomRecapTemplateBuilderQuery } from "@/api/queries/CustomRecapTemplateBuilderQuery";
import type { CustomRecapTemplateBuilderQuery as CustomRecapTemplateBuilderQueryType } from "@api/queries/__generated__/CustomRecapTemplateBuilderQuery.graphql";
import { RemoveCustomFieldMutation } from "@/api/mutations/RemoveCustomFieldMutation";
import type { RemoveCustomFieldMutation as RemoveCustomFieldMutationType } from "@api/mutations/__generated__/RemoveCustomFieldMutation.graphql";
import { CreateCustomFieldMutation } from "@/api/mutations/CreateCustomFieldMutation";
import type { CreateCustomFieldMutation as CreateCustomFieldMutationType } from "@api/mutations/__generated__/CreateCustomFieldMutation.graphql";
import { UpdateCustomRecapTemplateMutation } from "@/api/mutations/UpdateCustomRecapTemplateMutation";
import type { UpdateCustomRecapTemplateMutation as UpdateCustomRecapTemplateMutationType } from "@api/mutations/__generated__/UpdateCustomRecapTemplateMutation.graphql";
import { MoveCustomFieldToSectionMutation } from "@/api/mutations/MoveCustomFieldToSectionMutation";
import type { MoveCustomFieldToSectionMutation as MoveCustomFieldToSectionMutationType } from "@api/mutations/__generated__/MoveCustomFieldToSectionMutation.graphql";
import { DeleteRecapSectionMutation } from "@/api/mutations/DeleteRecapSectionMutation";
import type { DeleteRecapSectionMutation as DeleteRecapSectionMutationType } from "@api/mutations/__generated__/DeleteRecapSectionMutation.graphql";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";

/**
 * Spark v2 — Recap Templates.
 *
 * Surfaces real CustomRecapTemplate rows layered with filed customRecaps usage
 * stats, search/status/sort controls, a 4-cell KPI band, inline field/section
 * management, and a 1-click mobile BA field form preview.
 */

type Template = {
  id: string;
  uuid: string;
  name: string;
  eventTypeName: string | null;
  usage: number;
  lastUsed: string | null;
  fieldCount: number;
  fieldNames: string[];
};

type UsageFilter = "all" | "active" | "unused";
type TemplateSort = "most_used" | "recently_used" | "name";
type ModalMode = "manage" | "preview";

type ModalField = {
  id: string;
  name: string;
  required: boolean;
  order: number;
  typeName: string | null;
  sectionId: string;
  sectionName: string;
  options: readonly string[];
  placeholder: string;
};

type ModalSection = {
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

const MODAL_MODE_TABS: readonly LeafTabOption<ModalMode>[] = [
  { key: "manage", label: "Manage fields" },
  { key: "preview", label: "Field preview" },
];

const fmtDate = (raw: string | null | undefined) => {
  if (!raw) return null;
  try {
    return new Date(raw).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return raw;
  }
};

function classifyPreviewControl(
  typeName: string | null,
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

const Inner: React.FC = () => {
  const navigate = useNavigate();
  const { tenantId } = useAuthStore();
  // Template manager / preview modal state. Keyed off template id + initial mode.
  const [modalState, setModalState] = useState<{
    templateId: string;
    mode: ModalMode;
  } | null>(null);
  // Bumped after a field is added/removed/updated in the modal to force the
  // builder query to re-fetch so the field list and counts update in place.
  const [fieldsFetchKey, setFieldsFetchKey] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [usageFilter, setUsageFilter] = useState<UsageFilter>("all");
  const [sortBy, setSortBy] = useState<TemplateSort>("most_used");

  const data = useLazyLoadQuery<CustomRecapsQueryType>(
    GetCustomRecapsQuery,
    { first: 500, filters: tenantId ? { tenantId } : null },
    { fetchPolicy: "store-or-network" },
  );

  // Templates-with-fields, fetched separately so the modal can list
  // the actual CustomField rows (the recaps query only exposes id +
  // name on customRecapTemplate, not the fields underneath).
  const templateData = useLazyLoadQuery<CustomRecapTemplateBuilderQueryType>(
    CustomRecapTemplateBuilderQuery,
    { tenantId: tenantId ?? "" },
    { fetchPolicy: "store-and-network", fetchKey: fieldsFetchKey },
  );

  const fieldTypes = useMemo(
    () =>
      (templateData?.customRecapFieldTypes?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n))
        .map((n) => ({ id: String(n.id), name: n.name })),
    [templateData],
  );

  const allSections = useMemo<ModalSection[]>(
    () =>
      (templateData?.recapSections?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n))
        .map((n, idx) => ({
          id: String(n.id),
          name: n.name,
          order: typeof n.order === "number" ? n.order : idx,
        }))
        .sort((a, b) => a.order - b.order),
    [templateData],
  );

  const sectionOrderById = useMemo(
    () => new Map(allSections.map((s) => [s.id, s.order])),
    [allSections],
  );

  const templatesWithFields = useMemo(
    () =>
      (templateData?.customRecapTemplates?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => Boolean(n)),
    [templateData],
  );

  const managingTemplate = useMemo(
    () =>
      modalState
        ? templatesWithFields.find(
            (t) => String(t.id) === modalState.templateId,
          ) ?? null
        : null,
    [modalState, templatesWithFields],
  );

  const templates: Template[] = useMemo(() => {
    const usageById = new Map<string, { usage: number; lastUsed: string | null }>();
    const recaps =
      data?.customRecaps?.edges
        ?.map((e) => e?.node)
        ?.filter((n): n is NonNullable<typeof n> => Boolean(n)) ?? [];
    for (const r of recaps) {
      const t = r.customRecapTemplate;
      if (!t) continue;
      const id = String(t.id);
      const submittedAt = r.submittedAt ?? r.createdAt ?? null;
      const existing = usageById.get(id);
      if (!existing) {
        usageById.set(id, { usage: 1, lastUsed: submittedAt });
      } else {
        existing.usage += 1;
        if (
          submittedAt &&
          (!existing.lastUsed ||
            new Date(submittedAt) > new Date(existing.lastUsed))
        ) {
          existing.lastUsed = submittedAt;
        }
      }
    }

    return templatesWithFields.map((t) => {
      const id = String(t.id);
      const stats = usageById.get(id);
      const cf = (t.customField ?? []).filter((f): f is NonNullable<typeof f> =>
        Boolean(f),
      );
      return {
        id,
        uuid: String(t.uuid),
        name: t.name ?? "Untitled template",
        eventTypeName: t.eventType?.name ?? null,
        usage: stats?.usage ?? 0,
        lastUsed: stats?.lastUsed ?? null,
        fieldCount: cf.length,
        fieldNames: cf.map((f) => f.name ?? "").filter(Boolean),
      };
    });
  }, [data, templatesWithFields]);

  const kpis = useMemo(() => {
    let active = 0;
    let unused = 0;
    let totalFields = 0;
    for (const t of templates) {
      if (t.usage > 0) active += 1;
      else unused += 1;
      totalFields += t.fieldCount;
    }
    return {
      total: templates.length,
      active,
      unused,
      totalFields,
    };
  }, [templates]);

  const filterTabs = useMemo<readonly LeafTabOption<UsageFilter>[]>(
    () => [
      { key: "all", label: "All", count: kpis.total },
      { key: "active", label: "Active", count: kpis.active },
      { key: "unused", label: "Unused", count: kpis.unused },
    ],
    [kpis.active, kpis.total, kpis.unused],
  );

  const visibleTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = templates.filter((t) => {
      if (usageFilter === "active" && t.usage === 0) return false;
      if (usageFilter === "unused" && t.usage > 0) return false;
      if (!q) return true;
      const hay = [
        t.name,
        `TPL-${t.id.slice(-4)}`,
        t.eventTypeName ?? "",
        ...t.fieldNames,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "name") {
        return a.name.localeCompare(b.name);
      }
      if (sortBy === "recently_used") {
        const ta = a.lastUsed ? new Date(a.lastUsed).getTime() : 0;
        const tb = b.lastUsed ? new Date(b.lastUsed).getTime() : 0;
        if (tb !== ta) return tb - ta;
        return b.usage - a.usage || a.name.localeCompare(b.name);
      }
      return b.usage - a.usage || a.name.localeCompare(b.name);
    });
  }, [searchQuery, sortBy, templates, usageFilter]);

  const hasActiveFilter = Boolean(searchQuery.trim()) || usageFilter !== "all";

  return (
    <div className="space-y-5 w-full max-w-[1600px]">
      <SparkPageHeader
        eyebrow={`Recap templates · ${kpis.total.toLocaleString("en-US")} configured`}
        title="Recap templates"
        support="Custom recap field layouts per brand — what Brand Ambassadors complete when filing from the field."
        action={
          <SparkPrimaryButton onClick={() => navigate("/recaps/templates/new")}>
            + New template
          </SparkPrimaryButton>
        }
      />

      {/* 4-cell fused usage KPI band */}
      <div className="spark-kpi-band">
        <div
          className="grid grid-cols-2 lg:grid-cols-4 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <button
            type="button"
            onClick={() => setUsageFilter("all")}
            className="text-left px-4 py-3.5 transition-colors cursor-pointer"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Total templates
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {kpis.total.toLocaleString("en-US")}
            </p>
            <p
              className="text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Configured for workspace
            </p>
          </button>

          <button
            type="button"
            onClick={() => setUsageFilter("active")}
            className="text-left px-4 py-3.5 transition-colors cursor-pointer"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Active
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-ok-ink)", letterSpacing: "-0.02em" }}
            >
              {kpis.active.toLocaleString("en-US")}
            </p>
            <p
              className="text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Used on filed recaps
            </p>
          </button>

          <button
            type="button"
            onClick={() => setUsageFilter("unused")}
            className="text-left px-4 py-3.5 transition-colors cursor-pointer"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Unused
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{
                color:
                  kpis.unused > 0
                    ? "var(--spark-text-secondary)"
                    : "var(--spark-text)",
                letterSpacing: "-0.02em",
              }}
            >
              {kpis.unused.toLocaleString("en-US")}
            </p>
            <p
              className="text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Zero recaps filed yet
            </p>
          </button>

          <div
            className="px-4 py-3.5"
            style={{ background: "var(--spark-surface)" }}
          >
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Total fields
            </p>
            <p
              className="display tab-num text-xl font-bold mt-1 mb-0"
              style={{ color: "var(--spark-text)", letterSpacing: "-0.02em" }}
            >
              {kpis.totalFields.toLocaleString("en-US")}
            </p>
            <p
              className="text-xs mt-1 mb-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Across all layouts
            </p>
          </div>
        </div>
      </div>

      {/* Filter, search & sort bar */}
      {templates.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <LeafTabs
            size="sm"
            ariaLabel="Filter recap templates by usage"
            options={filterTabs}
            value={usageFilter}
            onChange={setUsageFilter}
          />

          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex items-center">
              <Search
                size={13}
                strokeWidth={1.75}
                className="absolute left-2.5 pointer-events-none"
                style={{ color: "var(--spark-text-meta)" }}
              />
              <input
                type="search"
                data-testid="recap-templates-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search templates or fields…"
                aria-label="Search recap templates"
                className="spark-input rounded-lg pl-8 pr-3 py-1.5 text-xs w-56"
              />
            </label>

            <select
              aria-label="Sort recap templates"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as TemplateSort)}
              className="spark-input rounded-lg px-2.5 py-1.5 text-xs"
            >
              <option value="most_used">Most used</option>
              <option value="recently_used">Recently used</option>
              <option value="name">Name</option>
            </select>

            {hasActiveFilter ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setUsageFilter("all");
                }}
                className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs"
              >
                Reset
              </button>
            ) : null}
          </div>
        </div>
      )}

      {/* Templates grid */}
      {templates.length === 0 ? (
        <div
          className="spark-card p-10 text-center text-sm"
          style={{ color: "var(--spark-text-meta)" }}
        >
          No templates yet. Build one to start collecting custom recap
          fields per brand.
        </div>
      ) : visibleTemplates.length === 0 ? (
        <div className="spark-card p-10 text-center space-y-3">
          <p className="text-sm font-medium">
            No templates match the current search or filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setUsageFilter("all");
            }}
            className="spark-btn-ghost !px-3.5 !py-1.5 !text-xs font-semibold"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleTemplates.map((t) => {
            const isActive = t.usage > 0;
            return (
              <div key={t.id} className="spark-card hov p-5 flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span
                    className="mono text-xs"
                    style={{
                      letterSpacing: "0.06em",
                      color: "var(--spark-text-meta)",
                    }}
                  >
                    TPL-{t.id.slice(-4).toUpperCase()}
                  </span>
                  <span className={`chip chip-sm ${isActive ? "chip-lime" : "chip-muted"}`}>
                    {isActive ? "Active" : "Unused"}
                  </span>
                </div>
                <h3
                  className="display text-lg font-bold mb-1"
                  style={{ letterSpacing: "-0.02em" }}
                >
                  {t.name}
                </h3>
                <p
                  className="text-xs mt-0.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {t.lastUsed
                    ? `Last used ${fmtDate(t.lastUsed)}`
                    : t.eventTypeName
                      ? `${t.eventTypeName} · No recaps filed yet`
                      : "No recaps filed yet"}
                </p>
                <div
                  className="mt-4 pt-3 grid grid-cols-2 gap-2 text-center"
                  style={{ borderTop: "1px solid var(--spark-border)" }}
                >
                  <div>
                    <p
                      className="tab-num text-lg font-bold"
                      style={{
                        color: isActive
                          ? "var(--spark-ok-ink)"
                          : "var(--spark-text-secondary)",
                      }}
                    >
                      {t.usage}
                    </p>
                    <p className="label-mini">Recaps</p>
                  </div>
                  <div>
                    <p
                      className="tab-num text-lg font-bold"
                      style={{
                        color:
                          t.fieldCount > 0
                            ? "var(--spark-text)"
                            : "var(--spark-text-meta)",
                      }}
                    >
                      {t.fieldCount}
                    </p>
                    <p className="label-mini">Fields</p>
                  </div>
                </div>
                <div className="pt-3 grid grid-cols-2 gap-2 mt-auto">
                  <button
                    type="button"
                    data-testid="recap-template-preview-btn"
                    onClick={() =>
                      setModalState({ templateId: t.id, mode: "preview" })
                    }
                    className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-semibold"
                    title="Preview how this template renders for Brand Ambassadors"
                  >
                    <Eye size={12} strokeWidth={1.75} />
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setModalState({ templateId: t.id, mode: "manage" })
                    }
                    className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-semibold"
                    title="Add, move, or remove fields and toggle product sample tracking"
                  >
                    <SlidersHorizontal size={12} strokeWidth={1.75} />
                    Manage fields
                  </button>
                  <button
                    type="button"
                    data-testid="recap-template-duplicate-btn"
                    onClick={() =>
                      navigate(
                        `/recaps/templates/new?clone=${encodeURIComponent(t.uuid)}`,
                      )
                    }
                    className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-semibold"
                    title="Duplicate this template and its fields into a new template"
                  >
                    <Copy size={12} strokeWidth={1.75} />
                    Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate("/recap/custom-list")}
                    className="spark-btn-ghost !px-2.5 !py-1.5 !text-xs font-semibold"
                  >
                    View recaps
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/recap-templates/${t.uuid}/edit`)
                    }
                    className="spark-btn-primary col-span-2 !px-2.5 !py-1.5 !text-xs"
                    title="Add, rename, reorder, or delete fields + sections"
                  >
                    <Pencil size={12} strokeWidth={1.75} />
                    Edit template
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {managingTemplate && modalState && (
        <ManageFieldsModal
          key={`${String(managingTemplate.id)}-${modalState.mode}`}
          initialMode={modalState.mode}
          templateId={String(managingTemplate.id)}
          templateName={managingTemplate.name ?? "Template"}
          eventTypeId={String(managingTemplate.eventType?.id ?? "")}
          productSamples={Boolean(managingTemplate.productSamples)}
          layout={
            managingTemplate.layout &&
            typeof managingTemplate.layout === "object" &&
            !Array.isArray(managingTemplate.layout)
              ? (managingTemplate.layout as Record<string, unknown>)
              : {}
          }
          fields={(managingTemplate.customField ?? [])
            .filter((f): f is NonNullable<typeof f> => Boolean(f))
            .map((f, idx) => ({
              id: String(f.id),
              name: f.name ?? "(unnamed)",
              required: Boolean(f.required),
              order: typeof f.order === "number" ? f.order : idx,
              typeName: f.customFieldType?.name ?? null,
              sectionId: String(f.recapSectionId ?? f.recapSection?.id ?? ""),
              sectionName: f.recapSection?.name ?? "General",
              options: Array.isArray(f.options)
                ? f.options.filter((o): o is string => typeof o === "string" && o.trim() !== "")
                : [],
              placeholder: f.placeholder ?? "",
            }))}
          sections={(() => {
            const seen = new Map<string, ModalSection>();
            let fallbackOrder = 0;
            for (const f of managingTemplate.customField ?? []) {
              const s = f?.recapSection;
              if (s && !seen.has(String(s.id))) {
                const sid = String(s.id);
                seen.set(sid, {
                  id: sid,
                  name: s.name,
                  order: sectionOrderById.get(sid) ?? fallbackOrder++,
                });
              }
            }
            return seen.size > 0
              ? Array.from(seen.values()).sort((a, b) => a.order - b.order)
              : allSections;
          })()}
          fieldTypes={fieldTypes}
          onChanged={() => setFieldsFetchKey((k) => k + 1)}
          onClose={() => setModalState(null)}
        />
      )}
    </div>
  );
};

const MobileFieldPreview: React.FC<{
  templateName: string;
  fields: ModalField[];
  sections: ModalSection[];
  productSamples: boolean;
  perSkuSales: boolean;
  onSwitchToManage: () => void;
}> = ({
  templateName,
  fields,
  sections,
  productSamples,
  perSkuSales,
  onSwitchToManage,
}) => {
  const sectionGroups = useMemo(() => {
    const orderMap = new Map(sections.map((s, idx) => [s.id, s.order ?? idx]));
    const nameMap = new Map(sections.map((s) => [s.id, s.name]));
    const grouped = new Map<
      string,
      { id: string; name: string; order: number; fields: ModalField[] }
    >();

    for (const f of fields) {
      const sid = f.sectionId || "__general__";
      const existing = grouped.get(sid);
      if (existing) {
        existing.fields.push(f);
      } else {
        grouped.set(sid, {
          id: sid,
          name: nameMap.get(sid) || f.sectionName || "General",
          order: orderMap.get(sid) ?? Number.MAX_SAFE_INTEGER,
          fields: [f],
        });
      }
    }

    return Array.from(grouped.values())
      .sort((a, b) => a.order - b.order)
      .map((g) => ({
        ...g,
        fields: [...g.fields].sort((a, b) => a.order - b.order),
      }));
  }, [fields, sections]);

  const requiredCount = useMemo(
    () => fields.filter((f) => f.required).length,
    [fields],
  );

  return (
    <div
      data-testid="recap-template-field-preview"
      className="space-y-3 overflow-y-auto pr-1"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span
          className="inline-flex items-center gap-1.5 font-medium"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          <Smartphone size={13} strokeWidth={1.75} />
          <span>Read-only mobile BA recap preview</span>
        </span>
        <span className="tab-num" style={{ color: "var(--spark-text-meta)" }}>
          {sectionGroups.length} section{sectionGroups.length === 1 ? "" : "s"} ·{" "}
          {fields.length} field{fields.length === 1 ? "" : "s"} ·{" "}
          {requiredCount} required
        </span>
      </div>

      {/* Mobile device frame */}
      <div
        className="max-w-[390px] mx-auto rounded-[28px] overflow-hidden"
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
                className="text-xs font-medium m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Shift recap form
              </p>
              <h3 className="display text-sm font-bold truncate m-0">
                {templateName}
              </h3>
            </div>
            <span className="chip chip-sm chip-sky shrink-0">Preview</span>
          </div>
        </div>

        {/* Form body */}
        <div className="p-3.5 space-y-3.5 max-h-[54vh] overflow-y-auto">
          {sectionGroups.length === 0 && !productSamples ? (
            <div className="spark-card p-6 text-center space-y-2.5">
              <p
                className="text-xs m-0"
                style={{ color: "var(--spark-text-meta)" }}
              >
                No fields configured on this template yet.
              </p>
              <button
                type="button"
                onClick={onSwitchToManage}
                className="spark-btn-primary !px-3 !py-1.5 !text-xs"
              >
                + Add your first field
              </button>
            </div>
          ) : (
            <>
              {sectionGroups.map((group, groupIdx) => (
                <section
                  key={group.id}
                  className="spark-card p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold m-0">
                      {groupIdx + 1}. {group.name}
                    </h4>
                    <span
                      className="text-xs tab-num"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {group.fields.length}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {group.fields.map((field) => {
                      const kind = classifyPreviewControl(
                        field.typeName,
                        field.name,
                      );
                      const sampleChoices =
                        field.options.length > 0
                          ? field.options
                          : /bool|yes/i.test(field.typeName ?? "")
                            ? ["Yes", "No"]
                            : ["Option A", "Option B", "Option C"];

                      return (
                        <div key={field.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium leading-snug">
                              {field.name}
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
                              aria-label={`${field.name} numeric stepper preview`}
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
                                    key={`${field.id}-${opt}-${idx}`}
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
                                className="text-xs m-0"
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
                                className="text-xs m-0"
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
                              {field.placeholder ||
                                "Share shopper reactions, shelf notes, or highlights…"}
                            </div>
                          ) : (
                            <div
                              className="spark-input rounded-lg px-2.5 py-2 text-xs"
                              style={{ color: "var(--spark-text-meta)" }}
                            >
                              {field.placeholder || "Type response…"}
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
                    <h4 className="text-xs font-semibold m-0">Product samples</h4>
                    <span className="chip chip-sm chip-lime">Enabled</span>
                  </div>
                  <p
                    className="text-xs m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    BAs log sample counts per brand SKU from the workspace catalog
                    {perSkuSales ? " plus per-SKU units sold" : ""}.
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
                          <p className="text-xs font-medium m-0 truncate">{sku}</p>
                          {perSkuSales ? (
                            <p
                              className="text-xs m-0"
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
                          <span className="mono tab-num text-xs font-semibold">0</span>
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
    </div>
  );
};

const ManageFieldsModal: React.FC<{
  initialMode: ModalMode;
  templateId: string;
  templateName: string;
  eventTypeId: string;
  productSamples: boolean;
  layout: Record<string, unknown>;
  fields: ModalField[];
  sections: ModalSection[];
  fieldTypes: { id: string; name: string }[];
  onChanged: () => void;
  onClose: () => void;
}> = ({
  initialMode,
  templateId,
  templateName,
  eventTypeId,
  productSamples,
  layout,
  fields,
  sections,
  fieldTypes,
  onChanged,
  onClose,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [mode, setMode] = useState<ModalMode>(initialMode);
  const [commitRemove, isRemoving] =
    useMutation<RemoveCustomFieldMutationType>(RemoveCustomFieldMutation);
  const [commitCreate, isCreating] =
    useMutation<CreateCustomFieldMutationType>(CreateCustomFieldMutation);
  const [commitUpdateTemplate, isUpdatingTemplate] =
    useMutation<UpdateCustomRecapTemplateMutationType>(
      UpdateCustomRecapTemplateMutation,
    );
  const [commitMove, isMoving] =
    useMutation<MoveCustomFieldToSectionMutationType>(
      MoveCustomFieldToSectionMutation,
    );
  const [commitDeleteSection, isDeletingSection] =
    useMutation<DeleteRecapSectionMutationType>(DeleteRecapSectionMutation);

  const [sampledOn, setSampledOn] = useState(productSamples);
  const [perSkuSalesOn, setPerSkuSalesOn] = useState(
    Boolean(layout?.productSales),
  );

  const togglePerSkuSales = (next: boolean) => {
    setPerSkuSalesOn(next);
    commitUpdateTemplate({
      variables: {
        input: {
          id: templateId,
          name: templateName,
          eventTypeId,
          productSamples: sampledOn,
          layout: {
            ...layout,
            productSales: next,
          },
        },
      },
      onCompleted: (res) => {
        const payload = res.updateCustomRecapTemplate;
        if (payload?.success) {
          showAlert(
            next
              ? `Per-SKU units-sold capture ON for "${templateName}".`
              : `Per-SKU units-sold capture OFF for "${templateName}".`,
            "success",
          );
          onChanged();
        } else {
          setPerSkuSalesOn(!next);
          showAlert(
            payload?.message ?? "Couldn't update template.",
            "error",
          );
        }
      },
      onError: (err) => {
        setPerSkuSalesOn(!next);
        showAlert(`Update failed: ${err.message}`, "error");
      },
    });
  };

  const toggleProductSamples = (next: boolean) => {
    setSampledOn(next);
    commitUpdateTemplate({
      variables: {
        input: {
          id: templateId,
          name: templateName,
          eventTypeId,
          productSamples: next,
        },
      },
      onCompleted: (res) => {
        const payload = res.updateCustomRecapTemplate;
        if (payload?.success) {
          showAlert(
            next
              ? `Sampled-products tracking ON for "${templateName}".`
              : `Sampled-products tracking OFF for "${templateName}".`,
            "success",
          );
          onChanged();
        } else {
          setSampledOn(!next);
          showAlert(
            payload?.message ?? "Couldn't update template.",
            "error",
          );
        }
      },
      onError: (err) => {
        setSampledOn(!next);
        showAlert(`Update failed: ${err.message}`, "error");
      },
    });
  };

  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [confirmingSectionId, setConfirmingSectionId] = useState<
    string | null
  >(null);

  const busy =
    isRemoving ||
    isCreating ||
    isUpdatingTemplate ||
    isMoving ||
    isDeletingSection;
  useEscapeClose(true, onClose, {
    priority: LAYER_PRIORITY.SHEET,
    saving: busy,
  });
  useEscapeClose(Boolean(confirmingId), () => setConfirmingId(null), {
    priority: LAYER_PRIORITY.SHEET + 1,
    saving: isRemoving,
  });
  useEscapeClose(
    Boolean(confirmingSectionId),
    () => setConfirmingSectionId(null),
    {
      priority: LAYER_PRIORITY.SHEET + 1,
      saving: isDeletingSection,
    },
  );

  const fieldCountBySection = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of fields) {
      if (!f.sectionId) continue;
      counts.set(f.sectionId, (counts.get(f.sectionId) ?? 0) + 1);
    }
    return counts;
  }, [fields]);

  const moveField = (fieldId: string, sectionId: string) => {
    commitMove({
      variables: { input: { fieldId, sectionId } },
      onCompleted: (res) => {
        const payload = res.moveCustomFieldToSection;
        if (payload?.success) {
          showAlert("Field moved.", "success");
          onChanged();
        } else {
          showAlert(payload?.message ?? "Couldn't move field.", "error");
        }
      },
      onError: (err) => showAlert(`Move failed: ${err.message}`, "error"),
    });
  };

  const deleteSection = (sectionId: string, sectionName: string) => {
    commitDeleteSection({
      variables: { input: { sectionId } },
      onCompleted: (res) => {
        const payload = res.deleteRecapSection;
        if (payload?.success) {
          showAlert(`Deleted section "${sectionName}".`, "success");
          setConfirmingSectionId(null);
          onChanged();
        } else {
          showAlert(
            payload?.message ?? "Couldn't delete section.",
            "error",
          );
        }
      },
      onError: (err) =>
        showAlert(`Delete failed: ${err.message}`, "error"),
    });
  };

  const soleSectionId = sections.length === 1 ? sections[0].id : "";
  const [newName, setNewName] = useState("");
  const [newSectionId, setNewSectionId] = useState(soleSectionId);
  const [newTypeId, setNewTypeId] = useState("");
  const [newOptions, setNewOptions] = useState("");
  const [newRequired, setNewRequired] = useState(true);

  const newTypeName = (
    fieldTypes.find((ft) => ft.id === newTypeId)?.name ?? ""
  ).toLowerCase();
  const isChoiceType =
    newTypeName === "select" || newTypeName === "multiselect";
  const newOptionList = newOptions
    .split("\n")
    .map((o) => o.trim())
    .filter(Boolean);

  const addDisabled =
    isCreating ||
    !newName.trim() ||
    !newSectionId ||
    !newTypeId ||
    (isChoiceType && newOptionList.length === 0);

  const addField = () => {
    if (addDisabled) return;
    const label = newName.trim();
    commitCreate({
      variables: {
        input: {
          name: label,
          customRecapTemplateId: templateId,
          recapSectionId: newSectionId,
          customFieldTypeId: newTypeId,
          required: newRequired,
          options: isChoiceType ? newOptionList : [],
        },
      },
      onCompleted: (res) => {
        const payload = res.createCustomField;
        if (payload?.success) {
          showAlert(`Added "${label}" to "${templateName}".`, "success");
          setNewName("");
          setNewTypeId("");
          setNewOptions("");
          setNewRequired(true);
          onChanged();
        } else {
          showAlert(payload?.message ?? "Couldn't add field.", "error");
        }
      },
      onError: (err) => showAlert(`Add failed: ${err.message}`, "error"),
    });
  };

  const remove = (fieldId: string, fieldName: string) => {
    commitRemove({
      variables: {
        input: {
          id: fieldId,
          deleteValues: true,
        },
      },
      onCompleted: (res) => {
        const payload = res.removeCustomField;
        if (payload?.success) {
          showAlert(
            `Removed "${fieldName}" from "${templateName}".`,
            "success",
          );
          setConfirmingId(null);
          onChanged();
        } else {
          showAlert(payload?.message ?? "Remove failed.", "error");
        }
      },
      onError: (err) =>
        showAlert(`Remove failed: ${err.message}`, "error"),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.65)" }}
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="spark-card max-w-xl w-full max-h-[90vh] flex flex-col p-6 space-y-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p
              className="text-xs font-medium m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Recap template layout
            </p>
            <h2
              className="display text-xl font-bold mt-0.5 truncate"
              style={{ letterSpacing: "-0.02em" }}
            >
              {templateName}
            </h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close template modal"
            className="spark-btn-ghost !p-1.5 disabled:opacity-30 shrink-0"
          >
            <X size={15} strokeWidth={1.75} />
          </button>
        </div>

        <div className="shrink-0">
          <LeafTabs
            size="sm"
            ariaLabel="Template modal view"
            options={MODAL_MODE_TABS}
            value={mode}
            onChange={setMode}
          />
        </div>

        {mode === "preview" ? (
          <MobileFieldPreview
            templateName={templateName}
            fields={fields}
            sections={sections}
            productSamples={sampledOn}
            perSkuSales={perSkuSalesOn}
            onSwitchToManage={() => setMode("manage")}
          />
        ) : (
          <div className="space-y-4 overflow-y-auto pr-1">
            {/* Per-template product samples & sales toggles */}
            <div
              className="rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <InkSwitch
                checked={sampledOn}
                disabled={isUpdatingTemplate}
                onChange={toggleProductSamples}
                label="Track sampled products"
                title="When on, BAs see the per-SKU products-sampled section on this template's recap form."
                className="text-sm font-medium"
              />
              <span
                className={`chip chip-sm ${sampledOn ? "chip-lime" : "chip-muted"}`}
              >
                {isUpdatingTemplate ? "Saving…" : sampledOn ? "On" : "Off"}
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
                checked={perSkuSalesOn}
                disabled={isUpdatingTemplate}
                onChange={togglePerSkuSales}
                label="Log units sold per sampled product"
                title="When on, Check-In automatically shows a compact units-sold input for each sampled product so sales attribute 100% per SKU."
                className="text-sm font-medium"
              />
              <span
                className={`chip chip-sm ${perSkuSalesOn ? "chip-lime" : "chip-muted"}`}
              >
                {isUpdatingTemplate ? "Saving…" : perSkuSalesOn ? "On" : "Off"}
              </span>
            </div>

            <p className="text-xs m-0" style={{ color: "var(--spark-text-secondary)" }}>
              Removing a field also deletes any submitted values for it
              across every recap that used this template. Use this when a
              field was a mistake — don&apos;t use it as a value-correction tool.
            </p>

            <div className="space-y-2">
              {fields.length === 0 ? (
                <p
                  className="text-sm py-6 text-center"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  No fields on this template yet. Add one below to build the BA form.
                </p>
              ) : (
                fields.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl"
                    style={{
                      background: "var(--spark-surface-2)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate m-0">{f.name}</p>
                      <p
                        className="text-xs m-0 mt-0.5"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {f.required ? "Required · " : ""}
                        {f.typeName ? `${f.typeName} · ` : ""}id {f.id.slice(-6)}
                      </p>
                    </div>
                    {sections.length > 1 && (
                      <select
                        aria-label={`Move "${f.name}" to a different section`}
                        title="Move this field to another section"
                        value={f.sectionId}
                        disabled={isMoving}
                        onChange={(e) => {
                          const next = e.target.value;
                          if (next && next !== f.sectionId) moveField(f.id, next);
                        }}
                        className="spark-input rounded-lg px-2.5 py-1.5 text-xs shrink-0 max-w-[150px] disabled:opacity-50"
                      >
                        {sections.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    )}
                    {confirmingId === f.id ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmingId(null)}
                          disabled={isRemoving}
                          className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(f.id, f.name)}
                          disabled={isRemoving}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                          style={{
                            background: "var(--spark-badge-alert-bg, #c2410c)",
                            color: "#ffffff",
                          }}
                        >
                          {isRemoving ? "Removing…" : "Confirm remove"}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmingId(f.id)}
                        className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold shrink-0"
                        style={{
                          color: "var(--spark-flag-ink, #a8340f)",
                          borderColor: "rgba(239,90,42,0.4)",
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {sections.length > 0 && (
              <div
                className="rounded-xl p-3.5 space-y-2"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <p className="text-xs font-semibold m-0">Sections</p>
                <p
                  className="text-xs m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Sections are shared across this client&apos;s templates —
                  deleting one removes it everywhere.
                </p>
                {sections.map((s) => {
                  const count = fieldCountBySection.get(s.id) ?? 0;
                  const hasFields = count > 0;
                  return (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg"
                      style={{
                        background: "var(--spark-surface)",
                        border: "1px solid var(--spark-border)",
                      }}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate m-0">{s.name}</p>
                        <p
                          className="text-xs m-0 mt-0.5"
                          style={{ color: "var(--spark-text-meta)" }}
                        >
                          {hasFields
                            ? `${count} field${count === 1 ? "" : "s"} here`
                            : "Empty in this template"}
                        </p>
                      </div>
                      {confirmingSectionId === s.id ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmingSectionId(null)}
                            disabled={isDeletingSection}
                            className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSection(s.id, s.name)}
                            disabled={isDeletingSection}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                            style={{
                              background: "var(--spark-badge-alert-bg, #c2410c)",
                              color: "#ffffff",
                            }}
                          >
                            {isDeletingSection ? "Deleting…" : "Confirm delete"}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmingSectionId(s.id)}
                          disabled={hasFields}
                          className="spark-btn-ghost !px-3 !py-1.5 !text-xs font-semibold shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                          style={
                            hasFields
                              ? undefined
                              : {
                                  color: "var(--spark-flag-ink, #a8340f)",
                                  borderColor: "rgba(239,90,42,0.4)",
                                }
                          }
                          title={
                            hasFields
                              ? "Move or remove this section's fields first."
                              : `Delete section "${s.name}"`
                          }
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  );
                })}
                {confirmingSectionId && (
                  <p
                    className="text-xs m-0"
                    style={{ color: "var(--spark-flag-ink, #a8340f)" }}
                  >
                    Delete section &ldquo;
                    {sections.find((s) => s.id === confirmingSectionId)?.name ??
                      "section"}
                    &rdquo;? It&apos;ll be removed from this client&apos;s
                    templates.
                  </p>
                )}
              </div>
            )}

            {/* Add a field */}
            <div
              className="rounded-xl p-3.5 space-y-2.5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <p className="text-xs font-semibold m-0">Add a field</p>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") addField();
                }}
                placeholder="Field label (e.g. Products Sampled)"
                className="spark-input w-full rounded-lg px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {sections.length > 1 && (
                  <select
                    value={newSectionId}
                    onChange={(e) => setNewSectionId(e.target.value)}
                    className="spark-input w-full rounded-lg px-3 py-2 text-xs"
                  >
                    <option value="">Section…</option>
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  value={newTypeId}
                  onChange={(e) => setNewTypeId(e.target.value)}
                  className="spark-input w-full rounded-lg px-3 py-2 text-xs"
                >
                  <option value="">Field type…</option>
                  {fieldTypes.map((ft) => {
                    const n = (ft.name || "").toLowerCase();
                    const label =
                      n === "select"
                        ? "Dropdown (choose one)"
                        : n === "multiselect"
                          ? "Multi-select (choose any)"
                          : ft.name;
                    return (
                      <option key={ft.id} value={ft.id}>
                        {label}
                      </option>
                    );
                  })}
                </select>
              </div>
              {isChoiceType && (
                <div>
                  <textarea
                    value={newOptions}
                    onChange={(e) => setNewOptions(e.target.value)}
                    placeholder={"Options — one per line\nDetroit\nGrand Rapids\nLansing"}
                    rows={4}
                    className="spark-input w-full rounded-lg px-3 py-2 text-xs"
                  />
                  <p
                    className="text-xs mt-1 m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    One option per line · BAs will{" "}
                    {newTypeName === "multiselect"
                      ? "tick any that apply"
                      : "pick one"}
                    .
                  </p>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <InkSwitch
                  checked={newRequired}
                  onChange={setNewRequired}
                  label="Required"
                  title="Required: BAs can't submit a recap if this is blank."
                  className="text-xs font-medium"
                />
                <button
                  type="button"
                  onClick={addField}
                  disabled={addDisabled}
                  className="spark-btn-primary !px-4 !py-1.5 !text-xs"
                >
                  {isCreating ? "Adding…" : "+ Add field"}
                </button>
              </div>
              {sections.length === 1 && (
                <p
                  className="text-xs m-0"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Section: {sections[0].name}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default function SparkRecapTemplates() {
  return (
    <Layout>
      <Suspense fallback={<PanelSkeleton label="Loading recap templates" />}>
        <Inner />
      </Suspense>
    </Layout>
  );
}
