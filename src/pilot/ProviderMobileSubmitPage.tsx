import React, { useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { buildInitialShiftFormState, type MobileVisitSeed } from "./pilotHelpers";
import {
  FIELD_PHOTO_PREP,
  RECEIPT_UPLOAD_PREP,
  makeThumbnail,
  prepareImageForUpload,
  snapshotFileToMemory,
} from "@/utils/compressImageForUpload";
import { coerceHeicFile } from "@/components/pages/checkin/heicUpload";
import FieldLangToggle from "@/components/pages/checkin/FieldLangToggle";
import { tf, useFieldLocale } from "@/components/pages/checkin/fieldLocale";
import { parseLocaleNumber } from "@/utils";

interface AssignmentContext {
  ok: boolean;
  error?: string;
  submission_code: string;
  brand_name: string;
  provider_name: string;
  scope_type: string;
  program_name: string | null;
  due_date: string | null;
  visit: MobileVisitSeed | null;
  products: { id: number; name: string }[];
}

interface PreparedAttachment {
  id: string;
  file: File;
  thumbUrl: string | null;
  originalBytes: number;
}

interface ProviderSubmitDraft {
  storeBanner: string;
  storeNumber: string;
  address: string;
  city: string;
  stateCode: string;
  visitDate: string;
  shiftKey: string;
  repName: string;
  samplesDistributed: string;
  consumersSampled: string;
  repObservedUnits: string;
  notes: string;
  productSpendAmount: string;
  supplySpendAmount: string;
  isReceiptItemized: boolean;
  savedAt: number;
}

const DRAFT_PREFIX = "spark:provider-submit-draft:v1:";

function localYmdToday(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function readLocalDraft(code: string): ProviderSubmitDraft | null {
  if (!code || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_PREFIX}${code}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProviderSubmitDraft>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      storeBanner: String(parsed.storeBanner ?? ""),
      storeNumber: String(parsed.storeNumber ?? ""),
      address: String(parsed.address ?? ""),
      city: String(parsed.city ?? ""),
      stateCode: String(parsed.stateCode ?? ""),
      visitDate: String(parsed.visitDate ?? localYmdToday()),
      shiftKey: String(parsed.shiftKey ?? "default"),
      repName: String(parsed.repName ?? ""),
      samplesDistributed: String(parsed.samplesDistributed ?? ""),
      consumersSampled: String(parsed.consumersSampled ?? ""),
      repObservedUnits: String(parsed.repObservedUnits ?? ""),
      notes: String(parsed.notes ?? ""),
      productSpendAmount: String(parsed.productSpendAmount ?? ""),
      supplySpendAmount: String(parsed.supplySpendAmount ?? ""),
      isReceiptItemized: parsed.isReceiptItemized !== false,
      savedAt: Number(parsed.savedAt ?? Date.now()),
    };
  } catch {
    return null;
  }
}

function writeLocalDraft(code: string, draft: ProviderSubmitDraft): void {
  if (!code || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${DRAFT_PREFIX}${code}`, JSON.stringify(draft));
  } catch {
    /* ignore storage quota errors */
  }
}

function clearLocalDraft(code: string): void {
  if (!code || typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${DRAFT_PREFIX}${code}`);
  } catch {
    /* ignore */
  }
}

function apiBaseUrl(): string {
  const gql = (import.meta.env.VITE_GRAPHQL_ENDPOINT as string | undefined) ?? "";
  try {
    return new URL(gql).origin;
  } catch {
    return "";
  }
}

/**
 * Phone-first mobile recap + multi-photo + multi-receipt submission flow for
 * assigned field agencies (`/provider-submit/:code`).
 *
 * Parity with Check-In PWA:
 * - Offline localStorage draft auto-save/restore & retry banner
 * - Pure-WASM HEIC decoding + client-side JPEG downscaling + Android snapshotFileToMemory
 * - Multi-append photo/receipt queues with thumbnails & per-item removal
 * - Bilingual EN / ES toggle
 */
export const ProviderMobileSubmitPage: React.FC = () => {
  const { code = "" } = useParams<{ code: string }>();
  const [lang] = useFieldLocale();
  const [ctx, setCtx] = useState<AssignmentContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(
    () => (typeof navigator === "undefined" ? true : navigator.onLine !== false),
  );
  const [restoredDraft, setRestoredDraft] = useState(false);

  const [storeBanner, setStoreBanner] = useState("");
  const [storeNumber, setStoreNumber] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [visitDate, setVisitDate] = useState(() => localYmdToday());
  const [shiftKey, setShiftKey] = useState("default");
  const [repName, setRepName] = useState("");
  const [samplesDistributed, setSamplesDistributed] = useState("");
  const [consumersSampled, setConsumersSampled] = useState("");
  const [repObservedUnits, setRepObservedUnits] = useState("");
  const [notes, setNotes] = useState("");
  const [productSpendAmount, setProductSpendAmount] = useState("");
  const [supplySpendAmount, setSupplySpendAmount] = useState("");
  const [isReceiptItemized, setIsReceiptItemized] = useState(true);
  const [photos, setPhotos] = useState<PreparedAttachment[]>([]);
  const [receipts, setReceipts] = useState<PreparedAttachment[]>([]);
  const [optimizing, setOptimizing] = useState<"photos" | "receipts" | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedVisitUuid, setSubmittedVisitUuid] = useState<string | null>(null);
  const hydratedRef = useRef(false);
  const submittingRef = useRef(false);
  const liveObjectUrlsRef = useRef<Set<string>>(new Set());

  const revokeObjectUrl = (url: string | null | undefined) => {
    if (!url) return;
    liveObjectUrlsRef.current.delete(url);
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(url);
    }
  };

  const revokeAttachments = (items: ReadonlyArray<PreparedAttachment>) => {
    for (const item of items) {
      revokeObjectUrl(item.thumbUrl);
    }
  };

  useEffect(() => {
    const urls = liveObjectUrlsRef.current;
    return () => {
      for (const url of urls) {
        if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
          URL.revokeObjectURL(url);
        }
      }
      urls.clear();
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const resetFormForShift = (visit: AssignmentContext["visit"] | null | undefined) => {
    const fresh = buildInitialShiftFormState(visit);
    setStoreBanner(fresh.storeBanner);
    setStoreNumber(fresh.storeNumber);
    setAddress(fresh.address);
    setCity(fresh.city);
    setStateCode(fresh.stateCode);
    setVisitDate(fresh.visitDate || localYmdToday());
    setShiftKey(fresh.shiftKey);
    setRepName(fresh.repName);
    setSamplesDistributed(fresh.samplesDistributed);
    setConsumersSampled(fresh.consumersSampled);
    setRepObservedUnits(fresh.repObservedUnits);
    setNotes(fresh.notes);
    setProductSpendAmount(fresh.productSpendAmount);
    setSupplySpendAmount(fresh.supplySpendAmount);
    setIsReceiptItemized(fresh.isReceiptItemized);
    setPhotos((prev) => {
      revokeAttachments(prev);
      return [];
    });
    setReceipts((prev) => {
      revokeAttachments(prev);
      return [];
    });
    setSubmitError(null);
    setSubmittedVisitUuid(null);
    setRestoredDraft(false);
    clearLocalDraft(code);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`${apiBaseUrl()}/api/public/provider-submit/${encodeURIComponent(code)}`)
      .then(async (r) => {
        const json = (await r.json()) as AssignmentContext;
        if (cancelled) return;
        if (!r.ok || !json.ok) {
          setLoadError(json.error ?? "Assignment link is unavailable or revoked.");
        } else {
          setCtx(json);
          const saved = readLocalDraft(code);
          if (saved) {
            setStoreBanner(json.visit ? json.visit.store_label : saved.storeBanner);
            setStoreNumber(saved.storeNumber);
            setAddress(json.visit ? json.visit.address : saved.address);
            setCity(json.visit ? json.visit.city : saved.city);
            setStateCode(json.visit ? json.visit.state_code : saved.stateCode);
            setVisitDate(json.visit ? json.visit.visit_date : saved.visitDate);
            setShiftKey(saved.shiftKey);
            setRepName(saved.repName);
            setSamplesDistributed(saved.samplesDistributed);
            setConsumersSampled(saved.consumersSampled);
            setRepObservedUnits(saved.repObservedUnits);
            setNotes(saved.notes);
            setProductSpendAmount(saved.productSpendAmount);
            setSupplySpendAmount(saved.supplySpendAmount);
            setIsReceiptItemized(saved.isReceiptItemized);
            setRestoredDraft(true);
          } else if (json.visit) {
            setStoreBanner(json.visit.store_label);
            setAddress(json.visit.address);
            setCity(json.visit.city);
            setStateCode(json.visit.state_code);
            setVisitDate(json.visit.visit_date);
          }
          hydratedRef.current = true;
        }
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadError("Unable to reach Spark field server. Check connection.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  // Persist offline draft automatically as the field rep types.
  useEffect(() => {
    if (!hydratedRef.current || !code || submittedVisitUuid) return;
    const hasTyped = Boolean(
      storeBanner.trim() ||
        repName.trim() ||
        samplesDistributed.trim() ||
        consumersSampled.trim() ||
        repObservedUnits.trim() ||
        notes.trim() ||
        productSpendAmount.trim() ||
        supplySpendAmount.trim(),
    );
    if (!hasTyped) return;
    writeLocalDraft(code, {
      storeBanner,
      storeNumber,
      address,
      city,
      stateCode,
      visitDate,
      shiftKey,
      repName,
      samplesDistributed,
      consumersSampled,
      repObservedUnits,
      notes,
      productSpendAmount,
      supplySpendAmount,
      isReceiptItemized,
      savedAt: Date.now(),
    });
  }, [
    code,
    submittedVisitUuid,
    storeBanner,
    storeNumber,
    address,
    city,
    stateCode,
    visitDate,
    shiftKey,
    repName,
    samplesDistributed,
    consumersSampled,
    repObservedUnits,
    notes,
    productSpendAmount,
    supplySpendAmount,
    isReceiptItemized,
  ]);

  const processSelectedFiles = async (
    rawFiles: FileList | null,
    target: "photos" | "receipts",
  ) => {
    const list = Array.from(rawFiles ?? []);
    if (list.length === 0) return;
    setOptimizing(target);
    const prepOptions = target === "photos" ? FIELD_PHOTO_PREP : RECEIPT_UPLOAD_PREP;
    const prepared: PreparedAttachment[] = [];
    for (const raw of list) {
      try {
        const coerced = await coerceHeicFile(raw);
        const compressed = await prepareImageForUpload(coerced, prepOptions);
        const snap = await snapshotFileToMemory(compressed);
        const thumbFile =
          snap.type.startsWith("image/") ? await makeThumbnail(snap, 280).catch(() => null) : null;
        const thumbUrl =
          thumbFile && typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
            ? URL.createObjectURL(thumbFile)
            : null;
        if (thumbUrl) liveObjectUrlsRef.current.add(thumbUrl);
        prepared.push({
          id: `${target}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file: snap,
          thumbUrl,
          originalBytes: raw.size,
        });
      } catch {
        const snap = await snapshotFileToMemory(raw).catch(() => raw);
        prepared.push({
          id: `${target}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file: snap,
          thumbUrl: null,
          originalBytes: raw.size,
        });
      }
    }
    const mergeCapped = (prev: PreparedAttachment[]) => {
      const combined = [...prev, ...prepared];
      if (combined.length > 20) {
        revokeAttachments(combined.slice(20));
        return combined.slice(0, 20);
      }
      return combined;
    };
    if (target === "photos") {
      setPhotos(mergeCapped);
    } else {
      setReceipts(mergeCapped);
    }
    setOptimizing(null);
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => {
      const removed = prev.find((item) => item.id === id);
      if (removed?.thumbUrl) revokeObjectUrl(removed.thumbUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const removeReceipt = (id: string) => {
    setReceipts((prev) => {
      const removed = prev.find((item) => item.id === id);
      if (removed?.thumbUrl) revokeObjectUrl(removed.thumbUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    if (!isOnline) {
      setSubmitError(
        lang === "es"
          ? "Sin conexión — tu borrador está guardado en este dispositivo. Reintenta cuando vuelva la señal."
          : "Offline — your draft is saved on this device. Tap Submit again once signal returns.",
      );
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const form = new FormData();
      const expenseLines: {
        category: string;
        amount: string;
        description: string;
        is_itemized: boolean;
      }[] = [];
      if (productSpendAmount.trim()) {
        const parsedProduct = parseLocaleNumber(productSpendAmount);
        if (parsedProduct === null || parsedProduct < 0) {
          setSubmitError(
            lang === "es"
              ? "Ingresa un gasto de producto válido."
              : "Enter a valid product spend amount.",
          );
          return;
        }
        expenseLines.push({
          category: "product",
          amount: parsedProduct.toFixed(2),
          description: "Field product purchase",
          is_itemized: isReceiptItemized,
        });
      }
      if (supplySpendAmount.trim()) {
        const parsedSupply = parseLocaleNumber(supplySpendAmount);
        if (parsedSupply === null || parsedSupply < 0) {
          setSubmitError(
            lang === "es"
              ? "Ingresa un gasto de suministros válido."
              : "Enter a valid supplies spend amount.",
          );
          return;
        }
        expenseLines.push({
          category: "supplies",
          amount: parsedSupply.toFixed(2),
          description: "Demo supplies",
          is_itemized: isReceiptItemized,
        });
      }
      const payload = {
        store_banner: storeBanner,
        store_number: storeNumber,
        address,
        city,
        state: stateCode,
        visit_date: visitDate,
        shift_key: shiftKey,
        rep_name: repName,
        samples_distributed: samplesDistributed ? Number(samplesDistributed) : null,
        consumers_sampled: consumersSampled ? Number(consumersSampled) : null,
        rep_observed_units: repObservedUnits ? Number(repObservedUnits) : null,
        notes,
        expense_lines: expenseLines,
      };
      form.append("payload", JSON.stringify(payload));
      for (const p of photos) {
        form.append("photos", p.file);
      }
      for (const r of receipts) {
        form.append("receipts", r.file);
      }

      const resp = await fetch(
        `${apiBaseUrl()}/api/public/provider-submit/${encodeURIComponent(code)}`,
        {
          method: "POST",
          body: form,
        },
      );
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        visit_uuid?: string;
      };
      if (!resp.ok || !data.ok) {
        setSubmitError(data.error ?? "Submission failed.");
      } else {
        clearLocalDraft(code);
        setRestoredDraft(false);
        setPhotos((prev) => {
          revokeAttachments(prev);
          return [];
        });
        setReceipts((prev) => {
          revokeAttachments(prev);
          return [];
        });
        setSubmittedVisitUuid(data.visit_uuid ?? "submitted");
      }
    } catch {
      setSubmitError(
        "Network error while uploading — your draft is still saved on this device so you can retry safely.",
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div
        className="min-h-[100dvh] flex items-center justify-center p-6"
        style={{ background: "var(--spark-bg)", color: "var(--spark-text)" }}
      >
        <p className="text-sm mono">Loading field assignment…</p>
      </div>
    );
  }

  if (loadError || !ctx) {
    return (
      <div
        className="min-h-[100dvh] flex items-center justify-center p-6"
        style={{ background: "var(--spark-bg)", color: "var(--spark-text)" }}
      >
        <div
          className="max-w-md w-full rounded-xl p-6"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-danger-border)",
          }}
        >
          <p className="text-xs uppercase tracking-wider mono mb-2" style={{ color: "var(--spark-orange)" }}>
            Assignment unavailable
          </p>
          <h1 className="text-lg font-bold mb-2">{loadError}</h1>
          <p className="text-xs text-spark-meta">
            Contact your agency coordinator or brand workspace admin for an active assignment link.
          </p>
        </div>
      </div>
    );
  }

  if (submittedVisitUuid) {
    return (
      <div
        className="min-h-[100dvh] flex items-center justify-center p-6"
        style={{ background: "var(--spark-bg)", color: "var(--spark-text)" }}
      >
        <div
          className="max-w-md w-full rounded-xl p-6"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-ok-border)",
          }}
        >
          <p className="text-xs uppercase tracking-wider mono mb-1" style={{ color: "var(--spark-ok-ink)" }}>
            Submitted for review
          </p>
          <h1 className="text-xl font-bold mb-2">
            {ctx.brand_name} recap received
          </h1>
          <p className="text-sm text-spark-secondary mb-4">
            Filed under {ctx.provider_name} ({photos.length} photo
            {photos.length === 1 ? "" : "s"}, {receipts.length} receipt
            {receipts.length === 1 ? "" : "s"}).
          </p>
          <button
            type="button"
            onClick={() => {
              resetFormForShift(ctx.visit);
            }}
            className="w-full py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
            style={{ background: "var(--spark-lime)", color: "var(--spark-on-accent)" }}
          >
            Submit another shift on this assignment
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-[100dvh] py-6 px-4"
      style={{ background: "var(--spark-bg)", color: "var(--spark-text)" }}
    >
      <div className="max-w-lg mx-auto space-y-4">
        <header
          className="rounded-xl p-5"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
            <span
              className="text-xs mono px-2 py-0.5 rounded-full"
              style={{
                background: "var(--spark-ok-bg)",
                color: "var(--spark-ok-ink)",
              }}
            >
              {ctx.submission_code}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-spark-meta">{ctx.provider_name}</span>
              <FieldLangToggle dark />
            </div>
          </div>
          <h1 className="text-xl font-bold">{ctx.brand_name}</h1>
          <p className="text-xs text-spark-meta mt-1">
            {ctx.program_name ? `${ctx.program_name} · ` : ""}
            {ctx.visit
              ? `Assigned visit: ${ctx.visit.store_label}`
              : "Mobile field recap, photos & receipts"}
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap text-xs">
            <span
              className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
              style={
                isOnline
                  ? { background: "var(--spark-ok-bg)", color: "var(--spark-ok-ink)" }
                  : { background: "var(--spark-warn-bg)", color: "var(--spark-warn-badge-ink)" }
              }
            >
              {isOnline
                ? restoredDraft
                  ? tf(lang, "Draft saved on this device")
                  : "Online · auto-saving draft"
                : "Offline · draft saved locally"}
            </span>
            {restoredDraft ? (
              <button
                type="button"
                onClick={() => resetFormForShift(ctx.visit)}
                className="underline text-spark-meta hover:text-spark-text bg-transparent border-0 cursor-pointer text-xs"
              >
                {tf(lang, "Clear draft")}
              </button>
            ) : null}
          </div>
        </header>

        <form
          onSubmit={handleSubmit}
          className="rounded-xl p-5 space-y-4"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
          }}
        >
          {submitError && (
            <div
              className="p-3 rounded-lg text-xs"
              style={{
                background: "var(--spark-danger-bg)",
                color: "var(--spark-danger-ink)",
                border: "1px solid var(--spark-danger-border)",
              }}
            >
              {submitError}
            </div>
          )}

          {!ctx.visit && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 block text-xs text-spark-secondary">
                Store / Retailer Banner *
                <input
                  required
                  value={storeBanner}
                  onChange={(e) => setStoreBanner(e.target.value)}
                  placeholder="e.g. FreshMart"
                  className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
                />
              </label>
              <label className="block text-xs text-spark-secondary">
                Store #
                <input
                  value={storeNumber}
                  onChange={(e) => setStoreNumber(e.target.value)}
                  placeholder="102"
                  className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
                />
              </label>
              <label className="sm:col-span-3 block text-xs text-spark-secondary">
                Street Address
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="400 Congress Ave"
                  className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
                />
              </label>
              <label className="sm:col-span-2 block text-xs text-spark-secondary">
                City
                <input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Austin"
                  className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
                />
              </label>
              <label className="block text-xs text-spark-secondary">
                State
                <input
                  value={stateCode}
                  maxLength={2}
                  onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                  placeholder="TX"
                  className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
                />
              </label>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-spark-secondary">
              Visit Date *
              <input
                type="date"
                required
                value={visitDate}
                disabled={Boolean(ctx.visit)}
                onChange={(e) => setVisitDate(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
              />
            </label>
            <label className="block text-xs text-spark-secondary">
              Shift Window
              <select
                value={shiftKey}
                onChange={(e) => setShiftKey(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
              >
                <option value="default">Standard shift</option>
                <option value="morning">Morning shift</option>
                <option value="afternoon">Afternoon shift</option>
                <option value="evening">Evening shift</option>
              </select>
            </label>
          </div>

          <label className="block text-xs text-spark-secondary">
            Field Representative Name *
            <input
              required
              value={repName}
              onChange={(e) => setRepName(e.target.value)}
              placeholder="Alex Rivera"
              className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
            />
          </label>

          <div className="grid grid-cols-3 gap-2.5">
            <label className="block text-xs text-spark-secondary">
              Samples Out
              <input
                type="number"
                min={0}
                value={samplesDistributed}
                onChange={(e) => setSamplesDistributed(e.target.value)}
                placeholder="90"
                className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm mono bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
              />
            </label>
            <label className="block text-xs text-spark-secondary">
              Sampled Ppl
              <input
                type="number"
                min={0}
                value={consumersSampled}
                onChange={(e) => setConsumersSampled(e.target.value)}
                placeholder="75"
                className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm mono bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
              />
            </label>
            <label className="block text-xs text-spark-secondary">
              Units Sold
              <input
                type="number"
                min={0}
                value={repObservedUnits}
                onChange={(e) => setRepObservedUnits(e.target.value)}
                placeholder="24"
                className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm mono bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-spark-secondary">
              Product Spend ($)
              <input
                type="text"
                inputMode="decimal"
                value={productSpendAmount}
                onChange={(e) => setProductSpendAmount(e.target.value)}
                placeholder="0.00"
                className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm mono bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
              />
            </label>
            <label className="block text-xs text-spark-secondary">
              Supplies Spend ($)
              <input
                type="text"
                inputMode="decimal"
                value={supplySpendAmount}
                onChange={(e) => setSupplySpendAmount(e.target.value)}
                placeholder="0.00"
                className="mt-1 w-full px-3 py-2.5 rounded-lg text-sm mono bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
              />
            </label>
          </div>

          {/* Multi-photo upload with HEIC conversion & compression */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-spark-secondary">
              Activation &amp; Shelf Photos (iPhone HEIC auto-converted &amp; compressed)
              <input
                type="file"
                multiple
                accept="image/*,.heic,.heif"
                onChange={(e) => {
                  void processSelectedFiles(e.target.files, "photos");
                  e.target.value = "";
                }}
                className="mt-1 block w-full text-xs text-spark-secondary file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-spark-border file:text-xs file:font-semibold file:bg-spark-surface-2 file:text-spark-text"
              />
            </label>
            {optimizing === "photos" ? (
              <p className="text-xs mono" style={{ color: "var(--spark-warn-badge-ink)" }}>
                Optimizing photos for fast upload…
              </p>
            ) : null}
            {photos.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {photos.map((p) => (
                  <div
                    key={p.id}
                    className="relative rounded-lg overflow-hidden border border-spark-border bg-spark-surface-2"
                  >
                    {p.thumbUrl ? (
                      <img
                        src={p.thumbUrl}
                        alt={p.file.name}
                        className="w-full h-20 object-cover"
                      />
                    ) : (
                      <div className="w-full h-20 flex items-center justify-center text-xs text-spark-meta px-1 truncate">
                        {p.file.name}
                      </div>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${p.file.name}`}
                      onClick={() => removePhoto(p.id)}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[rgba(10,13,9,0.78)] text-[#f2f3ee] text-xs leading-none flex items-center justify-center border-0 cursor-pointer"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Multi-receipt upload (images compressed + PDF preserved) */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-spark-secondary">
              Expense Receipts (multiple photos or PDFs)
              <input
                type="file"
                multiple
                accept="image/*,application/pdf,.heic,.heif"
                onChange={(e) => {
                  void processSelectedFiles(e.target.files, "receipts");
                  e.target.value = "";
                }}
                className="mt-1 block w-full text-xs text-spark-secondary file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-spark-border file:text-xs file:font-semibold file:bg-spark-surface-2 file:text-spark-text"
              />
            </label>
            {optimizing === "receipts" ? (
              <p className="text-xs mono" style={{ color: "var(--spark-warn-badge-ink)" }}>
                Optimizing receipts…
              </p>
            ) : null}
            {receipts.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {receipts.map((r) => (
                    <span
                      key={r.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] bg-spark-surface-2 text-spark-text border border-spark-border"
                    >
                      <span className="truncate max-w-[160px]">{r.file.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${r.file.name}`}
                        onClick={() => removeReceipt(r.id)}
                        className="text-spark-meta hover:text-spark-text bg-transparent border-0 cursor-pointer p-0"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-spark-secondary">
                  <input
                    type="checkbox"
                    checked={isReceiptItemized}
                    onChange={(e) => setIsReceiptItemized(e.target.checked)}
                  />
                  Receipts include itemized line items (uncheck if summary slip only)
                </label>
              </div>
            )}
          </div>

          <label className="block text-xs text-spark-secondary">
            Consumer &amp; Store Notes
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Shelf stock level, buyer feedback, top flavor…"
              className="mt-1 w-full px-3 py-2 rounded-lg text-sm bg-[var(--spark-field-bg)] border border-spark-border text-spark-text"
            />
          </label>

          <button
            type="submit"
            disabled={submitting || optimizing !== null}
            className="w-full py-3 rounded-lg text-sm font-bold transition cursor-pointer disabled:opacity-50"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
          >
            {submitting
              ? tf(lang, "Uploading recap & proof…")
              : tf(lang, "Submit Field Recap")}
          </button>
        </form>
      </div>
    </div>
  );
};

export default ProviderMobileSubmitPage;
