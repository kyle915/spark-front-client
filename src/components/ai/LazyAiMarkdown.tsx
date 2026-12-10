import React, { lazy, memo, Suspense } from "react";

const AiMarkdownImpl = lazy(() => import("./AiMarkdown"));

export interface LazyAiMarkdownProps {
  children: string;
  links?: boolean;
  allowInternalLinks?: boolean;
  onInternalNavigate?: () => void;
}

/**
 * Lazy-loaded wrapper around `AiMarkdown` (keeps `react-markdown` + unified
 * ~120 kB out of modal/panel initial chunks until an AI answer actually
 * renders, falling back to crisp preserved-whitespace text while loading).
 */
const LazyAiMarkdown: React.FC<LazyAiMarkdownProps> = (props) => (
  <Suspense
    fallback={
      <div
        className="text-sm leading-relaxed whitespace-pre-wrap"
        style={{ color: "var(--spark-text)" }}
      >
        {props.children}
      </div>
    }
  >
    <AiMarkdownImpl {...props} />
  </Suspense>
);

export default memo(LazyAiMarkdown);
