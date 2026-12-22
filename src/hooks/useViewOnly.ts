import { useEffect } from "react";
import { create } from "zustand";
import { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { useAuthStore } from "@/store/authStore";
import {
  emailGrantsIgniteAdmin,
  roleGrantsSparkAdminToggle,
} from "@/hooks/sparkRoleAccess";

/**
 * Distributor logins read their own events and change nothing. The server
 * answers per brand (`myDistributorScope`), because one person can be a
 * distributor on one brand and a full member of another.
 *
 * The question is asked once per person and brand, and a "yes" is remembered
 * on this device so a returning distributor never sees a button appear and
 * then go away.
 */
export type DistributorScope = {
  isDistributorScoped: boolean;
  distributorNames: readonly string[];
};

const SCOPE_GQL = `
  query MyDistributorScope($tenantId: ID) {
    myDistributorScope(tenantId: $tenantId) {
      isDistributorScoped
      distributorNames
    }
  }
`;

const STORAGE_KEY = "@spark.distributorScope";
const FULL_ACCESS: DistributorScope = {
  isDistributorScoped: false,
  distributorNames: [],
};

type SignedInUser = {
  uuid?: string | null;
  email?: string | null;
  role?: { name?: string | null } | null;
} | null;

function readRemembered(): Record<string, DistributorScope> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<
      string,
      readonly string[]
    >;
    return Object.fromEntries(
      Object.entries(raw)
        .filter(([, names]) => Array.isArray(names))
        .map(([key, distributorNames]) => [
          key,
          { isDistributorScoped: true, distributorNames },
        ]),
    );
  } catch {
    return {};
  }
}

const useScopeStore = create<{
  answers: Record<string, DistributorScope>;
  /** Questions that got no answer. The page then stays as it always was. */
  unanswered: Record<string, true>;
}>(() => ({ answers: readRemembered(), unanswered: {} }));

export function rememberDistributorScope(key: string, scope: DistributorScope): void {
  const answers = { ...useScopeStore.getState().answers, [key]: scope };
  useScopeStore.setState({ answers });
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(
        Object.fromEntries(
          Object.entries(answers)
            .filter(([, s]) => s.isDistributorScoped)
            .map(([k, s]) => [k, s.distributorNames]),
        ),
      ),
    );
  } catch {
    /* private mode: ask again next time */
  }
}

/** Ignite staff are never limited to a distributor, so they are not asked. */
function isStaff(user: SignedInUser): boolean {
  return (
    emailGrantsIgniteAdmin(user?.email) ||
    roleGrantsSparkAdminToggle(user?.role?.name)
  );
}

export function distributorScopeKey(
  user: SignedInUser,
  tenantId: string | null,
): string | null {
  return user?.uuid && tenantId ? `${user.uuid}:${tenantId}` : null;
}

const asked = new Set<string>();

function ask(key: string, tenantId: string): void {
  if (import.meta.env.VITEST || asked.has(key)) return;
  asked.add(key);
  const noAnswer = () => {
    asked.delete(key);
    useScopeStore.setState((s) => ({ unanswered: { ...s.unanswered, [key]: true } }));
  };
  executeAuthenticatedGraphQL<{ myDistributorScope?: DistributorScope | null }>(
    SCOPE_GQL,
    { tenantId },
    { operationKind: "query" },
  )
    .then((res) => {
      const scope = res.data?.myDistributorScope;
      if (scope) rememberDistributorScope(key, scope);
      else noAnswer();
    })
    .catch(noAnswer);
}

/** The signed-in person's distributor scope on this brand. Null until known. */
export function useDistributorScope(): DistributorScope | null {
  const user = useAuthStore((s) => s.user);
  const tenantId = useAuthStore((s) => s.tenantId);
  const staff = isStaff(user);
  const key = distributorScopeKey(user, tenantId);
  const answer = useScopeStore((s) => (key ? s.answers[key] : undefined));
  useEffect(() => {
    if (key && tenantId && !staff) ask(key, tenantId);
  }, [key, tenantId, staff]);
  return staff ? FULL_ACCESS : (answer ?? null);
}

/**
 * True for a login that can look but not change anything. Every other login,
 * and one we have not heard back about yet, gets the page as it always was.
 */
export function useViewOnly(): boolean {
  return useDistributorScope()?.isDistributorScoped === true;
}

/** True while we wait to hear whether this login is view only. */
export function useViewOnlyPending(): boolean {
  const user = useAuthStore((s) => s.user);
  const key = distributorScopeKey(user, useAuthStore((s) => s.tenantId));
  const settled = useScopeStore((s) => !key || key in s.answers || key in s.unanswered);
  return !settled && !isStaff(user) && !import.meta.env.VITEST;
}
