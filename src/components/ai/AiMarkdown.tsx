import React, { memo, useMemo, useState } from "react";
import { Link } from "react-router";
import { Check, Copy, Download } from "lucide-react";
import {
  isNumericTableColumn,
  parseMarkdownWithTables,
  tableToCsv,
  tableToTsv,
} from "./aiMarkdownTableParser";

/**
 * Shared zero-dependency CommonMark renderer for AI-generated answers.
 *
 * Renders headings, paragraphs, bold/italic/strikethrough, inline code,
 * fenced code blocks, blockquotes, horizontal rules, ordered/unordered lists,
 * links (strictly validated against unsafe schemes), and GFM pipe tables
 * directly into React elements without any external Markdown runtime or raw HTML injection.
 */

export type AiMarkdownLinkMode = "all" | "internal" | "none";

const headingStyle: React.CSSProperties = {
  color: "var(--spark-text)",
  letterSpacing: "-0.01em",
  lineHeight: 1.25,
};

const EXTERNAL_LINK_STYLE: React.CSSProperties = {
  color: "var(--spark-ok-ink, var(--spark-text))",
  textDecorationColor: "var(--spark-border-strong, var(--spark-border))",
};

const INTERNAL_ONLY_LINK_STYLE: React.CSSProperties = {
  color: "var(--spark-text)",
};

const INLINE_CODE_STYLE: React.CSSProperties = {
  background: "rgba(var(--spark-ink-rgb),0.08)",
};

const CODE_BLOCK_STYLE: React.CSSProperties = {
  background: "rgba(var(--spark-ink-rgb),0.06)",
  border: "1px solid var(--spark-border)",
  color: "var(--spark-text)",
};

const MAX_INLINE_DEPTH = 6;
const MAX_BLOCK_DEPTH = 4;

const ESCAPABLE_CHARS = new Set([
  "\\",
  "`",
  "*",
  "_",
  "{",
  "}",
  "[",
  "]",
  "(",
  ")",
  "#",
  "+",
  "-",
  ".",
  "!",
  "~",
  "|",
  ">",
]);

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * Allows only relative in-app paths (`/foo`, `/store/123?tab=1`) and blocks
 * protocol-relative URLs (`//evil.com`, `/\evil.com`) and control characters.
 */
function isSafeInternalHref(raw: string): boolean {
  const href = raw.trim();
  if (!href || hasControlChars(href)) return false;
  return href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/\\");
}

/**
 * Allows only explicit `http://`, `https://`, or `mailto:` external URLs.
 * Blocks `javascript:`, `data:`, `vbscript:`, `file:`, and malformed schemes.
 */
function isSafeExternalHref(raw: string): boolean {
  const href = raw.trim();
  if (!href || hasControlChars(href)) return false;
  const lower = href.toLowerCase();
  if (lower.startsWith("mailto:")) {
    return /^mailto:[^\s<>]+$/i.test(href);
  }
  if (!lower.startsWith("https://") && !lower.startsWith("http://")) {
    return false;
  }
  try {
    const parsed = new URL(href);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isWordChar(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9]/.test(ch));
}

function findClosingBracket(text: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (ch === "[") depth += 1;
    else if (ch === "]") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findClosingParen(text: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function extractLinkHref(rawTarget: string): string {
  const trimmed = rawTarget.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("<")) {
    const endAngle = trimmed.indexOf(">");
    if (endAngle > 1) return trimmed.slice(1, endAngle).trim();
  }
  // Drop optional Markdown link title: `url "title"` or `url 'title'`
  const spaceIdx = trimmed.search(/\s/);
  return spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx);
}

function findClosingDelimiter(
  text: string,
  fromIdx: number,
  delim: string,
  requireBoundary: boolean,
): number {
  const len = delim.length;
  for (let i = fromIdx; i <= text.length - len; i += 1) {
    if (text[i] === "\\" && i + 1 < text.length) {
      i += 1;
      continue;
    }
    if (text.startsWith(delim, i)) {
      if (i === fromIdx) continue;
      // Do not close when immediately preceded by whitespace.
      if (/\s/.test(text[i - 1] ?? "")) continue;
      // Avoid closing a single `*` or `_` inside a double delimiter run.
      if (len === 1 && text[i + 1] === delim[0]) continue;
      if (requireBoundary && isWordChar(text[i + len])) continue;
      return i;
    }
  }
  return -1;
}

function renderInline(
  text: string,
  linkMode: AiMarkdownLinkMode,
  onInternalNavigate?: () => void,
  depth = 0,
): React.ReactNode {
  if (!text) return null;
  if (depth >= MAX_INLINE_DEPTH) return text;

  const nodes: React.ReactNode[] = [];
  let textBuf = "";
  let keySeq = 0;

  const flushText = () => {
    if (!textBuf) return;
    nodes.push(textBuf);
    textBuf = "";
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    // Backslash escape
    if (ch === "\\" && i + 1 < text.length && ESCAPABLE_CHARS.has(text[i + 1])) {
      textBuf += text[i + 1];
      i += 2;
      continue;
    }

    // Inline code span (`...` or ``...``)
    if (ch === "`") {
      let tickCount = 1;
      while (text[i + tickCount] === "`") tickCount += 1;
      const closing = "`".repeat(tickCount);
      const endIdx = text.indexOf(closing, i + tickCount);
      if (endIdx !== -1) {
        flushText();
        let codeContent = text.slice(i + tickCount, endIdx);
        if (
          codeContent.length >= 2 &&
          codeContent.startsWith(" ") &&
          codeContent.endsWith(" ") &&
          codeContent.trim().length > 0
        ) {
          codeContent = codeContent.slice(1, -1);
        }
        nodes.push(
          <code
            key={`c-${keySeq++}`}
            className="mono text-[12px] px-1 py-0.5 rounded"
            style={INLINE_CODE_STYLE}
          >
            {codeContent}
          </code>,
        );
        i = endIdx + tickCount;
        continue;
      }
    }

    // Image ![alt](url) — never renders arbitrary unverified external <img>
    if (ch === "!" && text[i + 1] === "[") {
      const closeBracket = findClosingBracket(text, i + 1);
      if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
        const closeParen = findClosingParen(text, closeBracket + 1);
        if (closeParen !== -1) {
          flushText();
          const alt = text.slice(i + 2, closeBracket).trim();
          if (linkMode === "all" && alt) {
            nodes.push(<span key={`img-${keySeq++}`}>{alt}</span>);
          }
          i = closeParen + 1;
          continue;
        }
      }
    }

    // Markdown link [label](href)
    if (ch === "[") {
      const closeBracket = findClosingBracket(text, i);
      if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
        const closeParen = findClosingParen(text, closeBracket + 1);
        if (closeParen !== -1) {
          flushText();
          const rawLabel = text.slice(i + 1, closeBracket);
          const rawTarget = text.slice(closeBracket + 2, closeParen);
          const href = extractLinkHref(rawTarget);
          const labelNodes = renderInline(
            rawLabel,
            "none",
            onInternalNavigate,
            depth + 1,
          );

          if (linkMode === "all") {
            if (isSafeInternalHref(href)) {
              nodes.push(
                <Link
                  key={`lnk-${keySeq++}`}
                  to={href}
                  onClick={onInternalNavigate}
                  className="underline underline-offset-2 font-medium transition hover:opacity-80"
                  style={EXTERNAL_LINK_STYLE}
                >
                  {labelNodes}
                </Link>,
              );
            } else if (isSafeExternalHref(href)) {
              nodes.push(
                <a
                  key={`a-${keySeq++}`}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2 font-medium transition hover:opacity-80"
                  style={EXTERNAL_LINK_STYLE}
                >
                  {labelNodes}
                </a>,
              );
            } else {
              nodes.push(<span key={`sp-${keySeq++}`}>{labelNodes}</span>);
            }
          } else if (linkMode === "internal" && isSafeInternalHref(href)) {
            nodes.push(
              <Link
                key={`ilnk-${keySeq++}`}
                to={href}
                onClick={onInternalNavigate}
                className="underline underline-offset-2 font-medium transition hover:opacity-80"
                style={INTERNAL_ONLY_LINK_STYLE}
              >
                {labelNodes}
              </Link>,
            );
          } else {
            nodes.push(<span key={`sp-${keySeq++}`}>{labelNodes}</span>);
          }

          i = closeParen + 1;
          continue;
        }
      }
    }

    // Bold + italic (***...*** or ___...___)
    if (
      (text.startsWith("***", i) ||
        (text.startsWith("___", i) && !isWordChar(text[i - 1]))) &&
      !/\s/.test(text[i + 3] ?? "")
    ) {
      const delim = text.slice(i, i + 3);
      const endIdx = findClosingDelimiter(text, i + 3, delim, delim === "___");
      if (endIdx !== -1) {
        flushText();
        const inner = renderInline(
          text.slice(i + 3, endIdx),
          linkMode,
          onInternalNavigate,
          depth + 1,
        );
        nodes.push(
          <strong
            key={`bi-${keySeq++}`}
            className="font-bold"
            style={{ color: "var(--spark-text)" }}
          >
            <em className="italic">{inner}</em>
          </strong>,
        );
        i = endIdx + 3;
        continue;
      }
    }

    // Bold (**...** or __...__)
    if (
      (text.startsWith("**", i) ||
        (text.startsWith("__", i) && !isWordChar(text[i - 1]))) &&
      !/\s/.test(text[i + 2] ?? "")
    ) {
      const delim = text.slice(i, i + 2);
      const endIdx = findClosingDelimiter(text, i + 2, delim, delim === "__");
      if (endIdx !== -1) {
        flushText();
        const inner = renderInline(
          text.slice(i + 2, endIdx),
          linkMode,
          onInternalNavigate,
          depth + 1,
        );
        nodes.push(
          <strong
            key={`b-${keySeq++}`}
            className="font-bold"
            style={{ color: "var(--spark-text)" }}
          >
            {inner}
          </strong>,
        );
        i = endIdx + 2;
        continue;
      }
    }

    // Strikethrough (~~...~~)
    if (text.startsWith("~~", i) && !/\s/.test(text[i + 2] ?? "")) {
      const endIdx = findClosingDelimiter(text, i + 2, "~~", false);
      if (endIdx !== -1) {
        flushText();
        const inner = renderInline(
          text.slice(i + 2, endIdx),
          linkMode,
          onInternalNavigate,
          depth + 1,
        );
        nodes.push(
          <del key={`d-${keySeq++}`} className="line-through opacity-80">
            {inner}
          </del>,
        );
        i = endIdx + 2;
        continue;
      }
    }

    // Italic (*...* or _..._)
    if (
      (ch === "*" || (ch === "_" && !isWordChar(text[i - 1]))) &&
      text[i + 1] !== ch &&
      !/\s/.test(text[i + 1] ?? "")
    ) {
      const endIdx = findClosingDelimiter(text, i + 1, ch, ch === "_");
      if (endIdx !== -1) {
        flushText();
        const inner = renderInline(
          text.slice(i + 1, endIdx),
          linkMode,
          onInternalNavigate,
          depth + 1,
        );
        nodes.push(
          <em key={`em-${keySeq++}`} className="italic">
            {inner}
          </em>,
        );
        i = endIdx + 1;
        continue;
      }
    }

    textBuf += ch;
    i += 1;
  }

  flushText();
  return nodes.length === 1 ? nodes[0] : nodes;
}

const FENCE_OPEN_RE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;
const ATX_HEADING_RE = /^\s{0,3}(#{1,6})(?:\s+(.*?))?\s*#*\s*$/;
const HR_RE = /^\s{0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/;
const BLOCKQUOTE_RE = /^\s{0,3}>\s?(.*)$/;
const UL_ITEM_RE = /^\s{0,3}[-*+]\s+(.*)$/;
const OL_ITEM_RE = /^\s{0,3}(\d+)\.\s+(.*)$/;

function isBlockStart(line: string): boolean {
  return (
    FENCE_OPEN_RE.test(line) ||
    ATX_HEADING_RE.test(line) ||
    HR_RE.test(line) ||
    BLOCKQUOTE_RE.test(line) ||
    UL_ITEM_RE.test(line) ||
    OL_ITEM_RE.test(line)
  );
}

function renderParagraphLines(
  lines: readonly string[],
  linkMode: AiMarkdownLinkMode,
  onInternalNavigate?: () => void,
): React.ReactNode {
  const parts: React.ReactNode[] = [];
  for (let idx = 0; idx < lines.length; idx += 1) {
    const raw = lines[idx];
    const hasHardBreak = raw.endsWith("  ") || raw.endsWith("\\");
    const cleaned = raw.endsWith("\\") ? raw.slice(0, -1) : raw.trimEnd();
    parts.push(
      <React.Fragment key={`pl-${idx}`}>
        {renderInline(cleaned, linkMode, onInternalNavigate)}
      </React.Fragment>,
    );
    if (idx < lines.length - 1) {
      parts.push(hasHardBreak ? <br key={`br-${idx}`} /> : " ");
    }
  }
  return parts;
}

function renderBlocks(
  markdown: string,
  linkMode: AiMarkdownLinkMode,
  onInternalNavigate?: () => void,
  depth = 0,
): React.ReactNode[] {
  if (!markdown) return [];
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let keySeq = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Fenced code block (``` or ~~~)
    const fenceMatch = FENCE_OPEN_RE.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const fenceChar = marker[0];
      const fenceLen = marker.length;
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length) {
        const closeLine = lines[i].trim();
        if (
          closeLine.length >= fenceLen &&
          closeLine.split("").every((c) => c === fenceChar)
        ) {
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push(
        <pre
          key={`pre-${keySeq++}`}
          className="my-2 p-2.5 rounded-lg overflow-x-auto text-[12px] mono"
          style={CODE_BLOCK_STYLE}
        >
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    // Horizontal rule (check before unordered list so `---` / `***` never become a list)
    if (HR_RE.test(line)) {
      blocks.push(
        <hr
          key={`hr-${keySeq++}`}
          className="my-3"
          style={{ borderColor: "var(--spark-border)" }}
        />,
      );
      i += 1;
      continue;
    }

    // ATX headings (# .. ######)
    const headingMatch = ATX_HEADING_RE.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(
        (headingMatch[2] ?? "").trim(),
        linkMode,
        onInternalNavigate,
      );
      if (level === 1) {
        blocks.push(
          <h3
            key={`h-${keySeq++}`}
            className="text-lg font-bold mt-4 mb-1.5 first:mt-0"
            style={headingStyle}
          >
            {content}
          </h3>,
        );
      } else if (level === 2) {
        blocks.push(
          <h4
            key={`h-${keySeq++}`}
            className="text-base font-bold mt-4 mb-1.5 first:mt-0"
            style={headingStyle}
          >
            {content}
          </h4>,
        );
      } else if (level === 3) {
        blocks.push(
          <h5
            key={`h-${keySeq++}`}
            className="text-sm font-bold mt-3 mb-1 first:mt-0"
            style={headingStyle}
          >
            {content}
          </h5>,
        );
      } else {
        blocks.push(
          <h6
            key={`h-${keySeq++}`}
            className="text-sm font-semibold mt-3 mb-1 first:mt-0"
            style={headingStyle}
          >
            {content}
          </h6>,
        );
      }
      i += 1;
      continue;
    }

    // Blockquotes (consecutive `> ` lines)
    if (BLOCKQUOTE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qm = BLOCKQUOTE_RE.exec(lines[i]);
        if (!qm) break;
        quoteLines.push(qm[1]);
        i += 1;
      }
      const inner =
        depth < MAX_BLOCK_DEPTH
          ? renderBlocks(
              quoteLines.join("\n"),
              linkMode,
              onInternalNavigate,
              depth + 1,
            )
          : renderParagraphLines(quoteLines, linkMode, onInternalNavigate);
      blocks.push(
        <blockquote
          key={`bq-${keySeq++}`}
          className="my-2 pl-3 text-sm italic"
          style={{
            borderLeft: "2px solid var(--spark-border)",
            color: "var(--spark-text-secondary)",
          }}
        >
          {inner}
        </blockquote>,
      );
      continue;
    }

    // Unordered list (-, *, +)
    if (UL_ITEM_RE.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const um = UL_ITEM_RE.exec(lines[i]);
        if (um) {
          items.push(um[1]);
          i += 1;
          while (
            i < lines.length &&
            lines[i].trim() !== "" &&
            /^\s{2,}/.test(lines[i]) &&
            !isBlockStart(lines[i])
          ) {
            items[items.length - 1] += ` ${lines[i].trim()}`;
            i += 1;
          }
          continue;
        }
        break;
      }
      blocks.push(
        <ul
          key={`ul-${keySeq++}`}
          className="list-disc pl-5 my-2 space-y-1 text-sm leading-relaxed"
        >
          {items.map((itemText, idx) => (
            <li key={idx} className="pl-1">
              {renderInline(itemText, linkMode, onInternalNavigate)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list (1., 2., ...)
    const olFirst = OL_ITEM_RE.exec(line);
    if (olFirst) {
      const startNum = Number.parseInt(olFirst[1], 10);
      const items: string[] = [];
      while (i < lines.length) {
        const om = OL_ITEM_RE.exec(lines[i]);
        if (om) {
          items.push(om[2]);
          i += 1;
          while (
            i < lines.length &&
            lines[i].trim() !== "" &&
            /^\s{2,}/.test(lines[i]) &&
            !isBlockStart(lines[i])
          ) {
            items[items.length - 1] += ` ${lines[i].trim()}`;
            i += 1;
          }
          continue;
        }
        break;
      }
      blocks.push(
        <ol
          key={`ol-${keySeq++}`}
          start={Number.isFinite(startNum) && startNum !== 1 ? startNum : undefined}
          className="list-decimal pl-5 my-2 space-y-1 text-sm leading-relaxed"
        >
          {items.map((itemText, idx) => (
            <li key={idx} className="pl-1">
              {renderInline(itemText, linkMode, onInternalNavigate)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph (grouped non-blank lines until next blank or block start)
    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() !== "" && !isBlockStart(lines[i])) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p
        key={`p-${keySeq++}`}
        className="text-sm leading-relaxed my-2 first:mt-0 last:mb-0"
      >
        {renderParagraphLines(paraLines, linkMode, onInternalNavigate)}
      </p>,
    );
  }

  return blocks;
}

const MarkdownTableCard: React.FC<{
  headers: readonly string[];
  alignments: ReadonlyArray<"left" | "center" | "right">;
  rows: ReadonlyArray<ReadonlyArray<string>>;
  linkMode: AiMarkdownLinkMode;
  onInternalNavigate?: () => void;
}> = ({ headers, alignments, rows, linkMode, onInternalNavigate }) => {
  const [copied, setCopied] = useState(false);
  const numericCols = useMemo(
    () =>
      headers.map(
        (_, idx) =>
          alignments[idx] === "right" || isNumericTableColumn(rows, idx),
      ),
    [headers, alignments, rows],
  );

  const handleCopyTsv = async () => {
    try {
      await navigator.clipboard.writeText(tableToTsv(headers, rows));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted environments.
    }
  };

  const handleDownloadCsv = () => {
    const csv = tableToCsv(headers, rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ask-spark-table.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="spark-card my-2.5 overflow-hidden"
      data-testid="ai-markdown-table"
      style={{ border: "1px solid var(--spark-hairline, var(--spark-border))" }}
    >
      <div
        className="flex items-center justify-between gap-2 px-2.5 py-1.5"
        style={{
          background: "var(--spark-surface-2)",
          borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
        }}
      >
        <span
          className="text-[11px] font-medium tab-num"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {rows.length} {rows.length === 1 ? "row" : "rows"}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopyTsv()}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium cursor-pointer transition hover:opacity-80"
            style={{
              background: "var(--spark-surface)",
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-border)",
            }}
          >
            {copied ? (
              <>
                <Check size={10.5} strokeWidth={2.2} aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy size={10.5} strokeWidth={1.9} aria-hidden="true" />
                <span>Copy table</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium cursor-pointer transition hover:opacity-80"
            style={{
              background: "var(--spark-surface)",
              color: "var(--spark-text-secondary)",
              border: "1px solid var(--spark-border)",
            }}
          >
            <Download size={10.5} strokeWidth={1.9} aria-hidden="true" />
            <span>CSV</span>
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr
              style={{
                borderBottom: "1px solid var(--spark-hairline, var(--spark-border))",
                color: "var(--spark-text-meta)",
              }}
            >
              {headers.map((h, idx) => (
                <th
                  key={`${idx}-${h}`}
                  className={`px-2.5 py-2 text-[11px] font-semibold whitespace-nowrap ${
                    numericCols[idx]
                      ? "text-right"
                      : alignments[idx] === "center"
                        ? "text-center"
                        : "text-left"
                  }`}
                >
                  {renderInline(h, linkMode, onInternalNavigate)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rIdx) => (
              <tr
                key={rIdx}
                style={
                  rIdx > 0
                    ? {
                        borderTop:
                          "1px solid var(--spark-hairline, var(--spark-border))",
                      }
                    : undefined
                }
              >
                {row.map((cell, cIdx) => (
                  <td
                    key={cIdx}
                    className={`px-2.5 py-2 align-top ${
                      numericCols[cIdx]
                        ? "text-right tab-num whitespace-nowrap"
                        : alignments[cIdx] === "center"
                          ? "text-center"
                          : "text-left"
                    }`}
                    style={{ color: "var(--spark-text)" }}
                  >
                    {renderInline(cell, linkMode, onInternalNavigate)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const AiMarkdown: React.FC<{
  children: string;
  links?: boolean;
  allowInternalLinks?: boolean;
  onInternalNavigate?: () => void;
}> = ({
  children,
  links = true,
  allowInternalLinks = false,
  onInternalNavigate,
}) => {
  const linkMode: AiMarkdownLinkMode = links
    ? "all"
    : allowInternalLinks
      ? "internal"
      : "none";

  const segments = useMemo(() => parseMarkdownWithTables(children), [children]);

  return (
    <div style={{ color: "var(--spark-text)" }}>
      {segments.map((seg, idx) =>
        seg.kind === "table" ? (
          <MarkdownTableCard
            key={`tbl-${idx}`}
            headers={seg.headers}
            alignments={seg.alignments}
            rows={seg.rows}
            linkMode={linkMode}
            onInternalNavigate={onInternalNavigate}
          />
        ) : (
          <React.Fragment key={`md-${idx}`}>
            {renderBlocks(seg.content, linkMode, onInternalNavigate)}
          </React.Fragment>
        ),
      )}
    </div>
  );
};

export default memo(AiMarkdown);
