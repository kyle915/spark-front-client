// GraphQL calls below use raw fetch(), not Relay: updateTenant/getUploadUrl
// already work server-side but aren't in the local hand-patched
// schema_clients.graphql, and this app never does a full schema re-export
// (see spark-front-client conventions) — Relay codegen would fail on them.

type Reply = {
  data?: {
    tenant?: { image: string | null } | null;
    getUploadUrl?: { uploadUrl: string; blobName: string } | null;
    updateTenant?: {
      success: boolean;
      message: string | null;
      tenant: { image: string | null } | null;
    } | null;
  } | null;
  errors?: { message: string }[];
};

/** Every request goes out as the signed-in person. */
async function ask(query: string, variables: Record<string, unknown>): Promise<Reply> {
  const res = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `JWT ${localStorage.getItem("@token") ?? ""}`,
    },
    body: JSON.stringify({ query, variables }),
  });
  return res.json();
}

export async function loadBrandLogo(tenantId: string): Promise<string | null> {
  const reply = await ask(`query TenantLogo($id: ID!) { tenant(id: $id) { id image } }`, {
    id: tenantId,
  });
  return reply.data?.tenant?.image ?? null;
}

/** Store `file` as the brand's logo. Returns the link to show, or throws with a reason. */
export async function uploadBrandLogo(tenantId: string, file: File): Promise<string | null> {
  const upload = await ask(
    `query GetUploadUrl($filePath: String!, $contentType: String!) {
      getUploadUrl(filePath: $filePath, contentType: $contentType) { uploadUrl blobName }
    }`,
    {
      filePath: `tenant-logos/${tenantId}/${Date.now()}_${file.name}`,
      contentType: file.type,
    },
  );
  const { uploadUrl, blobName } = upload.data?.getUploadUrl ?? {};
  if (!uploadUrl || !blobName) {
    throw new Error(upload.errors?.[0]?.message ?? "Unable to get an upload URL.");
  }

  const stored = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!stored.ok) throw new Error("Failed to upload the logo to storage.");

  const saved = await ask(
    `mutation UpdateTenantLogo($input: UpdateTenantInput!) {
      updateTenant(input: $input) { success message tenant { id image } }
    }`,
    { input: { id: tenantId, image: blobName } },
  );
  const result = saved.data?.updateTenant;
  if (saved.errors?.length || !result?.success) {
    throw new Error(result?.message ?? saved.errors?.[0]?.message ?? "Unknown error");
  }
  return result.tenant?.image ?? null;
}
