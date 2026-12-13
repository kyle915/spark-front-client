/**
 * AI connector — how a brand connects Claude or ChatGPT to Spark through the
 * official Spark MCP connection, and the list of AI apps connected so far
 * (with Disconnect). Ignite admins see everyone's connections here; the
 * server decides that (myAiConnections.isAdminView).
 *
 * The Terms allow automated access only through this connection, so this
 * page is also where "how do I get our data into ChatGPT?" should land.
 */

import { Suspense, useState } from "react";
import { Link } from "react-router";
import { useLazyLoadQuery, useMutation } from "react-relay/hooks";

import Layout from "@/layout/Layout";
import { PanelSkeleton } from "@/layout/PageSkeletons";
import SparkPageHeader from "@/shared/SparkPageHeader";
import { SparkGhostLink } from "@/shared/SparkGhostButton";
import SparkConfirm from "@/shared/SparkConfirm";
import WebhooksPanel from "@/pilot/WebhooksPanel";
import DataSyncPanel from "./DataSyncPanel";
import { MyAiConnectionsQuery } from "@/api/queries/MyAiConnectionsQuery";
import type { MyAiConnectionsQuery as MyAiConnectionsQueryType } from "@api/queries/__generated__/MyAiConnectionsQuery.graphql";
import { RevokeAiConnectionMutation } from "@/api/mutations/RevokeAiConnectionMutation";
import type { RevokeAiConnectionMutation as RevokeAiConnectionMutationType } from "@api/mutations/__generated__/RevokeAiConnectionMutation.graphql";
import { useAlertStore } from "@/store/alertStore";

const meta = { color: "var(--spark-text-meta)" } as const;

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

const WHAT_IT_CAN_READ: { name: string; text: string }[] = [
  { name: "Program results", text: "Events, recaps, consumers sampled, samples, products sold and audience figures for any period up to a year, compared with the period before." },
  { name: "Recaps", text: "Approved recaps with date, store, state and consumers sampled, each with a link back to Spark." },
  { name: "Consumer breakdowns", text: "Consumers sampled by store, state or week, and units sold and sampled by product." },
  { name: "Upcoming events", text: "The next 1–30 days of events and requests, with how many brand ambassadors are booked." },
  { name: "Weekly summary", text: "The latest published weekly summary, or one for a given week." },
  { name: "Shelf compliance", text: "On-shelf / OSA from stored shelf readings: visits on shelf, not found, price tag visible and unread visits." },
  { name: "Demo costs", text: "Brand-paid demo cost rollups by store, program, provider or month. Incomplete costs stay blank — never treated as $0." },
  { name: "Store velocity and ROI", text: "Retailer POS units, lift and ROI when coverage and cost are complete; otherwise null with a clear reason." },
  { name: "Competitor mentions", text: "Other brands shoppers name in approved recap comments, from stored mention tags." },
  { name: "SKU Scorecard", text: "Per-SKU demos run, samples handed out, units sold, units per demo, conversion %, first-time shopper %, and top performing retailers." },
  { name: "Cohorts & repeat curves", text: "Retailer-banner and market cohort comparisons alongside Visit #1 to #4+ repeat-visit conversion lift and rebook cadence." },
  { name: "Sample stock runway", text: "Market sample stock cases on hand, upcoming scheduled demos, estimated weeks of supply, and projected runout dates without ambassador contact info." },
  { name: "Rebates & trial", text: "Anonymized consumer rebate campaign submissions, validated redemptions, paid payouts, verified retail spend, budget caps, and burn %." },
  { name: "Shopper voice intelligence", text: "Deterministic shopper objections, purchase-intent breakdown, top themes, competitor mentions, and verbatim quote clusters across approved recaps." },
  { name: "Activation & field plan pacing", text: "Active activation and field plan progress against event, sample, unit, case, and budget targets alongside annual goal pacing." },
];

function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <code
        className="flex-1 min-w-0 truncate text-sm px-3 py-2 rounded-lg border"
        style={{ borderColor: "var(--spark-border)" }}
      >
        {value}
      </code>
      <button
        type="button"
        className="px-3 py-2 rounded-lg text-sm font-semibold border"
        style={{ borderColor: "var(--spark-border)" }}
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function Connections() {
  const showAlert = useAlertStore((s) => s.showAlert);
  const [fetchKey, setFetchKey] = useState(0);
  const data = useLazyLoadQuery<MyAiConnectionsQueryType>(
    MyAiConnectionsQuery,
    {},
    { fetchPolicy: fetchKey === 0 ? "store-and-network" : "network-only", fetchKey },
  );
  const [revoke, revoking] = useMutation<RevokeAiConnectionMutationType>(RevokeAiConnectionMutation);
  const [pendingDisconnect, setPendingDisconnect] = useState<{ id: string; appName: string } | null>(null);
  const info = data.myAiConnections;

  const confirmDisconnect = () => {
    if (!pendingDisconnect) return;
    const { id, appName } = pendingDisconnect;
    setPendingDisconnect(null);
    revoke({
      variables: { id },
      onCompleted: (res) => {
        const ok = res.revokeAiConnection.ok;
        showAlert(ok ? `${appName} disconnected.` : res.revokeAiConnection.message, ok ? "success" : "error");
        setFetchKey((k) => k + 1);
      },
      onError: (err) => showAlert(`Couldn't disconnect: ${err.message}`, "error"),
    });
  };

  return (
    <>
      <section className="spark-card p-5 space-y-3">
        <h2 className="text-lg font-semibold">Connector URL</h2>
        <p className="text-sm" style={meta}>
          Paste this into Claude or ChatGPT when you add a custom connector.
        </p>
        <CopyField value={info.connectorUrl} />
      </section>

      <section className="spark-card p-5 space-y-3">
        <h2 className="text-lg font-semibold">
          {info.isAdminView ? "All connected AI apps" : "Your connected AI apps"}
        </h2>
        {info.connections.length === 0 ? (
          <p className="text-sm" style={meta}>Nothing connected yet.</p>
        ) : (
          <ul>
            {info.connections.map((c, i) => (
              <li
                key={c.id}
                className="py-3 flex items-center gap-4"
                style={i ? { borderTop: "1px solid var(--spark-hairline)" } : undefined}
              >
                <div className="flex-1 min-w-0">
                  <p className="font-semibold truncate">
                    {c.appName} · {c.brandName}
                  </p>
                  <p className="text-xs mt-0.5" style={meta}>
                    {c.userEmail ? `${c.userEmail} · ` : ""}
                    Connected {fmtDate(c.createdAt)} · Last used {fmtDate(c.lastUsedAt)} ·{" "}
                    {c.callsLast30Days} calls in the last 30 days
                  </p>
                </div>
                <button
                  type="button"
                  disabled={revoking}
                  className="px-3 py-1.5 rounded-lg text-sm font-semibold border"
                  style={{ borderColor: "var(--spark-border)" }}
                  onClick={() => setPendingDisconnect({ id: String(c.id), appName: c.appName })}
                >
                  Disconnect
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs" style={meta}>
          Each brand can make {info.dailyCallLimit} AI requests a day across all connected apps.
        </p>
      </section>
      {pendingDisconnect ? (
        <SparkConfirm
          tone="danger"
          kicker="AI Connector"
          title={`Disconnect ${pendingDisconnect.appName}?`}
          body="It will stop being able to read Spark data immediately."
          confirmLabel="Disconnect"
          busy={revoking}
          onConfirm={confirmDisconnect}
          onCancel={() => setPendingDisconnect(null)}
        />
      ) : null}
    </>
  );
}

export default function SparkAiConnector() {
  return (
    <Layout>
      <div className="space-y-6 max-w-4xl">
        <SparkPageHeader
          eyebrow="Integrations & Data Portability"
          title="AI connector, data sync & webhooks"
          support="Connect Claude or ChatGPT via the Spark MCP server, sync clean tabs to Google Sheets, download a Full Brand Data Pack (.xlsx), or stream signed webhooks."
          action={
            <SparkGhostLink to="/setup-guide#webhooks">
              Setup guide &amp; HMAC snippets →
            </SparkGhostLink>
          }
        />

        <DataSyncPanel />

        <Suspense fallback={<PanelSkeleton label="Loading AI connections" />}>
          <Connections />
        </Suspense>

        <WebhooksPanel />

        <section className="spark-card p-5 space-y-3">
          <h2 className="text-lg font-semibold">Claude</h2>
          <ol className="list-decimal pl-5 space-y-1 text-sm">
            <li>In Claude, open Settings → Connectors → Add custom connector.</li>
            <li>Name it Spark and paste the connector URL. Leave the OAuth fields empty.</li>
            <li>Click Connect. Sign in to Spark, choose your brand and click Allow.</li>
            <li>In a chat, turn on Spark from the tools menu and ask a question.</li>
          </ol>
          <p className="text-xs" style={meta}>
            On Claude Team and Enterprise plans an owner may need to add the connector first.
          </p>
        </section>

        <section className="spark-card p-5 space-y-3">
          <h2 className="text-lg font-semibold">ChatGPT</h2>
          <ol className="list-decimal pl-5 space-y-1 text-sm">
            <li>In ChatGPT, open Settings → Apps &amp; Connectors → Advanced and turn on developer mode.</li>
            <li>Create a connector named Spark with the connector URL and OAuth sign-in.</li>
            <li>Sign in to Spark, choose your brand and click Allow.</li>
          </ol>
          <p className="text-xs" style={meta}>
            On ChatGPT Business and Enterprise a workspace admin may need to allow custom connectors.
          </p>
        </section>

        <details className="spark-card p-5">
          <summary
            className="cursor-pointer flex items-center justify-between gap-3"
            style={{ listStyle: "none" }}
          >
            <div>
              <h2 className="text-base font-semibold m-0">What it can see</h2>
              <p className="text-xs mt-0.5 m-0" style={meta}>
                {WHAT_IT_CAN_READ.length} read-only datasets — approved recaps and brand metrics only, zero BA PII.
              </p>
            </div>
            <span className="text-xs font-medium shrink-0" style={meta}>
              View all {WHAT_IT_CAN_READ.length}
            </span>
          </summary>
          <div className="mt-4 space-y-3">
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2.5 text-xs m-0 p-0 list-none">
              {WHAT_IT_CAN_READ.map((t) => (
                <li
                  key={t.name}
                  className="pt-2.5"
                  style={{ borderTop: "1px solid var(--spark-hairline, var(--spark-border))" }}
                >
                  <span className="font-semibold block">{t.name}</span>
                  <span className="block mt-0.5 leading-relaxed" style={meta}>
                    {t.text}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs m-0 pt-2" style={meta}>
              Approved recaps only, the same numbers as your dashboard. Brand ambassadors&apos; names and
              personal details are never shared. Date ranges are limited to a year and lists to 50
              rows per request.
            </p>
          </div>
        </details>

        <section className="spark-card p-5 space-y-2">
          <h2 className="text-lg font-semibold">Rules</h2>
          <p className="text-sm" style={meta}>
            This connection is the only approved way to give an AI app, script or bot access to
            Spark. Copying your login token into other tools isn't allowed and may get access
            suspended. See the{" "}
            <Link to="/terms-of-service#automated-access" className="link link-primary">
              Terms of Service, section 7.1
            </Link>
            .
          </p>
        </section>
      </div>
    </Layout>
  );
}
