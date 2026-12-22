import { Suspense, type CSSProperties } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { useNavigate } from "react-router";
import { RmmClientsQuery } from "@/api/queries/RmmClientsQuery";
import type { RmmClientsQuery as RmmClientsQueryType } from "@api/queries/__generated__/RmmClientsQuery.graphql";
import { dispatchOpenJump } from "@/motion/opsMotion";
import { BaNameFilter } from "./BaNameFilter";
import { useViewOnly } from "@/hooks/useViewOnly";

const ghostBtn: CSSProperties = {
  background: "transparent",
  color: "var(--spark-text)",
  border: "1px solid var(--spark-border)",
};
const limeBtn: CSSProperties = {
  background: "var(--spark-lime)",
  color: "var(--spark-on-accent)",
};

const RmmFilterDropdown: React.FC<{
  tenantId: string;
  value: string;
  onChange: (v: string) => void;
}> = ({ tenantId, value, onChange }) => {
  const data = useLazyLoadQuery<RmmClientsQueryType>(
    RmmClientsQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  const rmms = (data?.rmmClients ?? []).filter(Boolean);
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-xl text-sm"
      style={{
        padding: "0.45rem 0.75rem",
        background: "var(--spark-bg)",
        border: "1px solid var(--spark-border)",
        color: "var(--spark-text)",
        maxWidth: 190,
        outline: "none",
      }}
    >
      <option value="all">All RMMs</option>
      {rmms.map((r) =>
        r ? (
          <option key={r.id} value={String(r.id)}>
            {[r.firstName, r.lastName].filter(Boolean).join(" ") ||
              r.username}
          </option>
        ) : null,
      )}
    </select>
  );
};

export default function RecapsMoreFiltersPopover({
  tenantId,
  isClient,
  activeFilterCount,
  retailerFilter,
  setRetailerFilter,
  stateFilter,
  setStateFilter,
  rmmFilter,
  setRmmFilter,
  baName,
  setBaName,
  retailers,
  states,
  baNames,
  needsStoreMap,
  setNeedsStoreMap,
  missingRecapsOn,
  onReset,
  onClose,
  onShowAllPublished,
  onPinCurrentView,
  onOpenOps,
  onWarmOps,
}: {
  tenantId: string | null | undefined;
  isClient: boolean;
  activeFilterCount: number;
  retailerFilter: string;
  setRetailerFilter: (v: string) => void;
  stateFilter: string;
  setStateFilter: (v: string) => void;
  rmmFilter: string;
  setRmmFilter: (v: string) => void;
  baName: string;
  setBaName: (v: string) => void;
  retailers: string[];
  states: string[];
  baNames: string[];
  needsStoreMap: boolean;
  setNeedsStoreMap: React.Dispatch<React.SetStateAction<boolean>>;
  missingRecapsOn: boolean;
  onReset: () => void;
  onClose: () => void;
  onShowAllPublished: () => void;
  onPinCurrentView: () => void;
  onOpenOps: () => void;
  onWarmOps?: () => void;
}) {
  const navigate = useNavigate();
  const viewOnly = useViewOnly();

  return (
    <div
      className="absolute left-0 top-full mt-2 z-40 w-[min(calc(100vw-2rem),560px)] rounded-2xl p-3.5 flex flex-col gap-3"
      style={{
        background: "var(--spark-surface, var(--spark-bg))",
        border: "1px solid var(--spark-border)",
        boxShadow: "var(--spark-elev-2, 0 16px 40px rgba(0,0,0,0.25))",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="mono text-xs uppercase"
          style={{
            letterSpacing: "0.14em",
            color: "var(--spark-text-meta)",
          }}
        >
          More filters &amp; tools
        </span>
        <div className="flex items-center gap-2">
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              className="text-xs px-2 py-1 rounded-lg font-medium cursor-pointer"
              style={{ color: "var(--spark-text-secondary)" }}
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="text-xs px-2.5 py-1 rounded-lg font-semibold cursor-pointer"
            style={limeBtn}
          >
            Done
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <select
          value={retailerFilter}
          onChange={(e) => setRetailerFilter(e.target.value)}
          className="rounded-xl text-sm"
          style={{
            padding: "0.45rem 0.75rem",
            background: "var(--spark-bg)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
            maxWidth: 195,
            outline: "none",
          }}
        >
          <option value="all">All retailers</option>
          {retailers.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          className="rounded-xl text-sm"
          style={{
            padding: "0.45rem 0.75rem",
            background: "var(--spark-bg)",
            border: "1px solid var(--spark-border)",
            color: "var(--spark-text)",
            maxWidth: 165,
            outline: "none",
          }}
        >
          <option value="all">All states</option>
          {states.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        {tenantId && !isClient && (
          <Suspense
            fallback={
              <div
                aria-hidden="true"
                className="rounded-xl skeleton-block shrink-0"
                style={{ width: 108, height: 35 }}
              />
            }
          >
            <RmmFilterDropdown
              tenantId={tenantId}
              value={rmmFilter}
              onChange={setRmmFilter}
            />
          </Suspense>
        )}
        {tenantId && !isClient && (
          <BaNameFilter
            tenantId={tenantId}
            value={baName}
            knownNames={baNames}
            onChange={setBaName}
          />
        )}
      </div>

      <div
        className="pt-2.5 flex flex-wrap gap-1.5 items-center"
        style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
      >
        <button
          type="button"
          onClick={(e) => {
            dispatchOpenJump(e.currentTarget);
            onClose();
          }}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          style={ghostBtn}
        >
          Jump to a recap
        </button>
        {!isClient && (
          <button
            type="button"
            onClick={() => setNeedsStoreMap((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={needsStoreMap ? limeBtn : ghostBtn}
          >
            Map store
          </button>
        )}
        {!isClient && missingRecapsOn && (
          <button
            type="button"
            onClick={() => {
              navigate("/recaps/missing");
              onClose();
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={ghostBtn}
          >
            Missing
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onShowAllPublished();
            onClose();
          }}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          style={ghostBtn}
        >
          All published
        </button>
        {!isClient && (
          <button
            type="button"
            onClick={() => {
              onPinCurrentView();
              onClose();
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={ghostBtn}
          >
            + Save view
          </button>
        )}
        <button
          type="button"
          onPointerEnter={onWarmOps}
          onFocus={onWarmOps}
          onClick={() => {
            onClose();
            onOpenOps();
          }}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
          style={ghostBtn}
        >
          {viewOnly ? "Export…" : "Export / Import…"}
        </button>
      </div>
    </div>
  );
}
