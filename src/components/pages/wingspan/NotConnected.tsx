import React from "react";
import { Link } from "react-router";

export const WingspanNotConnected: React.FC<{ message: string }> = ({
  message,
}) => (
  <div
    className="spark-card p-8"
    style={{
      borderColor: "rgba(255,196,0,0.35)",
      background: "rgba(255,196,0,0.04)",
    }}
  >
    <div className="flex items-start gap-4 flex-wrap">
      <div className="flex-1 min-w-0">
        <p
          className="mono text-xs"
          style={{
            letterSpacing: "0.18em",
            color: "var(--spark-gold)",
          }}
        >
          WINGSPAN · NOT CONNECTED
        </p>
        <h2
          className="display text-2xl font-bold mt-1"
          style={{ letterSpacing: "-0.02em" }}
        >
          Connect Wingspan to see live data.
        </h2>
        <p
          className="mt-2 text-sm leading-relaxed"
          style={{ color: "var(--spark-text-secondary)" }}
        >
          Pay cycles and payments show here once Wingspan is connected for
          this workspace. Until then, approve hours and mark pay periods
          paid on the Timesheet.
        </p>
        <Link to="/timesheet" className="spark-btn-ghost inline-flex mt-3 no-underline">
          Open Timesheet
        </Link>
        <details className="mt-3">
          <summary
            className="text-xs cursor-pointer"
            style={{ color: "var(--spark-text-meta)" }}
          >
            Setup details for your developer
          </summary>
          <p
            className="mt-2 text-xs leading-relaxed"
            style={{ color: "var(--spark-text-meta)" }}
          >
            {message}
          </p>
        </details>
      </div>
    </div>
  </div>
);
