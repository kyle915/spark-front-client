/**
 * Route-aware starter prompts for the docked Ask Spark side-panel so opening
 * Ask Spark from any tab immediately offers high-signal questions for that view.
 */
export function routeAskSparkPrompts(
  pathname: string,
  isClient: boolean,
): readonly string[] {
  const clean = (pathname || "/").split("?")[0].replace(/\/+$/, "") || "/";

  if (clean === "/brand-kit") {
    return [
      "What are the most common shopper objections we should address in our FAQs?",
      "Which active SKUs have the lowest conversion or need sharper talking points?",
      "Summarize recent field pricing observations compared to our target MSRP",
    ];
  }

  if (clean === "/reports/sku-scorecard") {
    return [
      "Compare our top flavors by units per demo and conversion rate",
      "What are shoppers saying about taste and pricing across our SKUs?",
      "Which retail chains are driving the strongest SKU velocity?",
    ];
  }

  if (clean === "/inventory" || clean === "/storage" || clean === "/sample-stock") {
    return [
      "Which markets have less than 2 weeks of sample stock runway?",
      "Summarize our current sample stock levels against upcoming scheduled demos",
      "Which markets need a sample replenishment shipment first?",
    ];
  }

  if (clean === "/rebates" || clean === "/reports/rebates") {
    return [
      "Summarize our active consumer rebate campaigns, redemptions, and budget utilization",
      "Which rebate campaigns are approaching their budget cap?",
      "Compare rebate redemptions across retailers this quarter",
    ];
  }

  if (clean === "/plans" || clean.startsWith("/plans/")) {
    return [
      "How are our active activation plans pacing against event and budget targets?",
      "Which markets in our active plans need more bookings to stay on track?",
      "Compare conversion and samples per event across our active plans",
    ];
  }

  if (clean === "/field-marketing" || clean.startsWith("/field-marketing/")) {
    return [
      "Summarize our field marketing plan pacing by market and tactic",
      "Which field marketing drafts still need to be submitted or booked?",
      "Compare shopper engagements across field activations and retail demos",
    ];
  }

  if (clean === "/shelf-voice") {
    return [
      "Which stores had missing price tags or MSRP price drift this period?",
      "Where are competitor mentions or promos rising fastest by market?",
      "Which doors had out-of-stock shelf readings or low facings?",
    ];
  }

  if (
    clean === "/reports" ||
    clean.startsWith("/reports/") ||
    clean === "/buyer-report" ||
    clean === "/retailer-pos" ||
    clean === "/roi-pacing" ||
    clean === "/demo-costs"
  ) {
    return [
      "Which stores dropped in samples or units vs last period?",
      "Compare our repeat-visit cohort lift across visit 1, 2, and 3+ stores",
      "Rank our top 10 stores and SKUs by conversion rate and units sold",
    ];
  }

  if (clean === "/upcoming" || clean.startsWith("/upcoming/") || clean === "/calendar") {
    return [
      "Which upcoming activations still need attention or addresses?",
      "Summarize our scheduled footprint over the next 14 days by market",
      "Which high-performing stores have no upcoming visits booked?",
    ];
  }

  if (clean === "/my-approvals") {
    return [
      "Which activation requests are still waiting for a decision?",
      "Group our pending requests by market and date",
      "How did past demos do at the stores with pending requests?",
    ];
  }

  if (
    clean.startsWith("/recaps") ||
    clean.startsWith("/custom-recap") ||
    clean.startsWith("/recap/") ||
    clean === "/approvals" ||
    clean.startsWith("/photos")
  ) {
    return [
      "Summarize the top shopper objections and positive feedback from recent recaps",
      "Which recent recaps had the strongest units sold per hour?",
      "Spot any recurring store execution or stockout issues across recent recaps",
    ];
  }

  if (clean === "/account-map" || clean.startsWith("/store/")) {
    return [
      "Plan next month's 15-store demo wave",
      "Which high-velocity stores haven't been activated in the last 45 days?",
      "Group our top stores by market for back-to-back weekend routing",
    ];
  }

  return isClient
    ? [
        "Summarize this month's sampling, units sold, and conversion highlights",
        "Which SKUs and repeat-visit stores are driving our strongest lift?",
        "Check our sample stock runway and active rebate budget pacing",
      ]
    : [
        "Which brands have unstaffed shifts coming up this weekend?",
        "Show SLA breaches over 72h across all brands right now",
        "Which markets have less than 2 weeks of sample stock or overdue demo kits?",
      ];
}

/**
 * Route-aware Spark Help starter prompts, cleanly tailored by Client vs. Admin.
 */
export function routeSparkHelpPrompts(
  pathname: string,
  isClient: boolean,
): readonly string[] {
  const clean = (pathname || "/").split("?")[0].replace(/\/+$/, "") || "/";

  if (clean === "/demo-costs" || clean === "/roi-pacing") {
    return [
      "How do I set up demo costs and provider rate agreements?",
      "How does Budget Pacing calculate projected spend?",
      "How do I connect Claude or ChatGPT via Spark MCP?",
    ];
  }
  if (clean === "/brand-kit") {
    return [
      "What are the most common shopper objections we should address in our FAQs?",
      "Which active SKUs have the lowest conversion or need sharper talking points?",
      "Summarize recent field pricing observations compared to our target MSRP",
    ];
  }

  if (clean === "/reports/sku-scorecard") {
    return [
      "Compare our top flavors by units per demo and conversion rate",
      "What are shoppers saying about taste and pricing across our SKUs?",
      "Which retail chains are driving the strongest SKU velocity?",
    ];
  }

  if (clean === "/inventory" || clean === "/storage" || clean === "/sample-stock") {
    return [
      "Which markets have less than 2 weeks of sample stock runway?",
      "Summarize our current sample stock levels against upcoming scheduled demos",
      "Which markets need a sample replenishment shipment first?",
    ];
  }

  if (clean === "/rebates" || clean === "/reports/rebates") {
    return [
      "Summarize our active consumer rebate campaigns, redemptions, and budget utilization",
      "Which rebate campaigns are approaching their budget cap?",
      "Compare rebate redemptions across retailers this quarter",
    ];
  }

  if (clean === "/plans" || clean.startsWith("/plans/")) {
    return [
      "How are our active activation plans pacing against event and budget targets?",
      "Which markets in our active plans need more bookings to stay on track?",
      "Compare conversion and samples per event across our active plans",
    ];
  }

  if (clean === "/field-marketing" || clean.startsWith("/field-marketing/")) {
    return [
      "Summarize our field marketing plan pacing by market and tactic",
      "Which field marketing drafts still need to be submitted or booked?",
      "Compare shopper engagements across field activations and retail demos",
    ];
  }

  if (clean === "/shelf-voice") {
    return [
      "How does MSRP price drift and Shelf OSA auditing work?",
      "How do I save a filter slice and schedule Friday digests?",
      "How do I set up shelf.oos_detected webhooks?",
    ];
  }
  if (clean === "/buyer-report" || clean === "/retailer-pos") {
    return [
      "How do I export a buyer pack as PowerPoint (.pptx)?",
      "How does Retailer POS CSV velocity lift matching work?",
      "How do I schedule automated Friday broker digest emails?",
    ];
  }
  if (clean === "/ai-connector") {
    return [
      "How do I connect Claude or ChatGPT to Spark MCP?",
      "How do I set up and verify HMAC-SHA256 outbound webhooks?",
      "What events trigger Spark webhooks?",
    ];
  }
  if (!isClient && clean === "/chat") {
    return [
      "How do AI draft replies and Teach Spark work in Chat?",
      "How do I filter exceptions and MSRP drift in Shelf & Voice?",
      "How do I export a buyer pack as PowerPoint (.pptx)?",
    ];
  }
  return isClient
    ? [
        "How does this page work?",
        "How do I export a buyer pack as PowerPoint (.pptx)?",
        "How do I set up Friday broker digests or Zapier webhooks?",
      ]
    : [
        "How does this page work?",
        "How do I use the Missing Recaps and Recap Flag views?",
        "How do I preview the admin Sample Brand Sandbox?",
      ];
}

/**
 * Concise, human-readable page label displayed inside the floating Ask Spark
 * pop-up header so users immediately see the active context.
 */
export function routeContextLabel(pathname: string): string {
  const clean = (pathname || "/").split("?")[0].replace(/\/+$/, "") || "/";
  if (clean === "/" || clean === "/client-dashboard") return "Dashboard";
  if (clean === "/shelf-voice") return "Shelf & Voice";
  if (clean === "/buyer-report") return "Buyer Report";
  if (clean === "/retailer-pos") return "Retailer POS";
  if (clean === "/roi-pacing") return "Budget Pacing";
  if (clean === "/demo-costs") return "Demo Costs";
  if (clean === "/reports/sku-scorecard") return "SKU Scorecard";
  if (clean === "/reports/rebates" || clean === "/rebates") return "Rebates";
  if (clean === "/sample-stock") return "Sample Stock";
  if (clean === "/brand-kit") return "Brand Kit";
  if (clean === "/reports" || clean.startsWith("/reports/")) return "Reports & ROI";
  if (clean === "/account-map") return "Account Map";
  if (clean.startsWith("/store/")) return "Store Profile";
  if (clean === "/upcoming" || clean.startsWith("/upcoming/") || clean === "/calendar") {
    return "Schedule";
  }
  if (clean === "/today") return "Today";
  if (clean.startsWith("/recaps") || clean.startsWith("/custom-recap") || clean.startsWith("/recap/")) {
    return "Recaps";
  }
  if (clean.startsWith("/photos") || clean === "/photo-wall") return "Photos";
  if (clean === "/my-approvals" || clean === "/approvals") return "Approvals";
  if (clean.startsWith("/requests")) return "Requests";
  if (clean === "/ai-connector") return "AI Connector";
  if (clean === "/setup-guide") return "Setup Guide";
  if (clean === "/chat") return "Chat";
  if (clean === "/help-knowledge") return "Help Knowledge";
  if (clean === "/finance-queue") return "Finance Queue";
  if (clean === "/imports") return "Provider Imports";
  if (clean === "/workspace") return "Workspace";
  if (clean === "/plans" || clean.startsWith("/plans/")) return "Plans";
  if (clean === "/field-marketing" || clean.startsWith("/field-marketing/")) {
    return "Field Marketing";
  }
  return "Spark";
}
