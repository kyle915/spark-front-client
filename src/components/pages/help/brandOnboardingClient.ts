import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import {
  extractPrimaryColorFromTheme,
  normalizeHexColor,
  type BrandFaqPair,
  type BrandOnboardingSnapshot,
} from "./brandOnboardingHelpers";

type TenantAndThemePayload = {
  tenant?: {
    id?: string | null;
    name?: string | null;
    image?: string | null;
  } | null;
  darkTheme?: {
    cssVariables?: Record<string, string> | null;
  } | null;
  lightTheme?: {
    cssVariables?: Record<string, string> | null;
  } | null;
};

type BrandKitPayload = {
  brandKit?: {
    tenantId?: string | null;
    tenantName?: string | null;
    talkingPoints?: string | null;
    activeSkus?: ReadonlyArray<{ id: string; name: string }> | null;
    shopperFaqs?: ReadonlyArray<{ question: string; answer: string }> | null;
  } | null;
};

type WorkspaceOverviewPayload = {
  workspaceOverview?: {
    tenantName?: string | null;
    isBrandAdmin?: boolean | null;
    viewerRole?: string | null;
    members?: ReadonlyArray<{ uuid: string; status?: string | null }> | null;
    invitations?: ReadonlyArray<{ uuid: string; status?: string | null }> | null;
    products?: ReadonlyArray<{ id: string; name: string }> | null;
  } | null;
};

const TENANT_IDENTITY_QUERY = `
  query OnboardingTenantIdentityQuery($tenantId: ID!) {
    tenant(id: $tenantId) {
      id
      name
      image
    }
    darkTheme: tenantTheme(tenantId: $tenantId, colorScheme: DARK) {
      cssVariables
    }
    lightTheme: tenantTheme(tenantId: $tenantId, colorScheme: LIGHT) {
      cssVariables
    }
  }
`;

const BRAND_KIT_QUERY = `
  query OnboardingBrandKitQuery($tenantId: ID!) {
    brandKit(tenantId: $tenantId) {
      tenantId
      tenantName
      talkingPoints
      activeSkus {
        id
        name
      }
      shopperFaqs {
        question
        answer
      }
    }
  }
`;

const WORKSPACE_OVERVIEW_QUERY = `
  query OnboardingWorkspaceOverviewQuery($tenantId: ID) {
    workspaceOverview(tenantId: $tenantId) {
      tenantName
      isBrandAdmin
      viewerRole
      members {
        uuid
        status
      }
      invitations {
        uuid
        status
      }
      products {
        id
        name
      }
    }
  }
`;

function asStringMap(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string") out[k] = v;
  }
  return out;
}

export async function fetchBrandOnboardingSnapshot(
  tenantId: string,
  options: {
    isIgniteAdmin?: boolean;
    fallbackLogoUrl?: string | null;
    fallbackName?: string | null;
    bypassCache?: boolean;
  } = {},
): Promise<BrandOnboardingSnapshot> {
  const bypassCache = options.bypassCache ?? false;
  const [identityRes, kitRes, workspaceRes] = await Promise.allSettled([
    executeAuthenticatedGraphQL<TenantAndThemePayload>(
      TENANT_IDENTITY_QUERY,
      { tenantId },
      { operationKind: "query", bypassCache },
    ),
    executeAuthenticatedGraphQL<BrandKitPayload>(
      BRAND_KIT_QUERY,
      { tenantId },
      { operationKind: "query", bypassCache },
    ),
    executeAuthenticatedGraphQL<WorkspaceOverviewPayload>(
      WORKSPACE_OVERVIEW_QUERY,
      { tenantId },
      { operationKind: "query", bypassCache },
    ),
  ]);

  const identityData =
    identityRes.status === "fulfilled" ? identityRes.value.data : undefined;
  const kitData =
    kitRes.status === "fulfilled" ? kitRes.value.data?.brandKit : undefined;
  const wsData =
    workspaceRes.status === "fulfilled"
      ? workspaceRes.value.data?.workspaceOverview
      : undefined;

  const darkCssVariables = asStringMap(identityData?.darkTheme?.cssVariables);
  const lightCssVariables = asStringMap(identityData?.lightTheme?.cssVariables);
  const primaryColor = extractPrimaryColorFromTheme(
    darkCssVariables,
    lightCssVariables,
  );

  const kitSkus = kitData?.activeSkus ?? [];
  const wsProducts = wsData?.products ?? [];
  const skuNameSet = new Set<string>();
  for (const s of kitSkus) {
    if (s?.name?.trim()) skuNameSet.add(s.name.trim());
  }
  for (const p of wsProducts) {
    if (p?.name?.trim()) skuNameSet.add(p.name.trim());
  }
  const skuNames = [...skuNameSet];

  const existingFaqs: BrandFaqPair[] = (kitData?.shopperFaqs ?? [])
    .filter((f) => Boolean(f?.question?.trim()))
    .map((f) => ({
      question: f.question.trim(),
      answer: (f.answer ?? "").trim(),
    }));

  const talkingPoints = (kitData?.talkingPoints ?? "").trim();
  const activeMembers = (wsData?.members ?? []).filter(
    (m) => (m?.status ?? "active").toLowerCase() !== "revoked",
  );
  const pendingInvites = (wsData?.invitations ?? []).filter(
    (inv) => (inv?.status ?? "pending").toLowerCase() === "pending",
  );

  const isBrandAdmin = Boolean(wsData?.isBrandAdmin);
  const canInviteTeam = isBrandAdmin || Boolean(options.isIgniteAdmin);

  return {
    tenantName:
      identityData?.tenant?.name?.trim() ||
      kitData?.tenantName?.trim() ||
      wsData?.tenantName?.trim() ||
      options.fallbackName?.trim() ||
      "Your workspace",
    logoUrl:
      identityData?.tenant?.image?.trim() ||
      options.fallbackLogoUrl?.trim() ||
      null,
    primaryColor,
    darkCssVariables,
    lightCssVariables,
    skuCount: Math.max(skuNames.length, kitSkus.length, wsProducts.length),
    skuNames,
    faqCount: existingFaqs.length,
    hasTalkingPoints: talkingPoints.length > 0,
    talkingPoints,
    existingFaqs,
    memberCount: activeMembers.length,
    pendingInviteCount: pendingInvites.length,
    isBrandAdmin,
    canInviteTeam,
  };
}

export async function saveBrandAccentColor(args: {
  tenantId: string;
  hexColor: string;
  darkCssVariables: Record<string, string>;
  lightCssVariables: Record<string, string>;
}): Promise<string> {
  const normalized = normalizeHexColor(args.hexColor);
  if (!normalized) {
    throw new Error("Enter a valid hex color such as #EF5A2A.");
  }

  const mutation = `
    mutation OnboardingUpsertTenantTheme($input: CreateOrUpdateTenantThemeInput!) {
      upsertTenantTheme(input: $input) {
        success
        message
      }
    }
  `;

  const [darkRes, lightRes] = await Promise.all([
    executeAuthenticatedGraphQL<{
      upsertTenantTheme?: { success: boolean; message: string } | null;
    }>(
      mutation,
      {
        input: {
          tenantId: args.tenantId,
          colorScheme: "DARK",
          cssVariables: {
            ...args.darkCssVariables,
            "--color-primary": normalized,
            "--color-accent": normalized,
          },
        },
      },
      { operationKind: "mutation" },
    ),
    executeAuthenticatedGraphQL<{
      upsertTenantTheme?: { success: boolean; message: string } | null;
    }>(
      mutation,
      {
        input: {
          tenantId: args.tenantId,
          colorScheme: "LIGHT",
          cssVariables: {
            ...args.lightCssVariables,
            "--color-primary": normalized,
            "--color-accent": normalized,
          },
        },
      },
      { operationKind: "mutation" },
    ),
  ]);

  const darkErr =
    darkRes.errors?.[0]?.message ||
    (darkRes.data?.upsertTenantTheme?.success === false
      ? darkRes.data.upsertTenantTheme.message
      : null);
  const lightErr =
    lightRes.errors?.[0]?.message ||
    (lightRes.data?.upsertTenantTheme?.success === false
      ? lightRes.data.upsertTenantTheme.message
      : null);

  if (darkErr && lightErr) {
    throw new Error(darkErr);
  }
  return normalized;
}

export async function addBrandOnboardingSku(args: {
  tenantId: string;
  name: string;
  description?: string;
}): Promise<{ id: string; name: string }> {
  const cleanName = args.name.trim();
  if (!cleanName) {
    throw new Error("Enter a product or SKU name.");
  }
  const res = await executeAuthenticatedGraphQL<{
    createProduct?: {
      success: boolean;
      message: string;
      product?: { id: string; name: string } | null;
    } | null;
  }>(
    `mutation OnboardingCreateProduct($input: CreateProductInput!) {
      createProduct(input: $input) {
        success
        message
        product {
          id
          name
        }
      }
    }`,
    {
      input: {
        tenantId: args.tenantId,
        name: cleanName,
        description: args.description?.trim() || null,
      },
    },
    { operationKind: "mutation" },
  );

  if (res.errors?.length) {
    throw new Error(res.errors[0].message || "Couldn't add SKU.");
  }
  const payload = res.data?.createProduct;
  if (!payload?.success) {
    throw new Error(payload?.message || "Couldn't add SKU.");
  }
  return {
    id: payload.product?.id ?? cleanName,
    name: payload.product?.name ?? cleanName,
  };
}

export async function addBrandOnboardingFaq(args: {
  tenantId: string;
  existingFaqs: BrandFaqPair[];
  existingTalkingPoints: string;
  question: string;
  answer: string;
}): Promise<{ message: string; publishedImmediately: boolean }> {
  const q = args.question.trim();
  const a = args.answer.trim();
  if (!q || !a) {
    throw new Error("Enter both a shopper question and an answer.");
  }

  const nextFaqs = [...args.existingFaqs, { question: q, answer: a }];
  const res = await executeAuthenticatedGraphQL<{
    proposeBrandKitUpdate?: {
      success: boolean;
      message: string;
      proposal?: { status?: string | null } | null;
    } | null;
  }>(
    `mutation OnboardingProposeBrandKitFaq($input: ProposeBrandKitUpdateInput!) {
      proposeBrandKitUpdate(input: $input) {
        success
        message
        proposal {
          status
        }
      }
    }`,
    {
      input: {
        tenantId: args.tenantId,
        proposedShopperFaqs: nextFaqs,
        proposedTalkingPoints: args.existingTalkingPoints.trim() || null,
        summaryNote: "Added shopper FAQ via Brand Onboarding Wizard",
      },
    },
    { operationKind: "mutation" },
  );

  if (res.errors?.length) {
    throw new Error(res.errors[0].message || "Couldn't save shopper FAQ.");
  }
  const payload = res.data?.proposeBrandKitUpdate;
  if (!payload?.success) {
    throw new Error(payload?.message || "Couldn't save shopper FAQ.");
  }
  const status = (payload.proposal?.status ?? "").toLowerCase();
  return {
    message: payload.message || "Shopper FAQ saved.",
    publishedImmediately: status === "approved" || status === "published" || !status,
  };
}

export async function inviteBrandOnboardingTeammate(args: {
  tenantId: string;
  email: string;
  workspaceRole: string;
  isBrandAdmin: boolean;
  isIgniteAdmin: boolean;
}): Promise<string> {
  const cleanEmail = args.email.trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
    throw new Error("Enter a valid teammate email address.");
  }

  if (args.isBrandAdmin) {
    const res = await executeAuthenticatedGraphQL<{
      inviteWorkspaceMember?: {
        ok: boolean;
        message?: string | null;
        error?: string | null;
      } | null;
    }>(
      `mutation OnboardingInviteWorkspaceMember(
        $email: String!
        $workspaceRole: String!
        $canApproveRecaps: Boolean!
      ) {
        inviteWorkspaceMember(
          email: $email
          workspaceRole: $workspaceRole
          canApproveRecaps: $canApproveRecaps
        ) {
          ok
          message
          error
        }
      }`,
      {
        email: cleanEmail,
        workspaceRole: args.workspaceRole || "brand_reviewer",
        canApproveRecaps: true,
      },
      { operationKind: "mutation" },
    );
    if (res.errors?.length) {
      throw new Error(res.errors[0].message || "Couldn't send workspace invitation.");
    }
    const payload = res.data?.inviteWorkspaceMember;
    if (!payload?.ok) {
      throw new Error(payload?.error || payload?.message || "Couldn't send invitation.");
    }
    return payload.message || `Invitation sent to ${cleanEmail}.`;
  }

  if (args.isIgniteAdmin) {
    const res = await executeAuthenticatedGraphQL<{
      inviteClientUsers?: {
        success: boolean;
        message: string;
      } | null;
    }>(
      `mutation OnboardingInviteClientUser($input: InviteClientUsersInput!) {
        inviteClientUsers(input: $input) {
          success
          message
        }
      }`,
      {
        input: {
          tenantId: args.tenantId,
          rows: [{ email: cleanEmail }],
        },
      },
      { operationKind: "mutation" },
    );
    if (res.errors?.length) {
      throw new Error(res.errors[0].message || "Couldn't send client invitation.");
    }
    const payload = res.data?.inviteClientUsers;
    if (!payload?.success) {
      throw new Error(payload?.message || "Couldn't send client invitation.");
    }
    return payload.message || `Invitation sent to ${cleanEmail}.`;
  }

  throw new Error(
    "Only workspace admins can invite teammates. Ask your brand admin or Ignite contact to add team members.",
  );
}
