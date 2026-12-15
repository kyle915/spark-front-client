import React, { Suspense, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import { BookOpen, Clock, Search, X } from "lucide-react";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import { LeafTabs, type LeafTabOption } from "@/motion/LeafTabs";
import SparkPageHeader from "@/shared/SparkPageHeader";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkEmptyState from "@/shared/SparkEmptyState";
import { useAuthStore } from "@/store/authStore";
import useSparkRole from "@/hooks/useSparkRole";
import { AcademyModulesAdminQuery } from "@/api/queries/AcademyModulesAdminQuery";
import type { AcademyModulesAdminQuery as AcademyModulesAdminQueryType } from "@api/queries/__generated__/AcademyModulesAdminQuery.graphql";
import { kindColor, kindLabel } from "@/lib/academy";

type ModuleRow = {
  uuid: string;
  title: string;
  kind: string;
  body: string;
  order: number;
  published: boolean;
};

const Card: React.FC<{
  m: ModuleRow;
  onOpen: () => void;
}> = ({ m, onOpen }) => {
  const color = kindColor(m.kind);
  const readMins = Math.max(
    1,
    Math.round(m.body.split(/\s+/).filter(Boolean).length / 200),
  );
  return (
    <button
      type="button"
      onClick={onOpen}
      className="spark-card hov p-5 cursor-pointer text-left w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--spark-lime)]"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span
          className="inline-flex items-center gap-1.5 text-xs font-medium"
          style={{ color }}
        >
          <BookOpen size={13} strokeWidth={1.75} aria-hidden="true" />
          <span>{kindLabel(m.kind)}</span>
        </span>
        {m.published ? (
          <span className="chip chip-lime">PUBLISHED</span>
        ) : (
          <span className="chip chip-muted">DRAFT</span>
        )}
      </div>
      <h3
        className="display text-lg font-bold mb-1"
        style={{ letterSpacing: "-0.02em" }}
      >
        {m.title}
      </h3>
      <div className="flex items-center justify-between mt-4">
        <span
          className="inline-flex items-center gap-1.5 text-xs tab-num"
          style={{ color: "var(--spark-text-meta)" }}
        >
          <Clock size={12} strokeWidth={1.75} aria-hidden="true" />
          <span>~{readMins} min read</span>
        </span>
      </div>
    </button>
  );
};

const AcademyInner: React.FC<{ tenantId: string; isAdmin: boolean }> = ({
  tenantId,
  isAdmin,
}) => {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | string>("all");

  const data = useLazyLoadQuery<AcademyModulesAdminQueryType>(
    AcademyModulesAdminQuery,
    { filters: { tenantId } },
    { fetchPolicy: "store-and-network" },
  );

  const modules = useMemo<ModuleRow[]>(
    () =>
      (data.academyModulesAdmin ?? [])
        .filter((m): m is NonNullable<typeof m> => Boolean(m))
        .map((m) => ({
          uuid: String(m.uuid),
          title: m.title,
          kind: m.kind,
          body: m.body,
          order: m.order,
          published: m.published,
        }))
        .sort((a, b) => a.order - b.order),
    [data],
  );

  const visibleBase = useMemo(
    () => (isAdmin ? modules : modules.filter((m) => m.published)),
    [modules, isAdmin],
  );

  const kindOptions = useMemo<readonly LeafTabOption<string>[]>(() => {
    const counts = new Map<string, number>();
    for (const m of visibleBase) {
      counts.set(m.kind, (counts.get(m.kind) ?? 0) + 1);
    }
    const sortedKinds = Array.from(counts.keys()).sort();
    return [
      { key: "all", label: "All", count: visibleBase.length },
      ...sortedKinds.map((k) => ({
        key: k,
        label: kindLabel(k),
        count: counts.get(k) ?? 0,
      })),
    ];
  }, [visibleBase]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return visibleBase.filter((m) => {
      if (kindFilter !== "all" && m.kind !== kindFilter) return false;
      if (
        q &&
        !m.title.toLowerCase().includes(q) &&
        !m.body.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [visibleBase, kindFilter, search]);

  return (
    <div className="space-y-6 max-w-5xl">
      <SparkPageHeader
        eyebrow={`Legacy Reference Notes · ${filtered.length.toLocaleString("en-US")} module${filtered.length === 1 ? "" : "s"}`}
        title="Brand Training Modules"
        support="Public BA Brand Hubs, Shopper FAQs, AI Brand Coach, and Readiness Quizzes now live in Brand Kit → Training & Quiz."
        action={
          <div className="flex items-center gap-2">
            <SparkPrimaryButton onClick={() => navigate("/brand-kit?tab=training")}>
              Open Brand Training Hub
            </SparkPrimaryButton>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => navigate("/academy/manage")}
                className="rounded-xl px-3.5 py-2 text-xs font-semibold cursor-pointer"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                Legacy modules
              </button>
            ) : null}
          </div>
        }
      />

      <div className="spark-card p-4 flex flex-wrap items-center gap-3">
        <span
          className="text-xs font-medium"
          style={{ color: "var(--spark-text-meta)" }}
        >
          Kind
        </span>
        <LeafTabs<string>
          size="sm"
          ariaLabel="Filter modules by kind"
          value={kindFilter}
          onChange={setKindFilter}
          options={kindOptions}
          className="flex-wrap"
        />
        <span className="flex-1" />
        <div className="relative">
          <Search
            size={13}
            strokeWidth={1.75}
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2"
            style={{ color: "var(--spark-text-meta)" }}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search modules…"
            aria-label="Search training modules"
            className="spark-input rounded-lg pl-8 pr-7 py-1.5 text-xs"
            style={{ maxWidth: 220 }}
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded cursor-pointer"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <X size={12} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {filtered.length === 0 ? (
        modules.length === 0 ? (
          isAdmin ? (
            <SparkEmptyState
              illustration="academy"
              title="No modules yet"
              body='Build the first one on Manage — "Liquid Death · Brand 101" is a good start.'
            />
          ) : (
            <SparkEmptyState
              illustration="academy"
              title="No modules yet"
              body="Your Ignite RMM hasn't published any training modules yet."
            />
          )
        ) : (
          <SparkEmptyState
            illustration="academy"
            illustrationSize="sm"
            title="No modules match these filters."
          />
        )
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((m) => (
            <Card
              key={m.uuid}
              m={m}
              onOpen={() => navigate(`/academy/${m.uuid}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default function SparkAcademy() {
  const { tenantId } = useAuthStore();
  const { isAdmin } = useSparkRole();

  return (
    <Layout>
      <Suspense fallback={<PanelSkeleton label="Loading training modules" />}>
        {tenantId ? (
          <AcademyInner tenantId={tenantId} isAdmin={isAdmin} />
        ) : (
          <div
            className="text-xs py-12"
            style={{ color: "var(--spark-text-meta)" }}
          >
            No tenant selected.
          </div>
        )}
      </Suspense>
    </Layout>
  );
}
