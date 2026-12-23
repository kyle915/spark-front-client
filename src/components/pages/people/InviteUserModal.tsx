import React, { Suspense, useMemo, useState } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { postGql } from "@/api/httpClient";
import SparkOverlay from "@/shared/SparkOverlay";
import { useAlertStore } from "@/store/alertStore";
import { TenantsQuery } from "@/api/queries/TenantsQuery";
import type { TenantsQuery as TenantsQueryType } from "@api/queries/__generated__/TenantsQuery.graphql";
import {
  addAmbassador,
  alreadyInSparkMessage,
} from "@/components/pages/talent/addAmbassador";
import { AMBASSADOR_SIGN_IN_ENABLED } from "@/shared/ambassadorAppTools";
import { parseBulkInviteRows } from "./userActivationStatus";

export type InviteRole = "admin" | "client" | "ambassador";

export interface InviteUserModalProps {
  role?: InviteRole;
  allowRoleSwitch?: boolean;
  allowedRoles?: InviteRole[];
  lockedTenantId?: string;
  lockedTenantName?: string;
  onClose: () => void;
  onInvited?: () => void;
}

const inputStyle: React.CSSProperties = {
  background: "var(--spark-bg)",
  border: "1px solid var(--spark-border)",
  borderRadius: 12,
  padding: "0.65rem 0.9rem",
  color: "var(--spark-text)",
  fontSize: "0.875rem",
  outline: "none",
  width: "100%",
};

const TenantDropdown: React.FC<{
  value: string;
  onChange: (next: string) => void;
}> = ({ value, onChange }) => {
  const tenantsData = useLazyLoadQuery<TenantsQueryType>(
    TenantsQuery,
    { first: 200 },
    { fetchPolicy: "store-or-network" },
  );
  const tenants = useMemo(
    () =>
      (tenantsData?.tenants?.edges ?? [])
        .map((e) => e?.node)
        .filter((n): n is NonNullable<typeof n> => !!n),
    [tenantsData],
  );
  return (
    <select
      style={inputStyle}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">— Select a brand —</option>
      {tenants.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </select>
  );
};

const BulkResults: React.FC<{
  results: { email: string; status: string; message: string }[];
  onInviteMore: () => void;
  onClose: () => void;
}> = ({ results, onInviteMore, onClose }) => {
  const pillFor = (status: string) => {
    switch (status) {
      case "invited":
        return {
          label: "INVITED",
          bg: "var(--spark-lime)",
          fg: "var(--spark-on-accent)",
        };
      case "existing":
        return {
          label: "LINKED",
          bg: "rgba(59,123,219,0.2)",
          fg: "#7db3ff",
        };
      case "invalid":
        return {
          label: "INVALID",
          bg: "rgba(239,90,42,0.18)",
          fg: "#ef5a2a",
        };
      default:
        return {
          label: "ERROR",
          bg: "rgba(239,90,42,0.18)",
          fg: "#ef5a2a",
        };
    }
  };
  const invited = results.filter((r) => r.status === "invited").length;
  const existing = results.filter((r) => r.status === "existing").length;
  const failed = results.length - invited - existing;
  return (
    <div>
      <div className="flex gap-2 mb-4">
        {[
          { n: invited, label: "INVITED", color: "var(--spark-lime)" },
          { n: existing, label: "LINKED", color: "#7db3ff" },
          { n: failed, label: "NEEDS FIX", color: "#ef5a2a" },
        ].map((s) => (
          <div
            key={s.label}
            className="flex-1 rounded-xl p-3 text-center"
            style={{ background: "var(--spark-bg)" }}
          >
            <p
              className="display text-2xl font-bold"
              style={{ color: s.color }}
            >
              {s.n}
            </p>
            <p
              className="mono text-xs mt-0.5"
              style={{
                letterSpacing: "0.16em",
                color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
              }}
            >
              {s.label}
            </p>
          </div>
        ))}
      </div>
      <div className="space-y-2 overflow-y-auto" style={{ maxHeight: 260 }}>
        {results.map((r, i) => {
          const pill = pillFor(r.status);
          return (
            <div
              key={`${r.email}-${i}`}
              className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5"
              style={{ background: "var(--spark-bg)" }}
            >
              <div className="min-w-0">
                <p
                  className="text-sm truncate"
                  style={{ color: "var(--spark-text)" }}
                >
                  {r.email}
                </p>
                <p
                  className="text-xs truncate"
                  style={{
                    color:
                      "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                  }}
                >
                  {r.message}
                </p>
              </div>
              <span
                className="mono text-xs px-2 py-1 rounded-md shrink-0"
                style={{
                  letterSpacing: "0.14em",
                  background: pill.bg,
                  color: pill.fg,
                  fontWeight: 700,
                }}
              >
                {pill.label}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2 mt-5">
        <button
          type="button"
          onClick={onInviteMore}
          className="mono text-xs"
          style={{
            letterSpacing: "0.14em",
            color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
          }}
        >
          ← INVITE MORE
        </button>
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2.5 rounded-xl text-sm font-semibold"
          style={{
            background: "var(--spark-lime)",
            color: "var(--spark-on-accent)",
          }}
        >
          Done
        </button>
      </div>
    </div>
  );
};

export const InviteUserModal: React.FC<InviteUserModalProps> = ({
  role: initialRole = "client",
  allowRoleSwitch = false,
  allowedRoles = ["client", "admin"],
  lockedTenantId,
  lockedTenantName,
  onClose,
  onInvited,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [role, setRole] = useState<InviteRole>(initialRole);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [singleBusy, setSingleBusy] = useState(false);
  const [tab, setTab] = useState<"single" | "bulk">("single");
  const [bulkText, setBulkText] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkResults, setBulkResults] = useState<
    { email: string; status: string; message: string }[] | null
  >(null);
  const [pickedTenantId, setPickedTenantId] = useState<string>(
    lockedTenantId || localStorage.getItem("@tenantId") || "",
  );

  const effectiveTenantId = lockedTenantId || pickedTenantId;
  const parsedRows = useMemo(() => parseBulkInviteRows(bulkText), [bulkText]);
  // While ambassadors don't sign in, they are added, never invited.
  const addingAmbassador = role === "ambassador" && !AMBASSADOR_SIGN_IN_ENABLED;

  const sendSingle = async () => {
    if (!email.trim()) {
      showAlert("Email required.", "warning");
      return;
    }
    if (role === "client" && !effectiveTenantId) {
      showAlert("Pick a brand to assign this client to.", "warning");
      return;
    }
    if (addingAmbassador && !name.trim()) {
      showAlert("Name required.", "warning");
      return;
    }
    const [firstName, ...rest] = name.trim().split(/\s+/);
    const lastName = rest.join(" ");
    setSingleBusy(true);
    try {
      if (addingAmbassador) {
        const added = await addAmbassador({
          name,
          email,
          tenantId: localStorage.getItem("@tenantId"),
        });
        if (added.status === "failed") throw new Error(added.message);
        if (added.status === "added") {
          showAlert(
            added.rosterProblem
              ? `${name.trim()} was added, but isn't on this brand's roster yet: ${added.rosterProblem}`
              : `${name.trim()} added.`,
            added.rosterProblem ? "warning" : "success",
          );
          onInvited?.();
          onClose();
          return;
        }
        // Already in Spark: the call below links them to the brand and turns
        // a removed account back on, as it always has.
      }
      const tenantForInvite =
        role === "admin"
          ? null
          : role === "client"
            ? effectiveTenantId
            : localStorage.getItem("@tenantId");
      const data = await postGql<{
        inviteUser?: { success?: boolean; message?: string };
      }>(
        `mutation InviteUser($input: InviteUserInput!) {
           inviteUser(input: $input) { success message }
         }`,
        {
          input: {
            email: email.trim(),
            firstName: firstName || null,
            lastName: lastName || null,
            role,
            tenantId: tenantForInvite,
          },
        },
      );
      const r = data?.inviteUser;
      if (!r?.success) {
        throw new Error(r?.message ?? "Invite failed.");
      }
      showAlert(
        addingAmbassador
          ? alreadyInSparkMessage(r.message, tenantForInvite)
          : (r.message ?? "Invite sent."),
        "success",
        // Long enough to read who was emailed and what they can now see.
        addingAmbassador ? 10_000 : undefined,
      );
      onInvited?.();
      onClose();
    } catch (e) {
      showAlert(
        `${addingAmbassador ? "Couldn't add them" : "Invite failed"}: ${(e as Error).message}`,
        "error",
      );
    } finally {
      setSingleBusy(false);
    }
  };

  const sendBulk = async () => {
    if (!effectiveTenantId) {
      showAlert("Pick a brand to assign these clients to.", "warning");
      return;
    }
    if (!parsedRows.length) {
      showAlert("Paste at least one email.", "warning");
      return;
    }
    setBulkBusy(true);
    try {
      const data = await postGql<{
        inviteClientUsers?: {
          success?: boolean;
          message?: string;
          invited?: number;
          existing?: number;
          invalid?: number;
          results?: { email: string; status: string; message: string }[];
        };
      }>(
        `mutation InviteClientUsers($input: InviteClientUsersInput!) {
           inviteClientUsers(input: $input) {
             success
             message
             invited
             existing
             invalid
             results { email status message }
           }
         }`,
        {
          input: {
            tenantId: effectiveTenantId,
            rows: parsedRows.map((r) => {
              const [firstName, ...rest] = r.name.split(/\s+/).filter(Boolean);
              return {
                email: r.email,
                firstName: firstName || null,
                lastName: rest.join(" ") || null,
              };
            }),
          },
        },
      );
      const r = data?.inviteClientUsers;
      if (!r) {
        throw new Error("Bulk invite failed.");
      }
      if (!r.success) {
        throw new Error(r.message ?? "Bulk invite failed.");
      }
      setBulkResults(r.results ?? []);
      onInvited?.();
    } catch (e) {
      showAlert(`Bulk invite failed: ${(e as Error).message}`, "error");
    } finally {
      setBulkBusy(false);
    }
  };

  const busy = singleBusy || bulkBusy;

  return (
    <SparkOverlay
      onClose={onClose}
      size="md"
      label={addingAmbassador ? "Add an ambassador" : `Invite a ${role}`}
    >
      <div>
        <p
          className="mono text-xs mb-1"
          style={{
            letterSpacing: "0.18em",
            color: "var(--spark-lime)",
          }}
        >
          NEW {role.toUpperCase()}
          {lockedTenantName ? ` · ${lockedTenantName.toUpperCase()}` : ""}
        </p>
        <h2
          className="display text-2xl font-bold mb-4"
          style={{ letterSpacing: "-0.03em" }}
        >
          {lockedTenantName && role === "client"
            ? `Invite to ${lockedTenantName}.`
            : addingAmbassador
              ? "Add an ambassador."
              : `Invite a ${role}.`}
        </h2>

        {bulkResults ? (
          <BulkResults
            results={bulkResults}
            onInviteMore={() => {
              setBulkResults(null);
              setBulkText("");
            }}
            onClose={onClose}
          />
        ) : (
          <>
            {allowRoleSwitch && !lockedTenantId && (
              <div
                className="flex gap-1 p-1 rounded-xl mb-3"
                style={{ background: "var(--spark-bg)" }}
                role="tablist"
                aria-label="Account role"
              >
                {allowedRoles.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="tab"
                    aria-selected={role === r}
                    onClick={() => {
                      setRole(r);
                      if (r !== "client") setTab("single");
                    }}
                    className="mono flex-1 text-xs py-2 rounded-lg"
                    style={{
                      letterSpacing: "0.14em",
                      background:
                        role === r ? "var(--spark-selected-bg)" : "transparent",
                      color:
                        role === r
                          ? "var(--spark-selected-ink)"
                          : "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                      fontWeight: role === r ? 700 : 400,
                    }}
                  >
                    {r === "client"
                      ? "CLIENT USER"
                      : r === "admin"
                        ? "SPARK ADMIN"
                        : "AMBASSADOR"}
                  </button>
                ))}
              </div>
            )}

            {role === "client" && (
              <div
                className="flex gap-1 p-1 rounded-xl mb-4"
                style={{ background: "var(--spark-bg)" }}
              >
                {(["single", "bulk"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTab(t)}
                    className="mono flex-1 text-xs py-2 rounded-lg"
                    style={{
                      letterSpacing: "0.14em",
                      background:
                        tab === t ? "var(--spark-selected-bg)" : "transparent",
                      color:
                        tab === t
                          ? "var(--spark-selected-ink)"
                          : "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                      fontWeight: tab === t ? 700 : 400,
                    }}
                  >
                    {t === "single" ? "SINGLE" : "BULK · PASTE LIST"}
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-3">
              {role === "client" && !lockedTenantId && (
                <div>
                  <label className="label-mini block mb-1.5">
                    Assign to brand / tenant *
                  </label>
                  <Suspense
                    fallback={
                      <div
                        style={{
                          ...inputStyle,
                          color: "var(--spark-text-meta)",
                        }}
                      >
                        Loading brands…
                      </div>
                    }
                  >
                    <TenantDropdown
                      value={pickedTenantId}
                      onChange={setPickedTenantId}
                    />
                  </Suspense>
                  <p
                    className="mono text-xs mt-1.5"
                    style={{
                      letterSpacing: "0.14em",
                      color:
                        "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                    }}
                  >
                    CLIENTS WILL ONLY SEE THIS TENANT'S DASHBOARD + REQUESTS
                  </p>
                </div>
              )}

              {tab === "single" || role !== "client" ? (
                <>
                  <div>
                    <label className="label-mini block mb-1.5">
                      {addingAmbassador ? "Name *" : "Name"}
                    </label>
                    <input
                      style={inputStyle}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Andy Dunham"
                    />
                  </div>
                  <div>
                    <label className="label-mini block mb-1.5">Email *</label>
                    <input
                      style={inputStyle}
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={
                        role === "client"
                          ? "name@brand.com"
                          : role === "ambassador"
                            ? "maya@gmail.com"
                            : "name@igniteproductions.co"
                      }
                      required
                    />
                  </div>
                  {addingAmbassador ? (
                    <p
                      className="text-xs"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Ambassadors don&rsquo;t sign in to Spark. They check in and
                      send recaps with the link for their event.
                    </p>
                  ) : null}
                </>
              ) : (
                <div>
                  <label className="label-mini block mb-1.5">
                    One per line: email, name — or Name: email
                  </label>
                  <textarea
                    style={{ ...inputStyle, resize: "vertical", minHeight: 140 }}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    placeholder={
                      "andy@americanice.com, Andy Dunham\nandrew@americanice.com, Andrew Farrell"
                    }
                    rows={6}
                  />
                  <p
                    className="mono text-xs mt-1.5"
                    style={{
                      letterSpacing: "0.14em",
                      color:
                        "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
                    }}
                  >
                    NEW EMAILS GET THE 7-DAY WELCOME INVITE · EXISTING ACCOUNTS
                    JUST GET LINKED
                  </p>
                </div>
              )}
            </div>
          </>
        )}

        {!bulkResults && (
          <div className="flex items-center justify-between gap-2 mt-5">
            <button
              type="button"
              onClick={onClose}
              className="mono text-xs"
              style={{
                letterSpacing: "0.14em",
                color: "var(--spark-muted, rgba(var(--spark-ink-rgb),0.5))",
              }}
            >
              CANCEL
            </button>
            <button
              type="button"
              onClick={role === "client" && tab === "bulk" ? sendBulk : sendSingle}
              disabled={busy}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold"
              style={{
                background: "var(--spark-lime)",
                color: "var(--spark-on-accent)",
                opacity: busy ? 0.6 : 1,
                cursor: busy ? "not-allowed" : "pointer",
              }}
            >
              {role === "client" && tab === "bulk"
                ? bulkBusy
                  ? "Sending…"
                  : `Send ${parsedRows.length || ""} invite${parsedRows.length === 1 ? "" : "s"} →`
                : addingAmbassador
                  ? singleBusy
                    ? "Adding…"
                    : "Add ambassador"
                  : singleBusy
                    ? "Sending…"
                    : "Send invite →"}
            </button>
          </div>
        )}
      </div>
    </SparkOverlay>
  );
};

export default InviteUserModal;
