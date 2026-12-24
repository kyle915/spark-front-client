import type { CSSProperties, ReactNode } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { TenantThemeQuery } from "@/api/queries/TenantThemeQuery";
import type { TenantThemeQuery as TenantThemeQueryType } from "@api/queries/__generated__/TenantThemeQuery.graphql";
import { useAuthStore } from "@/store/authStore";
import type { CssVariablesMap } from "@/utils/tenantThemeConfig";

/**
 * Scoped tenant brand for public + client recaps.
 * Applies DaisyUI tokens on a wrapper only — never documentElement —
 * so admin chrome stays Spark lime.
 */
export function TenantBrandedRecap({
  cssVariables,
  primary,
  children,
  className,
}: {
  cssVariables?: CssVariablesMap | null;
  primary?: string | null;
  children: ReactNode;
  className?: string;
}) {
  const style: CSSProperties = {
    ...(cssVariables ?? {}),
    ["--recap-brand" as string]:
      primary || cssVariables?.["--color-primary"] || "#171a1c",
    ["--recap-brand-ink" as string]:
      cssVariables?.["--color-primary-content"] || "#ffffff",
    ["--recap-heading" as string]: "#171a1c",
    ["--recap-bg" as string]: "#ffffff",
    ["--recap-surface" as string]: "#ffffff",
    ["--recap-text" as string]: "#171a1c",
    ["--recap-muted" as string]: "#5b6469",
    ["--recap-faint" as string]: "#6b7479",
    ["--recap-border" as string]: "#e1e5e6",
  };
  return (
    <div className={className} style={style} data-recap-brand="tenant">
      {children}
    </div>
  );
}

export function ClientTenantRecapBrand({ children }: { children: ReactNode }) {
  const tenantId = useAuthStore((s) => s.tenantId);
  const data = useLazyLoadQuery<TenantThemeQueryType>(
    TenantThemeQuery,
    { tenantId: tenantId ?? "", scheme: "LIGHT" },
    { fetchPolicy: "store-or-network" },
  );
  const vars = (data.tenantTheme?.cssVariables ?? null) as CssVariablesMap | null;
  return (
    <TenantBrandedRecap
      cssVariables={vars}
      primary={vars?.["--color-primary"]}
    >
      {children}
    </TenantBrandedRecap>
  );
}
