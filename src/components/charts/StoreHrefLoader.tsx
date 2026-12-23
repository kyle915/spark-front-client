import { useEffect } from "react";
import { useLazyLoadQuery } from "react-relay/hooks";
import { StoreLinksQuery } from "@/api/queries/StoreLinksQuery";
import type { StoreLinksQuery as StoreLinksQueryType } from "@api/queries/__generated__/StoreLinksQuery.graphql";
import { linksForLabels } from "@/lib/storeProfile";

/** Finds the store page for each name, for rows that carry no store key. */
export const StoreHrefLoader: React.FC<{
  tenantId: string;
  labels: ReadonlyArray<string>;
  onResolved: (map: Record<string, string>) => void;
}> = ({ tenantId, labels, onResolved }) => {
  const data = useLazyLoadQuery<StoreLinksQueryType>(
    StoreLinksQuery,
    { tenantId },
    { fetchPolicy: "store-or-network" },
  );
  useEffect(() => {
    onResolved(
      Object.fromEntries(
        linksForLabels(labels, data.tenantStoreLinks ?? []).map((l) => [l.name, l.href]),
      ),
    );
  }, [labels, data.tenantStoreLinks, onResolved]);
  return null;
};
