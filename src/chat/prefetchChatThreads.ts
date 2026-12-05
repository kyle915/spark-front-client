import { fetchQuery } from "relay-runtime";
import environment from "@/api/relay/environment";
import { ChatThreadsQuery } from "@/api/queries/ChatThreadsQuery";

// Used by the Sidebar to prime the network cache before the page mounts.
// Cheap — fetchQuery is fire-and-forget; if it fails the page's own
// Suspense fallback covers the load.
export function prefetchChatThreads() {
  fetchQuery(environment, ChatThreadsQuery, {}).toPromise().catch(() => {});
}
