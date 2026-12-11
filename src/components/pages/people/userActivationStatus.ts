export type UserActivationState = "active" | "password_set" | "invited";

export interface UserActivationBadge {
  state: UserActivationState;
  label: string;
  tone: string;
}

export function formatShortLoginDate(
  iso: string | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;

  const diffMs = Math.max(0, now.getTime() - parsed.getTime());
  const diffHours = diffMs / (1000 * 60 * 60);
  if (diffHours < 1) return "just now";
  if (diffHours < 24 && parsed.toDateString() === now.toDateString()) {
    return "today";
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function describeUserActivation(
  input: {
    lastLogin?: string | null;
    passwordSet?: boolean | null;
  },
  now: Date = new Date(),
): UserActivationBadge {
  const shortLogin = formatShortLoginDate(input.lastLogin, now);
  if (shortLogin) {
    return {
      state: "active",
      label: `Active · ${shortLogin}`,
      tone: "var(--spark-ok-ink)",
    };
  }
  if (input.passwordSet) {
    return {
      state: "password_set",
      label: "Password set",
      tone: "var(--spark-sky)",
    };
  }
  return {
    state: "invited",
    label: "Invited · awaiting sign-in",
    tone: "var(--spark-gold)",
  };
}

export async function resendUserInviteLink(email: string): Promise<string> {
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error("User has no email address.");
  }
  const res = await fetch(import.meta.env.VITE_GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `JWT ${localStorage.getItem("@token") ?? ""}`,
    },
    body: JSON.stringify({
      query: `
        mutation ResendUserInviteLink($input: RequestMagicLinkInput!) {
          requestMagicLink(input: $input) {
            success
            message
          }
        }
      `,
      variables: { input: { email: cleanEmail } },
    }),
  });
  const json = await res.json();
  const payload = json?.data?.requestMagicLink;
  if (json?.errors?.length || !payload?.success) {
    throw new Error(
      payload?.message ?? json?.errors?.[0]?.message ?? "Could not resend invite.",
    );
  }
  return payload.message || `Invite sent to ${cleanEmail}.`;
}

export function clientWelcomeStorageKey(
  userKey: string | null | undefined,
  tenantId: string | null | undefined,
): string {
  return `@spark.clientWelcome.v1.${userKey || "anon"}.${tenantId || "default"}`;
}

export function parseBulkInviteRows(
  bulkText: string,
): { email: string; name: string }[] {
  return bulkText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line
        .split(/[,;\t]/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (parts.length > 1) {
        if (!parts[0].includes("@") && parts[1]?.includes("@")) {
          return {
            email: parts[1].replace(/^mailto:/i, "").trim(),
            name: parts[0].replace(/:$/, "").trim(),
          };
        }
        return {
          email: parts[0].replace(/^mailto:/i, "").trim(),
          name: parts.slice(1).join(" "),
        };
      }
      const colonIdx = line.indexOf(":");
      if (colonIdx > 0) {
        const left = line.slice(0, colonIdx).trim();
        const right = line.slice(colonIdx + 1).trim();
        if (!left.includes("@") && right.includes("@")) {
          return {
            email: right.replace(/^mailto:/i, "").split(/\s+/)[0] ?? "",
            name: left.replace(/^[-•*]\s*/, "").trim(),
          };
        }
      }
      const ws = (parts[0] ?? "").split(/\s+/);
      return { email: ws[0] ?? "", name: ws.slice(1).join(" ") };
    });
}
