import React, { memo } from "react";
import AiMarkdownImpl from "./AiMarkdown";

export interface LazyAiMarkdownProps {
  children: string;
  links?: boolean;
  allowInternalLinks?: boolean;
  onInternalNavigate?: () => void;
}

/**
 * Synchronous wrapper around `AiMarkdown` (a zero-dependency CommonMark
 * renderer) — preserves the `./LazyAiMarkdown` import path while eliminating
 * Suspense fallback flashes of raw markdown syntax.
 */
const LazyAiMarkdown: React.FC<LazyAiMarkdownProps> = (props) => (
  <AiMarkdownImpl {...props} />
);

export default memo(LazyAiMarkdown);
