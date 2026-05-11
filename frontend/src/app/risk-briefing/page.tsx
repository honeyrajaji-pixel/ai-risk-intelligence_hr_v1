import { redirect } from "next/navigation";

/**
 * /risk-briefing is now a route group, not a single page.
 *
 * Default landing is "Recent Trends" (the executive-friendly view). The
 * sibling "Clustering for Risk" page lives at /risk-briefing/clustering.
 *
 * This redirect preserves any inbound link or bookmark that still points
 * at /risk-briefing.
 */
export default function RiskBriefingIndexRedirect() {
  redirect("/risk-briefing/recent-trends");
}
