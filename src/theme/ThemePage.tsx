import { Suspense, useEffect, useMemo, useState } from "react";
import { Upload } from "lucide-react";
import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { useAuthStore } from "@/store/authStore";
import { useMutation } from "react-relay";
import useTenantTheme from "@/hooks/useTenantTheme";
import {
  TENANT_THEME_VARIABLES,
  buildThemeDefaults,
  type CssVariablesMap,
} from "@utils/tenantThemeConfig";
import { useColorScheme } from "./hook/useColorScheme";
import { ThemeVariableRow } from "./ThemeVariableRow";
import { ThemeLivePreview } from "./ThemeLivePreview";
import type { UpsertTenantThemeMutation as UpsertTenantThemeMutationType } from "@api/mutations/__generated__/UpsertTenantThemeMutation.graphql";
import { UpsertTenantThemeMutation } from "@/api/mutations/UpsertTenantThemeMutation";
import { useAlertStore } from "@/store/alertStore";

function diffCssVariables(
  base: CssVariablesMap,
  current: CssVariablesMap
): CssVariablesMap {
  const diff: CssVariablesMap = {};
  Object.keys(current).forEach((key) => {
    const baseValue = (base[key] ?? "").trim();
    const currentValue = (current[key] ?? "").trim();
    if (baseValue !== currentValue) {
      diff[key] = current[key] ?? "";
    }
  });
  return diff;
}

function applyCssVariablesToRoot(vars: CssVariablesMap) {
  const root = document.documentElement;
  Object.entries(vars).forEach(([key, value]) => {
    root.style.setProperty(key, value);
  });
}

// GraphQL calls below use raw fetch(), not Relay: updateTenant/getUploadUrl
// already work server-side but aren't in the local hand-patched
// schema_clients.graphql, and this app never does a full schema re-export
// (see spark-front-client conventions) — Relay codegen would fail on them.
function TenantLogoCard({
  tenantId,
  logoUrl,
  onLogoChange,
}: {
  tenantId?: string;
  logoUrl: string | null;
  onLogoChange: (url: string | null) => void;
}) {
  const { showAlert } = useAlertStore();
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!tenantId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const res = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `JWT ${localStorage.getItem("@token") ?? ""}`,
          },
          body: JSON.stringify({
            query: `query TenantLogo($id: ID!) { tenant(id: $id) { id image } }`,
            variables: { id: tenantId },
          }),
        });
        const json = await res.json();
        if (!cancelled) onLogoChange(json?.data?.tenant?.image ?? null);
      } catch {
        // Leave logoUrl as-is — the card just shows the current or empty state.
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tenantId, onLogoChange]);

  const onPickFile = async (file: File | null) => {
    if (!file || !tenantId) return;
    setUploading(true);
    try {
      const filePath = `tenant-logos/${tenantId}/${Date.now()}_${file.name}`;
      const uploadRes = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `query GetUploadUrl($filePath: String!, $contentType: String!) {
            getUploadUrl(filePath: $filePath, contentType: $contentType) { uploadUrl blobName }
          }`,
          variables: { filePath, contentType: file.type },
        }),
      });
      const uploadJson = await uploadRes.json();
      const uploadUrl = uploadJson?.data?.getUploadUrl?.uploadUrl;
      const blobName = uploadJson?.data?.getUploadUrl?.blobName;
      if (!uploadUrl || !blobName) {
        throw new Error(
          uploadJson?.errors?.[0]?.message ?? "Unable to get an upload URL."
        );
      }

      const putRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!putRes.ok) throw new Error("Failed to upload the logo to storage.");

      const updateRes = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `JWT ${localStorage.getItem("@token") ?? ""}`,
        },
        body: JSON.stringify({
          query: `mutation UpdateTenantLogo($input: UpdateTenantInput!) {
            updateTenant(input: $input) { success message tenant { id image } }
          }`,
          variables: { input: { id: tenantId, image: blobName } },
        }),
      });
      const updateJson = await updateRes.json();
      const result = updateJson?.data?.updateTenant;
      if (updateJson.errors?.length || !result?.success) {
        throw new Error(
          result?.message ?? updateJson.errors?.[0]?.message ?? "Unknown error"
        );
      }
      onLogoChange(result.tenant?.image ?? null);
      showAlert("Logo updated.", "success");
    } catch (e) {
      showAlert(`Logo upload failed: ${(e as Error).message}`, "error");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="spark-card p-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <div
            className="font-semibold text-sm"
            style={{ color: "var(--spark-text)" }}
          >
            Brand Logo
          </div>
          <div
            className="text-xs mt-0.5"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Shown on your public receipt/rebate pages and request forms.
          </div>
        </div>
        <div className="flex items-center gap-3">
          {loading ? (
            <span
              className="text-xs"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Loading…
            </span>
          ) : logoUrl ? (
            <img
              src={logoUrl}
              alt="Current logo"
              className="h-10 w-auto max-w-[160px] object-contain rounded-lg p-1"
              style={{
                border: "1px solid var(--spark-border)",
                background: "#FFFFFF",
              }}
            />
          ) : (
            <span
              className="text-xs"
              style={{ color: "var(--spark-text-meta)" }}
            >
              No logo uploaded yet
            </span>
          )}
          <label className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold gap-2 cursor-pointer">
            <Upload size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>
              {uploading
                ? "Uploading…"
                : logoUrl
                  ? "Replace logo"
                  : "Upload logo"}
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                e.target.value = "";
                void onPickFile(file);
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
}

type ThemeEditorContentProps = {
  tenantId?: string;
};

function ThemeEditorContent({ tenantId }: ThemeEditorContentProps) {
  const { tenantMeta, tenantSlug } = useAuthStore();
  const { colorScheme, setColorScheme } = useColorScheme("light");
  const { showAlert } = useAlertStore();
  const [commit, isInFlight] = useMutation<UpsertTenantThemeMutationType>(
    UpsertTenantThemeMutation
  );

  const [logoUrl, setLogoUrl] = useState<string | null>(
    tenantMeta?.logo ?? null
  );

  useEffect(() => {
    setLogoUrl(tenantMeta?.logo ?? null);
  }, [tenantId, tenantMeta?.logo]);

  // Load theme from DB
  const { theme } = useTenantTheme({
    tenantId,
    colorScheme,
    enabled: true,
  });

  const brandDisplayName = useMemo(() => {
    const rawSlug = tenantMeta?.requestUrlName || tenantSlug || "";
    if (rawSlug) {
      const formatted = rawSlug
        .split("-")
        .filter(Boolean)
        .filter((p) => !["ighn", "ig", "ign"].includes(p.toLowerCase()))
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
        .join(" ");
      if (formatted) return formatted;
    }
    return theme?.name?.trim() || "Brand Workspace";
  }, [tenantMeta?.requestUrlName, tenantSlug, theme?.name]);

  // Resolve base theme (defaults + DB overrides)
  const baseResolved = useMemo(() => {
    return buildThemeDefaults(colorScheme, theme);
  }, [colorScheme, theme]);

  // Editable draft (local state)
  const [draft, setDraft] = useState<CssVariablesMap>(() => baseResolved);

  // Reset draft if tenant, scheme, or remote theme changes
  useEffect(() => {
    setDraft(baseResolved);
  }, [baseResolved]);

  // Apply draft live to the document root
  useEffect(() => {
    applyCssVariablesToRoot(draft);
  }, [draft]);

  const onChangeVar = (key: string, value: string) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const onResetVar = (key: string) => {
    setDraft((prev) => ({ ...prev, [key]: baseResolved[key] ?? "" }));
  };

  const onResetAll = () => {
    setDraft(baseResolved);
  };

  const overridesDraft = diffCssVariables(baseResolved, draft);
  const hasChanges = Object.keys(overridesDraft).length > 0;

  const onSubmit = () => {
    commit({
      variables: {
        input: {
          tenantId: tenantId ?? "",
          colorScheme: colorScheme.toUpperCase() as "LIGHT" | "DARK",
          name: theme?.name ?? null,
          cssVariables: draft,
        },
      },
      onCompleted: (response) => {
        const result = response?.upsertTenantTheme;

        if (!result) {
          showAlert(
            "Unexpected response from server (empty payload).",
            "error"
          );
          return;
        }

        if (result.success) {
          showAlert(result.message ?? "Theme updated successfully", "success");
          return;
        }

        showAlert(result.message ?? "Error updating tenant theme", "error");
      },
      onError: (error) => {
        showAlert(
          error?.message
            ? `Error updating tenant theme: ${error.message}`
            : "Error updating tenant theme",
          "error"
        );
      },
    });
  };

  return (
    <div className="p-4 space-y-6">
      <SparkPageHeader
        eyebrow="Workspace"
        title="Theme Customization"
        support="Configure brand palette tokens and logo marks for public forms and recaps."
        action={
          <div className="flex items-center gap-2 flex-wrap">
            <div
              className="inline-flex rounded-[8px] p-0.5"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <button
                type="button"
                className="spark-press px-3 py-1 rounded-[6px] text-xs font-semibold cursor-pointer"
                style={
                  colorScheme === "light"
                    ? {
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                      }
                    : { color: "var(--spark-text-secondary)" }
                }
                onClick={() => setColorScheme("light")}
                disabled={isInFlight}
              >
                Light
              </button>
              <button
                type="button"
                className="spark-press px-3 py-1 rounded-[6px] text-xs font-semibold cursor-pointer"
                style={
                  colorScheme === "dark"
                    ? {
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                      }
                    : { color: "var(--spark-text-secondary)" }
                }
                onClick={() => setColorScheme("dark")}
                disabled={isInFlight}
              >
                Dark
              </button>
            </div>

            <button
              type="button"
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold disabled:opacity-45"
              onClick={onResetAll}
              disabled={!hasChanges || isInFlight}
            >
              Reset all
            </button>

            <button
              type="button"
              className="spark-btn-primary !py-1.5 !px-3.5 !text-xs"
              disabled={!hasChanges || isInFlight}
              onClick={onSubmit}
            >
              {isInFlight ? "Saving…" : "Save changes"}
            </button>
          </div>
        }
      />

      <TenantLogoCard
        tenantId={tenantId}
        logoUrl={logoUrl}
        onLogoChange={setLogoUrl}
      />

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(340px,0.75fr)] gap-6 items-start">
        {/* Editor */}
        <div className="space-y-4">
          <div className="spark-card p-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div
                  className="font-semibold text-sm"
                  style={{ color: "var(--spark-text)" }}
                >
                  Theme Variables
                </div>
                <div
                  className="text-xs mt-0.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Accepted values include <code className="mono">oklch()</code>,{" "}
                  <code className="mono">hsl()</code>,{" "}
                  <code className="mono">#hex</code>, etc.
                </div>
              </div>
              <span
                className="text-xs tab-num"
                style={{ color: "var(--spark-text-secondary)" }}
              >
                Changes:{" "}
                <span
                  className="font-semibold"
                  style={{ color: "var(--spark-text)" }}
                >
                  {Object.keys(overridesDraft).length}
                </span>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {TENANT_THEME_VARIABLES.map((key) => (
              <ThemeVariableRow
                key={key}
                variableKey={key}
                value={draft[key] ?? ""}
                defaultValue={baseResolved[key] ?? ""}
                onChange={(k, v) => onChangeVar(k, v)}
                onReset={(k) => onResetVar(k)}
              />
            ))}
          </div>
        </div>

        {/* Preview */}
        <div className="space-y-4 xl:sticky xl:top-4">
          <ThemeLivePreview
            draft={draft}
            colorScheme={colorScheme}
            logoUrl={logoUrl}
            brandName={brandDisplayName}
          />
        </div>
      </div>
    </div>
  );
}

const CustomThemeContent = () => {
  const { tenantId } = useAuthStore();
  if (!tenantId) {
    return (
      <div className="p-6">
        <div className="spark-studio-banner is-error">
          <span>Select a workspace to customize theme tokens.</span>
        </div>
      </div>
    );
  }
  return (
    <Suspense
      fallback={
        <div className="p-4">
          <PanelSkeleton label="Loading workspace theme" />
        </div>
      }
    >
      <ThemeEditorContent tenantId={tenantId ?? ""} />
    </Suspense>
  );
};

export default function ThemeEditorPage() {
  return (
    <Layout>
      <Suspense
        fallback={
          <div className="p-4">
            <PanelSkeleton label="Loading workspace theme" />
          </div>
        }
      >
        <CustomThemeContent />
      </Suspense>
    </Layout>
  );
}
