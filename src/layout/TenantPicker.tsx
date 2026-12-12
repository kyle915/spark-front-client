import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { commitMutation, fetchQuery } from "relay-runtime";
import { ChevronDown, Layers, Star } from "lucide-react";
import environment, { executeAuthenticatedGraphQL } from "@/api/relay/environment";
import { portfolioPortalPath } from "@/components/brandGroup/portfolioHelpers";
import { PilotQueriesWorkspaceContextsQuery } from "@/api/queries/PilotQueriesWorkspaceContextsQuery";
import { PilotMutationsSwitchContextMutation } from "@/api/mutations/PilotMutationsSwitchContextMutation";
import type { PilotQueriesWorkspaceContextsQuery as ContextsQueryType } from "@/api/queries/__generated__/PilotQueriesWorkspaceContextsQuery.graphql";
import type { PilotMutationsSwitchContextMutation as SwitchMutationType } from "@/api/mutations/__generated__/PilotMutationsSwitchContextMutation.graphql";
import { fetchSwitchableTenants } from "@/hooks/useAdoptRecordTenant";
import useSparkRole from "@/hooks/useSparkRole";
import type { SwitchableTenant } from "@/lib/tenantDeepLink";
import {
  buildUnifiedWorkspaceOptions,
  formatSingleWorkspaceBadgeLabel,
  formatWorkspaceOptionSubtitle,
  resolveActiveWorkspaceContextKey,
  workspaceOptionMatchesQuery,
  type UnifiedWorkspaceOption,
  type WorkspaceContextItem,
} from "@/pilot/pilotHelpers";
import { useAuthStore } from "@/store/authStore";
import { tenantDisplayName } from "@/utils/tenantDisplayName";
import { useMobileNav } from "./MobileNavContext";
import { TenantLogo } from "./TenantLogo.tsx";
import { LAYER_PRIORITY, useDismissableLayer } from "@/hooks/useEscapeClose";
import {
  groupTenantsByLetter,
  loadTenantFavorites,
  loadTenantRecents,
  TENANT_PICKER_MAX_FAVORITES,
  toggleTenantFavorite,
} from "./tenantPickerPrefs";
import {
  captureWorkspaceSnapshot,
  restoreWorkspaceSnapshot,
  switchWorkspace,
} from "./workspaceSwitch";

/**
 * Unified workspace switcher in the Spark sidebar (desktop + mobile drawer).
 *
 * Consolidates Ignite staff managed brands and multi-brand agency memberships
 * into one authoritative control:
 * - Single-workspace clients see a clean, static non-interactive pill.
 * - Multi-workspace agency users & Ignite staff get search, Favorites, Recents,
 *   A–Z grouping, `[ARCHIVED]` filtering, instant zero-reload `switchWorkspace`,
 *   and optimistic snapshot rollback if `switchWorkspaceContext` fails.
 */

const sectionLabel =
  "sticky top-0 z-[1] px-2.5 py-1.5 text-[11px] font-medium backdrop-blur-sm";

const sectionLabelStyle: React.CSSProperties = {
  color: "var(--spark-text-meta)",
  background: "color-mix(in srgb, var(--spark-surface) 94%, transparent)",
};

export interface WorkspaceSwitcherViewProps {
  options: readonly UnifiedWorkspaceOption[];
  tenantUuid?: string | null;
  membershipUuid?: string | null;
  switching?: boolean;
  fallbackName?: string | null;
  fallbackLogo?: string | null;
  fallbackRequestUrlName?: string | null;
  fallbackTenantSlug?: string | null;
  defaultOpen?: boolean;
  defaultQuery?: string;
  showPortfolioLink?: boolean;
  compactRail?: boolean;
  onCompactHover?: (el: HTMLElement, label: string, meta?: string) => void;
  onCompactLeave?: () => void;
  onOpenPortfolio?: () => void;
  onSelectOption: (option: UnifiedWorkspaceOption) => void;
  onOpenChange?: (open: boolean) => void;
}

export const WorkspaceSwitcherView: React.FC<WorkspaceSwitcherViewProps> = ({
  options,
  tenantUuid = null,
  membershipUuid = null,
  switching = false,
  fallbackName = null,
  fallbackLogo = null,
  fallbackRequestUrlName = null,
  fallbackTenantSlug = null,
  defaultOpen = false,
  defaultQuery = "",
  showPortfolioLink = false,
  compactRail = false,
  onCompactHover,
  onCompactLeave,
  onOpenPortfolio,
  onSelectOption,
  onOpenChange,
}) => {
  const [open, setOpenState] = useState(defaultOpen);
  const [query, setQuery] = useState(defaultQuery);
  const [favorites, setFavorites] = useState<string[]>(() =>
    loadTenantFavorites(),
  );
  const [recents, setRecents] = useState<string[]>(() => loadTenantRecents());
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const keyboardNavRef = useRef(false);

  const setOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      setOpenState((prev) => {
        const value = typeof next === "function" ? next(prev) : next;
        if (value !== prev) {
          onOpenChange?.(value);
        }
        return value;
      });
    },
    [onOpenChange],
  );

  useDismissableLayer(open, () => setOpen(false), wrapperRef, {
    priority: LAYER_PRIORITY.MENU,
  });

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    setFavorites(loadTenantFavorites());
    setRecents(loadTenantRecents());
    const id = window.setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [open]);

  const activeKey = useMemo(
    () =>
      resolveActiveWorkspaceContextKey(options, {
        tenantUuid,
        membershipUuid,
      }),
    [options, tenantUuid, membershipUuid],
  );

  const duplicateTenantUuids = useMemo(() => {
    const counts = new Map<string, number>();
    for (const opt of options) {
      counts.set(opt.tenantUuid, (counts.get(opt.tenantUuid) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [uuid, count] of counts.entries()) {
      if (count > 1) dups.add(uuid);
    }
    return dups;
  }, [options]);

  const filtered = useMemo(
    () => options.filter((opt) => workspaceOptionMatchesQuery(opt, query)),
    [options, query],
  );

  const favoriteRows = useMemo(() => {
    const rows: UnifiedWorkspaceOption[] = [];
    const added = new Set<string>();
    for (const uuid of favorites) {
      for (const opt of filtered) {
        if (opt.tenantUuid === uuid && !added.has(opt.key)) {
          added.add(opt.key);
          rows.push(opt);
        }
      }
    }
    return rows;
  }, [favorites, filtered]);

  const recentRows = useMemo(() => {
    const favKeys = new Set(favoriteRows.map((r) => r.key));
    const rows: UnifiedWorkspaceOption[] = [];
    const added = new Set<string>();
    for (const uuid of recents) {
      for (const opt of filtered) {
        if (
          opt.tenantUuid === uuid &&
          opt.key !== activeKey &&
          !favKeys.has(opt.key) &&
          !added.has(opt.key)
        ) {
          added.add(opt.key);
          rows.push(opt);
        }
      }
    }
    return rows;
  }, [recents, filtered, activeKey, favoriteRows]);

  const remainingRows = useMemo(() => {
    const shown = new Set(favoriteRows.map((t) => t.key));
    if (!query.trim()) {
      for (const t of recentRows) shown.add(t.key);
    }
    return filtered.filter((t) => !shown.has(t.key));
  }, [filtered, favoriteRows, recentRows, query]);

  const useLetterGrouping = options.length > 6;
  const letterGroups = useMemo(
    () => (useLetterGrouping ? groupTenantsByLetter(remainingRows) : []),
    [useLetterGrouping, remainingRows],
  );

  const orderedRows = useMemo<UnifiedWorkspaceOption[]>(() => {
    const tail = useLetterGrouping
      ? letterGroups.flatMap((g) => g.tenants)
      : remainingRows;
    return [...favoriteRows, ...recentRows, ...tail];
  }, [favoriteRows, recentRows, useLetterGrouping, letterGroups, remainingRows]);

  const orderedIndexByKey = useMemo(() => {
    const map = new Map<string, number>();
    orderedRows.forEach((opt, idx) => map.set(opt.key, idx));
    return map;
  }, [orderedRows]);

  const wasOpenRef = useRef(false);

  // Initialize highlighted row to the currently active workspace on open transition.
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      keyboardNavRef.current = false;
      const activeIdx = orderedRows.findIndex((opt) => opt.key === activeKey);
      setHighlightedIndex(activeIdx >= 0 ? activeIdx : 0);
    }
    wasOpenRef.current = open;
  }, [open, orderedRows, activeKey]);

  // Keep highlighted index in bounds as filtering narrows the list.
  useEffect(() => {
    if (!open) return;
    setHighlightedIndex((prev) =>
      orderedRows.length === 0 ? 0 : Math.min(prev, orderedRows.length - 1),
    );
  }, [open, orderedRows.length]);

  // Keep keyboard-selected row scrolled into view.
  useEffect(() => {
    if (!open || !keyboardNavRef.current) return;
    const opt = orderedRows[highlightedIndex];
    if (!opt) return;
    rowRefs.current.get(opt.key)?.scrollIntoView?.({ block: "nearest" });
  }, [open, highlightedIndex, orderedRows]);

  if (options.length === 0) {
    const label = (fallbackName ?? "").trim();
    if (!label) return null;
    return (
      <div className="space-y-1.5">
        <div
          data-testid="workspace-single-pill"
          className="spark-tenant-single w-full flex items-center gap-2 px-3 py-2 rounded-md"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
          title={compactRail ? undefined : label}
          onMouseEnter={(e) => {
            if (compactRail) onCompactHover?.(e.currentTarget, label);
          }}
          onMouseLeave={() => {
            if (compactRail) onCompactLeave?.();
          }}
        >
          <TenantLogo
            name={label}
            requestUrlName={fallbackRequestUrlName}
            tenantSlug={fallbackTenantSlug}
            image={fallbackLogo}
            active
          />
          <span className="spark-tenant-label text-sm truncate flex-1 text-left">
            {label}
          </span>
        </div>
        {showPortfolioLink && onOpenPortfolio ? (
          <button
            type="button"
            onClick={onOpenPortfolio}
            className="spark-tenant-portfolio w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition hover:opacity-90"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Layers size={13} strokeWidth={1.9} />
              Portfolio Portal
            </span>
            <span
              className="text-[11px] font-medium"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Rollup
            </span>
          </button>
        ) : null}
      </div>
    );
  }

  if (options.length === 1) {
    const single = options[0];
    const badgeLabel =
      formatSingleWorkspaceBadgeLabel({
        tenantName: single.name,
        providerName: single.providerName,
        displayLabel: single.displayLabel,
      }) || single.name;
    return (
      <div className="space-y-1.5">
        <div
          data-testid="workspace-single-pill"
          className="spark-tenant-single w-full flex items-center gap-2 px-3 py-2 rounded-md"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
          title={compactRail ? undefined : single.displayLabel}
          onMouseEnter={(e) => {
            if (compactRail) onCompactHover?.(e.currentTarget, badgeLabel);
          }}
          onMouseLeave={() => {
            if (compactRail) onCompactLeave?.();
          }}
        >
          <TenantLogo
            name={single.name}
            requestUrlName={single.requestUrlName}
            tenantSlug={single.tenantSlug}
            image={single.logo}
            active
          />
          <span className="spark-tenant-label text-sm truncate flex-1 text-left">
            {badgeLabel}
          </span>
        </div>
        {showPortfolioLink && onOpenPortfolio ? (
          <button
            type="button"
            onClick={onOpenPortfolio}
            className="spark-tenant-portfolio w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition hover:opacity-90"
            style={{
              background: "var(--spark-surface-2)",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Layers size={13} strokeWidth={1.9} />
              Portfolio Portal
            </span>
            <span
              className="text-[11px] font-medium"
              style={{ color: "var(--spark-text-meta)" }}
            >
              Rollup
            </span>
          </button>
        ) : null}
      </div>
    );
  }

  const current = options.find((o) => o.key === activeKey) ?? options[0];
  const currentHasDup = duplicateTenantUuids.has(current.tenantUuid);
  const triggerSubtitle =
    current.providerName || currentHasDup
      ? formatWorkspaceOptionSubtitle(current, {
          hasDuplicateTenant: currentHasDup,
        })
      : null;

  const handlePick = (opt: UnifiedWorkspaceOption) => {
    setOpen(false);
    onSelectOption(opt);
    setRecents(loadTenantRecents());
  };

  const onToggleFavorite = (e: React.MouseEvent, uuid: string) => {
    e.stopPropagation();
    e.preventDefault();
    setFavorites(toggleTenantFavorite(uuid));
  };

  const handleSearchKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      keyboardNavRef.current = true;
      setHighlightedIndex((prev) =>
        orderedRows.length === 0 ? 0 : Math.min(orderedRows.length - 1, prev + 1),
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      keyboardNavRef.current = true;
      setHighlightedIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === "Home") {
      e.preventDefault();
      keyboardNavRef.current = true;
      setHighlightedIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      keyboardNavRef.current = true;
      setHighlightedIndex(Math.max(0, orderedRows.length - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = orderedRows[highlightedIndex] ?? orderedRows[0];
      if (target) handlePick(target);
    }
  };

  const activeDescendantId =
    orderedRows[highlightedIndex] != null
      ? `workspace-option-${highlightedIndex}`
      : undefined;

  const renderRow = (opt: UnifiedWorkspaceOption) => {
    const active = opt.key === activeKey;
    const rowIdx = orderedIndexByKey.get(opt.key) ?? -1;
    const isHighlighted = rowIdx >= 0 && rowIdx === highlightedIndex;
    const pinned = favorites.includes(opt.tenantUuid);
    const subtitle = formatWorkspaceOptionSubtitle(opt, {
      hasDuplicateTenant: duplicateTenantUuids.has(opt.tenantUuid),
    });

    return (
      <div
        key={opt.key}
        data-highlighted={isHighlighted ? "true" : "false"}
        onMouseEnter={() => {
          if (rowIdx >= 0) {
            keyboardNavRef.current = false;
            setHighlightedIndex(rowIdx);
          }
        }}
        className={`w-full flex items-center gap-1 rounded-md text-sm transition-colors ${active ? "font-semibold" : "font-normal"}`}
        style={{
          background: isHighlighted
            ? "var(--spark-surface-2)"
            : active
              ? "var(--spark-selection-bg, rgba(var(--spark-ink-rgb), 0.06))"
              : "transparent",
          color: active ? "var(--spark-text)" : "var(--spark-text-secondary)",
          outline: isHighlighted
            ? "1px solid var(--spark-border-strong, var(--spark-border))"
            : "1px solid transparent",
        }}
      >
        <button
          ref={(el) => {
            if (el) {
              rowRefs.current.set(opt.key, el);
            } else {
              rowRefs.current.delete(opt.key);
            }
          }}
          id={rowIdx >= 0 ? `workspace-option-${rowIdx}` : undefined}
          type="button"
          role="option"
          aria-selected={active}
          data-workspace-key={opt.key}
          onClick={() => handlePick(opt)}
          className="flex-1 min-w-0 flex items-center gap-2 px-2 py-2 text-left cursor-pointer"
          style={{
            background: "transparent",
            border: "none",
            color: "inherit",
          }}
        >
          <TenantLogo
            name={opt.name}
            requestUrlName={opt.requestUrlName}
            tenantSlug={opt.tenantSlug}
            image={opt.logo}
            active={active}
          />
          <span className="truncate flex-1 min-w-0">
            <span className="block truncate">{opt.name}</span>
            {subtitle ? (
              <span
                className="block truncate text-[11px] font-normal"
                style={{ color: "var(--spark-text-meta)" }}
              >
                {subtitle}
              </span>
            ) : null}
          </span>
          {active && (
            <span
              className="inline-flex items-center gap-1 text-[11px] font-medium shrink-0"
              style={{ color: "var(--spark-text-meta)" }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: "var(--spark-lime)" }}
                aria-hidden="true"
              />
              Active
            </span>
          )}
        </button>
        <button
          type="button"
          aria-label={pinned ? "Unpin workspace" : "Pin workspace"}
          title={
            pinned
              ? "Unpin"
              : favorites.length >= TENANT_PICKER_MAX_FAVORITES
                ? `Pin up to ${TENANT_PICKER_MAX_FAVORITES}`
                : "Pin to Favorites"
          }
          onClick={(e) => onToggleFavorite(e, opt.tenantUuid)}
          className="shrink-0 p-2 rounded-md transition-colors cursor-pointer hover:bg-[rgba(var(--spark-ink-rgb),0.08)]"
          style={{
            background: "transparent",
            border: "none",
            color: pinned ? "var(--spark-orange)" : "var(--spark-text-meta)",
          }}
        >
          {pinned ? (
            <Star size={14} strokeWidth={1.85} fill="currentColor" />
          ) : (
            <Star size={14} strokeWidth={1.75} />
          )}
        </button>
      </div>
    );
  };

  return (
    <div className="relative" ref={wrapperRef}>
      <button
        type="button"
        data-testid="workspace-switcher-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Switch workspace (${current.name})`}
        aria-busy={switching || undefined}
        onClick={() => {
          onCompactLeave?.();
          setOpen((v) => !v);
        }}
        onMouseEnter={(e) => {
          if (compactRail && !open) {
            onCompactHover?.(e.currentTarget, current.name, "Switch");
          }
        }}
        onMouseLeave={() => {
          if (compactRail) onCompactLeave?.();
        }}
        onFocus={(e) => {
          if (compactRail && !open) {
            onCompactHover?.(e.currentTarget, current.name, "Switch");
          }
        }}
        onBlur={() => {
          if (compactRail) onCompactLeave?.();
        }}
        className="spark-focus-ring spark-tenant-trigger w-full flex items-center gap-2 px-3 py-2 rounded-md transition-colors cursor-pointer"
        style={{
          background: "var(--spark-surface-2)",
          border: "1px solid var(--spark-border)",
          color: "var(--spark-text)",
        }}
        title={compactRail ? undefined : current.displayLabel}
      >
        <TenantLogo
          name={current.name}
          requestUrlName={current.requestUrlName}
          tenantSlug={current.tenantSlug}
          image={current.logo}
          active
        />
        <span className="spark-tenant-label flex-1 min-w-0 text-left">
          <span className="block text-sm truncate">{current.name}</span>
          {triggerSubtitle ? (
            <span
              className="block text-[11px] truncate"
              style={{ color: "var(--spark-text-meta)" }}
            >
              {triggerSubtitle}
            </span>
          ) : null}
        </span>
        <ChevronDown
          size={14}
          strokeWidth={2}
          className={`spark-tenant-label shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          style={{ color: "var(--spark-text-meta)" }}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Available workspaces"
          className="spark-popover spark-tenant-popover spark-scroll-thin absolute left-0 right-0 top-full mt-1 z-50 max-h-[min(65vh,34rem)] overflow-y-auto p-1"
          style={{
            background: "var(--spark-surface)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        >
          <div
            className="sticky top-0 z-[2] p-1 mb-1 backdrop-blur-sm"
            style={{
              background:
                "color-mix(in srgb, var(--spark-surface) 96%, transparent)",
            }}
          >
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => {
                keyboardNavRef.current = false;
                setQuery(e.target.value);
                setHighlightedIndex(0);
              }}
              placeholder="Filter workspaces…"
              aria-label="Filter workspaces"
              aria-activedescendant={activeDescendantId}
              className="w-full px-3 py-2 rounded-md text-sm outline-none transition-colors"
              style={{
                background: "var(--spark-surface-2)",
                border: "1px solid var(--spark-border)",
                color: "var(--spark-text)",
              }}
              onKeyDown={handleSearchKeyDown}
            />
          </div>

          {filtered.length === 0 && (
            <div
              className="px-3 py-2 text-xs"
              style={{ color: "var(--spark-text-meta)" }}
            >
              No workspaces match “{query.trim()}”
            </div>
          )}

          {favoriteRows.length > 0 && (
            <div className="mb-1">
              <div className={sectionLabel} style={sectionLabelStyle}>
                Favorites
              </div>
              {favoriteRows.map((opt) => renderRow(opt))}
            </div>
          )}

          {recentRows.length > 0 && (
            <div className="mb-1">
              <div className={sectionLabel} style={sectionLabelStyle}>
                Recent
              </div>
              {recentRows.map((opt) => renderRow(opt))}
            </div>
          )}

          {useLetterGrouping
            ? letterGroups.map(({ letter, tenants: rows }) => (
                <div key={letter} className="mb-0.5">
                  <div className={sectionLabel} style={sectionLabelStyle}>
                    {letter}
                  </div>
                  {rows.map((opt) => renderRow(opt))}
                </div>
              ))
            : remainingRows.length > 0 && (
                <div className="mb-0.5">
                  {(favoriteRows.length > 0 || recentRows.length > 0) && (
                    <div className={sectionLabel} style={sectionLabelStyle}>
                      Workspaces
                    </div>
                  )}
                  {remainingRows.map((opt) => renderRow(opt))}
                </div>
              )}

          {showPortfolioLink && onOpenPortfolio ? (
            <div
              className="sticky bottom-0 p-1.5 mt-1"
              style={{
                borderTop: "1px solid var(--spark-border)",
                background:
                  "color-mix(in srgb, var(--spark-surface) 96%, transparent)",
              }}
            >
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenPortfolio();
                }}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-xs font-semibold cursor-pointer transition hover:opacity-90"
                style={{
                  background: "var(--spark-surface-2)",
                  border: "1px solid var(--spark-border)",
                  color: "var(--spark-text)",
                }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Layers size={13} strokeWidth={1.9} />
                  Portfolio Portal
                </span>
                <span
                  className="text-[11px] font-medium"
                  style={{ color: "var(--spark-text-meta)" }}
                >
                  Multi-brand
                </span>
              </button>
            </div>
          ) : null}
        </div>
      )}

      {showPortfolioLink && onOpenPortfolio && !open ? (
        <button
          type="button"
          onClick={onOpenPortfolio}
          className="spark-tenant-portfolio mt-1.5 w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition hover:opacity-90"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <Layers size={12.5} strokeWidth={1.9} />
            Portfolio Portal
          </span>
          <span
            className="text-[11px] font-medium"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Rollup
          </span>
        </button>
      ) : null}
    </div>
  );
};

export interface TenantPickerProps {
  compactRail?: boolean;
  onCompactHover?: (el: HTMLElement, label: string, meta?: string) => void;
  onCompactLeave?: () => void;
}

export const TenantPicker: React.FC<TenantPickerProps> = ({
  compactRail = false,
  onCompactHover,
  onCompactLeave,
}) => {
  const {
    isAuthenticated,
    user,
    tenantId,
    tenantUuid,
    tenantSlug,
    tenantMeta,
    membershipUuid,
  } = useAuthStore();
  const { isClient } = useSparkRole();
  const { setOpen: setMobileNavOpen } = useMobileNav();
  const location = useLocation();
  const navigate = useNavigate();

  const [contexts, setContexts] = useState<readonly WorkspaceContextItem[]>([]);
  const [tenants, setTenants] = useState<readonly SwitchableTenant[]>([]);
  const [switching, setSwitching] = useState(false);
  const [canCompare, setCanCompare] = useState(false);
  const inFlightRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    if (!isAuthenticated || !tenantId) {
      setCanCompare(false);
      return;
    }
    let cancelled = false;
    executeAuthenticatedGraphQL<{ canCompareBrands?: boolean }>(
      `query TenantPickerCompareGate($tenantId: ID!) { canCompareBrands(tenantId: $tenantId) }`,
      { tenantId },
      { operationKind: "query" },
    )
      .then((res) => {
        if (!cancelled) setCanCompare(Boolean(res.data?.canCompareBrands));
      })
      .catch(() => {
        if (!cancelled) setCanCompare(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, tenantId]);

  const handleOpenPortfolio = useCallback(() => {
    setMobileNavOpen(false);
    const target = portfolioPortalPath(isClient);
    navigate(target);
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }, 0);
    }
  }, [isClient, navigate, setMobileNavOpen]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshWorkspaceData = useCallback(
    (userUuid: string | null | undefined) => {
      fetchQuery<ContextsQueryType>(
        environment,
        PilotQueriesWorkspaceContextsQuery,
        {},
        { fetchPolicy: "network-only" },
      )
        .toPromise()
        .then((res) => {
          if (!mountedRef.current || !res?.myWorkspaceContexts) return;
          setContexts(res.myWorkspaceContexts);
        })
        .catch(() => {
          /* non-blocking: TenantQuery rows remain usable */
        });

      fetchSwitchableTenants(environment, userUuid)
        .then((rows) => {
          if (!mountedRef.current) return;
          setTenants(rows);
        })
        .catch(() => {
          /* external agency memberships intentionally have no TenantQuery rows */
        });
    },
    [],
  );

  useEffect(() => {
    if (!isAuthenticated) {
      setContexts([]);
      setTenants([]);
      return;
    }
    refreshWorkspaceData(user?.uuid);
  }, [isAuthenticated, user?.uuid, refreshWorkspaceData]);

  const visibleOptions = useMemo(
    () =>
      buildUnifiedWorkspaceOptions({
        contexts,
        tenants,
        active: { tenantUuid, membershipUuid },
      }),
    [contexts, tenants, tenantUuid, membershipUuid],
  );

  const activeKey = useMemo(
    () =>
      resolveActiveWorkspaceContextKey(visibleOptions, {
        tenantUuid,
        membershipUuid,
      }),
    [visibleOptions, tenantUuid, membershipUuid],
  );

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (nextOpen && isAuthenticated) {
        refreshWorkspaceData(user?.uuid);
      }
    },
    [isAuthenticated, user?.uuid, refreshWorkspaceData],
  );

  const handleSelectOption = (chosen: UnifiedWorkspaceOption) => {
    setMobileNavOpen(false);
    if (chosen.key === activeKey) return;

    const previousSnapshot = captureWorkspaceSnapshot(location);

    const switchedPath = switchWorkspace(
      {
        id: chosen.tenantId,
        uuid: chosen.tenantUuid,
        name: chosen.name,
        logo: chosen.logo,
        requestUrlName: chosen.requestUrlName,
        tenantSlug: chosen.tenantSlug,
        checkinCode: chosen.checkinCode,
      },
      {
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
        hasRouteState: Boolean(location.state),
        isClient,
        membershipUuid: chosen.membershipUuid,
        workspaceRole: chosen.workspaceRole,
        navigate,
      },
    );

    if (!chosen.tenantId) {
      void fetchSwitchableTenants(environment, user?.uuid)
        .then((rows) => {
          if (mountedRef.current) setTenants(rows);
          const hydrated = rows.find((r) => r.uuid === chosen.tenantUuid);
          if (
            hydrated &&
            useAuthStore.getState().tenantUuid === chosen.tenantUuid
          ) {
            useAuthStore
              .getState()
              .setTenant(
                hydrated.uuid,
                hydrated.id,
                hydrated.logo ?? null,
                hydrated.requestUrlName ?? null,
                hydrated.tenantSlug ?? chosen.tenantSlug ?? null,
                hydrated.checkinCode ?? null,
              );
          }
        })
        .catch(() => {
          /* external agency context has no TenantQuery row */
        });
    }

    if (!chosen.fromWorkspaceContext && chosen.membershipUuid === null) {
      return;
    }

    inFlightRef.current += 1;
    setSwitching(true);

    const finishSwitch = () => {
      inFlightRef.current = Math.max(0, inFlightRef.current - 1);
      if (mountedRef.current && inFlightRef.current === 0) {
        setSwitching(false);
      }
    };

    const rollbackIfStillOnTarget = () => {
      const current = useAuthStore.getState();
      if (
        current.tenantUuid === chosen.tenantUuid &&
        (current.membershipUuid ?? null) === (chosen.membershipUuid ?? null)
      ) {
        restoreWorkspaceSnapshot(previousSnapshot, {
          currentFullPath: switchedPath,
          navigate,
        });
      }
    };

    commitMutation<SwitchMutationType>(environment, {
      mutation: PilotMutationsSwitchContextMutation,
      variables: {
        membershipUuid: chosen.membershipUuid,
        tenantUuid: chosen.tenantUuid,
      },
      onCompleted: (resp) => {
        finishSwitch();
        if (!resp?.switchWorkspaceContext?.ok) {
          rollbackIfStillOnTarget();
        }
      },
      onError: () => {
        finishSwitch();
        rollbackIfStillOnTarget();
      },
    });
  };

  const fallbackName =
    tenantDisplayName(tenantMeta?.requestUrlName, tenantSlug) || null;

  return (
    <WorkspaceSwitcherView
      options={visibleOptions}
      tenantUuid={tenantUuid}
      membershipUuid={membershipUuid}
      switching={switching}
      fallbackName={fallbackName}
      fallbackLogo={tenantMeta?.logo ?? null}
      fallbackRequestUrlName={tenantMeta?.requestUrlName ?? null}
      fallbackTenantSlug={tenantSlug}
      showPortfolioLink={canCompare}
      compactRail={compactRail}
      onCompactHover={onCompactHover}
      onCompactLeave={onCompactLeave}
      onOpenPortfolio={handleOpenPortfolio}
      onSelectOption={handleSelectOption}
      onOpenChange={handleOpenChange}
    />
  );
};

export default TenantPicker;
