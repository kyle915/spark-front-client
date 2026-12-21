import { useEffect, useState, Suspense, lazy } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  CalendarClock,
  CalendarRange,
  Circle,
  ClipboardList,
  CreditCard,
  Diamond,
  DollarSign,
  FlaskConical,
  HelpCircle,
  LayoutGrid,
  ListChecks,
  MapPin,
  Package,
  Palette,
  Plug,
  ShieldCheck,
  Star,
  Store,
  Tags,
  Truck,
  Upload,
  UsersRound,
} from "lucide-react";
import Layout from "@/layout/Layout";
import { shouldShowMultiAgencySidebarLinks } from "@/layout/clientSidebarNav";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import ErrorBoundary from "@/components/ErrorBoundary";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { InkSwitch } from "@/motion/InkSwitch";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import useLinkedSheetUrl from "@/hooks/useLinkedSheetUrl";
import LinkedSheetIntegrationPanel from "@/components/integrations/LinkedSheetIntegrationPanel";

const AdminAiSpendCard = lazy(
  () => import("@/components/settings/AdminAiSpendCard"),
);
import { MyPreferencesQuery } from "@/api/queries/MyPreferencesQuery";
import type { MyPreferencesQuery as MyPreferencesQueryType } from "@api/queries/__generated__/MyPreferencesQuery.graphql";
import { SetMyPreferencesMutation } from "@/api/mutations/SetMyPreferencesMutation";
import type { SetMyPreferencesMutation as SetMyPreferencesMutationType } from "@api/mutations/__generated__/SetMyPreferencesMutation.graphql";

/**
 * Spark v2 — Settings (Workspace).
 * Wireframe: spark-demo/index.html lines 2488-2510.
 */

const ACTIVATION_TYPES = [
  { id: "retail", label: "Retail Sampling", Icon: LayoutGrid },
  { id: "onprem", label: "On-Premise", Icon: Circle },
  { id: "event", label: "Event", Icon: Diamond },
] as const;

const TZ_OPTIONS = [
  "America/Chicago",
  "America/New_York",
  "America/Denver",
  "America/Los_Angeles",
  "America/Phoenix",
];

// Shape of the opaque `prefs` JSON blob returned by myPreferences.
// The backend types it as a plain JSON scalar (TS `any`), so we cast
// at the boundary and apply our own defaults defensively for any key
// the user hasn't saved yet.
interface ActivationPrefs {
  retail: boolean;
  onprem: boolean;
  event: boolean;
}
interface UserPrefs {
  timezone?: string;
  currency?: string;
  activations?: Partial<ActivationPrefs>;
}

const DEFAULT_TZ = "America/Chicago";
const DEFAULT_CURRENCY = "USD ($)";
const DEFAULT_ACTIVATIONS: ActivationPrefs = {
  retail: true,
  onprem: true,
  event: true,
};

interface DirectoryLink {
  label: string;
  description: string;
  to: string;
  Icon: React.ComponentType<{
    className?: string;
    size?: number;
    strokeWidth?: number;
    style?: React.CSSProperties;
  }>;
  multiAgencyOnly?: boolean;
}

const ADMIN_DIRECTORY_GROUPS: ReadonlyArray<{
  title: string;
  links: readonly DirectoryLink[];
}> = [
  {
    title: "Brand & appearance",
    links: [
      {
        label: "Brand Kit",
        description: "SKUs, talking points, MSRP & prep sheets",
        to: "/brand-kit",
        Icon: Palette,
      },
      {
        label: "Brand Theme",
        description: "Colors, logos & public portal styling",
        to: "/customize-theme",
        Icon: Palette,
      },
    ],
  },
  {
    title: "Templates & catalogs",
    links: [
      {
        label: "Recap Templates",
        description: "Custom recap forms and question sets",
        to: "/recaps/templates",
        Icon: Star,
      },
      {
        label: "Products",
        description: "Brand SKU list and product details",
        to: "/products/products-list",
        Icon: Package,
      },
      {
        label: "Locations",
        description: "Markets, cities & town directory",
        to: "/catalogs/locations/list",
        Icon: MapPin,
      },
      {
        label: "Retailers",
        description: "Retailer banners and chain records",
        to: "/catalogs/retailers/list",
        Icon: Store,
      },
      {
        label: "Store names",
        description: "Combine duplicate store name spellings",
        to: "/catalogs/store-names",
        Icon: ListChecks,
      },
      {
        label: "Distributors",
        description: "Distributor accounts and catalog",
        to: "/catalogs/distributors/list",
        Icon: Truck,
      },
      {
        label: "Event Types",
        description: "Activation event type definitions",
        to: "/catalogs/event-types/list",
        Icon: CalendarRange,
      },
      {
        label: "Product Types",
        description: "Product category classifications",
        to: "/catalogs/product-types/list",
        Icon: Tags,
      },
      {
        label: "Request Types",
        description: "Intake request type options",
        to: "/catalogs/request-types/list",
        Icon: ClipboardList,
      },
    ],
  },
  {
    title: "Clients & team",
    links: [
      {
        label: "Clients",
        description: "Brand workspaces and client records",
        to: "/clients",
        Icon: Building2,
      },
      {
        label: "Team",
        description: "Internal admins and staff accounts",
        to: "/team",
        Icon: UsersRound,
      },
      {
        label: "Workspace & Agencies",
        description: "Multi-agency partners and sharing rules",
        to: "/workspace",
        Icon: Building2,
        multiAgencyOnly: true,
      },
    ],
  },
  {
    title: "Imports & operations",
    links: [
      {
        label: "Bulk Upload",
        description: "Import multiple requests from a spreadsheet",
        to: "/requests/bulk-upload",
        Icon: Upload,
      },
      {
        label: "Provider CSV Imports",
        description: "Ingest external agency CSV files",
        to: "/imports",
        Icon: Upload,
        multiAgencyOnly: true,
      },
      {
        label: "Inventory & Kits",
        description: "Sample stock, demo kits & storage tracking",
        to: "/inventory",
        Icon: Package,
      },
    ],
  },
  {
    title: "Billing & finance",
    links: [
      {
        label: "Billing & Invoices",
        description: "Invoices, billing history & payment status",
        to: "/billing",
        Icon: DollarSign,
      },
      {
        label: "Plans & Usage",
        description: "Workspace plan tier and seat usage",
        to: "/plans-billing",
        Icon: CreditCard,
      },
      {
        label: "Finance Queue",
        description: "Unmatched costs and proof exceptions",
        to: "/finance-queue",
        Icon: ShieldCheck,
        multiAgencyOnly: true,
      },
      {
        label: "Demo Costs",
        description: "Actual cost per activation and rate rollups",
        to: "/demo-costs",
        Icon: DollarSign,
        multiAgencyOnly: true,
      },
    ],
  },
  {
    title: "Integrations & AI",
    links: [
      {
        label: "Calendar Sync",
        description: "Connect and manage Google Calendar sync",
        to: "/settings/calendar",
        Icon: CalendarClock,
      },
      {
        label: "AI Connector",
        description: "MCP access, Google Sheets sync & webhooks",
        to: "/ai-connector",
        Icon: Plug,
      },
      {
        label: "AI Knowledge Base",
        description: "Help articles, knowledge gaps & embeddings",
        to: "/help-knowledge",
        Icon: BookOpen,
      },
    ],
  },
  {
    title: "System & support",
    links: [
      {
        label: "System Health",
        description: "API health, email delivery & AI usage",
        to: "/system-health",
        Icon: Activity,
      },
      {
        label: "Legal Acceptances",
        description: "Terms of service acceptance audit trail",
        to: "/legal-acceptances",
        Icon: ShieldCheck,
      },
      {
        label: "Setup Guide",
        description: "Onboarding checklist and workspace setup",
        to: "/setup-guide",
        Icon: BookOpen,
      },
      {
        label: "Help",
        description: "Guides, FAQs and support resources",
        to: "/help",
        Icon: HelpCircle,
      },
      {
        label: "Sandbox",
        description: "Fictional brand preview for admins",
        to: "/sandbox",
        Icon: FlaskConical,
      },
    ],
  },
];

/**
 * Editable row for the per-tenant linked Google Sheet.
 *
 * Backed by tenant.linkedSheetUrl on the backend via useLinkedSheetUrl
 * (replaces the per-device localStorage we used to ship). Admins can
 * paste a new URL or clear the existing one without round-tripping
 * the Master Tracker config modal.
 */
const LinkedSheetRow: React.FC = () => {
  const { url, setUrl, saving } = useLinkedSheetUrl();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [draft, setDraft] = useState(url);
  const [editing, setEditing] = useState(false);

  // Resync when the backend value lands (or the user opens the page
  // on a different device).
  useEffect(() => {
    setDraft(url);
  }, [url]);

  const save = async () => {
    const res = await setUrl(draft);
    if (res.ok) {
      showAlert(
        draft.trim() ? "Linked sheet saved." : "Linked sheet cleared.",
        "success",
      );
      setEditing(false);
    } else {
      showAlert(res.message || "Couldn't save sheet link.", "error");
    }
  };

  return (
    <div className="py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[200px]">
          <p className="text-sm font-medium m-0">Linked Google Sheet</p>
          <p
            className="text-xs truncate m-0 mt-0.5"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {url
              ? "Brand-specific tracker mirror — visible to every teammate on every device."
              : "Not set. Paste your team's Google Sheets URL below."}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {url && !editing && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold no-underline inline-flex items-center gap-1"
            >
              <span>Open</span>
              <ArrowUpRight size={13} strokeWidth={1.75} aria-hidden="true" />
            </a>
          )}
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold cursor-pointer"
          >
            {editing ? "Cancel" : url ? "Edit" : "Set up"}
          </button>
        </div>
      </div>
      {editing && (
        <div className="pt-3 flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/…"
            className="spark-input flex-1 rounded-lg px-3.5 py-2 text-sm focus:outline-none"
            autoFocus
          />
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="spark-btn-primary !py-2 !px-4 !text-xs font-semibold"
            style={{ opacity: saving ? 0.5 : 1 }}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      )}
    </div>
  );
};

function SparkSettingsBody() {
  const { tenantMeta, tenantId, workspaceRole } = useAuthStore();
  const { isAdmin, isClient } = useSparkRole();
  const showAlert = useAlertStore((s) => s.showAlert);
  const showMultiAgencyLinks = shouldShowMultiAgencySidebarLinks({
    isClient,
    workspaceRole,
  });

  // Backend is the source of truth for per-user prefs. Load once, then
  // hold the three fields in local state for snappy controlled inputs;
  // each change is partial-saved back via setMyPreferences.
  const data = useLazyLoadQuery<MyPreferencesQueryType>(
    MyPreferencesQuery,
    {},
    { fetchPolicy: "store-or-network" },
  );
  const prefs = (data.myPreferences.prefs ?? {}) as UserPrefs;

  const [tzSel, setTzSel] = useState(() => prefs.timezone ?? DEFAULT_TZ);
  const [curSel, setCurSel] = useState(
    () => prefs.currency ?? DEFAULT_CURRENCY,
  );
  const [enabled, setEnabled] = useState<ActivationPrefs>(() => ({
    ...DEFAULT_ACTIVATIONS,
    ...(prefs.activations ?? {}),
  }));

  const [commit] = useMutation<SetMyPreferencesMutationType>(
    SetMyPreferencesMutation,
  );

  // Partial-save a single pref key. The backend shallow-merges, so we
  // only send the field that changed. Optimistic local state already
  // reflects the new value; we just surface a toast on failure (and a
  // quiet confirmation on success).
  const savePref = (patch: UserPrefs) => {
    commit({
      variables: { input: { prefs: patch } },
      onCompleted: (resp) => {
        const r = resp.setMyPreferences;
        if (r?.success) {
          showAlert("Settings saved.", "success");
        } else {
          showAlert(r?.message || "Couldn't save settings.", "error");
        }
      },
      onError: (e) => {
        showAlert(e.message || "Couldn't save settings.", "error");
      },
    });
  };

  const onTzChange = (value: string) => {
    setTzSel(value);
    savePref({ timezone: value });
  };
  const onCurrencyChange = (value: string) => {
    setCurSel(value);
    savePref({ currency: value });
  };
  const onToggleActivation = (id: keyof ActivationPrefs) => {
    setEnabled((e) => {
      const next = { ...e, [id]: !e[id] };
      savePref({ activations: next });
      return next;
    });
  };

  const slug = tenantMeta?.requestUrlName ?? "—";
  const displayName = slug
    .split("-")
    .filter(Boolean)
    .filter((p) => !["ighn", "ig", "ign"].includes(p.toLowerCase()))
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join(" ");

  const readOnlyFieldStyle: React.CSSProperties = {
    background: "var(--spark-surface-2, var(--spark-bg))",
    color: "var(--spark-text-meta)",
    cursor: "default",
  };

  return (
    <div className="space-y-6">
      {/* Workspace card */}
      <div className="spark-card p-6 space-y-5">
        {isAdmin ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs m-0" style={{ color: "var(--spark-text-meta)" }}>
              Workspace name and slug are managed on the brand client record.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={
                  tenantId
                    ? `/clients/${encodeURIComponent(tenantId)}`
                    : "/clients"
                }
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold no-underline inline-flex items-center gap-1"
              >
                <span>Client profile</span>
                <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
              </Link>
              <Link
                to="/customize-theme"
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold no-underline inline-flex items-center gap-1"
              >
                <span>Customize theme</span>
                <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : null}

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="label-mini block mb-1.5">Workspace name</label>
            <input
              className="spark-input w-full rounded-lg px-3.5 py-2.5 text-sm focus:outline-none"
              style={readOnlyFieldStyle}
              value={displayName}
              readOnly
              aria-readonly="true"
              title="Managed in your brand client record"
            />
          </div>
          <div>
            <label className="label-mini block mb-1.5">Slug</label>
            <input
              className="spark-input w-full rounded-lg px-3.5 py-2.5 text-sm focus:outline-none"
              style={readOnlyFieldStyle}
              value={slug}
              readOnly
              aria-readonly="true"
              title="Managed in your brand client record"
            />
          </div>
          <div>
            <label className="label-mini block mb-1.5">Time zone</label>
            <select
              className="spark-input w-full rounded-lg px-3.5 py-2.5 text-sm focus:outline-none cursor-pointer"
              value={tzSel}
              onChange={(e) => onTzChange(e.target.value)}
            >
              {TZ_OPTIONS.map((tz) => (
                <option key={tz}>{tz}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-mini block mb-1.5">Currency</label>
            <select
              className="spark-input w-full rounded-lg px-3.5 py-2.5 text-sm focus:outline-none cursor-pointer"
              value={curSel}
              onChange={(e) => onCurrencyChange(e.target.value)}
            >
              <option>USD ($)</option>
              <option>CAD ($)</option>
              <option>EUR (€)</option>
            </select>
          </div>
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--spark-border)" }} />

        <div>
          <h3 className="font-semibold text-sm mb-1">Activation types</h3>
          <div className="divide-y divide-[var(--spark-border)]">
            {ACTIVATION_TYPES.map((t) => {
              const id = t.id as keyof ActivationPrefs;
              return (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <t.Icon
                      size={15}
                      strokeWidth={1.75}
                      aria-hidden
                      className="shrink-0"
                      style={{ color: "var(--spark-text-secondary)" }}
                    />
                    <span className="text-sm font-medium truncate">
                      {t.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span
                      className="text-xs"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {enabled[id] ? "Enabled" : "Disabled"}
                    </span>
                    <InkSwitch
                      checked={enabled[id]}
                      onChange={() => onToggleActivation(id)}
                      ariaLabel={`${t.label} activation type`}
                      size="md"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Integrations card */}
      <div className="spark-card p-6">
        <h3 className="font-semibold text-sm mb-2">Integrations</h3>
        <div className="divide-y divide-[var(--spark-border)]">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="flex-1 min-w-[200px]">
              <p className="text-sm font-medium m-0">Google Calendar</p>
              <p
                className="text-xs m-0 mt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Sync scheduled events into Google Calendar.
              </p>
            </div>
            <Link
              to="/settings/calendar"
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold no-underline shrink-0 inline-flex items-center gap-1"
            >
              <span>Manage</span>
              <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            <div className="flex-1 min-w-[200px]">
              <p className="text-sm font-medium m-0">
                AI Connector (MCP) &amp; Outbound Webhooks
              </p>
              <p
                className="text-xs m-0 mt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Connect Claude / ChatGPT and send signed webhooks (recap.approved, request.created, shelf.oos_detected) to HubSpot, Klaviyo, Airtable, or Zapier.
              </p>
            </div>
            <Link
              to="/ai-connector"
              className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold no-underline shrink-0 inline-flex items-center gap-1"
            >
              <span>Configure</span>
              <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>

          {isAdmin ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="flex-1 min-w-[200px]">
                  <p className="text-sm font-medium m-0">
                    Brand Theme &amp; Public Page Styling
                  </p>
                  <p
                    className="text-xs m-0 mt-0.5"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Customize brand colors and logo styling applied to public rebate, request, and report links.
                  </p>
                </div>
                <Link
                  to="/customize-theme"
                  className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold no-underline shrink-0 inline-flex items-center gap-1"
                >
                  <span>Customize</span>
                  <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="flex-1 min-w-[200px]">
                  <p className="text-sm font-medium m-0">
                    Legal Acceptances &amp; Compliance Audit
                  </p>
                  <p
                    className="text-xs m-0 mt-0.5"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Review which admin and brand users have accepted the Terms of Service and export compliance CSVs.
                  </p>
                </div>
                <Link
                  to="/legal-acceptances"
                  className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold no-underline shrink-0 inline-flex items-center gap-1"
                >
                  <span>View Audit</span>
                  <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div className="flex-1 min-w-[200px]">
                  <p className="text-sm font-medium m-0">
                    Sample Brand Sandbox (Admin Preview)
                  </p>
                  <p
                    className="text-xs m-0 mt-0.5"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Internal admin-only preview using fictional brand and store data ahead of future public launch.
                  </p>
                </div>
                <Link
                  to="/sandbox"
                  className="spark-btn-ghost !py-1.5 !px-3 !text-xs font-semibold no-underline shrink-0 inline-flex items-center gap-1"
                >
                  <span>Open Sandbox</span>
                  <ArrowRight size={13} strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>

              <div className="py-3.5">
                <Suspense
                  fallback={<PanelSkeleton label="Loading AI usage breakdown" />}
                >
                  <AdminAiSpendCard />
                </Suspense>
              </div>
            </>
          ) : null}

          {/* Google Sheet append observability — last sync, errors, REQ link */}
          <div className="py-3.5">
            <Suspense
              fallback={<PanelSkeleton label="Loading integration status" />}
            >
              <LinkedSheetIntegrationPanel />
            </Suspense>
          </div>

          {/* Linked Google Sheet for this tenant. */}
          <LinkedSheetRow />
        </div>
      </div>

      {/* Admin & workspace pages directory */}
      {isAdmin ? (
        <div
          className="spark-card rounded-[14px] p-6 space-y-5"
          aria-label="Admin and workspace pages"
        >
          <div>
            <h3 className="font-semibold text-sm m-0">
              Admin &amp; workspace pages
            </h3>
            <p
              className="text-xs m-0 mt-0.5"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Jump directly to catalogs, billing, integrations, and workspace tools.
            </p>
          </div>

          <div className="space-y-5">
            {ADMIN_DIRECTORY_GROUPS.map((group) => {
              const links = group.links.filter(
                (link) => !link.multiAgencyOnly || showMultiAgencyLinks,
              );
              if (links.length === 0) return null;
              return (
                <div key={group.title} className="space-y-2">
                  <h4
                    className="text-xs font-medium m-0"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {group.title}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {links.map((link) => (
                      <Link
                        key={link.to}
                        to={link.to}
                        className="group flex items-start gap-2.5 rounded-[8px] px-3 py-2.5 no-underline transition-colors hover:bg-[var(--spark-surface-2)]"
                        style={{
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text)",
                        }}
                      >
                        <link.Icon
                          size={15}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          className="shrink-0 mt-0.5"
                          style={{ color: "var(--spark-text-secondary)" }}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium truncate">
                            {link.label}
                          </span>
                          <span
                            className="block text-xs truncate mt-0.5"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            {link.description}
                          </span>
                        </span>
                        <ArrowRight
                          size={13}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          className="shrink-0 mt-1 opacity-55 transition-opacity group-hover:opacity-100"
                        />
                      </Link>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function SparkSettings() {
  return (
    <Layout>
      <div className="space-y-6 max-w-5xl">
        <SparkPageHeader
          title="Workspace settings"
          support="Manage workspace identity, time zone, currency, and automated sheet/digest behavior."
        />

        <nav
          aria-label="Settings sections"
          className="flex flex-wrap items-center gap-1.5"
        >
          <Link
            to="/settings"
            aria-current="page"
            className="chip chip-sm chip-lime no-underline"
          >
            Workspace
          </Link>
          <Link
            to="/settings/calendar"
            className="chip chip-sm chip-muted no-underline hover:opacity-85"
          >
            Calendar sync
          </Link>
          <Link
            to="/customize-theme"
            className="chip chip-sm chip-muted no-underline hover:opacity-85"
          >
            Brand theme
          </Link>
          <Link
            to="/legal-acceptances"
            className="chip chip-sm chip-muted no-underline hover:opacity-85"
          >
            Legal acceptances
          </Link>
        </nav>

        <ErrorBoundary
          fallback={
            <div
              className="spark-card p-6 text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Couldn&apos;t load workspace settings. Reload the page to try again.
            </div>
          }
        >
          <Suspense
            fallback={<PanelSkeleton label="Loading workspace settings" />}
          >
            <SparkSettingsBody />
          </Suspense>
        </ErrorBoundary>
      </div>
    </Layout>
  );
}
