import React, { useEffect, useState } from "react";
import { useParams } from "react-router";
import { Check, Copy, Printer } from "lucide-react";
import { RecapDocument } from "@/recap/RecapDocument";
import { TenantBrandedRecap } from "@/recap/TenantBrandedRecap";
import { PublicPaperAppearanceGuard } from "@/public/PublicPaperAppearanceGuard";
import PublicDeadLink from "@/public/PublicDeadLink";
import { formatEventDate } from "@/utils/eventLabel";

interface SharedVisitPayload {
  ok: boolean;
  error?: string;
  message?: string;
  resourceType?: string;
  brandName?: string;
  visit?: {
    uuid: string;
    storeLabel: string;
    visitDate: string;
    samplesDistributed: number | null;
    consumersSampled: number | null;
    repObservedUnits: number | null;
  };
}

function apiBaseUrl(): string {
  const gql = (import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined) ?? "";
  try {
    return new URL(gql).origin;
  } catch {
    return "";
  }
}

function formatStat(val: number | null | undefined): string {
  if (val == null || !Number.isFinite(val)) return "—";
  return val.toLocaleString("en-US");
}

function formatConversion(
  units: number | null | undefined,
  sampled: number | null | undefined,
): string {
  if (
    units == null ||
    sampled == null ||
    !Number.isFinite(units) ||
    !Number.isFinite(sampled) ||
    sampled <= 0
  ) {
    return "—";
  }
  return `${((units / sampled) * 100).toFixed(1)}%`;
}

export const WorkspaceSharePublicPage: React.FC = () => {
  const { token = "" } = useParams<{ token: string }>();
  const [data, setData] = useState<SharedVisitPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`${apiBaseUrl()}/api/public/workspace-share/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const body = (await res.json()) as SharedVisitPayload;
        if (!cancelled) {
          setData(body);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setData({
            ok: false,
            message: "Unable to load this shared recap link right now.",
          });
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore clipboard error on restricted origins */
    }
  };

  if (loading) {
    return (
      <PublicPaperAppearanceGuard className="min-h-[100dvh]">
        <TenantBrandedRecap className="min-h-[100dvh]">
          <RecapDocument page>
            <div
              className="space-y-6 py-4"
              aria-busy="true"
              aria-label="Loading shared field recap"
            >
              <div className="space-y-2.5">
                <div className="skeleton-block" style={{ height: 12, width: 180 }} />
                <div className="skeleton-block" style={{ height: 36, width: "62%" }} />
                <div className="skeleton-block" style={{ height: 14, width: "38%" }} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="skeleton-block"
                    style={{ height: 82, borderRadius: 10 }}
                  />
                ))}
              </div>
            </div>
          </RecapDocument>
        </TenantBrandedRecap>
      </PublicPaperAppearanceGuard>
    );
  }

  if (!data?.ok) {
    return (
      <PublicPaperAppearanceGuard className="min-h-[100dvh]">
        <TenantBrandedRecap className="min-h-[100dvh]">
          <PublicDeadLink
            eyebrow="Shared Field Recap"
            title="This shared recap link is unavailable"
            message={
              data?.message ||
              "This link has expired or was revoked by the brand workspace."
            }
          />
        </TenantBrandedRecap>
      </PublicPaperAppearanceGuard>
    );
  }

  const visit = data.visit;
  const formattedDate = visit?.visitDate
    ? formatEventDate(visit.visitDate) || visit.visitDate
    : null;
  const conversionLabel = visit
    ? formatConversion(visit.repObservedUnits, visit.consumersSampled)
    : "—";

  return (
    <PublicPaperAppearanceGuard className="min-h-[100dvh]">
      <TenantBrandedRecap className="min-h-[100dvh]">
        <RecapDocument
          page
          status="APPROVED"
          brandName={data.brandName}
          actions={
            <div className="flex items-center gap-1.5 print:hidden">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check size={12} strokeWidth={1.75} aria-hidden="true" />
                    <span>Copied link</span>
                  </>
                ) : (
                  <>
                    <Copy size={12} strokeWidth={1.75} aria-hidden="true" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="spark-btn-ghost !py-1 !px-2.5 !text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer size={12} strokeWidth={1.75} aria-hidden="true" />
                <span>Print / Save PDF</span>
              </button>
            </div>
          }
        >
          <div
            data-testid="workspace-share-public-doc"
            className="space-y-6"
          >
            <div
              className="pb-5 space-y-2"
              style={{ borderBottom: "1px solid var(--spark-border)" }}
            >
              <p className="spark-section-kicker m-0">
                Approved field activation recap
              </p>
              <h1
                className="editorial-serif text-3xl sm:text-4xl font-semibold tracking-tight m-0"
                style={{ color: "var(--spark-text)" }}
              >
                {visit?.storeLabel || data.brandName || "Field Activation"}
              </h1>
              <p
                className="text-xs tab-num m-0"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                {[
                  data.brandName || null,
                  formattedDate ? `Visit date: ${formattedDate}` : null,
                  "Verified Visit",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>

            {visit ? (
              <div className="spark-kpi-band">
                <dl
                  className="grid grid-cols-2 sm:grid-cols-4 gap-px m-0"
                  style={{
                    background: "var(--spark-hairline, var(--spark-border))",
                  }}
                >
                  <div
                    className="p-4 sm:p-5"
                    style={{ background: "var(--spark-surface)" }}
                  >
                    <dt
                      className="text-xs font-medium"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Samples distributed
                    </dt>
                    <dd
                      className="m-0 mt-1.5 text-2xl sm:text-3xl font-semibold tab-num"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {formatStat(visit.samplesDistributed)}
                    </dd>
                  </div>
                  <div
                    className="p-4 sm:p-5"
                    style={{ background: "var(--spark-surface)" }}
                  >
                    <dt
                      className="text-xs font-medium"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Shoppers sampled
                    </dt>
                    <dd
                      className="m-0 mt-1.5 text-2xl sm:text-3xl font-semibold tab-num"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {formatStat(visit.consumersSampled)}
                    </dd>
                  </div>
                  <div
                    className="p-4 sm:p-5"
                    style={{ background: "var(--spark-surface)" }}
                  >
                    <dt
                      className="text-xs font-medium"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Observed units sold
                    </dt>
                    <dd
                      className="m-0 mt-1.5 text-2xl sm:text-3xl font-semibold tab-num"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {formatStat(visit.repObservedUnits)}
                    </dd>
                  </div>
                  <div
                    className="p-4 sm:p-5"
                    style={{ background: "var(--spark-surface)" }}
                  >
                    <dt
                      className="text-xs font-medium"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Observed conversion
                    </dt>
                    <dd
                      className="m-0 mt-1.5 text-2xl sm:text-3xl font-semibold tab-num"
                      style={{ color: "var(--spark-text)" }}
                    >
                      {conversionLabel}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : null}

            <p
              className="text-xs pt-2 m-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Shared from {data.brandName}&apos;s Spark workspace · Revocable read-only link
            </p>
          </div>
        </RecapDocument>
      </TenantBrandedRecap>
    </PublicPaperAppearanceGuard>
  );
};

export default WorkspaceSharePublicPage;
