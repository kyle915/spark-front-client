import { Suspense, useEffect, useRef, useState } from "react";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";
import { ChevronDown, ChevronUp, Copy, Download, MessageSquare, X } from "lucide-react";
import { AmbassadorProfileDetailQuery } from "@/api/queries/AmbassadorProfileDetailQuery";
import type { AmbassadorProfileDetailQuery as AmbassadorProfileDetailQueryType } from "@api/queries/__generated__/AmbassadorProfileDetailQuery.graphql";
import { OpenChatThreadMutation } from "@/api/mutations/OpenChatThreadMutation";
import type { OpenChatThreadMutation as OpenChatThreadMutationType } from "@api/mutations/__generated__/OpenChatThreadMutation.graphql";
import ChatConversation from "@/chat/ChatConversation";
import { useAuthStore } from "@/store/authStore";
import { useAlertStore } from "@/store/alertStore";
import useSparkRole from "@/hooks/useSparkRole";
import { displayEmail, displayPersonName, displayPhone } from "@/utils/personDisplay";
import { isWalkupPlaceholderEmail } from "@/utils/clientSafeBaName";
import SparkOverlay from "@/shared/SparkOverlay";
import SparkConfirm from "@/shared/SparkConfirm";
import { RetryOnFailure } from "@/shared/RetryOnFailure";
import { LAYER_PRIORITY } from "@/hooks/useEscapeClose";
import BAComplianceVaultSection from "./BAComplianceVaultSection";
import BAAvailabilitySection from "./BAAvailabilitySection";
import BANotesReviewsSection from "./BANotesReviewsSection";
import { RevokeBrandCertificationMutation } from "@/api/mutations/ComplianceDocumentsMutations";
import type { ComplianceDocumentsMutationsRevokeCertMutation as RevokeCertType } from "@api/mutations/__generated__/ComplianceDocumentsMutationsRevokeCertMutation.graphql";
import { AMBASSADOR_APP_TOOLS_ENABLED } from "@/shared/ambassadorAppTools";

/**
 * Openable BA TALENT profile pop-up (Search talent page).
 *
 * Shows headshot, bio, college, email + phone (click-to-copy + mailto/
 * tel), an event-photo gallery, a résumé download link, the gig-history
 * list, and the rating / on-time / jobs stats. The "DM" button opens the
 * real two-way chat thread with this BA inline (open/get-or-create via
 * openChatThread → the shared <ChatConversation> renders message history
 * + a reply box, exactly like the main Chat page). Replies deliver
 * in-app + push and mark-as-read fires on open. Tenant scoping is
 * enforced server-side by openChatThread (keyed on the ambassador).
 */

type Props = {
  ambassadorUuid: string;
  /** Fallback display name (from the card) shown in the header before
   *  the detail query resolves. */
  fallbackName?: string;
  /** When true, automatically opens the 1:1 DM conversation thread on mount. */
  autoOpenDm?: boolean;
  onClose: () => void;
};

const CloseIconButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label="Close"
    title="Close"
    className="h-7 w-7 rounded-lg inline-flex items-center justify-center cursor-pointer transition-colors spark-row-hover shrink-0"
    style={{
      color: "var(--spark-text-meta)",
      border: "1px solid var(--spark-border)",
      background: "transparent",
    }}
  >
    <X size={14} strokeWidth={2} aria-hidden="true" />
  </button>
);

const StatBlock: React.FC<{ value: string; label: string }> = ({
  value,
  label,
}) => (
  <div
    className="px-3 py-3 text-center"
    style={{ background: "var(--spark-surface)" }}
  >
    <p
      className="tab-num text-xl font-bold"
      style={{ color: "var(--spark-text)" }}
    >
      {value}
    </p>
    <p className="label-mini mt-0.5">{label}</p>
  </div>
);

/** One staff section. If it cannot load, the rest of the profile stays. */
const StaffSection: React.FC<{
  what: string;
  ambassadorId: string;
  section: React.ComponentType<{ ambassadorId: string; attempt?: number }>;
}> = ({ what, ambassadorId, section: Section }) => (
  <RetryOnFailure what={what} resetKey={ambassadorId} className="mt-5">
    {(attempt, waiting) => (
      <Suspense fallback={waiting}>
        <Section ambassadorId={ambassadorId} attempt={attempt} />
      </Suspense>
    )}
  </RetryOnFailure>
);

const ProfileInner: React.FC<{
  ambassadorUuid: string;
  autoOpenDm?: boolean;
  onClose: () => void;
}> = ({ ambassadorUuid, autoOpenDm = false, onClose }) => {
  const { tenantId } = useAuthStore();
  const { isAdmin } = useSparkRole();
  const showAlert = useAlertStore((s) => s.showAlert);
  const autoOpenedRef = useRef(false);

  const [fetchKey, setFetchKey] = useState(0);
  const [revokingCert, setRevokingCert] = useState<{
    id: string;
    tenantName: string;
  } | null>(null);

  const data = useLazyLoadQuery<AmbassadorProfileDetailQueryType>(
    AmbassadorProfileDetailQuery,
    { ambassadorUuid, tenantId: tenantId ?? null },
    {
      fetchPolicy: fetchKey === 0 ? "store-and-network" : "network-only",
      fetchKey,
    },
  );
  const [commitRevokeCert, revoking] = useMutation<RevokeCertType>(
    RevokeBrandCertificationMutation,
  );

  const confirmRevokeCert = () => {
    if (!revokingCert) return;
    commitRevokeCert({
      variables: { certificationId: revokingCert.id },
      onCompleted: (res) => {
        const out = res.revokeBrandCertification;
        setRevokingCert(null);
        if (!out.success) {
          showAlert(out.message || "Could not revoke certification.", "error");
          return;
        }
        setFetchKey((k) => k + 1);
        showAlert(
          out.message || `${revokingCert.tenantName} certification revoked.`,
          "success",
        );
      },
      onError: (err) => {
        setRevokingCert(null);
        showAlert(err.message, "error");
      },
    });
  };

  // DM: open/get-or-create the 1:1 thread, then render it inline. The
  // thread uuid is what <ChatConversation> needs; once we have it the
  // DM area swaps from the button to the full conversation pane.
  const [threadUuid, setThreadUuid] = useState<string | null>(null);
  const [dmCollapsed, setDmCollapsed] = useState(false);
  const [commitOpenThread, openingThread] =
    useMutation<OpenChatThreadMutationType>(OpenChatThreadMutation);

  const p = data?.ambassadorProfileDetail;

  useEffect(() => {
    if (
      !AMBASSADOR_APP_TOOLS_ENABLED ||
      !autoOpenDm ||
      autoOpenedRef.current ||
      !p ||
      !tenantId ||
      threadUuid
    ) {
      return;
    }
    autoOpenedRef.current = true;
    commitOpenThread({
      variables: { input: { ambassadorUuid } },
      onCompleted: (res) => {
        const uuid = res?.openChatThread?.uuid;
        if (uuid) setThreadUuid(String(uuid));
      },
    });
  }, [autoOpenDm, p, tenantId, threadUuid, ambassadorUuid, commitOpenThread]);

  if (!p) {
    return (
      <div>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-lg">Profile unavailable</h3>
          <CloseIconButton onClick={onClose} />
        </div>
        <p style={{ color: "var(--spark-text-meta)" }} className="text-sm">
          This BA isn't reachable in your current workspace, or no longer
          exists.
        </p>
      </div>
    );
  }

  const copy = (value: string, what: string) => {
    navigator.clipboard?.writeText(value).then(
      () => showAlert(`${what} copied`, "success"),
      () => showAlert(`Couldn't copy ${what.toLowerCase()}`, "error"),
    );
  };

  const openDM = () => {
    if (openingThread || threadUuid) return;
    if (!tenantId) {
      showAlert("No active workspace to message under.", "warning");
      return;
    }
    // open_chat_thread gets-or-creates the persistent 1:1 (general) DM
    // for this BA. No jobUuid → general thread. Tenant scoping is
    // enforced server-side from the admin's auth context.
    commitOpenThread({
      variables: { input: { ambassadorUuid } },
      onCompleted: (res) => {
        const uuid = res?.openChatThread?.uuid;
        if (uuid) {
          setThreadUuid(String(uuid));
          setDmCollapsed(false);
        } else {
          showAlert("Couldn't open the conversation.", "error");
        }
      },
      onError: (err) =>
        showAlert(`Couldn't open the conversation: ${err.message}`, "error"),
    });
  };

  const stats = {
    rating:
      p.ratingCount > 0 ? `★ ${p.ratingAverage.toFixed(1)}` : "—",
    jobs: String(p.jobsCount ?? 0),
    onTime: p.onTimeRate != null ? `${Math.round(p.onTimeRate)}%` : "—",
  };

  // Walk-up identities are stored under checkin-<phone>@walkup.spark — an
  // internal key, never shown. Name them by phone; offer no email.
  const email = displayEmail(p.email);
  const phone = displayPhone(p.phone, p.email);
  const fullName = isWalkupPlaceholderEmail(p.fullName)
    ? phone || "BA"
    : displayPersonName(p.fullName);
  const firstName = fullName.split(/\s+/)[0] || "BA";

  return (
    <div className="max-h-[80vh] overflow-y-auto pr-1">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {p.headshotUrl ? (
            <img
              src={p.headshotUrl}
              alt={fullName}
              style={{
                width: 64,
                height: 64,
                borderRadius: "var(--spark-radius-control)",
                objectFit: "cover",
              }}
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
          ) : (
            <span
              className="spark-avatar"
              style={{ width: 64, height: 64, borderRadius: "var(--spark-radius-control)", fontSize: "1.2rem" }}
            >
              {(/[A-Za-z]/.test(fullName) ? fullName : "BA")
                .split(/\s+/)
                .filter(Boolean)
                .map((w) => w[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <h3 className="font-bold text-lg truncate">{fullName}</h3>
            {(p.college || p.inCollege) && (
              <p className="text-xs mt-0.5 truncate" style={{ color: "var(--spark-text-meta)" }}>
                {p.college || "Student"}
                {p.inCollege ? " · In college" : ""}
              </p>
            )}
          </div>
        </div>
        <CloseIconButton onClick={onClose} />
      </div>

      {/* Stats — neutral 3-cell fused KPI band */}
      <div
        data-testid="ba-profile-kpi-band"
        className="spark-kpi-band mt-5"
      >
        <div
          className="grid grid-cols-3 gap-px"
          style={{ background: "var(--spark-hairline, var(--spark-border))" }}
        >
          <StatBlock value={stats.rating} label="Rating" />
          <StatBlock value={stats.jobs} label="Jobs" />
          <StatBlock value={stats.onTime} label="On-time" />
        </div>
      </div>

      {/* Reliability — completed vs dropped (+ claimed). Same dependability
          signal that orders open-shift alerts most-reliable-first. */}
      <div
        className="mt-3 px-3.5 py-2.5 rounded-xl border"
        style={{
          background: "var(--spark-surface-2)",
          borderColor: "var(--spark-border)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="label-mini">Reliability</span>
          <span
            className="text-sm font-semibold tab-num"
            style={{
              color:
                p.reliabilityScore == null
                  ? "var(--spark-text-meta)"
                  : p.reliabilityScore >= 70
                    ? "var(--spark-ok-ink)"
                    : p.reliabilityScore >= 40
                      ? "var(--spark-warn-badge-ink)"
                      : "var(--spark-danger-ink)",
            }}
          >
            {p.reliabilityScore == null
              ? "New — no history yet"
              : `${p.reliabilityScore}% · ${p.reliabilityLabel}`}
          </span>
        </div>
        {p.completedShifts + p.claimedShifts + p.droppedShifts > 0 && (
          <p
            className="text-xs tab-num mt-1"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {p.completedShifts} completed · {p.claimedShifts} claimed · {p.droppedShifts} dropped
          </p>
        )}
      </div>

      {/* Contact */}
      {(email || phone) && (
        <div
          className="mt-4 rounded-xl border overflow-hidden divide-y"
          style={{
            background: "var(--spark-surface)",
            borderColor: "var(--spark-border)",
          }}
        >
          {email && (
            <div
              className="flex items-center justify-between gap-2 px-3.5 py-2"
              style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
            >
              <a
                href={`mailto:${email}`}
                className="text-sm truncate hover:underline"
                style={{ color: "var(--spark-text)", textDecoration: "none" }}
              >
                {email}
              </a>
              <button
                type="button"
                onClick={() => copy(email, "Email")}
                title="Copy email"
                aria-label="Copy email"
                className="h-7 px-2 rounded-lg inline-flex items-center gap-1 text-xs font-medium cursor-pointer transition-colors spark-row-hover shrink-0"
                style={{
                  color: "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                  background: "transparent",
                }}
              >
                <Copy size={12.5} strokeWidth={1.9} aria-hidden="true" />
                <span>Copy</span>
              </button>
            </div>
          )}
          {phone && (
            <div
              className="flex items-center justify-between gap-2 px-3.5 py-2"
              style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
            >
              <a
                href={`tel:${phone.replace(/[^\d+]/g, "")}`}
                className="text-sm tab-num truncate hover:underline"
                style={{ color: "var(--spark-text)", textDecoration: "none" }}
              >
                {phone}
              </a>
              <button
                type="button"
                onClick={() => copy(phone, "Phone")}
                title="Copy phone"
                aria-label="Copy phone"
                className="h-7 px-2 rounded-lg inline-flex items-center gap-1 text-xs font-medium cursor-pointer transition-colors spark-row-hover shrink-0"
                style={{
                  color: "var(--spark-text-secondary)",
                  border: "1px solid var(--spark-border)",
                  background: "transparent",
                }}
              >
                <Copy size={12.5} strokeWidth={1.9} aria-hidden="true" />
                <span>Copy</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* DM — open the real two-way thread inline */}
      {AMBASSADOR_APP_TOOLS_ENABLED ? (
        <div className="mt-4">
          {!threadUuid ? (
            <button
              type="button"
              onClick={openDM}
              disabled={openingThread}
              className="spark-btn-primary w-full"
            >
              <MessageSquare size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>
                {openingThread
                  ? "Opening…"
                  : `DM ${firstName}`}
              </span>
            </button>
          ) : (
            <div
              className="rounded-xl border overflow-hidden"
              style={{
                background: "var(--spark-surface)",
                borderColor: "var(--spark-border)",
              }}
            >
              <div
                className="flex items-center justify-between px-3.5 py-2"
                style={{
                  borderBottom: dmCollapsed ? "none" : "1px solid var(--spark-border)",
                }}
              >
                <p className="label-mini m-0">Direct message · {firstName}</p>
                <button
                  type="button"
                  onClick={() => setDmCollapsed((prev) => !prev)}
                  title={dmCollapsed ? "Expand conversation" : "Collapse conversation"}
                  aria-label={dmCollapsed ? "Expand conversation" : "Collapse conversation"}
                  aria-expanded={!dmCollapsed}
                  className="h-7 px-2 rounded-lg inline-flex items-center gap-1 text-xs font-medium cursor-pointer transition-colors spark-row-hover shrink-0"
                  style={{
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                    background: "transparent",
                  }}
                >
                  {dmCollapsed ? (
                    <>
                      <ChevronDown size={13.5} strokeWidth={2} aria-hidden="true" />
                      <span>Expand</span>
                    </>
                  ) : (
                    <>
                      <ChevronUp size={13.5} strokeWidth={2} aria-hidden="true" />
                      <span>Collapse</span>
                    </>
                  )}
                </button>
              </div>
              {!dmCollapsed ? (
                <Suspense
                  fallback={
                    <div
                      className="p-6 text-xs"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      Loading conversation…
                    </div>
                  }
                >
                  {/* Reuse the exact Chat-page thread pane: history bubbles
                      (inbound + outbound), scrollable newest-at-bottom, +
                      reply box. Header hidden — the modal already shows the
                      BA's name. Mark-as-read + push are handled inside. */}
                  <ChatConversation
                    threadUuid={threadUuid}
                    showHeader={false}
                    height="min(460px, 60vh)"
                  />
                </Suspense>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {/* Bio */}
      {p.bio && (
        <div className="mt-5">
          <p className="label-mini mb-1">About</p>
          <p
            className="text-sm"
            style={{ color: "var(--spark-text-secondary)", whiteSpace: "pre-wrap" }}
          >
            {p.bio}
          </p>
        </div>
      )}

      {/* Résumé */}
      {p.resumeUrl && (
        <div className="mt-4">
          <a
            href={p.resumeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="spark-btn-ghost !py-1.5 !px-3 !text-xs inline-flex items-center gap-1.5 no-underline"
          >
            <Download size={13} strokeWidth={1.9} aria-hidden="true" />
            <span>Download résumé</span>
          </a>
        </div>
      )}

      {/* Photo gallery */}
      {p.photos.length > 0 && (
        <div className="mt-5">
          <p className="label-mini mb-2">Event photos</p>
          <div className="grid grid-cols-3 gap-2">
            {p.photos.map((ph) =>
              ph.imageUrl ? (
                <a
                  key={ph.uuid}
                  href={ph.imageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <img
                    src={ph.imageUrl}
                    alt={ph.caption || "Event photo"}
                    loading="lazy"
                    decoding="async"
                    style={{
                      width: "100%",
                      aspectRatio: "1 / 1",
                      objectFit: "cover",
                      borderRadius: "var(--spark-radius-control)",
                      border: "1px solid var(--spark-border)",
                    }}
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                </a>
              ) : null,
            )}
          </div>
        </div>
      )}

      {/* Brand Certifications */}
      {p.brandCertifications && p.brandCertifications.length > 0 ? (
        <div className="mt-5">
          <p className="label-mini mb-2">
            Brand certifications · {p.brandCertifications.length}
          </p>
          <div className="flex flex-wrap gap-2">
            {p.brandCertifications.map((cert) => (
              <span
                key={cert.id}
                className={`chip chip-sm inline-flex items-center gap-1.5 ${cert.status === "certified" ? "chip-lime" : "chip-gold"}`}
                title={`Quiz v${cert.quizVersion} of v${cert.currentVersion} · ${cert.scoreCorrect}/${cert.scoreTotal}`}
              >
                <span>
                  {cert.tenantName || "Brand"} ·{" "}
                  {cert.status === "certified"
                    ? `Certified v${cert.quizVersion}`
                    : `Re-cert needed (v${cert.quizVersion}/${cert.currentVersion})`}
                </span>
                {isAdmin ? (
                  <button
                    type="button"
                    disabled={revoking}
                    onClick={() =>
                      setRevokingCert({
                        id: cert.id,
                        tenantName: cert.tenantName || "Brand",
                      })
                    }
                    title="Revoke this certification"
                    className="underline text-xs font-bold cursor-pointer opacity-80 hover:opacity-100"
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      color: "inherit",
                    }}
                  >
                    Revoke
                  </button>
                ) : null}
              </span>
            ))}
          </div>
          {revokingCert ? (
            <SparkConfirm
              title={`Revoke ${revokingCert.tenantName} certification?`}
              body="This ambassador will need to re-pass the brand quiz before their next shift."
              confirmLabel="Revoke certification"
              tone="danger"
              busy={revoking}
              onConfirm={confirmRevokeCert}
              onCancel={() => setRevokingCert(null)}
            />
          ) : null}
        </div>
      ) : null}

      {/* Admin Compliance Credential Vault */}
      {isAdmin && p.ambassador?.id ? (
        <StaffSection what="Credentials" ambassadorId={p.ambassador.id} section={BAComplianceVaultSection} />
      ) : null}

      {/* Admin Availability & Blackouts */}
      {isAdmin && p.ambassador?.id ? (
        <StaffSection what="Availability" ambassadorId={p.ambassador.id} section={BAAvailabilitySection} />
      ) : null}

      {/* Admin Internal Notes & Post-Shift Reviews */}
      {isAdmin && p.ambassador?.id ? (
        <StaffSection what="Notes and reviews" ambassadorId={p.ambassador.id} section={BANotesReviewsSection} />
      ) : null}

      {/* Gig history */}
      <div className="mt-5">
        <p className="label-mini mb-2">
          Gig history · {p.gigHistory.length}
        </p>
        {p.gigHistory.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--spark-text-meta)" }}>
            No gigs in this workspace yet.
          </p>
        ) : (
          <div
            className="rounded-xl border overflow-hidden divide-y"
            style={{
              background: "var(--spark-surface)",
              borderColor: "var(--spark-border)",
            }}
          >
            {p.gigHistory.map((g) => (
              <div
                key={g.eventUuid}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors spark-row-hover"
                style={{ borderColor: "var(--spark-hairline, var(--spark-border))" }}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {g.venue || g.brandName || "Gig"}
                  </p>
                  <p
                    className="text-xs truncate mt-0.5"
                    style={{ color: "var(--spark-text-meta)" }}
                  >
                    {[g.brandName, g.stateCode].filter(Boolean).join(" · ") ||
                      "—"}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="label-mini">{g.status || "—"}</p>
                  {g.date && (
                    <p
                      className="text-xs tab-num mt-0.5"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {new Date(g.date).toLocaleDateString()}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default function BAProfileModal({
  ambassadorUuid,
  fallbackName,
  autoOpenDm = false,
  onClose,
}: Props) {
  return (
    <SparkOverlay
      open
      onClose={onClose}
      priority={LAYER_PRIORITY.TOP}
      size="lg"
      label={fallbackName || "Brand Ambassador profile"}
    >
      <Suspense
        fallback={
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-lg truncate">
                {fallbackName || "Loading profile…"}
              </h3>
              <CloseIconButton onClick={onClose} />
            </div>
            <p
              className="text-sm"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Loading profile…
            </p>
          </div>
        }
      >
        {/* Keyed, so an open question or a half-typed note never follows to the next person. */}
        <ProfileInner
          key={ambassadorUuid}
          ambassadorUuid={ambassadorUuid}
          autoOpenDm={autoOpenDm}
          onClose={onClose}
        />
      </Suspense>
    </SparkOverlay>
  );
}
