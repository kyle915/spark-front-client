import { memo } from "react";
import { MessageSquare } from "lucide-react";

/** The mark on every Ask Spark button: a speech bubble, because it opens a conversation. */
export const SparkEmblem: React.FC<{ size?: number; className?: string }> = memo(
  function SparkEmblem({ size = 16, className }) {
    return <MessageSquare size={size} strokeWidth={1.75} className={className} aria-hidden="true" />;
  },
);
