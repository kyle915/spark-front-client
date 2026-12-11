/**
 * Lightweight, zero-dependency GFM pipe-table segmenter + export helpers for
 * Ask Spark answers (`AiMarkdown`). Keeps fenced code blocks intact and turns
 * Markdown pipe tables into structured data for hairline `.spark-card` tables
 * with right-aligned numeric columns and 1-click Copy TSV / CSV download.
 */

export type MarkdownSegment =
  | { kind: "markdown"; content: string }
  | {
      kind: "table";
      headers: string[];
      alignments: Array<"left" | "center" | "right">;
      rows: string[][];
    };

const SEPARATOR_CELL_RE = /^:?-{3,}:?$/;
const NUMERIC_CELL_RE =
  /^[+\-−]?\s*\$?\s*\d[\d,]*(?:\.\d+)?\s*(?:%|x|×|pts?|u\/wk|u\/visit|\/hr|k|m)?(?:\s*\([^)]*\))?$/i;

function splitPipeRow(line: string): string[] {
  const trimmed = line.trim();
  const stripped = trimmed.replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < stripped.length; i += 1) {
    const ch = stripped[i];
    if (ch === "\\" && stripped[i + 1] === "|") {
      cur += "|";
      i += 1;
    } else if (ch === "|") {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function parseSeparatorRow(line: string): Array<"left" | "center" | "right"> | null {
  if (!line.includes("|")) return null;
  const cells = splitPipeRow(line);
  if (cells.length < 2) return null;
  const alignments: Array<"left" | "center" | "right"> = [];
  for (const raw of cells) {
    const c = raw.trim();
    if (!SEPARATOR_CELL_RE.test(c)) return null;
    if (c.startsWith(":") && c.endsWith(":")) {
      alignments.push("center");
    } else if (c.endsWith(":")) {
      alignments.push("right");
    } else {
      alignments.push("left");
    }
  }
  return alignments;
}

/**
 * Segments a Markdown string into alternating prose blocks and parsed GFM
 * pipe tables without touching fenced code blocks.
 */
export function parseMarkdownWithTables(markdown: string): MarkdownSegment[] {
  if (!markdown) return [];
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const segments: MarkdownSegment[] = [];
  let proseBuf: string[] = [];
  let inFence = false;

  const flushProse = () => {
    if (proseBuf.length === 0) return;
    const text = proseBuf.join("\n");
    if (text.trim()) {
      segments.push({ kind: "markdown", content: text });
    }
    proseBuf = [];
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*(?:```|~~~)/.test(line)) {
      inFence = !inFence;
      proseBuf.push(line);
      i += 1;
      continue;
    }

    if (!inFence && i + 1 < lines.length && line.includes("|")) {
      const sep = parseSeparatorRow(lines[i + 1]);
      if (sep) {
        const headers = splitPipeRow(line);
        if (headers.length === sep.length && headers.some((h) => h.length > 0)) {
          const rows: string[][] = [];
          let j = i + 2;
          while (j < lines.length) {
            const bodyLine = lines[j];
            if (!bodyLine.trim() || !bodyLine.includes("|")) break;
            if (/^\s*(?:```|~~~)/.test(bodyLine)) break;
            const cells = splitPipeRow(bodyLine);
            const normalized = headers.map((_, colIdx) => cells[colIdx] ?? "");
            rows.push(normalized);
            j += 1;
          }
          if (rows.length > 0) {
            flushProse();
            segments.push({
              kind: "table",
              headers,
              alignments: sep,
              rows,
            });
            i = j;
            continue;
          }
        }
      }
    }

    proseBuf.push(line);
    i += 1;
  }

  flushProse();
  return segments;
}

/**
 * Returns true when a column is predominantly numeric (numbers, currency,
 * percentages, multipliers, or placeholders like `—`) so it should render
 * right-aligned in `tab-num`.
 */
export function isNumericTableColumn(
  rows: ReadonlyArray<ReadonlyArray<string>>,
  colIdx: number,
): boolean {
  let numericCount = 0;
  let nonEmptyCount = 0;
  for (const row of rows) {
    const raw = (row[colIdx] ?? "")
      .replace(/\*\*/g, "")
      .replace(/__/g, "")
      .replace(/`/g, "")
      .trim();
    if (!raw || raw === "—" || raw === "-" || raw === "N/A") continue;
    nonEmptyCount += 1;
    if (NUMERIC_CELL_RE.test(raw)) {
      numericCount += 1;
    }
  }
  return nonEmptyCount > 0 && numericCount / nonEmptyCount >= 0.65;
}

function stripInlineFormatting(cell: string): string {
  return cell
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

export function tableToTsv(
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string>>,
): string {
  const esc = (v: string) => stripInlineFormatting(v).replace(/[\t\r\n]+/g, " ");
  return [
    headers.map(esc).join("\t"),
    ...rows.map((r) => r.map(esc).join("\t")),
  ].join("\n");
}

export function tableToCsv(
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string>>,
): string {
  const esc = (v: string) => {
    const clean = stripInlineFormatting(v);
    const safe = /^[=+\-@\t\r]/.test(clean) ? `'${clean}` : clean;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [
    headers.map(esc).join(","),
    ...rows.map((r) => r.map(esc).join(",")),
  ].join("\n");
}
