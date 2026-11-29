import React, { useEffect, useMemo, useState } from "react";
import { fetchQuery } from "react-relay";
import { Check, MapPin, Plus, SlidersHorizontal, X } from "lucide-react";
import environment from "@/api/relay/environment";
import { RetailersQuery } from "@/api/queries/RetailersQuery";
import type { RetailersQuery as RetailersQueryType } from "@api/queries/__generated__/RetailersQuery.graphql";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import SparkSheet from "@/shared/SparkSheet";
import { LAYER_PRIORITY, useEscapeClose } from "@/hooks/useEscapeClose";
import { useAuthStore } from "@/store/authStore";
import { useTerritory } from "@/store/territoryStore";
import {
  normalizeTerritoryChains,
  normalizeTerritoryStates,
  US_STATES,
} from "@/shared/usStates";

function extractSuggestedChain(rawName: string | null | undefined): string {
  const cleaned = (rawName ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const stripped = cleaned
    .replace(/\s+#\d+.*$/, "")
    .replace(/\s+[—–-]\s+[^—–-]+$/, "")
    .trim();
  return stripped.length >= 2 ? stripped : cleaned;
}

const TerritoryPickerBody: React.FC<{
  initialStates: readonly string[];
  initialChains: readonly string[];
  hasSaved: boolean;
  open: boolean;
  onSave: (states: string[], chains: string[]) => void;
  onClear: () => void;
  onCancel: () => void;
}> = ({
  initialStates,
  initialChains,
  hasSaved,
  open,
  onSave,
  onClear,
  onCancel,
}) => {
  const tenantId = useAuthStore((s) => s.tenantId);
  const [draftStates, setDraftStates] = useState<string[]>(() => [
    ...initialStates,
  ]);
  const [draftChains, setDraftChains] = useState<string[]>(() => [
    ...initialChains,
  ]);
  const [stateFilter, setStateFilter] = useState("");
  const [chainInput, setChainInput] = useState("");
  const [suggestedChains, setSuggestedChains] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setDraftStates([...initialStates]);
    setDraftChains([...initialChains]);
    setStateFilter("");
    setChainInput("");
  }, [open, initialStates, initialChains]);

  useEffect(() => {
    if (!open || !tenantId) return;
    let cancelled = false;
    fetchQuery<RetailersQueryType>(environment, RetailersQuery, {
      filters: { tenantId: String(tenantId) },
      first: 100,
    })
      .toPromise()
      .then((res) => {
        if (cancelled) return;
        const names = (res?.retailers?.edges ?? [])
          .map((e) => extractSuggestedChain(e?.node?.name))
          .filter(Boolean);
        setSuggestedChains(normalizeTerritoryChains(names).slice(0, 14));
      })
      .catch(() => {
        if (!cancelled) setSuggestedChains([]);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tenantId]);

  const filteredStates = useMemo(() => {
    const q = stateFilter.trim().toLowerCase();
    if (!q) return US_STATES;
    return US_STATES.filter(
      (s) =>
        s.code.toLowerCase().includes(q) || s.name.toLowerCase().includes(q),
    );
  }, [stateFilter]);

  const allChainOptions = useMemo(
    () => normalizeTerritoryChains([...draftChains, ...suggestedChains]),
    [draftChains, suggestedChains],
  );

  const toggleState = (code: string) => {
    setDraftStates((prev) =>
      prev.includes(code)
        ? prev.filter((c) => c !== code)
        : normalizeTerritoryStates([...prev, code]),
    );
  };

  const toggleChain = (chain: string) => {
    const key = chain.toLowerCase();
    setDraftChains((prev) =>
      prev.some((c) => c.toLowerCase() === key)
        ? prev.filter((c) => c.toLowerCase() !== key)
        : normalizeTerritoryChains([...prev, chain]),
    );
  };

  const addCustomChain = () => {
    const cleaned = chainInput.replace(/\s+/g, " ").trim();
    if (!cleaned) return;
    setDraftChains((prev) => normalizeTerritoryChains([...prev, cleaned]));
    setChainInput("");
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p
            className="text-sm font-semibold"
            style={{ color: "var(--spark-text)" }}
          >
            My Territory
          </p>
          <p className="text-xs mt-0.5" style={{ color: "var(--spark-text-secondary)" }}>
            Pin states or retail chains to scope approvals, schedule, photos, and reports.
          </p>
        </div>
      </div>

      {/* States */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="territory-state-search"
            className="text-xs font-semibold uppercase tracking-wide"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            States
          </label>
          <span
            className="text-xs tab-num"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {draftStates.length} selected
          </span>
        </div>
        <input
          id="territory-state-search"
          type="search"
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          placeholder="Filter states (e.g. FL, Texas)…"
          className="w-full rounded-lg px-2.5 py-1.5 text-xs"
          style={{
            background: "var(--spark-field-bg, var(--spark-surface-2))",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
          }}
        />
        <div
          className="grid grid-cols-6 gap-1.5 max-h-36 overflow-y-auto p-1 rounded-lg"
          style={{
            background: "var(--spark-surface-2)",
            border: "1px solid var(--spark-border)",
          }}
          role="group"
          aria-label="Select US states"
        >
          {filteredStates.map((st) => {
            const selected = draftStates.includes(st.code);
            return (
              <button
                key={st.code}
                type="button"
                aria-pressed={selected}
                title={st.name}
                onClick={() => toggleState(st.code)}
                className="px-1.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer"
                style={
                  selected
                    ? {
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                      }
                    : {
                        background: "var(--spark-surface)",
                        color: "var(--spark-text-secondary)",
                        border: "1px solid var(--spark-border)",
                      }
                }
              >
                {st.code}
              </button>
            );
          })}
        </div>
      </div>

      {/* Retail chains */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="territory-chain-input"
            className="text-xs font-semibold uppercase tracking-wide"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            Retail chains
          </label>
          <span
            className="text-xs tab-num"
            style={{ color: "var(--spark-text-secondary)" }}
          >
            {draftChains.length} selected
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            id="territory-chain-input"
            type="text"
            value={chainInput}
            onChange={(e) => setChainInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustomChain();
              }
            }}
            placeholder="Add chain (e.g. Whole Foods, H-E-B)…"
            className="flex-1 min-w-0 rounded-lg px-2.5 py-1.5 text-xs"
            style={{
              background: "var(--spark-field-bg, var(--spark-surface-2))",
              border: "1px solid var(--spark-border)",
              color: "var(--spark-text)",
            }}
          />
          <button
            type="button"
            onClick={addCustomChain}
            disabled={!chainInput.trim()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-45 cursor-pointer"
            style={{
              background: "var(--spark-surface-2)",
              color: "var(--spark-text)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <Plus size={12} strokeWidth={2} />
            Add
          </button>
        </div>

        {allChainOptions.length > 0 ? (
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-0.5">
            {allChainOptions.map((chain) => {
              const selected = draftChains.some(
                (c) => c.toLowerCase() === chain.toLowerCase(),
              );
              return (
                <button
                  key={chain}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleChain(chain)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-medium transition cursor-pointer"
                  style={
                    selected
                      ? {
                          background: "var(--spark-lime)",
                          color: "var(--spark-on-accent)",
                        }
                      : {
                          background: "var(--spark-surface-2)",
                          color: "var(--spark-text-secondary)",
                          border: "1px solid var(--spark-border)",
                        }
                  }
                >
                  {selected ? (
                    <Check size={11} strokeWidth={2.4} />
                  ) : null}
                  <span>{chain}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Footer */}
      <div
        className="flex items-center justify-between gap-2 pt-3"
        style={{ borderTop: "1px solid var(--spark-border)" }}
      >
        <div>
          {hasSaved ? (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
              style={{
                color: "var(--spark-text-secondary)",
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
              }}
            >
              <X size={12} strokeWidth={2} />
              Clear
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
            style={{
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-border)",
              background: "var(--spark-surface)",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(draftStates, draftChains)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition hover:opacity-90"
            style={{
              background: "var(--spark-lime)",
              color: "var(--spark-on-accent)",
            }}
          >
            Save territory
          </button>
        </div>
      </div>
    </div>
  );
};

export const TerritoryControl: React.FC = () => {
  const {
    territory,
    hasSaved,
    summaryLabel,
    setTerritory,
    setMode,
    clearTerritory,
  } = useTerritory();
  const [open, setOpen] = useState(false);
  useEscapeClose(open, () => setOpen(false), { priority: LAYER_PRIORITY.MENU });

  const handleSave = (states: string[], chains: string[]) => {
    const hasAny = states.length > 0 || chains.length > 0;
    setTerritory({
      states,
      chains,
      mode: hasAny ? "territory" : "national",
    });
    setOpen(false);
  };

  const handleClear = () => {
    clearTerritory();
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <div className="hidden sm:inline-flex items-center gap-1.5 shrink-0">
        {!hasSaved ? (
          <PopoverTrigger asChild>
            <button
              type="button"
              data-testid="territory-pin-trigger"
              className="spark-focus-ring inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] text-xs font-medium transition hover:opacity-95 cursor-pointer"
              style={{
                border: "1px solid var(--spark-border)",
                background: "var(--spark-surface)",
                color: "var(--spark-text-secondary)",
              }}
            >
              <MapPin size={13} strokeWidth={1.85} />
              <span>Pin territory</span>
            </button>
          </PopoverTrigger>
        ) : (
          <div className="inline-flex items-center gap-1">
            <div
              role="group"
              aria-label="Territory view scope"
              className="inline-flex items-center rounded-[9px] p-0.5"
              style={{
                background: "var(--spark-surface)",
                border: "1px solid var(--spark-border)",
              }}
            >
              <button
                type="button"
                data-testid="territory-mode-territory"
                aria-pressed={territory.mode === "territory"}
                onClick={() => setMode("territory")}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] text-xs font-semibold transition cursor-pointer whitespace-nowrap max-w-[190px]"
                style={
                  territory.mode === "territory"
                    ? {
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                      }
                    : {
                        background: "transparent",
                        color: "var(--spark-text-secondary)",
                      }
                }
                title={`My Territory · ${summaryLabel}`}
              >
                <MapPin size={12} strokeWidth={2} className="shrink-0" />
                <span className="truncate">
                  My Territory{summaryLabel ? ` · ${summaryLabel}` : ""}
                </span>
              </button>
              <button
                type="button"
                data-testid="territory-mode-national"
                aria-pressed={territory.mode === "national"}
                onClick={() => setMode("national")}
                className="px-2.5 py-1 rounded-[7px] text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                style={
                  territory.mode === "national"
                    ? {
                        background: "var(--spark-lime)",
                        color: "var(--spark-on-accent)",
                      }
                    : {
                        background: "transparent",
                        color: "var(--spark-text-secondary)",
                      }
                }
              >
                All National
              </button>
            </div>
            <PopoverTrigger asChild>
              <button
                type="button"
                data-testid="territory-edit-trigger"
                aria-label="Edit territory"
                title="Edit pinned territory"
                className="spark-focus-ring inline-flex items-center justify-center w-7 h-7 rounded-[8px] transition cursor-pointer"
                style={{
                  border: "1px solid var(--spark-border)",
                  background: "var(--spark-surface)",
                  color: "var(--spark-text-secondary)",
                }}
              >
                <SlidersHorizontal size={13} strokeWidth={1.85} />
              </button>
            </PopoverTrigger>
          </div>
        )}
      </div>

      <PopoverContent
        align="start"
        sideOffset={8}
        className="w-[340px] sm:w-[380px] p-4 rounded-2xl shadow-xl"
        style={{
          background: "var(--spark-surface)",
          border: "1px solid var(--spark-border)",
          color: "var(--spark-text)",
        }}
      >
        <TerritoryPickerBody
          initialStates={territory.states}
          initialChains={territory.chains}
          hasSaved={hasSaved}
          open={open}
          onSave={handleSave}
          onClear={handleClear}
          onCancel={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
};

export const TerritoryMobileMenuSection: React.FC<{
  onEdit: () => void;
  onToggleDone: () => void;
}> = ({ onEdit, onToggleDone }) => {
  const { territory, hasSaved, summaryLabel, setMode } = useTerritory();
  return (
    <div
      className="mt-2 sm:hidden rounded-xl p-2.5 space-y-2"
      style={{
        border: "1px solid var(--spark-border)",
        background: "var(--spark-surface-2)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1.5 text-xs font-semibold"
          style={{ color: "var(--spark-text)" }}
        >
          <MapPin size={13} strokeWidth={1.85} />
          Territory
        </span>
        <button
          type="button"
          onClick={onEdit}
          className="text-xs font-semibold underline cursor-pointer"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          {hasSaved ? "Edit" : "Pin territory"}
        </button>
      </div>
      {hasSaved ? (
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMode("territory");
              onToggleDone();
            }}
            className="px-2 py-1.5 rounded-lg text-xs font-semibold truncate cursor-pointer"
            style={
              territory.mode === "territory"
                ? {
                    background: "var(--spark-lime)",
                    color: "var(--spark-on-accent)",
                  }
                : {
                    background: "var(--spark-surface)",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }
            }
          >
            {summaryLabel || "My Territory"}
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("national");
              onToggleDone();
            }}
            className="px-2 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={
              territory.mode === "national"
                ? {
                    background: "var(--spark-lime)",
                    color: "var(--spark-on-accent)",
                  }
                : {
                    background: "var(--spark-surface)",
                    color: "var(--spark-text-secondary)",
                    border: "1px solid var(--spark-border)",
                  }
            }
          >
            All National
          </button>
        </div>
      ) : null}
    </div>
  );
};

export const TerritoryMobileSheet: React.FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
}> = ({ open, onOpenChange }) => {
  const { territory, hasSaved, setTerritory, clearTerritory } = useTerritory();
  return (
    <SparkSheet
      open={open}
      onOpenChange={onOpenChange}
      title="My Territory"
      eyebrow="Client view scope"
    >
      <TerritoryPickerBody
        initialStates={territory.states}
        initialChains={territory.chains}
        hasSaved={hasSaved}
        open={open}
        onSave={(states, chains) => {
          const hasAny = states.length > 0 || chains.length > 0;
          setTerritory({
            states,
            chains,
            mode: hasAny ? "territory" : "national",
          });
          onOpenChange(false);
        }}
        onClear={() => {
          clearTerritory();
          onOpenChange(false);
        }}
        onCancel={() => onOpenChange(false)}
      />
    </SparkSheet>
  );
};

export default TerritoryControl;
