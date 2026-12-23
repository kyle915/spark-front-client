import { Fragment, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ArrowLeft, FileDown, Printer } from "lucide-react";
import type { LegalBlock, LegalDocument } from "./types";
import { CONTRACTOR_AGREEMENT_LINK, LEGAL_DOCUMENTS } from "./index";
import { holdAppearance } from "@/theme/appearance";

/** Renders "[label](href)" inside a string as links; everything else is text. */
const LINK_PATTERN = /\[([^\]]+)\]\(([^)\s]+)\)/g;

const INLINE_LINK_CLASS =
  "font-medium underline underline-offset-2 decoration-[var(--spark-border)] hover:decoration-current transition-colors";

function renderInline(text: string): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK_PATTERN)) {
    const [whole, label, href] = match;
    const start = match.index ?? 0;
    if (start > last) out.push(text.slice(last, start));
    out.push(
      href.startsWith("/") ? (
        <Link
          key={start}
          to={href}
          className={INLINE_LINK_CLASS}
          style={{ color: "var(--spark-text)" }}
        >
          {label}
        </Link>
      ) : (
        <a
          key={start}
          href={href}
          className={INLINE_LINK_CLASS}
          style={{ color: "var(--spark-text)" }}
        >
          {label}
        </a>
      ),
    );
    last = start + whole.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out.length === 1 ? out[0] : out;
}

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === "string") {
    return <p>{renderInline(block)}</p>;
  }
  if ("list" in block) {
    return (
      <ul className="list-disc pl-5 space-y-1.5 marker:text-[var(--spark-text-meta)]">
        {block.list.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </ul>
    );
  }
  if ("caps" in block) {
    return (
      <p className="rounded-xl border border-[var(--spark-border)] bg-[var(--spark-surface-2)] px-4 py-3.5 text-[13px] leading-6 font-medium text-[var(--spark-text)] print:bg-white">
        {block.caps}
      </p>
    );
  }
  if ("h" in block) {
    return (
      <h4
        id={block.id}
        className="scroll-mt-24 pt-2 text-[15px] font-semibold text-[var(--spark-text)]"
      >
        {block.h}
      </h4>
    );
  }
  const { head, rows } = block.table;
  return (
    <>
      {/* Phone: stacked rows */}
      <div className="space-y-3 sm:hidden">
        {rows.map((row, r) => (
          <dl
            key={r}
            className="rounded-xl border border-[var(--spark-border)] bg-[var(--spark-surface-2)] px-4 py-3 space-y-2 print:bg-white"
          >
            {row.map((cell, c) => (
              <div key={c}>
                <dt className="mono text-xs font-semibold uppercase tracking-[0.1em] text-[var(--spark-text-meta)]">
                  {head[c]}
                </dt>
                <dd className="mt-0.5 text-sm text-[var(--spark-text)]">
                  {cell}
                </dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
      {/* Wider screens: hairline table */}
      <div className="hidden sm:block overflow-hidden rounded-xl border border-[var(--spark-border)]">
        <table className="w-full border-collapse text-left text-[13px] leading-5">
          <thead className="bg-[var(--spark-surface-2)] print:bg-white">
            <tr>
              {head.map((h) => (
                <th
                  key={h}
                  className="px-3.5 py-2.5 text-xs font-semibold uppercase tracking-[0.06em] text-[var(--spark-text-meta)]"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--spark-border)] bg-[var(--spark-surface)] print:bg-white">
            {rows.map((row, r) => (
              <tr key={r} className="align-top">
                {row.map((cell, c) => (
                  <td
                    key={c}
                    className={`px-3.5 py-2.5 ${
                      c === 0
                        ? "font-medium text-[var(--spark-text)]"
                        : "text-[var(--spark-text-secondary)]"
                    }`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function LegalDocumentView({ doc }: { doc: LegalDocument }) {
  const navigate = useNavigate();
  const { pathname, hash } = useLocation();

  const allSectionIds = useMemo(
    () => doc.parts.flatMap((part) => part.sections.map((s) => s.id)),
    [doc],
  );

  const [observedSectionId, setObservedSectionId] = useState<string | null>(
    null,
  );

  const activeSectionId =
    observedSectionId && allSectionIds.includes(observedSectionId)
      ? observedSectionId
      : (allSectionIds[0] ?? null);

  // Long-form reading: use the person's light/dark choice (light by default),
  // like the signed-in app, instead of the public pages' dark styling.
  useLayoutEffect(() => holdAppearance(), []);

  // The page is lazy-loaded, so the browser's own jump to #anchor happens
  // before the section exists. Scroll once it has rendered.
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
      return;
    }
    const targetId = decodeURIComponent(hash.slice(1));
    const el = document.getElementById(targetId);
    el?.scrollIntoView({ block: "start" });
  }, [pathname, hash]);

  // Track the currently visible section in the sticky left TOC rail.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const elements = allSectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setObservedSectionId(visible[0].target.id);
        }
      },
      {
        rootMargin: "-96px 0px -65% 0px",
        threshold: 0,
      },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [allSectionIds]);

  const navItems = [
    ...LEGAL_DOCUMENTS.map((d) => ({ label: d.navLabel, path: d.path })),
    CONTRACTOR_AGREEMENT_LINK,
  ];
  const multiPart = doc.parts.length > 1;

  return (
    <div className="min-h-[100dvh] bg-[var(--spark-bg)] text-[var(--spark-text)] print:bg-white print:text-black">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8 print:max-w-none print:p-0">
        <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start xl:gap-8 print:block">
          {/* Desktop sticky Table of Contents rail */}
          <aside className="hidden lg:block lg:sticky lg:top-6 lg:self-start print:hidden">
            <nav
              aria-label="Table of contents"
              className="spark-card overflow-hidden"
            >
              <div className="border-b border-[var(--spark-border)] px-5 py-4">
                <p className="mono text-xs font-semibold uppercase tracking-[0.18em] text-[var(--spark-text-meta)] mb-1">
                  {doc.platform}
                </p>
                <h2 className="editorial-serif text-lg font-medium leading-tight text-[var(--spark-text)]">
                  Contents
                </h2>
              </div>

              <div className="max-h-[calc(100dvh-9rem)] overflow-y-auto p-3 space-y-4">
                {doc.parts.map((part) => (
                  <div key={part.id}>
                    {multiPart ? (
                      <a
                        href={`#${part.id}`}
                        className="block px-2.5 pb-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--spark-text-meta)] hover:text-[var(--spark-text)] transition-colors"
                      >
                        {part.label}: {part.title}
                      </a>
                    ) : null}
                    <ol className="space-y-0.5">
                      {part.sections.map((s) => {
                        const isActive = activeSectionId === s.id;
                        return (
                          <li key={s.id}>
                            <a
                              href={`#${s.id}`}
                              aria-current={isActive ? "location" : undefined}
                              onClick={() => setObservedSectionId(s.id)}
                              className={`block rounded-r-lg border-l-2 px-2.5 py-1.5 text-[13px] leading-snug transition-colors ${
                                isActive
                                  ? "border-[var(--spark-orange)] bg-[var(--spark-surface-2)] font-medium text-[var(--spark-text)]"
                                  : "border-transparent text-[var(--spark-text-secondary)] hover:bg-[var(--spark-surface-2)] hover:text-[var(--spark-text)]"
                              }`}
                            >
                              <span className="mono text-[var(--spark-text-meta)] mr-1">
                                {s.number}.
                              </span>
                              {s.title}
                            </a>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ))}
              </div>
            </nav>
          </aside>

          {/* Editorial reading sheet */}
          <main className="min-w-0 space-y-6 print:space-y-4">
            <article className="spark-card overflow-hidden print:!break-inside-auto print:!border-0 print:!shadow-none print:!bg-white">
              {/* Masthead (intentionally not <header> so print.css keeps it visible) */}
              <div className="p-5 sm:p-8 lg:p-10 space-y-6 border-b border-[var(--spark-border)] print:px-0 print:pt-0 print:pb-6">
                <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
                  <button
                    type="button"
                    className="spark-btn-ghost !py-1.5 !px-3 !text-xs sm:!text-sm"
                    onClick={() =>
                      typeof window !== "undefined" && window.history.length > 1
                        ? navigate(-1)
                        : navigate("/")
                    }
                  >
                    <ArrowLeft
                      className="h-4 w-4"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    Back
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {doc.pdfPath ? (
                      <a
                        href={doc.pdfPath}
                        className="spark-btn-ghost !py-1.5 !px-3 !text-xs sm:!text-sm"
                        target="_blank"
                        rel="noreferrer"
                      >
                        <FileDown
                          className="h-4 w-4"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        Download PDF
                      </a>
                    ) : null}
                    <button
                      type="button"
                      className="spark-btn-ghost !py-1.5 !px-3 !text-xs sm:!text-sm print:hidden"
                      onClick={() => window.print()}
                    >
                      <Printer
                        className="h-4 w-4"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      Print
                    </button>
                  </div>
                </div>

                <nav
                  aria-label="Legal documents"
                  className="flex flex-wrap gap-2 print:hidden"
                >
                  {navItems.map((item) => {
                    const active = item.path === pathname;
                    return (
                      <Link
                        key={item.path}
                        to={item.path}
                        aria-current={active ? "page" : undefined}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                          active
                            ? "border-[var(--spark-text)] bg-[var(--spark-text)] text-[var(--spark-surface)]"
                            : "border-[var(--spark-border)] bg-transparent text-[var(--spark-text-secondary)] hover:bg-[var(--spark-surface-2)] hover:text-[var(--spark-text)]"
                        }`}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </nav>

                <div className="space-y-3">
                  <p className="mono text-xs font-semibold uppercase tracking-[0.18em] text-[var(--spark-text-meta)]">
                    Legal Document
                  </p>
                  <h1 className="editorial-serif text-3xl sm:text-4xl font-medium tracking-tight leading-tight text-[var(--spark-text)]">
                    {doc.title}
                  </h1>
                  <p className="mono text-xs sm:text-sm leading-relaxed text-[var(--spark-text-meta)] border-y border-[var(--spark-border)] py-2.5">
                    {doc.platform} · {doc.company} · Effective{" "}
                    {doc.effectiveDate} · Last updated {doc.lastUpdated}
                  </p>
                </div>

                <div className="space-y-3.5 text-[15px] leading-7 text-[var(--spark-text-secondary)]">
                  {doc.intro.map((block, i) => (
                    <Block key={i} block={block} />
                  ))}
                </div>
              </div>

              {/* Compact Contents card on mobile */}
              <nav
                aria-label="Contents"
                className="lg:hidden print:hidden border-b border-[var(--spark-border)] bg-[var(--spark-surface-2)] p-5 sm:p-8"
              >
                <h2 className="editorial-serif text-base font-medium text-[var(--spark-text)] mb-3">
                  Contents
                </h2>
                <div className="space-y-4">
                  {doc.parts.map((part) => (
                    <div key={part.id}>
                      {multiPart ? (
                        <a
                          href={`#${part.id}`}
                          className="block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--spark-text-meta)] hover:text-[var(--spark-text)] mb-1.5"
                        >
                          {part.label}: {part.title}
                        </a>
                      ) : null}
                      <ol className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                        {part.sections.map((s) => (
                          <li key={s.id}>
                            <a
                              href={`#${s.id}`}
                              className="text-sm text-[var(--spark-text-secondary)] hover:text-[var(--spark-text)] transition-colors"
                            >
                              <span className="mono text-[var(--spark-text-meta)] mr-1">
                                {s.number}.
                              </span>
                              {s.title}
                            </a>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </nav>

              {/* Document Body */}
              <div>
                {doc.parts.map((part, partIndex) => (
                  <Fragment key={part.id}>
                    {multiPart ? (
                      <div
                        id={part.id}
                        className={`scroll-mt-24 bg-[var(--spark-surface-2)] px-5 py-6 sm:px-8 lg:px-10 print:bg-white print:px-0 ${
                          partIndex > 0
                            ? "border-t border-[var(--spark-border)]"
                            : ""
                        }`}
                      >
                        <p className="mono text-xs font-semibold uppercase tracking-[0.18em] text-[var(--spark-text-meta)]">
                          {part.label}
                        </p>
                        <h2 className="editorial-serif mt-1 text-2xl sm:text-[26px] font-medium tracking-tight text-[var(--spark-text)]">
                          {part.title}
                        </h2>
                        {part.appliesTo ? (
                          <p className="mt-1.5 text-sm text-[var(--spark-text-secondary)]">
                            {part.appliesTo}
                          </p>
                        ) : null}
                      </div>
                    ) : null}

                    <div
                      className={`divide-y divide-[var(--spark-border)] ${
                        multiPart || partIndex > 0
                          ? "border-t border-[var(--spark-border)]"
                          : ""
                      }`}
                    >
                      {part.sections.map((section) => (
                        <section
                          key={section.id}
                          id={section.id}
                          className="scroll-mt-24 px-5 py-6 sm:px-8 sm:py-8 lg:px-10 space-y-3.5 text-[15px] leading-7 text-[var(--spark-text-secondary)] print:px-0 print:py-4"
                        >
                          <h3 className="editorial-serif text-xl sm:text-[22px] font-medium tracking-tight text-[var(--spark-text)]">
                            {section.number}. {section.title}
                          </h3>
                          {section.body.map((block, i) => (
                            <Block key={i} block={block} />
                          ))}
                        </section>
                      ))}
                    </div>
                  </Fragment>
                ))}
              </div>
            </article>

            <footer className="px-1 pb-6 text-xs text-[var(--spark-text-meta)] print:px-0 print:pt-4 print:border-t print:border-[var(--spark-border)]">
              © {new Date().getFullYear()} {doc.company}. Questions about this
              document: events@igniteproductions.co
            </footer>
          </main>
        </div>
      </div>
    </div>
  );
}
