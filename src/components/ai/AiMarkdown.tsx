import { memo, useMemo, useState } from "react";
import { Link } from "react-router";
import ReactMarkdown, { type Components } from "react-markdown";
import { Check, Copy, Download } from "lucide-react";
import {
  isNumericTableColumn,
  parseMarkdownWithTables,
  tableToCsv,
  tableToTsv,
} from "./aiMarkdownTableParser";

/**
 * Shared renderer for AI-generated answers.
 *
 * The Ask-AI surfaces (the tenant Ask-AI modal in <AskAiButton> and the
 * campaign Q&A card in CampaignReportAdminView) get markdown back from the
 * model — `##`/`###` headings, `**bold**`, and `-`/`*` bullet lists. Rendered
 * as raw text the user sees literal `**` and `###`, so we run the answer
 * through react-markdown here instead.
 *
 * Styling is scoped to the answer block only (every node is styled inline /
 * with a local class — we never touch global element styles) and tuned for the
 * dark workspace theme: readable body text in --spark-text, sensibly-sized
 * headings, real bullet/number lists with hanging indents, and comfortable
 * line spacing. Both surfaces render through this one component so the pop-up
 * and the campaign Ask format identically.
 *
 * Only CommonMark is needed for the shapes the model emits (headings, bold,
 * emphasis, bullet/ordered lists, links, code) so no remark/rehype plugins are
 * pulled in.
 */

const headingStyle: React.CSSProperties = {
  color: "var(--spark-text)",
  letterSpacing: "-0.01em",
  lineHeight: 1.25,
};

const components: Components = {
  // Headings — scaled down from browser defaults so an `##`/`###` reads as a
  // section label inside the answer card, not a page title.
  h1: ({ children }) => (
    <h3
      className="text-lg font-bold mt-4 mb-1.5 first:mt-0"
      style={headingStyle}
    >
      {children}
    </h3>
  ),
  h2: ({ children }) => (
    <h4
      className="text-base font-bold mt-4 mb-1.5 first:mt-0"
      style={headingStyle}
    >
      {children}
    </h4>
  ),
  h3: ({ children }) => (
    <h5
      className="text-sm font-bold mt-3 mb-1 first:mt-0"
      style={headingStyle}
    >
      {children}
    </h5>
  ),
  h4: ({ children }) => (
    <h6
      className="text-sm font-semibold mt-3 mb-1 first:mt-0"
      style={headingStyle}
    >
      {children}
    </h6>
  ),
  h5: ({ children }) => (
    <h6
      className="text-sm font-semibold mt-3 mb-1 first:mt-0"
      style={headingStyle}
    >
      {children}
    </h6>
  ),
  h6: ({ children }) => (
    <h6
      className="text-sm font-semibold mt-3 mb-1 first:mt-0"
      style={headingStyle}
    >
      {children}
    </h6>
  ),
  p: ({ children }) => (
    <p className="text-sm leading-relaxed my-2 first:mt-0 last:mb-0">
      {children}
    </p>
  ),
  strong: ({ children }) => (
    <strong className="font-bold" style={{ color: "var(--spark-text)" }}>
      {children}
    </strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => (
    <ul className="list-disc pl-5 my-2 space-y-1 text-sm leading-relaxed">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-5 my-2 space-y-1 text-sm leading-relaxed">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="pl-1">{children}</li>,
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-2 font-medium transition hover:opacity-80"
      style={{
        color: "var(--spark-ok-ink, var(--spark-text))",
        textDecorationColor: "var(--spark-border-strong, var(--spark-border))",
      }}
    >
      {children}
    </a>
  ),
  blockquote: ({ children }) => (
    <blockquote
      className="my-2 pl-3 text-sm italic"
      style={{
        borderLeft: "2px solid var(--spark-border)",
        color: "var(--spark-text-secondary)",
      }}
    >
      {children}
    </blockquote>
  ),
  code: ({ children }) => (
    <code
      className="mono text-[12px] px-1 py-0.5 rounded"
      style={{ background: "rgba(var(--spark-ink-rgb),0.08)" }}
    >
      {children}
    </code>
  ),
  hr: () => (
    <hr className="my-3" style={{ borderColor: "var(--spark-border)" }} />
  ),
};

// Brand chat shows no links or images the model wrote: links into Spark
// come as source chips built on the server.
const plainComponents: Components = {
  ...components,
  a: ({ children }) => <span>{children}</span>,
  img: () => null,
};

const MarkdownTableCard: React.FC<{
  headers: readonly string[];
  alignments: ReadonlyArray<"left" | "center" | "right">;
  rows: ReadonlyArray<ReadonlyArray<string>>;
  inlineComponents: Components;
}> = ({ headers, alignments, rows, inlineComponents }) => {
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
          className="text-[10.5px] font-medium tab-num"
          style={{ color: "var(--spark-text-meta)" }}
        >
          {rows.length} {rows.length === 1 ? "row" : "rows"}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleCopyTsv()}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium cursor-pointer transition hover:opacity-80"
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
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium cursor-pointer transition hover:opacity-80"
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
                  className={`px-2.5 py-2 font-semibold whitespace-nowrap ${
                    numericCols[idx]
                      ? "text-right"
                      : alignments[idx] === "center"
                        ? "text-center"
                        : "text-left"
                  }`}
                >
                  <ReactMarkdown components={inlineComponents}>{h}</ReactMarkdown>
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
                    <ReactMarkdown components={inlineComponents}>
                      {cell}
                    </ReactMarkdown>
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
  const activeComponents = useMemo<Components>(() => {
    if (links) return components;
    if (!allowInternalLinks) return plainComponents;
    return {
      ...plainComponents,
      a: ({ children: linkChildren, href }) => {
        if (
          typeof href === "string" &&
          href.startsWith("/") &&
          !href.startsWith("//")
        ) {
          return (
            <Link
              to={href}
              onClick={onInternalNavigate}
              className="underline underline-offset-2 font-medium transition hover:opacity-80"
              style={{ color: "var(--spark-text)" }}
            >
              {linkChildren}
            </Link>
          );
        }
        return <span>{linkChildren}</span>;
      },
    };
  }, [links, allowInternalLinks, onInternalNavigate]);

  const inlineCellComponents = useMemo<Components>(
    () => ({
      ...activeComponents,
      p: ({ children: cellChildren }) => <>{cellChildren}</>,
    }),
    [activeComponents],
  );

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
            inlineComponents={inlineCellComponents}
          />
        ) : (
          <ReactMarkdown key={`md-${idx}`} components={activeComponents}>
            {seg.content}
          </ReactMarkdown>
        ),
      )}
    </div>
  );
};

export default memo(AiMarkdown);
