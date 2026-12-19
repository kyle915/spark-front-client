import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { fetchQuery } from "relay-runtime";
import { useRelayEnvironment } from "react-relay/hooks";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Inbox,
  Link2,
  Presentation,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { RetailerPitchAiNoteQuery } from "@/api/queries/RetailerPitchAiNoteQuery";
import type { RetailerPitchAiNoteQuery as RetailerPitchAiNoteQueryType } from "@api/queries/__generated__/RetailerPitchAiNoteQuery.graphql";
import {
  BUYER_INQUIRY_STATUS_OPTIONS,
  buildBuyerInquiryExpansionWaveUrl,
  buyerInquiryStatusLabel,
  buyerInquiryStatusStyle,
  normalizeBuyerInquiryStatus,
  type BuyerInquiryRow,
  type BuyerInquiryStatus,
} from "@/components/pages/client-dashboard/buyerInquiryHelpers";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import SparkSheet from "@/shared/SparkSheet";
import SparkPrimaryButton from "@/shared/SparkPrimaryButton";
import SparkGhostButton from "@/shared/SparkGhostButton";
import { useAlertStore } from "@/store/alertStore";
import { buyerProofReadoutUrl, pitchPublicUrl } from "@/utils/publicHosts";
import {
  fetchPublicPitchPayload,
  pitchApiOrigin,
  type PitchPayload,
} from "@/public/pitch/pitchDeckTypes";
import { inputColorScheme } from "@/theme/inputColorScheme";
import { fetchBrandKitStudioStatus } from "@/components/pages/brand-kit/brandKitStudioClient";
import { RecapPhotoImg } from "@/recap/RecapPhotoImg";
import { formatDeckOpenStatus } from "./programReportHelpers";
import { normalizeCrossFilterStateCode } from "./cohortAndRepeatHelpers";
import useSparkRole from "@/hooks/useSparkRole";

const BUYER_PACK_BOOTSTRAP_QUERY = `
  query BuyerProofPackBootstrap($tenantId: ID) {
    photoWall(
      tenantId: $tenantId
      startDate: null
      endDate: null
      retailer: null
      market: null
      sku: null
      category: null
      search: null
      pinnedOnly: false
      first: 1
      offset: 0
    ) {
      retailers
      markets
    }
    tenantConsumerBreakdown(tenantId: $tenantId) {
      byStore {
        label
      }
      byState {
        label
      }
    }
    buyerPitchDecks(tenantId: $tenantId) {
      uuid
      token
      title
      buyerName
      periodStart
      periodEnd
      retailerFilter
      marketFilter
      hasPasscode
      revokedAt
      photoCount
      viewCount
      lastViewedAt
      inquiryCount
      lastInquiryAt
      createdAt
    }
    buyerInquiries(tenantId: $tenantId, limit: 12) {
      uuid
      sourceKind
      deckUuid
      deckTitle
      token
      retailer
      market
      buyerName
      buyerEmail
      company
      intent
      intentLabel
      storesCount
      note
      createdAt
      status
      statusUpdatedAt
      statusNote
    }
  }
`;

const BUYER_PACK_LIFT_SIGNALS_QUERY = `
  query BuyerProofPackLiftSignals(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $chains: [String!]
  ) {
    tenantProgramDashboardInsights(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      chains: $chains
    ) {
      shelfPlacementLift {
        auditedVisits
        secondaryDisplayMultiplier
        promoTag {
          promoVisits
          unitsMultiplier
          conversionDeltaPts
        }
      }
      posHaloCurve {
        matchedStores
        duringDemoLiftPct
        postDemoHaloPct
      }
      priceElasticity {
        totalPricedVisits
        promoVsPremiumMultiplier
        optimalTierLabel
      }
    }
  }
`;

const BUYER_PACK_READINESS_CLIENT_QUERY = `
  query BuyerProofPackReadinessClient(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $retailer: String
    $market: String
    $chains: [String!]
    $states: [String!]
  ) {
    photoWall(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      retailer: $retailer
      market: $market
      sku: null
      category: null
      search: null
      pinnedOnly: false
      first: 1
      offset: 0
    ) {
      total
    }
    tenantConsumerBreakdown(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      chains: $chains
      states: $states
    ) {
      recaps
    }
  }
`;

const BUYER_PACK_READINESS_STAFF_QUERY = `
  query BuyerProofPackReadinessStaff(
    $tenantId: ID!
    $startDate: String
    $endDate: String
    $retailer: String
    $market: String
    $chains: [String!]
    $states: [String!]
  ) {
    photoWall(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      retailer: $retailer
      market: $market
      sku: null
      category: null
      search: null
      pinnedOnly: false
      first: 1
      offset: 0
    ) {
      total
    }
    tenantConsumerBreakdown(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
      chains: $chains
      states: $states
    ) {
      recaps
    }
    tenantProgramHealth(
      tenantId: $tenantId
      startDate: $startDate
      endDate: $endDate
    ) {
      filed
      approved
      missing
    }
  }
`;

const CREATE_BUYER_PACK_MUTATION = `
  mutation CreateBuyerProofPack(
    $tenantId: ID
    $title: String!
    $subtitle: String
    $buyerName: String
    $introNote: String
    $periodStart: String
    $periodEnd: String
    $retailerFilter: String
    $marketFilter: String
    $includeCosts: Boolean!
    $passcode: String
    $expiresInDays: Int
    $slideConfigJson: String
    $deckType: String
  ) {
    createBuyerPitchDeck(
      tenantId: $tenantId
      title: $title
      subtitle: $subtitle
      buyerName: $buyerName
      introNote: $introNote
      periodStart: $periodStart
      periodEnd: $periodEnd
      retailerFilter: $retailerFilter
      marketFilter: $marketFilter
      includeCosts: $includeCosts
      passcode: $passcode
      expiresInDays: $expiresInDays
      slideConfigJson: $slideConfigJson
      deckType: $deckType
    ) {
      ok
      error
      deck {
        uuid
        token
        title
        buyerName
        periodStart
        periodEnd
        retailerFilter
        marketFilter
        hasPasscode
        revokedAt
        photoCount
        viewCount
        lastViewedAt
        createdAt
      }
    }
  }
`;

const CREATE_POST_WAVE_FOLLOWUP_MUTATION = `
  mutation CreatePostWaveFollowupPack(
    $tenantId: ID
    $retailerFilter: String
    $marketFilter: String
    $buyerName: String
    $introNote: String
    $days: Int
  ) {
    createPostWaveFollowupDeck(
      tenantId: $tenantId
      retailerFilter: $retailerFilter
      marketFilter: $marketFilter
      buyerName: $buyerName
      introNote: $introNote
      days: $days
    ) {
      ok
      error
      deck {
        uuid
        token
        title
        buyerName
        periodStart
        periodEnd
        retailerFilter
        marketFilter
        hasPasscode
        revokedAt
        photoCount
        viewCount
        lastViewedAt
        createdAt
      }
    }
  }
`;

const CUSTOMIZABLE_SLIDES = [
  { id: "kpis", label: "Headline KPIs & Banners" },
  { id: "footprint", label: "Geographic Footprint Map" },
  { id: "halo", label: "2–4 Week POS Lift Halo" },
  { id: "shelf", label: "Shelf OSA & Price Compliance" },
  { id: "merchandising", label: "Merchandising & Promo Lift" },
  { id: "shelf-concept", label: "Proposed Shelf & Cold-Box Concept" },
  { id: "stores", label: "Top Performing Doors" },
  { id: "skus", label: "Winning SKUs Scorecard" },
  { id: "voice", label: "Shopper Voice & Quotes" },
  { id: "photos", label: "Curated In-Store Proof Photos" },
] as const;

const REVOKE_BUYER_PACK_MUTATION = `
  mutation RevokeBuyerProofPack($deckUuid: String!, $tenantId: ID) {
    revokeBuyerPitchDeck(deckUuid: $deckUuid, tenantId: $tenantId) {
      ok
      error
    }
  }
`;

const UPDATE_BUYER_INQUIRY_STATUS_MUTATION = `
  mutation UpdateBuyerInquiryStatusInline(
    $inquiryUuid: String!
    $status: String!
    $note: String
    $tenantId: ID
  ) {
    updateBuyerInquiryStatus(
      inquiryUuid: $inquiryUuid
      status: $status
      note: $note
      tenantId: $tenantId
    ) {
      ok
      error
      inquiry {
        uuid
        status
        statusUpdatedAt
        statusNote
      }
    }
  }
`;

interface BuyerDeckSummaryItem {
  uuid: string;
  token: string;
  title: string;
  buyerName?: string | null;
  periodStart: string;
  periodEnd: string;
  retailerFilter?: string | null;
  marketFilter?: string | null;
  hasPasscode?: boolean;
  revokedAt?: string | null;
  photoCount?: number;
  viewCount?: number;
  lastViewedAt?: string | null;
  inquiryCount?: number;
  lastInquiryAt?: string | null;
  createdAt?: string;
}

interface LiftSignalsPreview {
  secondaryDisplayMultiplier?: number | null;
  promoUnitsMultiplier?: number | null;
  duringDemoLiftPct?: number | null;
  postDemoHaloPct?: number | null;
  promoVsPremiumMultiplier?: number | null;
  matchedPosStores?: number;
}

type BootstrapResponse = {
  photoWall?: {
    retailers?: string[] | null;
    markets?: string[] | null;
  } | null;
  tenantConsumerBreakdown?: {
    byStore?: Array<{ label?: string | null } | null> | null;
    byState?: Array<{ label?: string | null } | null> | null;
  } | null;
  buyerPitchDecks?: BuyerDeckSummaryItem[] | null;
  buyerInquiries?: BuyerInquiryRow[] | null;
};

type CreateResponse = {
  createBuyerPitchDeck?: {
    ok?: boolean | null;
    error?: string | null;
    deck?: BuyerDeckSummaryItem | null;
  } | null;
  createPostWaveFollowupDeck?: {
    ok?: boolean | null;
    error?: string | null;
    deck?: BuyerDeckSummaryItem | null;
  } | null;
};

type RevokeResponse = {
  revokeBuyerPitchDeck?: {
    ok?: boolean | null;
    error?: string | null;
  } | null;
};

type UpdateInquiryStatusResponse = {
  updateBuyerInquiryStatus?: {
    ok?: boolean | null;
    error?: string | null;
    inquiry?: {
      uuid: string;
      status: string;
      statusUpdatedAt?: string | null;
      statusNote?: string | null;
    } | null;
  } | null;
};

function stripStoreNum(raw: string): string {
  return raw
    .replace(/\s*(?:#|store\s*#?|unit\s*#?)\s*[a-z0-9-]+\s*$/i, "")
    .trim();
}

function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function defaultTitleFor(retailer: string, brand: string): string {
  const cleanRetailer = retailer.trim();
  const cleanBrand = brand.trim() || "Brand";
  return cleanRetailer
    ? `${cleanBrand} × ${cleanRetailer} · Buyer Proof Pack`
    : `${cleanBrand} · Retail Buyer Proof Pack`;
}

const DEFAULT_SUBTITLE =
  "Verified doors sampled, units per demo, conversion %, winning SKUs, shopper feedback & in-store photos";

export interface BuyerProofPackSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string | null;
  brandName?: string;
  initialStartDate?: string;
  initialEndDate?: string;
  initialRetailer?: string;
  initialMarket?: string;
  initialSkuFocus?: readonly string[];
  knownRetailers?: readonly string[];
  knownMarkets?: readonly string[];
  /** Auto-package immediately on open for 1-click "Build Buyer Pack" triggers. */
  autoGenerate?: boolean;
}

export const BuyerProofPackSheet: React.FC<BuyerProofPackSheetProps> = ({
  open,
  onOpenChange,
  tenantId,
  brandName = "Brand",
  initialStartDate,
  initialEndDate,
  initialRetailer = "",
  initialMarket = "",
  initialSkuFocus,
  knownRetailers = [],
  knownMarkets = [],
  autoGenerate = false,
}) => {
  const navigate = useNavigate();
  const relayEnv = useRelayEnvironment();
  const showAlert = useAlertStore((s) => s.showAlert);
  const { isClient } = useSparkRole();

  const [deckType, setDeckType] = useState<"qbr" | "post_wave_followup">("qbr");
  const [retailer, setRetailer] = useState(initialRetailer);
  const [customRetailer, setCustomRetailer] = useState("");
  const [market, setMarket] = useState(initialMarket);
  const [startDate, setStartDate] = useState(
    () => initialStartDate || isoDateDaysAgo(90),
  );
  const [endDate, setEndDate] = useState(
    () => initialEndDate || isoDateDaysAgo(0),
  );
  const [buyerName, setBuyerName] = useState("");
  const [introNote, setIntroNote] = useState("");
  const [passcode, setPasscode] = useState("");
  const [deckPasscodes, setDeckPasscodes] = useState<Record<string, string>>(
    {},
  );
  const [draftingAiNote, setDraftingAiNote] = useState(false);
  const [aiNoteBullets, setAiNoteBullets] = useState<string[]>([]);
  const [copiedSummaryToken, setCopiedSummaryToken] = useState<string | null>(
    null,
  );
  const [titleTouched, setTitleTouched] = useState(false);
  const [title, setTitle] = useState(() =>
    defaultTitleFor(initialRetailer, brandName),
  );
  const [showSlideCustomizer, setShowSlideCustomizer] = useState(false);
  const [slideOrder, setSlideOrder] = useState<string[]>(() =>
    CUSTOMIZABLE_SLIDES.map((s) => s.id),
  );
  const [enabledSlides, setEnabledSlides] = useState<string[]>(() =>
    CUSTOMIZABLE_SLIDES.map((s) => s.id),
  );
  const [slideNotes, setSlideNotes] = useState<Record<string, string>>({});
  const [skuFocusInput, setSkuFocusInput] = useState("");
  const [creatingFollowup, setCreatingFollowup] = useState(false);

  const [serverRetailers, setServerRetailers] = useState<string[]>([]);
  const [serverMarkets, setServerMarkets] = useState<string[]>([]);
  const [decks, setDecks] = useState<BuyerDeckSummaryItem[]>([]);
  const [inquiries, setInquiries] = useState<BuyerInquiryRow[]>([]);
  const [loadingBootstrap, setLoadingBootstrap] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingUuid, setRevokingUuid] = useState<string | null>(null);
  const [updatingInquiryUuid, setUpdatingInquiryUuid] = useState<string | null>(null);
  const [createdDeck, setCreatedDeck] = useState<BuyerDeckSummaryItem | null>(
    null,
  );
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [exportingPptxToken, setExportingPptxToken] = useState<string | null>(
    null,
  );
  const [liftPreview, setLiftPreview] = useState<LiftSignalsPreview | null>(
    null,
  );
  const [readiness, setReadiness] = useState<{
    loading: boolean;
    demoCount: number | null;
    photoCount: number | null;
    unapprovedRecaps: number;
    missingRecaps: number;
  }>({
    loading: false,
    demoCount: null,
    photoCount: null,
    unapprovedRecaps: 0,
    missingRecaps: 0,
  });
  const [studioShelfConcept, setStudioShelfConcept] = useState<{
    imageUrl: string;
    format?: string | null;
    note?: string | null;
  } | null>(null);
  const autoGenFiredKeyRef = useRef<string | null>(null);
  const wasOpenRef = useRef(false);

  // Sync context defaults strictly on the open: false -> true transition
  // so parent re-renders never wipe in-progress edits inside the drawer.
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    const cleanInitRet =
      initialRetailer && initialRetailer !== "all" ? initialRetailer.trim() : "";
    const cleanInitMkt =
      initialMarket && initialMarket !== "all" ? initialMarket.trim() : "";
    const cleanSkuFocus = (initialSkuFocus ?? [])
      .map((s) => s.trim())
      .filter(Boolean);
    setDeckType("qbr");
    setRetailer(cleanInitRet);
    setCustomRetailer("");
    setMarket(cleanInitMkt);
    if (initialStartDate) setStartDate(initialStartDate);
    if (initialEndDate) setEndDate(initialEndDate);
    setSkuFocusInput(cleanSkuFocus.join(", "));
    if (cleanSkuFocus.length > 0) {
      setShowSlideCustomizer(true);
    }
    setAiNoteBullets([]);
    setTitleTouched(false);
    setTitle(defaultTitleFor(cleanInitRet, brandName));
    setCreatedDeck(null);
  }, [
    open,
    initialRetailer,
    initialMarket,
    initialStartDate,
    initialEndDate,
    initialSkuFocus,
    brandName,
  ]);

  const effectiveRetailer =
    retailer === "__custom__" ? customRetailer.trim() : retailer.trim();
  const effectiveMarket = market.trim();

  useEffect(() => {
    if (!titleTouched) {
      setTitle(defaultTitleFor(effectiveRetailer, brandName));
    }
  }, [effectiveRetailer, brandName, titleTouched]);

  const loadBootstrap = useCallback(async () => {
    if (!open || !tenantId) return;
    setLoadingBootstrap(true);
    try {
      const res = await executeAuthenticatedGraphQL<BootstrapResponse>(
        BUYER_PACK_BOOTSTRAP_QUERY,
        { tenantId },
      );
      const wallRetailers = res.data?.photoWall?.retailers ?? [];
      const bdStores = (res.data?.tenantConsumerBreakdown?.byStore ?? [])
        .map((r) => stripStoreNum(String(r?.label ?? "")))
        .filter((s) => Boolean(s) && s.toLowerCase() !== "other");
      const mergedRet = new Map<string, string>();
      for (const candidate of [...wallRetailers, ...bdStores]) {
        const clean = candidate.trim();
        if (!clean || clean === "—") continue;
        const key = clean.toLowerCase();
        if (!mergedRet.has(key)) mergedRet.set(key, clean);
      }
      setServerRetailers(
        Array.from(mergedRet.values()).sort((a, b) => a.localeCompare(b)),
      );

      const wallMarkets = res.data?.photoWall?.markets ?? [];
      const bdStates = (res.data?.tenantConsumerBreakdown?.byState ?? [])
        .map((r) => String(r?.label ?? "").trim())
        .filter((s) => Boolean(s) && s.toLowerCase() !== "other");
      const mergedMkt = new Map<string, string>();
      for (const candidate of [...bdStates, ...wallMarkets]) {
        const clean = candidate.trim();
        if (!clean || clean === "—") continue;
        const key = clean.toLowerCase();
        if (!mergedMkt.has(key)) mergedMkt.set(key, clean);
      }
      setServerMarkets(
        Array.from(mergedMkt.values()).sort((a, b) => a.localeCompare(b)),
      );

      setDecks(
        (res.data?.buyerPitchDecks ?? []).filter((d) => !d.revokedAt),
      );
      setInquiries(res.data?.buyerInquiries ?? []);
    } catch {
      /* keep local options usable */
    } finally {
      setLoadingBootstrap(false);
    }
    fetchBrandKitStudioStatus(tenantId)
      .then((studio) => {
        if (studio?.shelfConceptImageUrl) {
          setStudioShelfConcept({
            imageUrl: studio.shelfConceptImageUrl,
            format: studio.shelfConceptFormat ?? null,
            note: studio.shelfConceptNote ?? null,
          });
        } else {
          setStudioShelfConcept(null);
        }
      })
      .catch(() => {
        setStudioShelfConcept(null);
      });
  }, [open, tenantId]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    if (!open || !tenantId) return;
    let cancelled = false;
    executeAuthenticatedGraphQL<{
      tenantProgramDashboardInsights?: {
        shelfPlacementLift?: {
          secondaryDisplayMultiplier?: number | null;
          promoTag?: { unitsMultiplier?: number | null } | null;
        } | null;
        posHaloCurve?: {
          matchedStores?: number | null;
          duringDemoLiftPct?: number | null;
          postDemoHaloPct?: number | null;
        } | null;
        priceElasticity?: {
          promoVsPremiumMultiplier?: number | null;
        } | null;
      } | null;
    }>(
      BUYER_PACK_LIFT_SIGNALS_QUERY,
      {
        tenantId,
        startDate: startDate || null,
        endDate: endDate || null,
        chains: effectiveRetailer ? [effectiveRetailer] : null,
      },
      { operationKind: "query" },
    )
      .then((res) => {
        if (cancelled) return;
        const ins = res.data?.tenantProgramDashboardInsights;
        if (!ins) {
          setLiftPreview(null);
          return;
        }
        setLiftPreview({
          secondaryDisplayMultiplier:
            ins.shelfPlacementLift?.secondaryDisplayMultiplier ?? null,
          promoUnitsMultiplier:
            ins.shelfPlacementLift?.promoTag?.unitsMultiplier ?? null,
          duringDemoLiftPct: ins.posHaloCurve?.duringDemoLiftPct ?? null,
          postDemoHaloPct: ins.posHaloCurve?.postDemoHaloPct ?? null,
          matchedPosStores: ins.posHaloCurve?.matchedStores ?? 0,
          promoVsPremiumMultiplier:
            ins.priceElasticity?.promoVsPremiumMultiplier ?? null,
        });
      })
      .catch(() => {
        if (!cancelled) setLiftPreview(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tenantId, startDate, endDate, effectiveRetailer]);

  useEffect(() => {
    if (!open || !tenantId) return;
    let cancelled = false;
    const normalizedState = effectiveMarket
      ? normalizeCrossFilterStateCode(effectiveMarket)
      : null;
    setReadiness((prev) => ({ ...prev, loading: true }));
    executeAuthenticatedGraphQL<{
      photoWall?: { total?: number | null } | null;
      tenantConsumerBreakdown?: { recaps?: number | null } | null;
      tenantProgramHealth?: {
        filed?: number | null;
        approved?: number | null;
        missing?: number | null;
      } | null;
    }>(
      isClient
        ? BUYER_PACK_READINESS_CLIENT_QUERY
        : BUYER_PACK_READINESS_STAFF_QUERY,
      {
        tenantId,
        startDate: startDate || null,
        endDate: endDate || null,
        retailer: effectiveRetailer || null,
        market: effectiveMarket || null,
        chains: effectiveRetailer ? [effectiveRetailer] : null,
        states: normalizedState ? [normalizedState] : null,
      },
      { operationKind: "query" },
    )
      .then((res) => {
        if (cancelled) return;
        const photoTotal = res.data?.photoWall?.total;
        const demoTotal = res.data?.tenantConsumerBreakdown?.recaps;
        const health = !isClient ? res.data?.tenantProgramHealth : null;
        const unapproved =
          !isClient && health
            ? Math.max(0, (health.filed ?? 0) - (health.approved ?? 0))
            : 0;
        const missing =
          !isClient && health ? Math.max(0, health.missing ?? 0) : 0;
        setReadiness({
          loading: false,
          demoCount: typeof demoTotal === "number" ? demoTotal : null,
          photoCount: typeof photoTotal === "number" ? photoTotal : null,
          unapprovedRecaps: unapproved,
          missingRecaps: missing,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setReadiness((prev) => ({ ...prev, loading: false }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    open,
    tenantId,
    startDate,
    endDate,
    effectiveRetailer,
    effectiveMarket,
    isClient,
  ]);

  const proofSignalBadges = useMemo(() => {
    if (!liftPreview) return [];
    const items: string[] = [];
    if (
      liftPreview.duringDemoLiftPct != null &&
      liftPreview.duringDemoLiftPct > 0
    ) {
      items.push(
        `+${liftPreview.duringDemoLiftPct.toFixed(0)}% demo-week POS lift`,
      );
    }
    if (
      liftPreview.postDemoHaloPct != null &&
      liftPreview.postDemoHaloPct > 0
    ) {
      items.push(
        `+${liftPreview.postDemoHaloPct.toFixed(0)}% post-demo POS halo`,
      );
    }
    if (
      liftPreview.secondaryDisplayMultiplier != null &&
      liftPreview.secondaryDisplayMultiplier > 1.05
    ) {
      items.push(
        `${liftPreview.secondaryDisplayMultiplier.toFixed(2)}x cooler/endcap lift`,
      );
    }
    if (
      liftPreview.promoUnitsMultiplier != null &&
      liftPreview.promoUnitsMultiplier > 1.05
    ) {
      items.push(
        `${liftPreview.promoUnitsMultiplier.toFixed(2)}x promo-tag lift`,
      );
    }
    if (
      liftPreview.promoVsPremiumMultiplier != null &&
      liftPreview.promoVsPremiumMultiplier > 1.05
    ) {
      items.push(
        `${liftPreview.promoVsPremiumMultiplier.toFixed(2)}x promo price volume`,
      );
    }
    return items;
  }, [liftPreview]);

  const retailerChoices = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of [...knownRetailers, ...serverRetailers]) {
      const clean = (r ?? "").trim();
      if (!clean || clean === "all" || clean === "—") continue;
      const k = clean.toLowerCase();
      if (!map.has(k)) map.set(k, clean);
    }
    if (
      initialRetailer &&
      initialRetailer !== "all" &&
      !map.has(initialRetailer.trim().toLowerCase())
    ) {
      map.set(initialRetailer.trim().toLowerCase(), initialRetailer.trim());
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [knownRetailers, serverRetailers, initialRetailer]);

  const marketChoices = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of [...knownMarkets, ...serverMarkets]) {
      const clean = (m ?? "").trim();
      if (!clean || clean === "all" || clean === "—") continue;
      const k = clean.toLowerCase();
      if (!map.has(k)) map.set(k, clean);
    }
    if (
      initialMarket &&
      initialMarket !== "all" &&
      !map.has(initialMarket.trim().toLowerCase())
    ) {
      map.set(initialMarket.trim().toLowerCase(), initialMarket.trim());
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [knownMarkets, serverMarkets, initialMarket]);

  const applyQuickWindow = (days: number | "ytd") => {
    const today = isoDateDaysAgo(0);
    setEndDate(today);
    if (days === "ytd") {
      setStartDate(`${new Date().getFullYear()}-01-01`);
    } else {
      setStartDate(isoDateDaysAgo(days));
    }
  };

  const handleCopyUrl = async (token: string) => {
    const url = buyerProofReadoutUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedToken(token);
      window.setTimeout(() => setCopiedToken(null), 2000);
      showAlert("Buyer readout link copied.", "success");
    } catch {
      showAlert("Couldn't copy automatically — use Open readout.", "warning");
    }
  };

  const handleCopyPitchSummary = async (deck: BuyerDeckSummaryItem) => {
    const liveLink = pitchPublicUrl(deck.token);
    const activePasscode = (deckPasscodes[deck.token] || passcode).trim();
    const scopeSummary = [
      deck.retailerFilter || "All retailers",
      deck.marketFilter || null,
      `${deck.periodStart} to ${deck.periodEnd}`,
    ]
      .filter(Boolean)
      .join(" · ");

    const noteBullets = introNote
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*[•\-*]\s*/, "").trim())
      .filter((line) => line.length >= 12);

    const bulletPool: string[] = [];
    const seen = new Set<string>();
    const pushBullet = (raw: string) => {
      const clean = raw.trim();
      const key = clean.toLowerCase();
      if (!clean || seen.has(key) || bulletPool.length >= 4) return;
      seen.add(key);
      bulletPool.push(clean);
    };

    for (const b of aiNoteBullets) pushBullet(b);
    for (const b of proofSignalBadges) pushBullet(b);
    for (const b of noteBullets) pushBullet(b);
    if (typeof deck.photoCount === "number" && deck.photoCount > 0) {
      pushBullet(
        `${deck.photoCount} verified in-store proof ${deck.photoCount === 1 ? "photo" : "photos"} included`,
      );
    }
    if (bulletPool.length < 3) {
      pushBullet(`Verified field performance readout (${scopeSummary})`);
    }

    const lines: string[] = [deck.title];
    if (deck.buyerName?.trim()) {
      lines.push(`Prepared for ${deck.buyerName.trim()} (${scopeSummary})`);
    } else {
      lines.push(scopeSummary);
    }
    lines.push("", ...bulletPool.slice(0, 4).map((b) => `• ${b}`), "");
    lines.push(`Live deck: ${liveLink}`);
    if (deck.hasPasscode && activePasscode) {
      lines.push(`Passcode: ${activePasscode}`);
    }

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedSummaryToken(deck.token);
      window.setTimeout(() => {
        setCopiedSummaryToken((cur) => (cur === deck.token ? null : cur));
      }, 2200);
      showAlert("Buyer pitch summary copied to clipboard.", "success");
    } catch {
      showAlert("Couldn't copy pitch summary automatically.", "warning");
    }
  };

  const handleDraftAiPitchNote = async () => {
    if (!tenantId || draftingAiNote) return;
    setDraftingAiNote(true);
    try {
      const res = await fetchQuery<RetailerPitchAiNoteQueryType>(
        relayEnv,
        RetailerPitchAiNoteQuery,
        {
          tenantId,
          retailerBanner: effectiveRetailer || null,
          market: effectiveMarket || null,
          startDate: startDate || null,
          endDate: endDate || null,
          deckType,
        },
        { fetchPolicy: "network-only" },
      ).toPromise();
      const note = res?.retailerPitchAiNote;
      if (!note || !note.ok) {
        showAlert(
          note?.reason?.trim() ||
            "Not enough verified recap data to draft a retailer pitch note for this scope.",
          "warning",
        );
        return;
      }
      const bullets = (note.bullets ?? [])
        .map((b) => b.trim())
        .filter(Boolean);
      const blocks: string[] = [];
      if (note.summary?.trim()) blocks.push(note.summary.trim());
      if (bullets.length > 0) {
        blocks.push(bullets.map((b) => `• ${b}`).join("\n"));
      }
      const formatted = blocks.join("\n\n");
      if (!formatted) {
        showAlert(
          "No grounded pitch note was returned for this scope.",
          "warning",
        );
        return;
      }
      setIntroNote(formatted);
      setAiNoteBullets(bullets);
      showAlert(
        "Drafted grounded retailer pitch note from verified recaps.",
        "success",
      );
    } catch {
      showAlert(
        "Could not draft retailer pitch note right now — you can still edit the executive summary directly.",
        "warning",
      );
    } finally {
      setDraftingAiNote(false);
    }
  };

  const handleExportPptx = async (token: string, hasPasscode?: boolean) => {
    const activePasscode = (deckPasscodes[token] || passcode).trim();
    if (hasPasscode && !activePasscode) {
      showAlert(
        "This pack is passcode-protected — enter its passcode above or open the live deck link to unlock and download .pptx.",
        "warning",
      );
      return;
    }
    if (exportingPptxToken) return;
    setExportingPptxToken(token);
    try {
      let status: number;
      let payload: PitchPayload | null;
      if (activePasscode) {
        const res = await fetch(
          `${pitchApiOrigin()}/api/public/pitch/${encodeURIComponent(token)}/`,
          {
            method: "GET",
            headers: { "X-Pitch-Passcode": activePasscode },
          },
        );
        status = res.status;
        payload = (await res.json().catch(() => null)) as PitchPayload | null;
      } else {
        const fetched = await fetchPublicPitchPayload(token);
        status = fetched.status;
        payload = fetched.payload;
      }
      if (status < 200 || status >= 300 || !payload || payload.locked) {
        showAlert(
          payload?.message ||
            "Could not export .pptx directly — verify the passcode or open the live deck link to export.",
          "warning",
        );
        return;
      }
      const { downloadBuyerDeckPptx } = await import(
        "@/public/pitch/buyerDeckPptx"
      );
      const slideCount = await downloadBuyerDeckPptx(payload);
      showAlert(`Downloaded ${slideCount}-slide PowerPoint (.pptx).`, "success");
    } catch {
      showAlert(
        "Could not build PowerPoint right now. Open the live deck to export.",
        "error",
      );
    } finally {
      setExportingPptxToken(null);
    }
  };

  const runCreateDeck = useCallback(
    async (opts: {
      deckTitle: string;
      retailerName: string;
      marketName: string;
      periodStart: string;
      periodEnd: string;
      buyer: string;
      note: string;
      code: string;
      mode?: "qbr" | "post_wave_followup";
      slideConfigJson?: string | null;
    }) => {
      if (!tenantId) return;
      setCreating(true);
      try {
        const cleanPasscode = opts.code.trim();
        const res = await executeAuthenticatedGraphQL<CreateResponse>(
          CREATE_BUYER_PACK_MUTATION,
          {
            tenantId,
            title:
              opts.deckTitle.trim() ||
              defaultTitleFor(opts.retailerName, brandName),
            subtitle: DEFAULT_SUBTITLE,
            buyerName: opts.buyer.trim() || null,
            introNote: opts.note.trim() || null,
            periodStart: opts.periodStart || null,
            periodEnd: opts.periodEnd || null,
            retailerFilter: opts.retailerName.trim() || null,
            marketFilter: opts.marketName.trim() || null,
            includeCosts: false,
            passcode: cleanPasscode || null,
            expiresInDays: 60,
            slideConfigJson: opts.slideConfigJson ?? null,
            deckType: opts.mode ?? deckType,
          },
        );
        const out = res.data?.createBuyerPitchDeck;
        if (res.errors?.length || !out?.ok || !out.deck) {
          const msg =
            out?.error ||
            res.errors?.[0]?.message ||
            "Could not generate buyer readout.";
          showAlert(msg, "error");
          return;
        }
        if (cleanPasscode && out.deck.token) {
          setDeckPasscodes((prev) => ({
            ...prev,
            [out.deck!.token]: cleanPasscode,
          }));
        }
        setCreatedDeck(out.deck);
        setDecks((prev) => [
          out.deck!,
          ...prev.filter((d) => d.uuid !== out.deck!.uuid),
        ]);
        const url = pitchPublicUrl(out.deck.token);
        try {
          await navigator.clipboard.writeText(url);
          setCopiedToken(out.deck.token);
          window.setTimeout(() => setCopiedToken(null), 2200);
          showAlert(
            "Buyer Pitch Pack ready — co-branded link copied to clipboard.",
            "success",
          );
        } catch {
          showAlert("Buyer Pitch Pack ready.", "success");
        }
      } catch (err) {
        showAlert(
          err instanceof Error
            ? err.message
            : "Could not generate buyer readout.",
          "error",
        );
      } finally {
        setCreating(false);
      }
    },
    [tenantId, brandName, deckType, showAlert],
  );

  // 1-click "Build Buyer Pack": when opened from any retailer row, immediately
  // package that chain's link + PDF + PPTX without an extra form submit click.
  useEffect(() => {
    if (!open) {
      autoGenFiredKeyRef.current = null;
      return;
    }
    const cleanRet =
      initialRetailer && initialRetailer !== "all" ? initialRetailer.trim() : "";
    if (!autoGenerate || !cleanRet || !tenantId) return;
    const cleanMkt =
      initialMarket && initialMarket !== "all" ? initialMarket.trim() : "";
    const effStart = initialStartDate || isoDateDaysAgo(90);
    const effEnd = initialEndDate || isoDateDaysAgo(0);
    const key = `${tenantId}|${cleanRet}|${cleanMkt}|${effStart}|${effEnd}`;
    if (autoGenFiredKeyRef.current === key) return;
    autoGenFiredKeyRef.current = key;
    void runCreateDeck({
      deckTitle: defaultTitleFor(cleanRet, brandName),
      retailerName: cleanRet,
      marketName: cleanMkt,
      periodStart: effStart,
      periodEnd: effEnd,
      buyer: "",
      note: "",
      code: "",
    });
  }, [
    open,
    autoGenerate,
    initialRetailer,
    initialMarket,
    initialStartDate,
    initialEndDate,
    tenantId,
    brandName,
    runCreateDeck,
  ]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    const cleanNotes: Record<string, string> = {};
    for (const [k, v] of Object.entries(slideNotes)) {
      if (v.trim()) cleanNotes[k] = v.trim();
    }
    const skuFocus = skuFocusInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const hasCustomConfig =
      enabledSlides.length < CUSTOMIZABLE_SLIDES.length ||
      Object.keys(cleanNotes).length > 0 ||
      skuFocus.length > 0 ||
      slideOrder.some((id, idx) => id !== CUSTOMIZABLE_SLIDES[idx]?.id);
    await runCreateDeck({
      deckTitle: title,
      retailerName: effectiveRetailer,
      marketName: market,
      periodStart: startDate,
      periodEnd: endDate,
      buyer: buyerName,
      note: introNote,
      code: passcode,
      mode: deckType,
      slideConfigJson: hasCustomConfig
        ? JSON.stringify({
            enabledSlides,
            slideOrder,
            slideNotes: cleanNotes,
            skuFocus,
          })
        : null,
    });
  };

  const handleGeneratePostWave = async () => {
    if (!tenantId || creatingFollowup) return;
    setCreatingFollowup(true);
    try {
      const res = await executeAuthenticatedGraphQL<CreateResponse>(
        CREATE_POST_WAVE_FOLLOWUP_MUTATION,
        {
          tenantId,
          retailerFilter: effectiveRetailer || null,
          marketFilter: market.trim() || null,
          buyerName: buyerName.trim() || null,
          introNote: introNote.trim() || null,
          days: 30,
        },
      );
      const out = res.data?.createPostWaveFollowupDeck;
      if (res.errors?.length || !out?.ok || !out.deck) {
        showAlert(
          out?.error || res.errors?.[0]?.message || "Could not generate post-wave follow-up deck.",
          "error",
        );
        return;
      }
      setCreatedDeck(out.deck);
      setDecks((prev) => [out.deck!, ...prev.filter((d) => d.uuid !== out.deck!.uuid)]);
      const url = pitchPublicUrl(out.deck.token);
      try {
        await navigator.clipboard.writeText(url);
        setCopiedToken(out.deck.token);
        window.setTimeout(() => setCopiedToken(null), 2200);
        showAlert("Post-Wave Follow-Up Deck ready — link copied.", "success");
      } catch {
        showAlert("Post-Wave Follow-Up Deck ready.", "success");
      }
    } catch {
      showAlert("Could not generate post-wave follow-up deck.", "error");
    } finally {
      setCreatingFollowup(false);
    }
  };

  const handleUpdateInquiryStatus = async (
    inquiryUuid: string,
    nextStatus: BuyerInquiryStatus,
    existingNote?: string | null,
  ) => {
    setUpdatingInquiryUuid(inquiryUuid);
    try {
      const res = await executeAuthenticatedGraphQL<UpdateInquiryStatusResponse>(
        UPDATE_BUYER_INQUIRY_STATUS_MUTATION,
        {
          inquiryUuid,
          status: nextStatus,
          note: existingNote ?? null,
          tenantId,
        },
      );
      const out = res.data?.updateBuyerInquiryStatus;
      if (res.errors?.length || !out?.ok) {
        showAlert(
          out?.error ||
            res.errors?.[0]?.message ||
            "Could not update inquiry status.",
          "error",
        );
        return;
      }
      const resolvedStatus = normalizeBuyerInquiryStatus(
        out.inquiry?.status ?? nextStatus,
      );
      setInquiries((prev) =>
        prev.map((row) =>
          row.uuid === inquiryUuid
            ? {
                ...row,
                status: resolvedStatus,
                statusUpdatedAt:
                  out.inquiry?.statusUpdatedAt ?? new Date().toISOString(),
                statusNote: out.inquiry?.statusNote ?? row.statusNote ?? "",
              }
            : row,
        ),
      );
      showAlert(
        `Inquiry marked ${buyerInquiryStatusLabel(resolvedStatus)}.`,
        "success",
      );
    } catch {
      showAlert("Could not update inquiry status.", "error");
    } finally {
      setUpdatingInquiryUuid((curr) => (curr === inquiryUuid ? null : curr));
    }
  };

  const handleRevoke = async (deckUuid: string) => {
    if (revokingUuid) return;
    setRevokingUuid(deckUuid);
    try {
      const res = await executeAuthenticatedGraphQL<RevokeResponse>(
        REVOKE_BUYER_PACK_MUTATION,
        { deckUuid, tenantId },
      );
      if (!res.data?.revokeBuyerPitchDeck?.ok) {
        showAlert(
          res.data?.revokeBuyerPitchDeck?.error || "Could not revoke link.",
          "error",
        );
        return;
      }
      setDecks((prev) => prev.filter((d) => d.uuid !== deckUuid));
      if (createdDeck?.uuid === deckUuid) setCreatedDeck(null);
      showAlert("Buyer readout link revoked.", "success");
    } catch {
      showAlert("Could not revoke link.", "error");
    } finally {
      setRevokingUuid(null);
    }
  };

  return (
    <SparkSheet
      open={open}
      onOpenChange={onOpenChange}
      side="right"
      size="md"
      eyebrow={`Buyer Proof Pack · ${brandName}`}
      title="Generate buyer readout"
    >
      <div className="space-y-5 spark-scale">
        <p className="text-xs leading-relaxed" style={{ color: "var(--spark-text-secondary)" }}>
          Assemble a co-branded, buyer-safe share link and print-ready PDF for a
          specific retail chain or market — combining verified doors sampled,{" "}
          <strong>Units / Demo</strong>, <strong>Conversion %</strong>, winning
          SKUs from SKU Scorecard, real shopper quotes, and top in-store photos.
        </p>

        {createdDeck ? (
          <div
            className="rounded-[12px] p-4 space-y-3"
            style={{
              background: "var(--spark-ok-bg)",
              border: "1px solid var(--spark-ok-border)",
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p
                  className="text-xs font-semibold"
                  style={{ color: "var(--spark-ok-ink)" }}
                >
                  Buyer Proof Pack ready
                </p>
                <p
                  className="text-sm font-semibold truncate mt-0.5"
                  style={{ color: "var(--spark-text)" }}
                >
                  {createdDeck.title}
                </p>
                <p
                  className="text-[11px] tab-num mt-0.5"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  {[
                    createdDeck.retailerFilter || "All retailers",
                    createdDeck.marketFilter || null,
                    `${createdDeck.periodStart} → ${createdDeck.periodEnd}`,
                    typeof createdDeck.photoCount === "number"
                      ? `${createdDeck.photoCount} photos`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <SparkPrimaryButton
                onClick={() => void handleCopyUrl(createdDeck.token)}
                className="!py-1.5 !px-3 !text-xs"
              >
                {copiedToken === createdDeck.token ? (
                  <>
                    <Check size={13} strokeWidth={1.75} />
                    Copied link
                  </>
                ) : (
                  <>
                    <Copy size={13} strokeWidth={1.75} />
                    Copy buyer link
                  </>
                )}
              </SparkPrimaryButton>

              <button
                type="button"
                data-testid="bpp-copy-pitch-summary-btn"
                onClick={() => void handleCopyPitchSummary(createdDeck)}
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs cursor-pointer"
                title="Copy plain-text buyer pitch note with proof bullets, live link, and passcode"
              >
                {copiedSummaryToken === createdDeck.token ? (
                  <Check size={13} strokeWidth={1.9} />
                ) : (
                  <FileText size={13} strokeWidth={1.75} />
                )}
                <span>
                  {copiedSummaryToken === createdDeck.token
                    ? "Copied summary"
                    : "Copy Buyer Pitch Summary"}
                </span>
              </button>

              <a
                href={pitchPublicUrl(createdDeck.token)}
                target="_blank"
                rel="noopener noreferrer"
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs"
              >
                <Presentation size={13} strokeWidth={1.75} />
                Open deck
                <ExternalLink size={12} strokeWidth={1.75} />
              </a>

              <a
                href={buyerProofReadoutUrl(createdDeck.token, { print: true })}
                target="_blank"
                rel="noopener noreferrer"
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs"
                title="Open print-ready buyer readout and save as PDF"
              >
                <FileDown size={13} strokeWidth={1.75} />
                Save PDF
              </a>

              <button
                type="button"
                disabled={exportingPptxToken === createdDeck.token}
                onClick={() =>
                  void handleExportPptx(
                    createdDeck.token,
                    createdDeck.hasPasscode,
                  )
                }
                className="spark-btn-ghost !py-1.5 !px-3 !text-xs cursor-pointer"
                title="Download native PowerPoint presentation (.pptx)"
              >
                <Download size={13} strokeWidth={1.75} />
                {exportingPptxToken === createdDeck.token
                  ? "Building .pptx…"
                  : "Download .pptx"}
              </button>
            </div>
          </div>
        ) : null}

        <form onSubmit={(e) => void handleGenerate(e)} className="space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="label-mini">Deck format</span>
            <div
              data-testid="bpp-deck-type-toggle"
              className="pill-group"
              role="group"
              aria-label="Buyer deck format"
            >
              {(
                [
                  ["qbr", "QBR / Line Review"],
                  ["post_wave_followup", "Post-Wave Follow-Up"],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={deckType === mode}
                  onClick={() => setDeckType(mode)}
                  className={`pill-btn !py-1 !px-2.5 !text-xs ${
                    deckType === mode ? "on" : ""
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-mini block mb-1.5" htmlFor="bpp-retailer">
                Retailer chain
              </label>
              <select
                id="bpp-retailer"
                value={retailer}
                onChange={(e) => setRetailer(e.target.value)}
                className="spark-input w-full px-3 py-2 text-sm"
                style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
              >
                <option value="">All retailers (program-wide)</option>
                {retailerChoices.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
                <option value="__custom__">Type custom retailer…</option>
              </select>
              {retailer === "__custom__" ? (
                <input
                  type="text"
                  value={customRetailer}
                  onChange={(e) => setCustomRetailer(e.target.value)}
                  placeholder="e.g. Total Wine & More"
                  className="spark-input w-full mt-2 px-3 py-2 text-sm"
                  style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
                />
              ) : null}
            </div>

            <div>
              <label className="label-mini block mb-1.5" htmlFor="bpp-market">
                State / market (optional)
              </label>
              <input
                id="bpp-market"
                list="bpp-market-list"
                value={market}
                onChange={(e) => setMarket(e.target.value)}
                placeholder="All markets (or TX, Austin…)"
                className="spark-input w-full px-3 py-2 text-sm"
                style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
              />
              <datalist id="bpp-market-list">
                {marketChoices.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="label-mini">Date window</span>
              <div className="pill-group">
                {(
                  [
                    [30, "30d"],
                    [90, "90d"],
                    [180, "6m"],
                    ["ytd", "YTD"],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={String(val)}
                    type="button"
                    onClick={() => applyQuickWindow(val)}
                    className="pill-btn !py-0.5 !px-2 !text-[11px]"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="date"
                aria-label="Period start"
                value={startDate}
                max={endDate || undefined}
                onChange={(e) => setStartDate(e.target.value)}
                className="spark-input px-2.5 py-1.5 text-xs tab-num"
                style={{
                  borderRadius: "var(--spark-radius-control, 8px)",
                  colorScheme: inputColorScheme(),
                }}
              />
              <input
                type="date"
                aria-label="Period end"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
                className="spark-input px-2.5 py-1.5 text-xs tab-num"
                style={{
                  borderRadius: "var(--spark-radius-control, 8px)",
                  colorScheme: inputColorScheme(),
                }}
              />
            </div>
          </div>

          <div>
            <label className="label-mini block mb-1.5" htmlFor="bpp-title">
              Readout headline
            </label>
            <input
              id="bpp-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitleTouched(true);
                setTitle(e.target.value);
              }}
              className="spark-input w-full px-3 py-2 text-sm"
              style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-mini block mb-1.5" htmlFor="bpp-buyer">
                Prepared for (optional)
              </label>
              <input
                id="bpp-buyer"
                type="text"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="e.g. Beverage Category Buyer"
                className="spark-input w-full px-3 py-2 text-sm"
                style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
              />
            </div>
            <div>
              <label className="label-mini block mb-1.5" htmlFor="bpp-passcode">
                Passcode (optional)
              </label>
              <input
                id="bpp-passcode"
                type="text"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="None (4+ chars to lock)"
                className="spark-input w-full px-3 py-2 text-sm"
                style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
              <label className="label-mini block m-0" htmlFor="bpp-note">
                Executive summary note (optional — auto-drafted if blank)
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  data-testid="bpp-draft-ai-pitch-note-btn"
                  disabled={!tenantId || draftingAiNote}
                  onClick={() => void handleDraftAiPitchNote()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold bg-transparent border-0 p-0 cursor-pointer hover:underline disabled:opacity-50"
                  style={{ color: "var(--spark-text)" }}
                  title="Draft a grounded retailer pitch summary and proof bullets from verified recaps"
                >
                  <FileText size={11.5} strokeWidth={1.85} aria-hidden="true" />
                  <span>
                    {draftingAiNote
                      ? "Drafting pitch note…"
                      : "Draft Retailer Pitch Note"}
                  </span>
                </button>
                {proofSignalBadges.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      const summaryLine = `Verified field & POS lift highlights: ${proofSignalBadges.join(" · ")}.`;
                      setIntroNote((prev) =>
                        prev.trim()
                          ? `${prev.trim()}\n${summaryLine}`
                          : summaryLine,
                      );
                    }}
                    className="text-[11px] font-semibold bg-transparent border-0 p-0 cursor-pointer hover:underline"
                    style={{ color: "var(--spark-ok-ink)" }}
                  >
                    + Insert lift proof highlights
                  </button>
                ) : null}
              </div>
            </div>
            {proofSignalBadges.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {proofSignalBadges.map((badge) => (
                  <span
                    key={badge}
                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold tab-num"
                    style={{
                      background: "var(--spark-ok-bg)",
                      color: "var(--spark-ok-ink)",
                      border: "1px solid var(--spark-ok-border)",
                    }}
                  >
                    {badge}
                  </span>
                ))}
              </div>
            ) : null}
            <textarea
              id="bpp-note"
              rows={4}
              value={introNote}
              onChange={(e) => setIntroNote(e.target.value)}
              placeholder="Leave blank to auto-summarize verified doors, velocity, and lift…"
              className="spark-input w-full px-3 py-2 text-sm"
              style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
            />
          </div>

          <div
            className="rounded-xl p-3 space-y-2.5"
            style={{ background: "var(--spark-surface-2)", border: "1px solid var(--spark-border)" }}
          >
            <button
              type="button"
              onClick={() => setShowSlideCustomizer((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-semibold cursor-pointer bg-transparent border-0 p-0"
              style={{ color: "var(--spark-text)" }}
            >
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal size={13} aria-hidden="true" />
                <span>Customize slides, order &amp; buyer notes ({enabledSlides.length}/{CUSTOMIZABLE_SLIDES.length})</span>
              </span>
              <span style={{ color: "var(--spark-text-meta)" }}>
                {showSlideCustomizer ? "Hide" : "Expand"}
              </span>
            </button>
            {showSlideCustomizer ? (
              <div className="space-y-2.5 pt-1 text-xs">
                <div>
                  <label className="block mb-1" style={{ color: "var(--spark-text-meta)" }}>
                    Focus on specific SKUs (comma-separated, optional)
                  </label>
                  <input
                    type="text"
                    value={skuFocusInput}
                    onChange={(e) => setSkuFocusInput(e.target.value)}
                    placeholder="e.g. Lime, Mango, Blood Orange"
                    className="spark-input w-full px-2.5 py-1.5 text-xs"
                    style={{ borderRadius: "var(--spark-radius-control, 8px)" }}
                  />
                </div>
                <ul className="m-0 p-0 list-none space-y-1.5">
                  {slideOrder.map((id, idx) => {
                    const meta = CUSTOMIZABLE_SLIDES.find((s) => s.id === id);
                    if (!meta) return null;
                    const checked = enabledSlides.includes(id);
                    return (
                      <li
                        key={id}
                        className="rounded-lg p-2 space-y-1.5"
                        style={{ background: "var(--spark-surface)", border: "1px solid var(--spark-border)" }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setEnabledSlides((prev) =>
                                    prev.includes(id) ? prev : [...prev, id],
                                  );
                                } else {
                                  setEnabledSlides((prev) =>
                                    prev.length > 1 ? prev.filter((x) => x !== id) : prev,
                                  );
                                }
                              }}
                            />
                            <span>{meta.label}</span>
                          </label>
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                setSlideOrder((prev) => {
                                  const copy = [...prev];
                                  [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                  return copy;
                                })
                              }
                              aria-label={`Move ${meta.label} up`}
                              className="p-1 rounded disabled:opacity-30 cursor-pointer"
                              style={{ border: "1px solid var(--spark-border)" }}
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === slideOrder.length - 1}
                              onClick={() =>
                                setSlideOrder((prev) => {
                                  const copy = [...prev];
                                  [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                                  return copy;
                                })
                              }
                              aria-label={`Move ${meta.label} down`}
                              className="p-1 rounded disabled:opacity-30 cursor-pointer"
                              style={{ border: "1px solid var(--spark-border)" }}
                            >
                              <ArrowDown size={11} />
                            </button>
                          </div>
                        </div>
                        {id === "shelf-concept" ? (
                          studioShelfConcept?.imageUrl ? (
                            <div
                              data-testid="buyer-pack-shelf-concept-status"
                              className="flex items-center justify-between gap-2.5 rounded-md px-2 py-1.5"
                              style={{
                                background: "var(--spark-surface-2)",
                                border: "1px solid var(--spark-border)",
                              }}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <RecapPhotoImg
                                  displayUrl={studioShelfConcept.imageUrl}
                                  rawUrl={studioShelfConcept.imageUrl}
                                  width={400}
                                  alt="Proposed shelf concept preview"
                                  className="w-16 aspect-video rounded shrink-0"
                                  style={{ border: "1px solid var(--spark-border)" }}
                                />
                                <div className="min-w-0">
                                  <p
                                    className="text-[11px] font-semibold m-0"
                                    style={{ color: "var(--spark-ok-ink)" }}
                                  >
                                    Studio concept ready
                                  </p>
                                  {studioShelfConcept.format ? (
                                    <p
                                      className="text-[10.5px] truncate m-0"
                                      style={{ color: "var(--spark-text-meta)" }}
                                    >
                                      {studioShelfConcept.format}
                                    </p>
                                  ) : null}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenChange(false);
                                  navigate("/brand-kit");
                                }}
                                className="text-[11px] font-medium bg-transparent border-0 p-0 cursor-pointer hover:underline shrink-0"
                                style={{ color: "var(--spark-text-secondary)" }}
                              >
                                Brand Kit →
                              </button>
                            </div>
                          ) : (
                            <div
                              data-testid="buyer-pack-shelf-concept-empty"
                              className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5"
                              style={{
                                background: "var(--spark-surface-2)",
                                border: "1px dashed var(--spark-border)",
                              }}
                            >
                              <span
                                className="text-[11px]"
                                style={{ color: "var(--spark-text-meta)" }}
                              >
                                No 16:9 shelf concept generated yet.
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  onOpenChange(false);
                                  navigate("/brand-kit");
                                }}
                                className="text-[11px] font-semibold bg-transparent border-0 p-0 cursor-pointer hover:underline shrink-0"
                                style={{ color: "var(--spark-text)" }}
                              >
                                Generate 16:9 concept in Brand Kit → Visual Studio
                              </button>
                            </div>
                          )
                        ) : null}
                        {checked ? (
                          <input
                            type="text"
                            value={slideNotes[id] ?? ""}
                            onChange={(e) =>
                              setSlideNotes((prev) => ({ ...prev, [id]: e.target.value }))
                            }
                            placeholder={`Optional buyer callout note for ${meta.label}…`}
                            className="spark-input w-full px-2 py-1 text-[11px]"
                            style={{ borderRadius: 6 }}
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>

          {tenantId ? (() => {
            const lowSample =
              readiness.demoCount !== null && readiness.demoCount < 5;
            const zeroPhotos = readiness.photoCount === 0;
            const staffUnapproved = !isClient ? readiness.unapprovedRecaps : 0;
            const staffMissing = !isClient ? readiness.missingRecaps : 0;
            const hasStaffQueueNotice =
              !isClient && (staffUnapproved > 0 || staffMissing > 0);
            const hasWarnings = lowSample || zeroPhotos || hasStaffQueueNotice;

            if (readiness.loading && !hasWarnings) {
              return (
                <div
                  data-testid="pre-share-readiness-guardrail"
                  className="rounded-xl px-3.5 py-2.5 text-xs"
                  style={{
                    background: "var(--spark-surface-2)",
                    border: "1px solid var(--spark-border)",
                    color: "var(--spark-text-meta)",
                  }}
                >
                  Checking slice readiness…
                </div>
              );
            }

            if (!hasWarnings) {
              return (
                <div
                  data-testid="pre-share-readiness-guardrail"
                  className="rounded-xl px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium"
                  style={{
                    background: "var(--spark-ok-bg)",
                    border: "1px solid var(--spark-ok-border)",
                    color: "var(--spark-ok-ink)",
                  }}
                >
                  <CheckCircle2
                    size={14}
                    strokeWidth={2}
                    className="shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Ready to share — metrics and photos verified for this window.
                  </span>
                </div>
              );
            }

            const staffNoticeParts = [
              staffUnapproved > 0
                ? `${staffUnapproved} unapproved ${staffUnapproved === 1 ? "recap" : "recaps"}`
                : null,
              staffMissing > 0
                ? `${staffMissing} missing ${staffMissing === 1 ? "recap" : "recaps"}`
                : null,
            ].filter(Boolean);

            return (
              <div
                data-testid="pre-share-readiness-guardrail"
                className="rounded-xl p-3.5 space-y-2 text-xs"
                style={{
                  background:
                    "color-mix(in srgb, var(--spark-orange) 8%, var(--spark-surface))",
                  border:
                    "1px solid color-mix(in srgb, var(--spark-orange) 32%, var(--spark-border))",
                  color: "var(--spark-text)",
                }}
              >
                <div
                  className="flex items-center gap-1.5 font-semibold"
                  style={{ color: "var(--spark-orange)" }}
                >
                  <AlertTriangle
                    size={13.5}
                    strokeWidth={2}
                    className="shrink-0"
                    aria-hidden="true"
                  />
                  <span>Pre-share readiness check</span>
                </div>
                <ul className="m-0 pl-4 list-disc space-y-1.5">
                  {lowSample && readiness.demoCount !== null ? (
                    <li className="leading-snug tab-num">
                      <span>
                        Small sample slice ({readiness.demoCount}{" "}
                        {readiness.demoCount === 1 ? "demo" : "demos"}) — consider widening to 90d before sharing externally.
                      </span>
                      <button
                        type="button"
                        onClick={() => applyQuickWindow(90)}
                        className="ml-1.5 font-semibold underline bg-transparent border-0 p-0 cursor-pointer"
                        style={{ color: "var(--spark-text)" }}
                      >
                        Widen to 90d
                      </button>
                    </li>
                  ) : null}
                  {zeroPhotos ? (
                    <li className="leading-snug">
                      No activation photos in this filtered slice.
                    </li>
                  ) : null}
                  {hasStaffQueueNotice ? (
                    <li className="leading-snug tab-num">
                      <span>
                        {staffNoticeParts.join(" / ")} in this window aren&apos;t yet reflected in external client links.
                      </span>{" "}
                      <span className="inline-flex items-center gap-2 ml-1">
                        <Link
                          to="/recaps/list?status=needs_review"
                          onClick={() => onOpenChange(false)}
                          className="font-semibold underline"
                          style={{ color: "var(--spark-text)" }}
                        >
                          Recap triage →
                        </Link>
                        <Link
                          to="/approvals"
                          onClick={() => onOpenChange(false)}
                          className="font-semibold underline"
                          style={{ color: "var(--spark-text)" }}
                        >
                          Approvals →
                        </Link>
                      </span>
                    </li>
                  ) : null}
                </ul>
              </div>
            );
          })() : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={creatingFollowup || !tenantId}
              onClick={() => void handleGeneratePostWave()}
              className="spark-btn-ghost !py-2 !px-3 !text-xs font-semibold cursor-pointer"
              title="Auto-assemble a 30-day post-wave follow-up deck for this retailer"
            >
              {creatingFollowup ? "Building follow-up…" : "1-Click Post-Wave Follow-Up"}
            </button>
            <div className="flex items-center gap-2">
              <SparkGhostButton onClick={() => onOpenChange(false)}>
                Close
              </SparkGhostButton>
              <SparkPrimaryButton type="submit" disabled={creating || !tenantId}>
                <Link2 size={14} strokeWidth={1.75} />
                {creating ? "Generating readout…" : "Generate buyer readout"}
              </SparkPrimaryButton>
            </div>
          </div>
        </form>

        {/* Inbound Buyer Inquiries */}
        {inquiries.length > 0 ? (
          <div
            className="pt-4 space-y-2.5"
            style={{ borderTop: "1px solid var(--spark-border)" }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Inbox size={14} style={{ color: "var(--spark-ok-ink)" }} />
                <p className="label-mini m-0">
                  Buyer inquiries ({inquiries.length})
                </p>
              </div>
              <span
                className="text-[11px]"
                style={{ color: "var(--spark-text-meta)" }}
              >
                1-click expansion wave pre-scoped by retailer
              </span>
            </div>
            <ul className="space-y-2 list-none p-0 m-0">
              {inquiries.slice(0, 5).map((inq) => {
                const scopeLabel = inq.retailer || inq.company || "";
                const waveUrl = buildBuyerInquiryExpansionWaveUrl(inq);
                const statusVal = normalizeBuyerInquiryStatus(inq.status);
                const statusStyle = buyerInquiryStatusStyle(statusVal);
                const statusSaving = updatingInquiryUuid === inq.uuid;
                return (
                  <li
                    key={inq.uuid}
                    className="rounded-[12px] p-3 flex flex-wrap items-start justify-between gap-2.5"
                    style={{
                      background: "var(--spark-surface)",
                      border: "1px solid var(--spark-border)",
                    }}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                          style={statusStyle}
                        >
                          {buyerInquiryStatusLabel(statusVal)}
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold"
                          style={{
                            background: "var(--spark-ok-bg)",
                            color: "var(--spark-ok-ink)",
                            border: "1px solid var(--spark-ok-border)",
                          }}
                        >
                          {inq.intentLabel}
                        </span>
                        <span className="text-xs font-semibold">
                          {inq.buyerName || "Retail buyer"}
                          {scopeLabel ? ` · ${scopeLabel}` : ""}
                        </span>
                        {inq.storesCount ? (
                          <span
                            className="text-[11px] tab-num"
                            style={{ color: "var(--spark-text-meta)" }}
                          >
                            ({inq.storesCount} doors)
                          </span>
                        ) : null}
                      </div>
                      {inq.note ? (
                        <p
                          className="text-xs m-0 leading-snug"
                          style={{ color: "var(--spark-text-secondary)" }}
                        >
                          “{inq.note}”
                        </p>
                      ) : null}
                      <p
                        className="text-[11px] m-0 truncate"
                        style={{ color: "var(--spark-text-meta)" }}
                      >
                        {[inq.buyerEmail, inq.deckTitle]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <select
                        aria-label={`Pipeline status for ${inq.buyerName || "buyer inquiry"}`}
                        value={statusVal}
                        disabled={statusSaving}
                        onChange={(e) =>
                          void handleUpdateInquiryStatus(
                            inq.uuid,
                            normalizeBuyerInquiryStatus(e.target.value),
                            inq.statusNote,
                          )
                        }
                        className="rounded-lg px-2 py-1 text-[11px] font-medium cursor-pointer disabled:opacity-60"
                        style={{
                          background: "var(--spark-surface-2)",
                          border: "1px solid var(--spark-border)",
                          color: "var(--spark-text)",
                        }}
                      >
                        {BUYER_INQUIRY_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenChange(false);
                          navigate(waveUrl);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer shrink-0 transition hover:opacity-90"
                        style={{
                          background: "var(--spark-text)",
                          color: "var(--spark-surface)",
                          border: "1px solid var(--spark-text)",
                        }}
                      >
                        <CalendarPlus size={12} />
                        <span>Plan Expansion Wave</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {/* Active shareable readouts */}
        <div
          className="pt-4 space-y-2.5"
          style={{ borderTop: "1px solid var(--spark-border)" }}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <p className="label-mini m-0">Recent buyer readouts</p>
              <p
                className="text-[11px] m-0 mt-0.5"
                style={{ color: "var(--spark-text-meta)" }}
              >
                Live open tracking — you receive an inbox alert when a buyer opens your readout link.
              </p>
            </div>
            {loadingBootstrap ? (
              <span className="text-[11px]" style={{ color: "var(--spark-text-meta)" }}>
                Syncing…
              </span>
            ) : null}
          </div>

          {decks.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--spark-text-meta)" }}>
              No active buyer readout links yet. Generate one above to share with a
              retail buyer.
            </p>
          ) : (
            <ul className="space-y-2">
              {decks.slice(0, 6).map((d) => {
                const openStatus = formatDeckOpenStatus(
                  d.viewCount,
                  d.lastViewedAt,
                );
                return (
                <li
                  key={d.uuid}
                  className="rounded-[12px] p-3 flex flex-wrap items-center justify-between gap-2"
                  style={{
                    background: "var(--spark-surface)",
                    border: "1px solid var(--spark-border)",
                  }}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-xs font-semibold truncate m-0">{d.title}</p>
                      <span
                        className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold tab-num"
                        style={
                          openStatus.opened
                            ? {
                                background: "var(--spark-ok-bg)",
                                color: "var(--spark-ok-ink)",
                                border: "1px solid var(--spark-ok-border)",
                              }
                            : {
                                background: "var(--spark-surface-2)",
                                color: "var(--spark-text-meta)",
                                border: "1px solid var(--spark-border)",
                              }
                        }
                      >
                        {openStatus.label}
                      </span>
                      {(d.inquiryCount ?? 0) > 0 ? (
                        <span
                          className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold tab-num"
                          style={{
                            background: "var(--spark-ok-bg)",
                            color: "var(--spark-ok-ink)",
                            border: "1px solid var(--spark-ok-border)",
                          }}
                        >
                          {d.inquiryCount}{" "}
                          {d.inquiryCount === 1 ? "inquiry" : "inquiries"}
                        </span>
                      ) : null}
                    </div>
                    <p
                      className="text-[11px] tab-num truncate m-0"
                      style={{ color: "var(--spark-text-meta)" }}
                    >
                      {[
                        d.retailerFilter || "All retailers",
                        d.marketFilter || null,
                        `${d.periodStart} → ${d.periodEnd}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl(d.token)}
                      className="spark-btn-ghost !py-1 !px-2 !text-[11px]"
                      title="Copy buyer readout link"
                    >
                      {copiedToken === d.token ? "Copied" : "Copy"}
                    </button>
                    <a
                      href={pitchPublicUrl(d.token)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="spark-btn-ghost !py-1 !px-2 !text-[11px]"
                      title="Open live buyer pitch deck"
                    >
                      Open ↗
                    </a>
                    <a
                      href={buyerProofReadoutUrl(d.token, { print: true })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="spark-btn-ghost !py-1 !px-2 !text-[11px]"
                      title="Print / Save PDF"
                    >
                      PDF
                    </a>
                    <button
                      type="button"
                      disabled={exportingPptxToken === d.token}
                      onClick={() => void handleExportPptx(d.token, d.hasPasscode)}
                      className="spark-btn-ghost !py-1 !px-2 !text-[11px] cursor-pointer"
                      title="Download PowerPoint (.pptx)"
                    >
                      {exportingPptxToken === d.token ? "…" : "PPTX"}
                    </button>
                    <button
                      type="button"
                      disabled={revokingUuid === d.uuid}
                      onClick={() => void handleRevoke(d.uuid)}
                      className="spark-btn-ghost !py-1 !px-2 !text-[11px]"
                      style={{ color: "var(--spark-orange)" }}
                      title="Revoke public share link"
                      aria-label={`Revoke ${d.title}`}
                    >
                      <Trash2 size={12} strokeWidth={1.75} />
                    </button>
                  </div>
                </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </SparkSheet>
  );
};

export default BuyerProofPackSheet;
