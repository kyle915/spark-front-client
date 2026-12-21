import {
  downloadCsvFile,
  sanitizeCsvFilename,
  toCsvLines,
} from "@/utils/csvDownload";
import { parseMarkdownWithTables } from "./aiMarkdownTableParser";
import type { AiChart, AiChartSeries } from "./AiChartView";

/**
 * Pure helpers for exporting Ask Spark markdown answers into:
 * - parsed GFM pipe tables
 * - formula-safe RFC-4180 CSV downloads (via `@/utils/csvDownload`)
 * - clean plain-text executive slide bullets
 * - compact grounded chart specs for inline BrandChatPanel visualization
 */

export interface ParsedMarkdownTable {
  headers: string[];
  rows: string[][];
  alignments: Array<"left" | "center" | "right">;
}

export interface ExportAnswerTablesResult {
  ok: boolean;
  tableCount: number;
  rowCount: number;
  filename: string;
}

const CHANNEL_PREFIX_RE = /^\[channel:\s*[^\]]+\]\s*/i;
const TREND_LABEL_RE =
  /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|q[1-4]|wk\s*\d+|week\s*\d+|fy\s*\d{2,4}|\d{4}-\d{2}(?:-\d{2})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/i;
const RANK_HEADER_RE = /^(?:#|rank|no\.?|index|idx)$/i;

/**
 * Strip inline markdown syntax while preserving readable text and all numbers.
 */
function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, "$1$2")
    .replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,;:!?]|$)/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extract all GFM pipe tables from a markdown answer string.
 * Fenced code blocks are ignored and inline markdown formatting is stripped
 * from headers and cells so downstream CSV export and bullets stay clean.
 */
export function extractMarkdownTables(text: string): ParsedMarkdownTable[] {
  if (!text) return [];
  const segments = parseMarkdownWithTables(text);
  const tables: ParsedMarkdownTable[] = [];
  for (const seg of segments) {
    if (seg.kind !== "table") continue;
    tables.push({
      headers: seg.headers.map(stripInlineMarkdown),
      alignments: [...seg.alignments],
      rows: seg.rows.map((row) => row.map(stripInlineMarkdown)),
    });
  }
  return tables;
}

/**
 * Fast predicate indicating whether an answer contains at least one markdown table.
 */
export function hasMarkdownTable(text: string): boolean {
  if (!text || !text.includes("|")) return false;
  return extractMarkdownTables(text).length > 0;
}

/**
 * Build formula-safe RFC-4180 CSV content for all tables inside an answer.
 * Returns `null` when the answer contains no markdown pipe tables.
 */
export function buildAnswerTablesCsv(
  text: string,
): { csv: string; tableCount: number; rowCount: number } | null {
  const tables = extractMarkdownTables(text);
  if (tables.length === 0) return null;

  const csvRows: string[][] = [];
  let rowCount = 0;
  tables.forEach((table, idx) => {
    if (tables.length > 1) {
      if (idx > 0) csvRows.push([]);
      csvRows.push([`Table ${idx + 1}`]);
    }
    csvRows.push(table.headers);
    for (const row of table.rows) {
      csvRows.push(row);
      rowCount += 1;
    }
  });

  return {
    csv: toCsvLines(csvRows),
    tableCount: tables.length,
    rowCount,
  };
}

/**
 * Export all markdown tables in an Ask Spark answer as a single formula-safe
 * RFC-4180 CSV file via Wave 47's `@/utils/csvDownload`.
 */
export function exportAnswerTablesToCsv(
  text: string,
  filenameBase?: string,
): ExportAnswerTablesResult {
  const built = buildAnswerTablesCsv(text);
  if (!built) {
    return { ok: false, tableCount: 0, rowCount: 0, filename: "" };
  }
  const cleanTitle = (filenameBase ?? "").replace(CHANNEL_PREFIX_RE, "").trim();
  const filename = sanitizeCsvFilename(cleanTitle || "spark-answer", "ask-spark");
  downloadCsvFile(filename, built.csv);
  return {
    ok: true,
    tableCount: built.tableCount,
    rowCount: built.rowCount,
    filename,
  };
}

/**
 * Format an Ask Spark answer (plus optional question title) into clean,
 * plain-text executive slide bullets with raw markdown noise removed and all
 * concrete numbers/metrics preserved.
 */
export function formatAnswerAsExecBullets(
  text: string,
  question?: string,
): string {
  const cleanQuestion = question
    ? stripInlineMarkdown(question.replace(CHANNEL_PREFIX_RE, ""))
    : "";

  const segments = parseMarkdownWithTables(text || "");
  const lines: string[] = [];

  if (cleanQuestion) {
    lines.push(cleanQuestion);
  }

  for (const seg of segments) {
    if (seg.kind === "table") {
      const headers = seg.headers.map(stripInlineMarkdown);
      for (const rawRow of seg.rows) {
        const row = rawRow.map(stripInlineMarkdown);
        if (row.every((cell) => !cell)) continue;
        if (headers.length === 2) {
          lines.push(`• ${row[0] || headers[0]}: ${row[1] ?? "—"}`);
        } else {
          const primary = row[0] || "Row";
          const details = headers
            .slice(1)
            .map((h, i) => {
              const val = row[i + 1] ?? "";
              if (!val) return "";
              return h ? `${h}: ${val}` : val;
            })
            .filter(Boolean);
          lines.push(
            details.length > 0
              ? `• ${primary} — ${details.join(" · ")}`
              : `• ${primary}`,
          );
        }
      }
      continue;
    }

    const blockLines = seg.content.replace(/\r\n/g, "\n").split("\n");
    let inFence = false;
    for (const rawLine of blockLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      if (/^(?:```|~~~)/.test(trimmed)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) {
        lines.push(`• ${trimmed}`);
        continue;
      }
      if (/^(?:[-*_]\s*){3,}$/.test(trimmed)) continue;

      const headingMatch = /^#{1,6}\s+(.+)$/.exec(trimmed);
      if (headingMatch) {
        const heading = stripInlineMarkdown(headingMatch[1]);
        if (heading) lines.push(heading);
        continue;
      }

      const quoteStripped = trimmed.replace(/^>\s*/, "");
      const bulletStripped = quoteStripped
        .replace(/^(?:[-*+•]|\d+[.)])\s+/, "")
        .trim();
      const plain = stripInlineMarkdown(bulletStripped);
      if (!plain) continue;
      if (plain.endsWith(":") && plain.length <= 64 && !/^\d/.test(plain)) {
        lines.push(plain);
      } else {
        lines.push(`• ${plain}`);
      }
    }
  }

  return lines.join("\n").trim();
}

type CellUnitKind = "percent" | "currency" | "number";

function parseChartNumber(raw: string): { value: number; unit: CellUnitKind } | null {
  const cleaned = raw.trim();
  if (!cleaned || cleaned === "—" || cleaned === "-" || /^n\/a$/i.test(cleaned)) {
    return null;
  }
  const hasPercent = cleaned.endsWith("%");
  const hasCurrency = cleaned.startsWith("$") || cleaned.startsWith("-$") || cleaned.startsWith("+$");
  if (hasPercent && hasCurrency) return null;
  const normalized = cleaned
    .replace(/−/g, "-")
    .replace(/\$/g, "")
    .replace(/%/g, "")
    .replace(/,/g, "")
    .trim();
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  const unit: CellUnitKind = hasPercent
    ? "percent"
    : hasCurrency
      ? "currency"
      : "number";
  return { value: num, unit };
}

/**
 * Runtime guard validating an optional chart object attached to an Ask Spark turn.
 */
export function isValidAiChart(raw: unknown): raw is AiChart {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.type !== "string" ||
    !Array.isArray(obj.labels) ||
    !Array.isArray(obj.series)
  ) {
    return false;
  }
  if (obj.labels.length === 0 || obj.series.length === 0) return false;
  return obj.series.every((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const s = entry as Record<string, unknown>;
    return (
      typeof s.label === "string" &&
      Array.isArray(s.data) &&
      s.data.length > 0 &&
      s.data.every((n) => typeof n === "number" && Number.isFinite(n))
    );
  });
}

/**
 * Derive a compact grounded bar or line `AiChart` from the first chartable
 * markdown table in an Ask Spark answer. Never mixes incompatible units
 * (percent vs currency vs raw counts) on the same y-axis.
 */
export function deriveChartFromMarkdownTable(
  text: string,
  question?: string,
): AiChart | null {
  const tables = extractMarkdownTables(text);
  for (const table of tables) {
    if (table.headers.length < 2 || table.rows.length < 2 || table.rows.length > 12) {
      continue;
    }
    const labelColIdx = RANK_HEADER_RE.test(table.headers[0]) && table.headers.length >= 3 ? 1 : 0;
    const labels = table.rows.map((r) => (r[labelColIdx] ?? "").trim());
    if (labels.some((l) => !l)) continue;
    // Skip tables whose label column is itself purely numeric (not categories/dates).
    if (labels.every((l) => parseChartNumber(l) !== null)) continue;

    type CandidateSeries = {
      header: string;
      unit: CellUnitKind;
      data: number[];
    };
    const candidates: CandidateSeries[] = [];

    for (let col = labelColIdx + 1; col < table.headers.length; col += 1) {
      const header = table.headers[col]?.trim();
      if (!header || RANK_HEADER_RE.test(header)) continue;
      const values: Array<number | null> = [];
      const unitCounts: Record<CellUnitKind, number> = {
        percent: 0,
        currency: 0,
        number: 0,
      };
      let validCount = 0;
      for (const row of table.rows) {
        const parsed = parseChartNumber(row[col] ?? "");
        if (parsed) {
          values.push(parsed.value);
          unitCounts[parsed.unit] += 1;
          validCount += 1;
        } else {
          values.push(null);
        }
      }
      if (validCount < Math.ceil(table.rows.length * 0.8)) continue;
      const data = values.map((v) => v ?? 0);
      if (data.every((v) => v === 0)) continue;

      const dominantUnit: CellUnitKind =
        unitCounts.percent >= unitCounts.currency && unitCounts.percent >= unitCounts.number
          ? "percent"
          : unitCounts.currency >= unitCounts.number
            ? "currency"
            : "number";

      candidates.push({ header, unit: dominantUnit, data });
    }

    if (candidates.length === 0) continue;

    // Group series by compatible unit so percentages, dollars, and counts never share one axis.
    const primaryUnit = candidates[0].unit;
    const series: AiChartSeries[] = candidates
      .filter((c) => c.unit === primaryUnit)
      .slice(0, 4)
      .map((c) => ({ label: c.header, data: c.data }));

    const trendCount = labels.filter((l) => TREND_LABEL_RE.test(l)).length;
    const chartType = trendCount >= Math.ceil(labels.length * 0.75) ? "line" : "bar";
    const cleanTitle = question
      ? stripInlineMarkdown(question.replace(CHANNEL_PREFIX_RE, "")).slice(0, 72)
      : series.length === 1
        ? series[0].label
        : null;

    return {
      type: chartType,
      title: cleanTitle || (series.length === 1 ? series[0].label : null),
      labels,
      series,
    };
  }
  return null;
}
