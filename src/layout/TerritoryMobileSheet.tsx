import React from "react";
import SparkSheet from "@/shared/SparkSheet";
import { useTerritory } from "@/store/territoryStore";
import { TerritoryPickerBody } from "./TerritoryPickerBody";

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

export default TerritoryMobileSheet;
