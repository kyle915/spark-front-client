import React, { Suspense, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useLazyLoadQuery } from "react-relay/hooks";
import Layout from "@/layout/Layout";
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
  const readMins = Math.max(1, Math.round(m.body.split(/\s+/).filter(Boolean).length / 200));
  return (
    <div className="spark-card hov p-5 cursor-pointer" onClick={onOpen}>
      <div className="flex items-center justify-between mb-2">
        <span
          className="mono text-[10px]"
          style={{
            letterSpacing: "0.16em",
            color,
          }}
        >
          {kindLabel(m.kind).toUpperCase()}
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
          className="mono text-[10px]"
          style={{
            letterSpacing: "0.14em",
            color: "var(--spark-text-meta)",
          }}
        >
          ~{readMins} MIN READ
        </span>
      </div>
    </div>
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

  const kinds = useMemo(() => {
    const set = new Set<string>();
    modules.forEach((m) => set.add(m.kind));
    return Array.from(set).sort();
  }, [modules]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return modules.filter((m) => {
      if (kindFilter !== "all" && m.kind !== kindFilter) return false;
      if (!isAdmin && !m.published) return false;
      if (
        q &&
        !m.title.toLowerCase().includes(q) &&
        !m.body.toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [modules, kindFilter, search, isAdmin]);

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

      <div className="spark-card p-4 flex flex-wrap items-center gap-2">
        <span className="label-mini mr-2">KIND</span>
        <button
          onClick={() => setKindFilter("all")}
          className="chip chip-muted"
          style={
            kindFilter === "all"
              ? { outline: "1.5px solid currentColor" }
              : undefined
          }
        >
          All
        </button>
        {kinds.map((k) => (
          <button
            key={k}
            onClick={() => setKindFilter(k)}
            className="chip chip-lime"
            style={
              kindFilter === k
                ? { outline: "1.5px solid currentColor" }
                : undefined
            }
          >
            {kindLabel(k)}
          </button>
        ))}
        <span className="flex-1" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search modules…"
          className="rounded-xl text-xs"
          style={{
            padding: "0.45rem 0.9rem",
            background: "var(--spark-bg)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
            maxWidth: 220,
            outline: "none",
          }}
        />
      </div>

      {filtered.length === 0 ? (
        modules.length === 0 ? (
          isAdmin ? (
            <SparkEmptyState
              title="No modules yet"
              body='Build the first one on Manage — "Liquid Death · Brand 101" is a good start.'
            />
          ) : (
            <SparkEmptyState
              title="No modules yet"
              body="Your Ignite RMM hasn't published any training modules yet."
            />
          )
        ) : (
          <SparkEmptyState title="No modules match these filters." />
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
      <Suspense
        fallback={
          <div
            className="text-xs py-12"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Loading academy…
          </div>
        }
      >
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
