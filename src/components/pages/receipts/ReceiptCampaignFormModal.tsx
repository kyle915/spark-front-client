import { lazy, Suspense, useState } from "react";
import { fetchQuery } from "react-relay";
import { useMutation } from "react-relay/hooks";
import { X } from "lucide-react";
import environment from "@/api/relay/environment";
import type { ReceiptCampaignsQuery$data } from "@api/queries/__generated__/ReceiptCampaignsQuery.graphql";
import { UploadUrlQuery } from "@/api/queries/UploadUrlQuery";
import type { UploadUrlQuery as UploadUrlQueryType } from "@api/queries/__generated__/UploadUrlQuery.graphql";
import { CreateReceiptCampaignMutation } from "@/api/mutations/CreateReceiptCampaignMutation";
import type { CreateReceiptCampaignMutation as CreateReceiptCampaignMutationType } from "@api/mutations/__generated__/CreateReceiptCampaignMutation.graphql";
import { UpdateReceiptCampaignMutation } from "@/api/mutations/UpdateReceiptCampaignMutation";
import type { UpdateReceiptCampaignMutation as UpdateReceiptCampaignMutationType } from "@api/mutations/__generated__/UpdateReceiptCampaignMutation.graphql";
import { useAlertStore } from "@/store/alertStore";
import { receiptCampaignPublicUrl } from "@/utils/publicHosts";
import { inkRgba } from "@/theme/chartInk";
import { InkSwitch } from "@/motion/InkSwitch";

const LazySparkOverlay = lazy(() => import("@/shared/SparkOverlay"));

type Campaign = ReceiptCampaignsQuery$data["receiptCampaigns"][number];

export interface CampaignFormModalProps {
  tenantId: string | null;
  existing: Campaign | null;
  onClose: () => void;
  onSaved: () => void;
}

const limeButton: React.CSSProperties = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
};

const ghostButton: React.CSSProperties = {
  background: "transparent",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
};

const campaignShareUrl = (slug: string): string =>
  receiptCampaignPublicUrl(slug);

/**
 * Upload a single File to GCS and return its blob name, or throw. Mirrors
 * chatAttachments.ts's uploadChatAttachment — same getUploadUrl -> signed
 * PUT flow, scoped under receipt-campaign-images/ instead of chat_attachments/.
 */
async function uploadCampaignImage(
  file: File,
  kind: "hero" | "product",
): Promise<string> {
  const contentType = file.type || "application/octet-stream";
  const stamp = Date.now();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  const path = `receipt-campaign-images/${kind}/${stamp}-${safeName}`;

  const data = await fetchQuery<UploadUrlQueryType>(
    environment,
    UploadUrlQuery,
    {
      filePath: path,
      contentType,
    },
  ).toPromise();

  const url = data?.getUploadUrl?.uploadUrl;
  const blobName = data?.getUploadUrl?.blobName ?? path;
  if (!url) throw new Error("No signed upload URL returned");

  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);

  return blobName;
}

// Strip a leading "$" for editing the numeric reward in the form.
function stripMoney(raw: string | null | undefined): string {
  if (raw == null) return "";
  return String(raw).trim().replace(/^\$/, "");
}

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({
  label,
  children,
}) => (
  <div>
    <label className="label-mini block mb-1.5">{label}</label>
    {children}
  </div>
);

// Small file-picker with an inline preview thumbnail. Upload itself happens
// in the parent's onPick (async, blob-name state lives there) — this
// component is presentation-only.
const ImagePickerField: React.FC<{
  previewUrl: string;
  uploading: boolean;
  onPick: (file: File | null) => void;
  emptyLabel: string;
}> = ({ previewUrl, uploading, onPick, emptyLabel }) => (
  <label className="flex items-center gap-3 rounded-xl border border-dashed border-spark-border cursor-pointer p-2">
    {previewUrl ? (
      <img
        src={previewUrl}
        alt=""
        className="h-10 w-16 rounded-lg object-cover flex-shrink-0"
      />
    ) : (
      <div
        className="h-10 w-16 rounded-lg flex-shrink-0 flex items-center justify-center text-[10px] text-spark-meta"
        style={{ background: inkRgba(0.06) }}
      >
        none
      </div>
    )}
    <span className="text-xs text-spark-secondary">
      {uploading ? "Uploading…" : previewUrl ? "Replace" : emptyLabel}
    </span>
    <input
      type="file"
      accept="image/*"
      className="hidden"
      disabled={uploading}
      onChange={(e) => {
        const file = e.target.files?.[0] ?? null;
        e.target.value = "";
        onPick(file);
      }}
    />
  </label>
);

const CampaignFormModal: React.FC<CampaignFormModalProps> = ({
  tenantId,
  existing,
  onClose,
  onSaved,
}) => {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [name, setName] = useState(existing?.name ?? "");
  const [reward, setReward] = useState(
    existing ? stripMoney(existing.rewardAmount) : "",
  );
  const [headline, setHeadline] = useState(existing?.headline ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [product, setProduct] = useState(existing?.product ?? "");
  const [payoutNote, setPayoutNote] = useState(existing?.payoutNote ?? "");
  const [slug, setSlug] = useState(existing?.slug ?? "");
  const [isActive, setIsActive] = useState(existing?.isActive ?? true);
  const [budgetCap, setBudgetCap] = useState(
    existing ? stripMoney(existing.budgetCap) : "",
  );
  // Blob name once uploaded; undefined = leave unchanged (edit) / none (create).
  // Preview URL shows the just-picked file immediately, or the campaign's
  // existing image while nothing new has been picked yet.
  const [heroImage, setHeroImage] = useState<string | undefined>(undefined);
  const [heroImagePreview, setHeroImagePreview] = useState(
    existing?.heroImage ?? "",
  );
  const [productImage, setProductImage] = useState<string | undefined>(
    undefined,
  );
  const [productImagePreview, setProductImagePreview] = useState(
    existing?.productImage ?? "",
  );
  const [uploadingHero, setUploadingHero] = useState(false);
  const [uploadingProduct, setUploadingProduct] = useState(false);

  const onPickImage = async (
    file: File | null,
    kind: "hero" | "product",
  ) => {
    if (!file) return;
    const setBusy = kind === "hero" ? setUploadingHero : setUploadingProduct;
    const setBlob = kind === "hero" ? setHeroImage : setProductImage;
    const setPreview =
      kind === "hero" ? setHeroImagePreview : setProductImagePreview;
    setBusy(true);
    setPreview(URL.createObjectURL(file));
    try {
      const blobName = await uploadCampaignImage(file, kind);
      setBlob(blobName);
    } catch (e) {
      showAlert(`Image upload failed: ${(e as Error).message}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const [createCommit, creating] =
    useMutation<CreateReceiptCampaignMutationType>(
      CreateReceiptCampaignMutation,
    );
  const [updateCommit, updating] =
    useMutation<UpdateReceiptCampaignMutationType>(
      UpdateReceiptCampaignMutation,
    );
  const inFlight = creating || updating || uploadingHero || uploadingProduct;

  const save = () => {
    if (inFlight) return;
    if (!name.trim()) {
      showAlert("Give the campaign a name.", "warning");
      return;
    }
    // Reward is sent as a Float (dollars). Leave undefined if blank so the
    // server keeps its default / existing value.
    const rewardNum = reward.trim() === "" ? undefined : Number(reward.trim());
    if (rewardNum !== undefined && !Number.isFinite(rewardNum)) {
      showAlert("Reward amount must be a number (e.g. 5 or 5.00).", "warning");
      return;
    }
    // Budget cap is an optional Float (dollars). Blank clears it (null);
    // a non-numeric value is rejected.
    const budgetTrimmed = budgetCap.trim();
    const budgetNum = budgetTrimmed === "" ? undefined : Number(budgetTrimmed);
    if (budgetNum !== undefined && !Number.isFinite(budgetNum)) {
      showAlert(
        "Budget cap must be a number (e.g. 500 or 500.00).",
        "warning",
      );
      return;
    }

    if (existing) {
      updateCommit({
        variables: {
          input: {
            id: existing.id,
            name: name.trim(),
            rewardAmount: rewardNum ?? null,
            headline: headline.trim() || null,
            description: description.trim() || null,
            product: product.trim() || null,
            payoutNote: payoutNote.trim() || null,
            slug: slug.trim() || null,
            isActive,
            budgetCap: budgetNum ?? null,
            heroImage: heroImage ?? null,
            productImage: productImage ?? null,
          },
        },
        onCompleted: (res) => {
          const payload = res.updateReceiptCampaign;
          if (payload?.success) {
            showAlert(payload.message || "Campaign updated.", "success");
            onSaved();
            onClose();
          } else {
            showAlert(
              payload?.message ?? "Couldn't update the campaign.",
              "error",
            );
          }
        },
        onError: (err) => showAlert(`Update failed: ${err.message}`, "error"),
      });
    } else {
      createCommit({
        variables: {
          input: {
            tenantId,
            name: name.trim(),
            rewardAmount: rewardNum ?? null,
            headline: headline.trim() || null,
            description: description.trim() || null,
            product: product.trim() || null,
            payoutNote: payoutNote.trim() || null,
            slug: slug.trim() || null,
            isActive,
            budgetCap: budgetNum ?? null,
            heroImage: heroImage ?? null,
            productImage: productImage ?? null,
          },
        },
        onCompleted: (res) => {
          const payload = res.createReceiptCampaign;
          if (payload?.success) {
            showAlert(payload.message || "Campaign created.", "success");
            onSaved();
            onClose();
          } else {
            showAlert(
              payload?.message ?? "Couldn't create the campaign.",
              "error",
            );
          }
        },
        onError: (err) => showAlert(`Create failed: ${err.message}`, "error"),
      });
    }
  };

  return (
    <Suspense fallback={null}>
      <LazySparkOverlay
        onClose={onClose}
        saving={inFlight}
        size="lg"
        label={existing ? "Edit campaign" : "New campaign"}
      >
        <div className="max-h-[82vh] overflow-y-auto">
          <div
            className="flex items-center justify-between pb-4"
            style={{ borderBottom: "1px solid var(--spark-border)" }}
          >
            <h2 className="display text-xl font-bold">
              {existing ? "Edit campaign" : "New campaign"}
            </h2>
            <button
              type="button"
              disabled={inFlight}
              onClick={onClose}
              className="label-mini inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <X size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>Close</span>
            </button>
          </div>

          <div className="p-6 space-y-4">
            <Field label="Campaign name *">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Liquid Death $5 Back"
                className="spark-input w-full rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </Field>

            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Reward amount ($)">
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={reward}
                  onChange={(e) => setReward(e.target.value)}
                  placeholder="5.00"
                  className="spark-input w-full rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
                />
              </Field>
              <Field label="Product">
                <input
                  type="text"
                  value={product}
                  onChange={(e) => setProduct(e.target.value)}
                  placeholder="What must they buy?"
                  className="spark-input w-full rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
                />
              </Field>
            </div>

            <Field label="Budget cap ($, optional)">
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={budgetCap}
                onChange={(e) => setBudgetCap(e.target.value)}
                placeholder="Total to spend on this campaign — leave blank for no cap."
                className="spark-input w-full rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </Field>

            <Field label="Headline">
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Shown big on the public page (e.g. Get $5 back)"
                className="spark-input w-full rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </Field>

            <Field label="Description">
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Short blurb shown under the headline."
                className="spark-input w-full rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Hero image">
                <ImagePickerField
                  previewUrl={heroImagePreview}
                  uploading={uploadingHero}
                  onPick={(f) => onPickImage(f, "hero")}
                  emptyLabel="Upload banner"
                />
                <p
                  className="text-[10px] mt-1"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Wide lifestyle/brand photo shown above the fold.
                </p>
              </Field>
              <Field label="Product image">
                <ImagePickerField
                  previewUrl={productImagePreview}
                  uploading={uploadingProduct}
                  onPick={(f) => onPickImage(f, "product")}
                  emptyLabel="Upload product shot"
                />
                <p
                  className="text-[10px] mt-1"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Smaller decorative product/can photo.
                </p>
              </Field>
            </div>

            <Field label="Payout note">
              <input
                type="text"
                value={payoutNote}
                onChange={(e) => setPayoutNote(e.target.value)}
                placeholder="Internal note for this campaign's payouts (optional)."
                className="spark-input w-full rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
              />
            </Field>

            <Field label="Custom slug">
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="Leave blank to auto-generate from the name."
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="spark-input w-full rounded-xl px-3.5 py-2.5 text-sm mono focus:outline-none"
              />
              {slug.trim() && (
                <p
                  className="mono text-[10px] mt-1"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {campaignShareUrl(slug.trim())}
                </p>
              )}
            </Field>

            <InkSwitch
              checked={isActive}
              onChange={setIsActive}
              disabled={inFlight}
              size="md"
              className="gap-3"
              ariaLabel="Active — accept submissions on the public page"
              label={
                <span className="text-sm" style={{ color: "var(--spark-text)" }}>
                  Active — accept submissions on the public page
                </span>
              }
            />
          </div>

          <div
            className="px-6 py-4 flex justify-end gap-3"
            style={{ borderTop: "1px solid var(--spark-border)" }}
          >
            <button
              type="button"
              disabled={inFlight}
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50 cursor-pointer"
              style={ghostButton}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={inFlight}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-40 cursor-pointer"
              style={limeButton}
            >
              {inFlight
                ? "Saving…"
                : existing
                  ? "Save changes"
                  : "Create campaign"}
            </button>
          </div>
        </div>
      </LazySparkOverlay>
    </Suspense>
  );
};

export default CampaignFormModal;
