import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import CheckinQr from "@/components/pages/walkups/CheckinQr";
import Layout from "@/layout/Layout";
import { useAlertStore } from "@/store/alertStore";
import { useAuthStore } from "@/store/authStore";
import { runWorkspacePreview, saveFieldMarkets } from "./adminOpsClient";
import {
  WIZARD_STEPS,
  countCatalogCsv,
  deriveCodePrefix,
  parseLabelSwaps,
  parseLaunchFieldMarkets,
  slugifyBrand,
  stepLabel,
  validateLabelSwaps,
  validateSlug,
  type WizardStep,
} from "./launchWizard";

/**
 * Inline GraphQL POST helper. Use this when we don't have / don't want
 * to thread a Relay mutation through the codegen pipeline. Kept here
 * because the wizard is admin-only and called rarely (once per brand
 * onboarding).
 */
async function gqlPost<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const json = await executeAuthenticatedGraphQL<T>(query, variables);
  if (json.errors?.length) {
    throw new Error(json.errors.map((e) => e.message).join("; "));
  }
  return json.data as T;
}

type DonorOption = {
  templateId: number;
  templateName: string;
  tenantName: string;
  tenantSlug: string | null;
  eventType: string;
  fieldCount: number;
};

type PreviewField = {
  name: string;
  type: string;
  required: boolean;
  options: string[];
  fromCatalog: boolean;
};
type PreviewSection = { name: string; fields: PreviewField[] };
type PreviewProductField = { name: string; options: string[]; donorOptions: string[] };
type PreviewSwapChange = { kind: string; field: string; before: string; after: string };
type LaunchPreview = {
  slug: string;
  existingTenant: { name: string } | null;
  existingCheckinCode: string | null;
  checkinUrl: string;
  sparkFormUrl: string;
  sections: PreviewSection[];
  photoBuckets: { name: string; helper: string | null; min: number | null }[];
  locationMode: string;
  catalogCount: number;
  errors: string[];
  productFields: PreviewProductField[];
  swapChanges: PreviewSwapChange[];
  warnings: string[];
};

type LaunchResult = {
  tenantId: string;
  tenantUuid: string;
  tenantSlug: string;
  requestUrlName: string | null;
  logoUrl: string | null;
  checkinCode: string;
  checkinUrl: string;
  sparkFormUrl: string;
  tenantName: string;
  setupConfirmations: string[];
  setupWarnings: string[];
};

type Draft = {
  name: string;
  slug: string;
  brandColor: string;
  logoUrl: string;
  donorTemplateId: string;
  newTemplateName: string;
  labelSwaps: string;
  catalogCsv: string;
  shopifyJson: string;
  codePrefix: string;
  primaryContactName: string;
  primaryContactEmail: string;
  primaryContactPhone: string;
  rmmEmail: string;
  notes: string;
  linkedSheetUrl: string;
  seedPreview: boolean;
  configureMarkets: boolean;
  fieldMarketsText: string;
};

const inputStyle: React.CSSProperties = {
  background: "var(--spark-bg)",
  border: "1px solid var(--spark-border)",
  borderRadius: 12,
  padding: "0.75rem 0.95rem",
  color: "var(--spark-text)",
  fontSize: "0.9rem",
  outline: "none",
  width: "100%",
  fontFamily: "Space Grotesk, sans-serif",
};

export default function SparkNewClient() {
  const navigate = useNavigate();
  const showAlert = useAlertStore((s) => s.showAlert);
  const [step, setStep] = useState<WizardStep>("basics");
  const [donors, setDonors] = useState<DonorOption[]>([]);
  const [preview, setPreview] = useState<LaunchPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [launched, setLaunched] = useState<LaunchResult | null>(null);
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [draftingWebsite, setDraftingWebsite] = useState(false);
  const [draft, setDraft] = useState<Draft>({
    name: "",
    slug: "",
    brandColor: "#14160f",
    logoUrl: "",
    donorTemplateId: "",
    newTemplateName: "",
    labelSwaps: "",
    catalogCsv: "",
    shopifyJson: "",
    codePrefix: "",
    primaryContactName: "",
    primaryContactEmail: "",
    primaryContactPhone: "",
    rmmEmail: "",
    notes: "",
    linkedSheetUrl: "",
    seedPreview: false,
    configureMarkets: false,
    fieldMarketsText: "",
  });

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));

  const handleAutoDraftFromWebsite = async () => {
    const cleanUrl = websiteUrl.trim();
    if (!cleanUrl || draftingWebsite) return;
    setDraftingWebsite(true);
    try {
      const data = await gqlPost<{
        draftBrandKitFromWebsite: {
          success: boolean;
          message: string;
          brandName: string;
          brandSummary: string;
          talkingPoints: string;
          targetMsrp: string | null;
          suggestedSkus: string[];
          competitors: string[];
        };
      }>(
        `mutation DraftBrandFromWebsite($websiteUrl: String!, $brandName: String) {
          draftBrandKitFromWebsite(websiteUrl: $websiteUrl, brandName: $brandName) {
            success message brandName brandSummary talkingPoints targetMsrp suggestedSkus competitors
          }
        }`,
        { websiteUrl: cleanUrl, brandName: draft.name.trim() || null },
      );
      const out = data.draftBrandKitFromWebsite;
      if (!out?.success) {
        showAlert(out?.message || "Could not research that website URL.", "warning");
        return;
      }
      setDraft((prev) => {
        const nextName = prev.name.trim() || out.brandName || "";
        const nextSlug = prev.slug.trim() || slugifyBrand(nextName);
        const skuCsv =
          !prev.catalogCsv.trim() && out.suggestedSkus.length > 0
            ? "name\n" + out.suggestedSkus.map((s) => `"${s.replace(/"/g, '""')}"`).join("\n")
            : prev.catalogCsv;
        const noteLines = [
          out.brandSummary ? `Summary: ${out.brandSummary}` : "",
          out.targetMsrp ? `Target MSRP: $${out.targetMsrp}` : "",
          out.talkingPoints ? `Talking Points:\n${out.talkingPoints}` : "",
          out.competitors.length ? `Shelf Competitors: ${out.competitors.join(", ")}` : "",
        ].filter(Boolean);
        return {
          ...prev,
          name: nextName,
          slug: nextSlug,
          catalogCsv: skuCsv,
          notes: prev.notes.trim() || noteLines.join("\n\n"),
        };
      });
      showAlert(
        `Auto-filled brand basics${out.suggestedSkus.length ? ` and ${out.suggestedSkus.length} SKUs` : ""} from ${cleanUrl}.`,
        "success",
      );
    } catch (err) {
      showAlert(err instanceof Error ? err.message : "Website auto-build failed.", "error");
    } finally {
      setDraftingWebsite(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    gqlPost<{ tenantLaunchDonors: DonorOption[] }>(
      `query LaunchDonors { tenantLaunchDonors {
        templateId templateName tenantName tenantSlug eventType fieldCount
      } }`,
      {},
    )
      .then((data) => {
        if (!cancelled) setDonors(data.tenantLaunchDonors ?? []);
      })
      .catch(() => {
        if (!cancelled) setDonors([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const slugError = useMemo(
    () => (draft.slug ? validateSlug(draft.slug) : null),
    [draft.slug],
  );
  const swapError = useMemo(
    () => validateLabelSwaps(draft.labelSwaps),
    [draft.labelSwaps],
  );
  const catalogRows = useMemo(
    () => countCatalogCsv(draft.catalogCsv),
    [draft.catalogCsv],
  );
  const parsedFieldMarkets = useMemo(
    () => parseLaunchFieldMarkets(draft.fieldMarketsText),
    [draft.fieldMarketsText],
  );
  const stepIndex = WIZARD_STEPS.indexOf(step);

  const launchVariables = () => ({
    input: {
      name: draft.name.trim(),
      slug: draft.slug.trim().toLowerCase(),
      brandColor: draft.brandColor || null,
      logoUrl: draft.logoUrl.trim() || null,
      donorTemplateId: draft.donorTemplateId || null,
      newTemplateName: draft.newTemplateName.trim() || null,
      labelSwaps: parseLabelSwaps(draft.labelSwaps),
      catalogCsv: draft.catalogCsv.trim() || null,
      shopifyJson: draft.shopifyJson.trim() || null,
      codePrefix:
        draft.codePrefix.trim() ||
        deriveCodePrefix(draft.slug, draft.name) ||
        null,
    },
  });

  const runPreview = async () => {
    if (!draft.name.trim()) return showAlert("Brand name is required.", "warning");
    if (slugError) return showAlert(slugError, "warning");
    if (swapError) return showAlert(swapError, "warning");
    setPreviewing(true);
    try {
      const data = await gqlPost<{
        previewTenantLaunch: {
          success: boolean;
          message: string;
          preview: LaunchPreview | null;
        };
      }>(
        `mutation PreviewLaunch($input: TenantLaunchInput!) {
          previewTenantLaunch(input: $input) {
            success message
            preview {
              slug existingTenant { name } existingCheckinCode checkinUrl
              sparkFormUrl locationMode catalogCount errors
              sections { name fields { name type required options fromCatalog } }
              photoBuckets { name helper min }
              productFields { name options donorOptions }
              swapChanges { kind field before after }
              warnings
            }
          }
        }`,
        launchVariables(),
      );
      const result = data.previewTenantLaunch;
      if (!result.success || !result.preview) {
        throw new Error(result.message || "Preview failed.");
      }
      setPreview(result.preview);
      showAlert("Preview ready — nothing was written yet.", "success");
    } catch (err) {
      showAlert(`Preview failed: ${(err as Error).message}`, "error");
    } finally {
      setPreviewing(false);
    }
  };

  const onLaunch = async () => {
    if (launching) return;
    if (!preview) {
      showAlert("Run the preview first so you can see the form before it goes live.", "warning");
      return;
    }
    setLaunching(true);
    try {
      const data = await gqlPost<{
        launchTenant: {
          success: boolean;
          message: string;
          checkinCode: string | null;
          checkinUrl: string | null;
          sparkFormUrl: string | null;
          tenant: {
            id: string;
            uuid?: string | null;
            name: string;
            slug?: string | null;
            requestUrlName?: string | null;
            image?: string | null;
            checkinCode?: string | null;
          } | null;
          catalogCreated: number;
          catalogReused: number;
          warnings: string[];
        };
      }>(
        `mutation LaunchTenant($input: TenantLaunchInput!) {
          launchTenant(input: $input) {
            success message checkinCode checkinUrl sparkFormUrl
            catalogCreated catalogReused warnings
            tenant { id uuid name slug requestUrlName image checkinCode }
          }
        }`,
        launchVariables(),
      );
      const result = data.launchTenant;
      if (!result.success || !result.tenant || !result.checkinCode) {
        throw new Error(result.message || "Launch failed.");
      }
      const tenantId = result.tenant.id;
      const setupConfirmations: string[] = [];
      const setupWarnings: string[] = [];

      // Primary contact invite reuses the existing invite flow.
      let inviteNote = "";
      if (draft.primaryContactEmail.trim()) {
        const cleanPrimaryEmail = draft.primaryContactEmail.trim();
        try {
          const [firstName, ...rest] = draft.primaryContactName.trim().split(/\s+/);
          const invite = await gqlPost<{ inviteUser: { success: boolean; message: string } }>(
            `mutation Invite($input: InviteUserInput!) {
              inviteUser(input: $input) { success message }
            }`,
            {
              input: {
                email: cleanPrimaryEmail,
                firstName: firstName || null,
                lastName: rest.join(" ") || null,
                role: "client",
                tenantId,
              },
            },
          );
          if (invite.inviteUser.success) {
            inviteNote = ` Invite sent to ${cleanPrimaryEmail}.`;
            setupConfirmations.push(`Primary contact invited: ${cleanPrimaryEmail}.`);
          } else {
            const msg = `Invite did not send to ${cleanPrimaryEmail}: ${invite.inviteUser.message} — invite manually from People.`;
            inviteNote = ` ${msg}`;
            setupWarnings.push(msg);
          }
        } catch (err) {
          const msg = `Invite did not send to ${cleanPrimaryEmail}: ${(err as Error).message} — invite manually from People.`;
          inviteNote = ` ${msg}`;
          setupWarnings.push(msg);
        }
      }

      // Persist AI-drafted or edited Brand Kit talking points & notes.
      const cleanNotes = draft.notes.trim();
      if (cleanNotes) {
        try {
          await gqlPost<{
            setBaProductNotes: { notes: string; hasMaterial: boolean };
          }>(
            `mutation LaunchSetBrandKitNotes($tenantId: ID!, $notes: String!) {
              setBaProductNotes(tenantId: $tenantId, notes: $notes) {
                notes
                hasMaterial
              }
            }`,
            { tenantId, notes: cleanNotes },
          );
          setupConfirmations.push("Brand Kit summary, talking points & notes saved.");
        } catch (err) {
          setupWarnings.push(
            `Brand Kit notes could not be saved: ${(err as Error).message} — update in Brand Kit.`,
          );
        }
      }

      // Persist default RMM routing: locate existing tenant user or invite, then assign via setDefaultExternalRmm.
      const cleanRmmEmail = draft.rmmEmail.trim();
      if (cleanRmmEmail) {
        try {
          const findTenantUserIdByEmail = async (): Promise<string | null> => {
            const found = await gqlPost<{
              users?: {
                edges?: Array<{
                  node?: { id: string; email?: string | null } | null;
                } | null>;
              } | null;
            }>(
              `query FindLaunchRmmUser($filters: UserFiltersInput) {
                users(filters: $filters, first: 5) {
                  edges {
                    node { id email }
                  }
                }
              }`,
              { filters: { tenantId, email: cleanRmmEmail } },
            );
            const match = (found.users?.edges ?? [])
              .map((e) => e?.node)
              .find(
                (n): n is { id: string; email?: string | null } =>
                  Boolean(n?.id) &&
                  (!n?.email ||
                    n.email.trim().toLowerCase() === cleanRmmEmail.toLowerCase()),
              );
            return match?.id ?? null;
          };

          let rmmUserId = await findTenantUserIdByEmail();
          let rmmInvited = false;
          const alreadyInvitedAsPrimary =
            cleanRmmEmail.toLowerCase() ===
            draft.primaryContactEmail.trim().toLowerCase();

          if (!rmmUserId && !alreadyInvitedAsPrimary) {
            const rmmInvite = await gqlPost<{
              inviteUser: { success: boolean; message: string };
            }>(
              `mutation InviteDefaultRmm($input: InviteUserInput!) {
                inviteUser(input: $input) { success message }
              }`,
              {
                input: {
                  email: cleanRmmEmail,
                  role: "client",
                  tenantId,
                },
              },
            );
            if (rmmInvite.inviteUser?.success) {
              rmmInvited = true;
              rmmUserId = await findTenantUserIdByEmail();
            } else {
              setupWarnings.push(
                `Default RMM invite did not send for ${cleanRmmEmail}: ${rmmInvite.inviteUser?.message || "unknown error"}.`,
              );
            }
          }

          if (rmmUserId) {
            const rmmAssign = await gqlPost<{
              setDefaultExternalRmm: { success: boolean; message: string };
            }>(
              `mutation LaunchSetDefaultExternalRmm($input: SetDefaultExternalRmmInput!) {
                setDefaultExternalRmm(input: $input) {
                  success
                  message
                }
              }`,
              { input: { tenantId, userId: rmmUserId } },
            );
            if (rmmAssign.setDefaultExternalRmm?.success) {
              setupConfirmations.push(
                rmmInvited
                  ? `Default RMM invited & assigned: ${cleanRmmEmail}.`
                  : `Default RMM assigned: ${cleanRmmEmail}.`,
              );
            } else {
              setupWarnings.push(
                `Could not assign ${cleanRmmEmail} as default RMM: ${rmmAssign.setDefaultExternalRmm?.message || "unknown error"} — finish in People → Notifications & Routing.`,
              );
            }
          } else if (rmmInvited) {
            setupConfirmations.push(
              `Default RMM invite sent to ${cleanRmmEmail} — finish routing assignment in People → Notifications & Routing.`,
            );
          }
        } catch (err) {
          setupWarnings.push(
            `Default RMM setup for ${cleanRmmEmail} did not complete: ${(err as Error).message} — finish in People → Notifications & Routing.`,
          );
        }
      }

      // Persist linked Google Sheet to backend (SetLinkedSheetMutation) + localStorage fallback.
      const cleanSheetUrl = draft.linkedSheetUrl.trim();
      if (cleanSheetUrl) {
        try {
          const sheetResp = await gqlPost<{
            setLinkedSheet: { success: boolean; message: string };
          }>(
            `mutation SetLinkedSheet($input: SetLinkedSheetInput!) {
              setLinkedSheet(input: $input) {
                success
                message
                tenant { id linkedSheetUrl }
              }
            }`,
            { input: { tenantId, sheetUrl: cleanSheetUrl } },
          );
          if (sheetResp.setLinkedSheet?.success) {
            setupConfirmations.push("Linked Google Sheet saved to workspace.");
          } else {
            setupWarnings.push(
              `Linked Google Sheet did not save to backend: ${sheetResp.setLinkedSheet?.message || "unknown error"} — update in Settings.`,
            );
          }
        } catch (err) {
          setupWarnings.push(
            `Linked Google Sheet did not save to backend: ${(err as Error).message} — update in Settings.`,
          );
        }
        try {
          localStorage.setItem(
            `@spark.linkedSheet.url/${tenantId}`,
            cleanSheetUrl,
          );
        } catch {
          /* ignore quota */
        }
      }

      // Optional: persist initial Field Marketing markets (best-effort, non-blocking).
      if (draft.configureMarkets && parsedFieldMarkets.length > 0) {
        try {
          const savedMarkets = await saveFieldMarkets(tenantId, parsedFieldMarkets);
          setupConfirmations.push(
            `Configured ${savedMarkets.length || parsedFieldMarkets.length} Field Marketing market${(savedMarkets.length || parsedFieldMarkets.length) === 1 ? "" : "s"}.`,
          );
        } catch (err) {
          setupWarnings.push(
            `Default Field Marketing markets could not be saved: ${(err as Error).message} — finish in Account & Billing.`,
          );
        }
      }

      // Optional: seed outbound-suppressed preview data (best-effort, non-blocking).
      if (draft.seedPreview) {
        try {
          await runWorkspacePreview({
            tenantId,
            mode: "seed",
            apply: true,
          });
          setupConfirmations.push(
            "Seeded outbound-suppressed preview data (zero emails or alerts sent).",
          );
        } catch (err) {
          setupWarnings.push(
            `Preview data could not be seeded: ${(err as Error).message} — retry from Account & Billing.`,
          );
        }
      }

      const resolvedSlug =
        result.tenant.slug?.trim() || draft.slug.trim().toLowerCase();
      setLaunched({
        tenantId,
        tenantUuid: result.tenant.uuid ? String(result.tenant.uuid) : tenantId,
        tenantSlug: resolvedSlug,
        requestUrlName: result.tenant.requestUrlName ?? resolvedSlug,
        logoUrl: result.tenant.image ?? (draft.logoUrl.trim() || null),
        checkinCode: result.checkinCode,
        checkinUrl:
          result.checkinUrl ??
          `https://client.igniteproductions.co/checkin/${result.checkinCode}`,
        sparkFormUrl:
          result.sparkFormUrl ??
          `https://client.igniteproductions.co/spark-form/${resolvedSlug}`,
        tenantName: result.tenant.name,
        setupConfirmations,
        setupWarnings,
      });
      const allWarnings = [...result.warnings, ...setupWarnings];
      const warningNote = allWarnings.length ? ` ${allWarnings.join(" ")}` : "";
      showAlert(
        `${result.tenant.name} is live.${inviteNote}${warningNote}`,
        allWarnings.length ? "warning" : "success",
      );
    } catch (err) {
      showAlert(`Couldn't launch ${draft.name}: ${(err as Error).message}`, "error");
    } finally {
      setLaunching(false);
    }
  };

  const onCatalogFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    if (file.name.toLowerCase().endsWith(".json")) set("shopifyJson", text);
    else set("catalogCsv", text);
  };

  const next = () => {
    switch (step) {
      case "basics":
        if (!draft.name.trim()) return showAlert("Brand name is required.", "warning");
        if (slugError) return showAlert(slugError, "warning");
        setStep("template");
        return;
      case "template":
        if (swapError) return showAlert(swapError, "warning");
        setStep("catalog");
        return;
      case "catalog":
        setStep("walkup");
        return;
      case "walkup":
        setStep("review");
        return;
      case "review":
        return;
      default: {
        const _exhaustive: never = step;
        throw new Error(`Unknown wizard step: ${_exhaustive}`);
      }
    }
  };

  const back = () => {
    const idx = WIZARD_STEPS.indexOf(step);
    if (idx > 0) setStep(WIZARD_STEPS[idx - 1]);
  };

  return (
    <Layout>
      <div className="space-y-6 max-w-3xl" style={{ paddingBottom: "6rem" }}>
        <div>
          <p className="mono text-[10px]" style={{ letterSpacing: "0.18em", color: "var(--spark-text-meta)" }}>
            ONBOARDING · NEW BRAND
          </p>
          <h1 className="display text-4xl font-bold mt-2" style={{ letterSpacing: "-0.04em" }}>
            Launch a client
          </h1>
          <p className="mt-2" style={{ color: "var(--spark-text-meta)" }}>
            Launch a new client workspace with defaults, recap template, and
            brand kit. Preview everything before it goes live — requests stay
            Pending and recaps still need admin approval.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {WIZARD_STEPS.map((s, i) => (
            <button
              key={s}
              type="button"
              onClick={() => i < stepIndex && setStep(s)}
              className="mono text-[10px] px-3 py-2 rounded-full"
              style={{
                letterSpacing: "0.12em",
                background: s === step ? "var(--spark-lime)" : "var(--spark-card)",
                color: s === step ? "var(--spark-on-accent)" : "rgba(var(--spark-ink-rgb),0.6)",
                border: "1px solid var(--spark-border)",
              }}
            >
              {i + 1} · {stepLabel(s).toUpperCase()}
            </button>
          ))}
        </div>

        {launched ? (
          <div className="spark-card p-6 space-y-4">
            <p className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: "var(--spark-lime)" }}>
              LIVE · {launched.tenantName.toUpperCase()}
            </p>
            <p className="text-sm" style={{ color: "var(--spark-text-secondary)" }}>
              Standing walk-up code <strong>{launched.checkinCode}</strong> — minted
              once and never rotated. Share the link or QR with the field team.
            </p>
            <CheckinQr url={launched.checkinUrl} downloadName={`${launched.checkinCode}-checkin-qr.png`} />
            <div className="space-y-1 text-sm">
              <p>Check-in: <a href={launched.checkinUrl} target="_blank" rel="noreferrer" style={{ color: "var(--spark-lime)" }}>{launched.checkinUrl}</a></p>
              <p>Request form: <a href={launched.sparkFormUrl} target="_blank" rel="noreferrer" style={{ color: "var(--spark-lime)" }}>{launched.sparkFormUrl}</a></p>
            </div>
            {launched.setupConfirmations.length > 0 ? (
              <div
                className="rounded-xl p-3.5 space-y-1 text-xs"
                style={{
                  background: "var(--spark-surface-2, rgba(128,128,128,0.06))",
                  border: "1px solid var(--spark-border)",
                }}
              >
                <p className="label-mini m-0">POST-LAUNCH SETUP</p>
                <ul className="m-0 pl-4 space-y-0.5" style={{ color: "var(--spark-text-secondary)" }}>
                  {launched.setupConfirmations.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {launched.setupWarnings.length > 0 ? (
              <ul className="m-0 pl-4 space-y-1 text-xs" style={{ color: "var(--spark-orange)" }}>
                {launched.setupWarnings.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                data-testid="launch-open-workspace-btn"
                onClick={() => {
                  useAuthStore
                    .getState()
                    .setTenant(
                      launched.tenantUuid || launched.tenantId,
                      launched.tenantId,
                      launched.logoUrl,
                      launched.requestUrlName,
                      launched.tenantSlug,
                      launched.checkinCode,
                    );
                  navigate("/");
                }}
                className="px-5 py-3 rounded-2xl text-sm font-semibold cursor-pointer"
                style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
              >
                Open Brand Workspace →
              </button>
              <Link
                to={`/clients/${launched.tenantId}?tab=billing`}
                data-testid="launch-open-billing-link"
                className="px-5 py-3 rounded-2xl text-sm font-semibold inline-flex items-center"
                style={{
                  background: "transparent",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                Account &amp; Billing / Markets →
              </Link>
              <button
                type="button"
                onClick={() => navigate("/clients")}
                className="px-5 py-3 rounded-2xl text-sm font-semibold cursor-pointer"
                style={{
                  background: "transparent",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {step === "basics" && (
              <div className="spark-card p-6 space-y-5">
                <p className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: "var(--spark-lime)" }}>01 · BRAND BASICS</p>
                <div
                  className="rounded-2xl p-4 space-y-2.5"
                  style={{
                    background: "var(--spark-surface-2, rgba(128,128,128,0.06))",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <p className="mono text-[10px] m-0" style={{ letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}>
                    1-CLICK AI BRAND ONBOARDING
                  </p>
                  <p className="text-xs m-0" style={{ color: "var(--spark-text-secondary)" }}>
                    Paste the brand&apos;s website URL to auto-draft its name, starter SKU catalog, target MSRP, talking points, and shelf competitors.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="url"
                      style={{ ...inputStyle, flex: "1 1 260px", padding: "0.6rem 0.85rem" }}
                      value={websiteUrl}
                      onChange={(e) => setWebsiteUrl(e.target.value)}
                      placeholder="https://yourbrand.com"
                      aria-label="Brand website URL"
                    />
                    <button
                      type="button"
                      disabled={draftingWebsite || !websiteUrl.trim()}
                      onClick={() => void handleAutoDraftFromWebsite()}
                      className="px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                      }}
                    >
                      {draftingWebsite ? "Researching website…" : "Auto-fill from URL"}
                    </button>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label-mini block mb-1.5">Brand name *</label>
                    <input style={inputStyle} value={draft.name} onChange={(e) => {
                      const name = e.target.value;
                      set("name", name);
                      if (!draft.slug || draft.slug === slugifyBrand(draft.name)) set("slug", slugifyBrand(name));
                    }} placeholder="Acme Beverage Co." required />
                  </div>
                  <div>
                    <label className="label-mini block mb-1.5">Exact slug *</label>
                    <input style={inputStyle} value={draft.slug} onChange={(e) => set("slug", e.target.value)} placeholder="acme-beverage" />
                    {slugError && <p className="text-xs mt-1" style={{ color: "var(--spark-orange)" }}>{slugError}</p>}
                    <p className="mono text-[10px] mt-1" style={{ color: "var(--spark-text-meta)" }}>RESOLVED EXACTLY — NEVER A SUBSTRING MATCH.</p>
                  </div>
                  <div>
                    <label className="label-mini block mb-1.5">Logo URL (optional)</label>
                    <input style={inputStyle} value={draft.logoUrl} onChange={(e) => set("logoUrl", e.target.value)} placeholder="https://…/logo.svg" />
                  </div>
                  <div>
                    <label className="label-mini block mb-1.5">Brand color</label>
                    <div className="flex items-center gap-2">
                      <input type="color" value={draft.brandColor} onChange={(e) => set("brandColor", e.target.value)} style={{ width: 44, height: 44, background: "transparent", border: "1px solid var(--spark-border)", borderRadius: 10, cursor: "pointer" }} />
                      <input style={inputStyle} value={draft.brandColor} onChange={(e) => set("brandColor", e.target.value)} />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {step === "template" && (
              <div className="spark-card p-6 space-y-5">
                <p className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: "var(--spark-lime)" }}>02 · CLONE RECAP TEMPLATE</p>
                <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
                  Pick a donor tenant&apos;s recap form. Fields, photo buckets, and
                  location mode are cloned onto the new tenant — the donor is
                  never changed. Products Sampled (and any other product picker)
                  is filled from the new catalog, never the donor&apos;s products.
                  Label swaps also apply to choice options.
                </p>
                <div>
                  <label className="label-mini block mb-1.5">Donor template</label>
                  <select style={inputStyle} value={draft.donorTemplateId} onChange={(e) => set("donorTemplateId", e.target.value)}>
                    <option value="">No donor — start blank</option>
                    {donors.map((d) => (
                      <option key={d.templateId} value={String(d.templateId)}>
                        {d.tenantName} · {d.templateName} ({d.eventType}, {d.fieldCount} fields)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label-mini block mb-1.5">New template name (optional)</label>
                  <input style={inputStyle} value={draft.newTemplateName} onChange={(e) => set("newTemplateName", e.target.value)} placeholder="Defaults to the donor's name" />
                </div>
                <div>
                  <label className="label-mini block mb-1.5">Label swaps, one OLD=NEW per line</label>
                  <textarea style={{ ...inputStyle, minHeight: 80 }} value={draft.labelSwaps} onChange={(e) => set("labelSwaps", e.target.value)} placeholder={"Liquid Death=Acme Drinks"} />
                  {swapError && <p className="text-xs mt-1" style={{ color: "var(--spark-orange)" }}>{swapError}</p>}
                </div>
              </div>
            )}

            {step === "catalog" && (
              <div className="spark-card p-6 space-y-5">
                <p className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: "var(--spark-lime)" }}>03 · PRODUCT CATALOG</p>
                <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
                  Paste a CSV (name, sku, image_url) or a Shopify collection
                  JSON. Imports are idempotent by SKU — re-running adds
                  nothing. Only paste SKUs that really exist.
                </p>
                <div>
                  <label className="label-mini block mb-1.5">Catalog CSV {catalogRows ? `· ${catalogRows} rows` : ""}</label>
                  <textarea style={{ ...inputStyle, minHeight: 120, fontFamily: "JetBrains Mono, monospace" }} value={draft.catalogCsv} onChange={(e) => set("catalogCsv", e.target.value)} placeholder={"name,sku,image_url\nAcme Cola,ACME-1,https://…"} />
                </div>
                <div>
                  <label className="label-mini block mb-1.5">Shopify collection JSON (optional)</label>
                  <textarea style={{ ...inputStyle, minHeight: 80, fontFamily: "JetBrains Mono, monospace" }} value={draft.shopifyJson} onChange={(e) => set("shopifyJson", e.target.value)} placeholder='{"products": [{"title": "…", "variants": [{"sku": "…"}]}]}' />
                </div>
                <div>
                  <label className="label-mini block mb-1.5">Or upload a .csv / .json file</label>
                  <input type="file" accept=".csv,.json,text/csv,application/json" onChange={(e) => void onCatalogFile(e.target.files?.[0] ?? null)} />
                </div>
                <div>
                  <label
                    htmlFor="launch-brand-kit-notes"
                    className="label-mini block mb-1.5"
                  >
                    Brand Kit summary, talking points &amp; notes
                  </label>
                  <textarea
                    id="launch-brand-kit-notes"
                    data-testid="launch-brand-kit-notes"
                    style={{ ...inputStyle, minHeight: 130 }}
                    value={draft.notes}
                    onChange={(e) => set("notes", e.target.value)}
                    placeholder="Brand summary, target MSRP, BA talking points, and shelf competitors (auto-populated when you research a website URL)…"
                  />
                  <p
                    className="text-xs mt-1"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    Saved directly to the new brand&apos;s Brand Kit on launch.
                  </p>
                </div>
              </div>
            )}

            {step === "walkup" && (
              <div className="spark-card p-6 space-y-5">
                <p className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: "var(--spark-lime)" }}>04 · STANDING WALK-UP CODE</p>
                <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
                  One durable code, minted once at launch and never rotated.
                  If this slug already has a code, launch keeps it.
                </p>
                <div>
                  <label className="label-mini block mb-1.5">Code prefix (1–4 characters)</label>
                  <input style={inputStyle} value={draft.codePrefix} onChange={(e) => set("codePrefix", e.target.value.toUpperCase())} placeholder={deriveCodePrefix(draft.slug, draft.name)} maxLength={4} />
                </div>
                <p className="mono text-[11px]" style={{ color: "var(--spark-text-meta)" }}>
                  WILL SERVE https://client.igniteproductions.co/checkin/{(draft.codePrefix || deriveCodePrefix(draft.slug, draft.name) || "SP")}-XXXXXX
                </p>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="label-mini block mb-1.5">Primary contact name</label>
                    <input style={inputStyle} value={draft.primaryContactName} onChange={(e) => set("primaryContactName", e.target.value)} />
                  </div>
                  <div>
                    <label className="label-mini block mb-1.5">Primary contact email</label>
                    <input style={inputStyle} type="email" value={draft.primaryContactEmail} onChange={(e) => set("primaryContactEmail", e.target.value)} />
                  </div>
                  <div>
                    <label className="label-mini block mb-1.5">Default RMM email (optional)</label>
                    <input style={inputStyle} type="email" value={draft.rmmEmail} onChange={(e) => set("rmmEmail", e.target.value)} />
                  </div>
                  <div>
                    <label className="label-mini block mb-1.5">Linked Google Sheet (optional)</label>
                    <input style={inputStyle} type="url" value={draft.linkedSheetUrl} onChange={(e) => set("linkedSheetUrl", e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" />
                  </div>
                </div>
              </div>
            )}

            {step === "review" && (
              <div className="spark-card p-6 space-y-5">
                <p className="mono text-[10px]" style={{ letterSpacing: "0.16em", color: "var(--spark-lime)" }}>05 · PREVIEW & LAUNCH</p>
                {!preview ? (
                  <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
                    Render the check-in/recap form for {draft.name || "the new tenant"} before
                    marking it live. Preview writes nothing.
                  </p>
                ) : (
                  <div className="space-y-4 text-sm">
                    {preview.existingTenant && (
                      <p style={{ color: "var(--spark-orange)" }}>
                        Slug already belongs to {preview.existingTenant.name} — launch
                        resumes that tenant{preview.existingCheckinCode ? ` and keeps code ${preview.existingCheckinCode}` : ""}.
                      </p>
                    )}
                    <p>Check-in: {preview.checkinUrl}</p>
                    <p>Request form: {preview.sparkFormUrl}</p>
                    <p>Location mode: {preview.locationMode || "—"} · Catalog rows: {preview.catalogCount}</p>
                    <p>Photo buckets: {preview.photoBuckets.map((b) => b.name).join(", ") || "—"}</p>
                    {draft.notes.trim() ? (
                      <p>Brand Kit notes: ready to save ({draft.notes.trim().length} chars)</p>
                    ) : null}
                    {draft.rmmEmail.trim() ? (
                      <p>Default RMM: {draft.rmmEmail.trim()}</p>
                    ) : null}
                    {draft.linkedSheetUrl.trim() ? (
                      <p>Linked Google Sheet: {draft.linkedSheetUrl.trim()}</p>
                    ) : null}
                    {preview.warnings.length > 0 && (
                      <ul className="space-y-1" style={{ color: "var(--spark-orange)" }}>
                        {preview.warnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    )}
                    {preview.productFields.map((pf) => (
                      <div key={pf.name} className="rounded-xl p-4" style={{ border: "1px solid var(--spark-border)" }}>
                        <p className="font-semibold">
                          {pf.name}: {pf.options.length} option{pf.options.length === 1 ? "" : "s"} from the new catalog
                        </p>
                        {pf.options.length ? (
                          <ul className="mt-2 space-y-1" style={{ color: "var(--spark-text-secondary)" }}>
                            {pf.options.map((opt) => (
                              <li key={opt}>{opt}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="mt-2" style={{ color: "var(--spark-orange)" }}>
                            No products yet. Options will be empty until the catalog is added.
                          </p>
                        )}
                        {pf.donorOptions.length > 0 && (
                          <p className="mt-2 text-xs" style={{ color: "var(--spark-text-meta)" }}>
                            Replaces the donor&apos;s {pf.donorOptions.length} option{pf.donorOptions.length === 1 ? "" : "s"}: {pf.donorOptions.join(", ")}
                          </p>
                        )}
                      </div>
                    ))}
                    {preview.swapChanges.length > 0 && (
                      <div className="rounded-xl p-4" style={{ border: "1px solid var(--spark-border)" }}>
                        <p className="font-semibold">Label swaps</p>
                        <ul className="mt-2 space-y-1" style={{ color: "var(--spark-text-secondary)" }}>
                          {preview.swapChanges.map((c) => (
                            <li key={`${c.kind}:${c.field}:${c.before}`}>
                              {c.kind === "option" ? `Option in ${c.field}: ` : c.kind === "template" ? "Form name: " : "Field: "}
                              {c.before} → {c.after}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {preview.sections.map((section) => (
                      <div key={section.name} className="rounded-xl p-4" style={{ border: "1px solid var(--spark-border)" }}>
                        <p className="font-semibold">{section.name}</p>
                        <ul className="mt-2 space-y-1" style={{ color: "var(--spark-text-secondary)" }}>
                          {section.fields.map((f) => (
                            <li key={f.name}>
                              {f.name} <span className="mono text-xs">[{f.type}]{f.required ? " *" : ""}</span>
                              {!f.fromCatalog && f.options.length > 0 && (
                                <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}> · {f.options.join(", ")}</span>
                              )}
                              {f.fromCatalog && (
                                <span className="text-xs" style={{ color: "var(--spark-text-meta)" }}> · new catalog</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                )}
                <div
                  className="rounded-2xl p-4 space-y-3"
                  style={{
                    background: "var(--spark-surface-2, rgba(128,128,128,0.06))",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <p className="mono text-[10px] m-0" style={{ letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}>
                    OPTIONAL POST-LAUNCH SETUP (OPS)
                  </p>
                  <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="launch-seed-preview-checkbox"
                      checked={draft.seedPreview}
                      onChange={(e) => set("seedPreview", e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-semibold block">
                        Seed outbound-suppressed preview data
                      </span>
                      <span className="text-xs block mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                        Populates sample workspace data right after launch for review. Zero outbound emails, SMS, or alerts are sent.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="launch-configure-markets-checkbox"
                      checked={draft.configureMarkets}
                      onChange={(e) => set("configureMarkets", e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <span className="font-semibold block">
                        Configure default Field Marketing markets
                      </span>
                      <span className="text-xs block mt-0.5" style={{ color: "var(--spark-text-meta)" }}>
                        Save initial regional markets now (one per line). Assign regional managers later in Account &amp; Billing.
                      </span>
                    </span>
                  </label>
                  {draft.configureMarkets ? (
                    <div className="pl-6 space-y-1.5">
                      <textarea
                        data-testid="launch-field-markets-input"
                        style={{ ...inputStyle, minHeight: 84, fontFamily: "JetBrains Mono, monospace", fontSize: "0.8rem" }}
                        value={draft.fieldMarketsText}
                        onChange={(e) => set("fieldMarketsText", e.target.value)}
                        placeholder={"Denver, CO\nAustin, TX\nLos Angeles, CA"}
                        aria-label="Default Field Marketing markets, one per line"
                      />
                      <p className="mono text-[10px] m-0" style={{ color: "var(--spark-text-meta)" }}>
                        {parsedFieldMarkets.length} MARKET{parsedFieldMarkets.length === 1 ? "" : "S"} READY (MAX 50). LEAVE BLANK TO CONFIGURE IN ACCOUNT &amp; BILLING AFTER LAUNCH.
                      </p>
                    </div>
                  ) : null}
                </div>
                <div className="flex gap-3 flex-wrap">
                  <button type="button" onClick={() => void runPreview()} disabled={previewing} className="px-5 py-3 rounded-2xl text-sm font-semibold" style={{ border: "1px solid var(--spark-border)", color: "var(--spark-text)", opacity: previewing ? 0.5 : 1 }}>
                    {previewing ? "Previewing…" : "Preview form"}
                  </button>
                  <button type="button" onClick={() => void onLaunch()} disabled={launching || !preview} className="px-6 py-3 rounded-2xl text-sm font-semibold" style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)", opacity: launching || !preview ? 0.5 : 1 }}>
                    {launching ? "Launching…" : "Launch tenant →"}
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <button type="button" onClick={stepIndex === 0 ? () => navigate("/clients") : back} className="mono text-[10px]" style={{ letterSpacing: "0.14em", color: "var(--spark-text-meta)" }}>
                ← BACK
              </button>
              {step !== "review" && (
                <button type="button" onClick={next} className="px-6 py-3 rounded-2xl text-sm font-semibold" style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}>
                  Continue →
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </Layout>
  );
}