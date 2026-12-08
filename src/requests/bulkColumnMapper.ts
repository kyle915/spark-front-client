/**
 * Client-side column auto-matching & normalization for custom broker /
 * distributor CSV & Excel uploads on `/requests/bulk`.
 *
 * Kept pure and Relay/XLSX-free so unit tests run directly in Node and
 * `vendor-parsers` (`xlsx`) remains strictly lazy-loaded on file drop.
 */

export interface BulkColumnSpec {
  readonly key: string;
  readonly label: string;
  readonly required: boolean;
  readonly aliases: readonly string[];
}

export const CANONICAL_BULK_COLUMNS: readonly BulkColumnSpec[] = [
  {
    key: "date",
    label: "Activation date",
    required: true,
    aliases: ["date", "event_date", "demo_date", "activation_date", "shift_date", "scheduled_date"],
  },
  {
    key: "start_time",
    label: "Start time",
    required: true,
    aliases: ["start_time", "start", "begin_time", "time_start", "demo_start", "shift_start"],
  },
  {
    key: "end_time",
    label: "End time",
    required: true,
    aliases: ["end_time", "end", "finish_time", "time_end", "demo_end", "shift_end"],
  },
  {
    key: "address",
    label: "Street address",
    required: true,
    aliases: ["address", "street_address", "street", "store_address", "venue_address", "location_address"],
  },
  {
    key: "store_number",
    label: "Store # / ID",
    required: true,
    aliases: ["store_number", "store_no", "store_num", "store_id", "store#", "location_number", "unit_number", "door_number"],
  },
  {
    key: "scheduling_status",
    label: "Scheduling status",
    required: false,
    aliases: ["scheduling_status", "schedule_status", "booking_status", "already_scheduled", "scheduled"],
  },
  {
    key: "name",
    label: "Store / Account name",
    required: false,
    aliases: ["name", "store_name", "account_name", "account", "venue_name", "store", "location_name", "event_name"],
  },
  {
    key: "retailer_name",
    label: "Retailer / Chain",
    required: false,
    aliases: ["retailer_name", "retailer", "chain", "banner", "retailer_banner", "grocery_chain"],
  },
  {
    key: "city",
    label: "City",
    required: false,
    aliases: ["city", "store_city", "town", "market"],
  },
  {
    key: "state",
    label: "State (2-letter)",
    required: false,
    aliases: ["state", "st", "state_code", "store_state", "province"],
  },
  {
    key: "distributor_name",
    label: "Distributor",
    required: false,
    aliases: ["distributor_name", "distributor", "broker", "wholesaler", "dc"],
  },
  {
    key: "store_manager_name",
    label: "Store manager",
    required: false,
    aliases: ["store_manager_name", "store_manager", "manager_name", "manager", "store_contact", "contact_name"],
  },
  {
    key: "store_manager_phone",
    label: "Store phone",
    required: false,
    aliases: ["store_manager_phone", "store_phone", "manager_phone", "phone", "contact_phone"],
  },
  {
    key: "notes",
    label: "Notes / Instructions",
    required: false,
    aliases: ["notes", "note", "instructions", "comments", "demo_notes", "special_instructions"],
  },
  {
    key: "requestor_email",
    label: "Requestor email",
    required: false,
    aliases: ["requestor_email", "requester_email", "submitted_by", "email", "rep_email"],
  },
  {
    key: "timezone_code",
    label: "Timezone code",
    required: false,
    aliases: ["timezone_code", "timezone", "tz", "time_zone"],
  },
  {
    key: "table_size",
    label: "BA count",
    required: false,
    aliases: ["table_size", "ba_count", "staff_count", "reps", "ambassadors"],
  },
  {
    key: "product_ids",
    label: "Product IDs / SKUs",
    required: false,
    aliases: ["product_ids", "products", "skus", "sku_ids", "flavors"],
  },
] as const;

export const REQUIRED_MAPPER_KEYS = [
  "date",
  "start_time",
  "end_time",
  "address",
  "store_number",
] as const;

function normHeader(raw: string): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/#/g, "_num")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/**
 * Returns true when the uploaded sheet already uses Spark's canonical template
 * column names for all required fields (so native templates bypass mapping).
 */
export function headersMatchCanonicalTemplate(headers: readonly string[]): boolean {
  const lowered = new Set(
    headers.map((h) => String(h ?? "").trim().toLowerCase()),
  );
  return REQUIRED_MAPPER_KEYS.every((k) => lowered.has(k));
}

/**
 * Auto-map arbitrary broker/distributor spreadsheet headers to Spark canonical
 * request columns. Returns a map of `{ canonicalKey -> sourceHeaderName }`.
 */
export function autoMapBulkHeaders(
  headers: readonly string[],
): Record<string, string> {
  const cleanedHeaders = headers
    .map((h) => String(h ?? "").trim())
    .filter(Boolean);
  const normalizedPairs = cleanedHeaders.map((raw) => ({
    raw,
    norm: normHeader(raw),
    rawLower: raw.toLowerCase(),
  }));

  const mapping: Record<string, string> = {};
  const usedSource = new Set<string>();

  // Pass 1: exact canonical key or exact alias match.
  for (const spec of CANONICAL_BULK_COLUMNS) {
    const aliasNorms = new Set(spec.aliases.map(normHeader));
    aliasNorms.add(spec.key);
    const hit = normalizedPairs.find(
      (h) =>
        !usedSource.has(h.raw) &&
        (h.rawLower === spec.key ||
          h.norm === spec.key ||
          aliasNorms.has(h.norm)),
    );
    if (hit) {
      mapping[spec.key] = hit.raw;
      usedSource.add(hit.raw);
    }
  }

  // Pass 2: substring token match for remaining unmapped columns.
  for (const spec of CANONICAL_BULK_COLUMNS) {
    if (mapping[spec.key]) continue;
    const hit = normalizedPairs.find((h) => {
      if (usedSource.has(h.raw)) return false;
      return spec.aliases.some((alias) => {
        const aNorm = normHeader(alias);
        return (
          aNorm.length >= 4 &&
          (h.norm.includes(aNorm) || aNorm.includes(h.norm))
        );
      });
    });
    if (hit) {
      mapping[spec.key] = hit.raw;
      usedSource.add(hit.raw);
    }
  }

  return mapping;
}

/**
 * Compile normalized rows ready for `XLSX.utils.json_to_sheet`, preserving any
 * additional canonical columns and filling a default `scheduling_status` when
 * the source sheet omitted one.
 */
export function buildNormalizedBulkRows(
  rawRows: readonly Record<string, unknown>[],
  mapping: Record<string, string>,
  defaultSchedulingStatus: "needs_scheduling" | "already_scheduled" = "needs_scheduling",
): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const row of rawRows) {
    const normalized: Record<string, unknown> = {};
    let hasAnyValue = false;
    for (const spec of CANONICAL_BULK_COLUMNS) {
      const sourceCol = mapping[spec.key];
      const val = sourceCol ? row[sourceCol] : "";
      const cleanVal = val == null ? "" : val;
      if (String(cleanVal).trim() !== "") hasAnyValue = true;
      normalized[spec.key] = cleanVal;
    }
    if (!hasAnyValue) continue;
    if (!String(normalized.scheduling_status ?? "").trim()) {
      normalized.scheduling_status = defaultSchedulingStatus;
    }
    out.push(normalized);
  }
  return out;
}
