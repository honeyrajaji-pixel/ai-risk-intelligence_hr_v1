"""Intelligence briefing generation service."""

import structlog
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from collections import Counter

from sqlalchemy.orm import Session
from sqlalchemy import select, func, desc, cast, String

from app.models.risk import RiskItem
from app.models.alert import Alert, AlertStatus
from app.models.intelligence_brief import IntelligenceBrief
from app.services.region_filter import apply_region_filter
from app.services.macro.implications import (
    CATEGORY_TO_DOMAIN,
    cluster_is_sa_relevant,
    enrich_implications_with_quant_layers,
    generate_implications,
)

# Verticals we compute implications for on every cluster. Mirrors
# KNOWN_VERTICALS in implications.py but kept literal here so adding a
# vertical needs an explicit code change rather than a silent expansion.
_ENRICH_VERTICALS: tuple[str, ...] = ("insurance", "retail_banking")

logger = structlog.get_logger()


def _enrich_clusters_with_implications(
    clusters: list[dict],
    risks: list[RiskItem],
) -> None:
    """Attach Prism macro implications to SA-relevant clusters (in-place).

    Computes BOTH verticals' implications per cluster (insurance +
    retail_banking) and stores them under `drivers_by_vertical`. The
    legacy `drivers` field is also populated for backward compatibility
    — it holds the cluster's category-natural vertical's block (same
    behaviour as pre-multi-vertical).

    Non-SA clusters are skipped; the field is simply absent. Brief
    generation is already an offline job, so the 2x LLM cost for
    rule-less categories is acceptable. Rule-covered categories
    (climate/cyber/credit/fraud) avoid the LLM on at least one of the
    two vertical calls.
    """
    if not clusters:
        return
    risk_by_id = {str(r.id): r for r in risks}
    for cluster in clusters:
        if not cluster_is_sa_relevant(cluster):
            continue
        constituent = [
            risk_by_id[rid] for rid in cluster.get("risk_ids", []) if rid in risk_by_id
        ]

        # Compute one block per vertical. Each call is independent; a single
        # vertical failing must not block the other.
        drivers_by_vertical: dict[str, dict] = {}
        for vertical in _ENRICH_VERTICALS:
            try:
                block = generate_implications(
                    cluster,
                    constituent_risks=constituent,
                    vertical_override=vertical,
                )
            except Exception as exc:
                logger.error(
                    "cluster_implications_enrichment_failed",
                    cluster_title=cluster.get("title"),
                    vertical=vertical,
                    error=str(exc),
                )
                continue
            if block:
                # Phase 2 — augment with quantitative layers (structural +
                # analog + blend + confidence + LLM narrative). The legacy
                # direction/magnitude/rationale fields are preserved so
                # older readers keep working unchanged.
                try:
                    block = enrich_implications_with_quant_layers(
                        block, cluster, alpha=0.5, include_narrative=True,
                    )
                except Exception as exc:
                    logger.warning(
                        "prism_quant_enrich_block_failed",
                        cluster_title=cluster.get("title"),
                        vertical=vertical,
                        error=str(exc),
                    )
                drivers_by_vertical[vertical] = block

        if not drivers_by_vertical:
            continue

        # Legacy `drivers` = the category-natural vertical's block, so
        # pre-multi-vertical readers keep getting the same shape they
        # always did. Falls back to whatever block we have if the natural
        # vertical happens to have errored.
        category = (cluster.get("category") or "").lower()
        natural_vertical = CATEGORY_TO_DOMAIN.get(category, "insurance")
        legacy_drivers = (
            drivers_by_vertical.get(natural_vertical)
            or next(iter(drivers_by_vertical.values()))
        )

        cluster["macro_implications"] = {
            "region": "south_africa",
            "drivers": legacy_drivers,
            "drivers_by_vertical": drivers_by_vertical,
        }


def generate_intelligence_brief(db: Session, region: str | None = None, domain: str | None = None, days: int = 7) -> dict:
    """Generate an intelligence brief with clustering, trends, and narrative."""
    now = datetime.now(timezone.utc)
    week_ago = now - timedelta(days=days)

    # 1. Get recent risks (last 7 days)
    query = (
        select(RiskItem)
        .where(func.coalesce(RiskItem.published_at, RiskItem.created_at) >= week_ago)
        .order_by(desc(RiskItem.severity))
    )
    if region:
        query = apply_region_filter(query, RiskItem, region)
    risks = db.execute(query).scalars().all()

    # 2. Unacknowledged critical alerts in the window — scoped to region.
    #    We join to risk_items so the region filter on regions_json applies;
    #    status = NEW ensures we only surface alerts that genuinely need
    #    attention (acknowledged/resolved/escalated ones have already been
    #    handled by the risk team and shouldn't inflate the narrative).
    alert_query = (
        select(func.count(Alert.id))
        .join(RiskItem, Alert.risk_item_id == RiskItem.id)
        .where(Alert.created_at >= week_ago)
        .where(Alert.level == "critical")
        .where(Alert.status == AlertStatus.NEW)
    )
    if region:
        alert_query = apply_region_filter(alert_query, RiskItem, region)
    alert_count = db.execute(alert_query).scalar() or 0

    # 3. Cluster risks (tighter algorithm)
    clusters = _cluster_risks(risks)

    # 3b. Prism — attach macro driver implications to SA-relevant clusters.
    #     Re-computed on every brief regeneration so implications stay fresh
    #     with the cluster content.
    _enrich_clusters_with_implications(clusters, risks)

    # 4. Compute trends
    trends = _compute_trends(db, region=region, days=days)

    # 5. Generate narrative (story-driven)
    narrative = _generate_narrative(risks, clusters, trends, region, alert_count, days)

    # 6. Generate action items
    actions = _generate_actions(clusters, trends, alert_count, days)

    # 7. Domain variable impact summary (when domain is selected)
    domain_variable_summary = []
    if domain:
        mag_priority = {"high": 3, "medium": 2, "low": 1}
        variable_map = {}  # slug -> {count, magnitudes, directions, reasonings}
        for risk in risks:
            impacts = (risk.domain_impacts_json or {}).get(domain, [])
            for impact in impacts:
                slug = impact.get("variable", "")
                if not slug:
                    continue
                if slug not in variable_map:
                    variable_map[slug] = {
                        "variable": slug,
                        "name": slug.replace("_", " ").title(),
                        "signal_count": 0,
                        "magnitudes": [],
                        "directions": [],
                        "reasonings": [],
                    }
                v = variable_map[slug]
                v["signal_count"] += 1
                v["magnitudes"].append(impact.get("magnitude", "low"))
                v["directions"].append(impact.get("direction", "stable"))
                v["reasonings"].append(impact.get("reasoning", ""))

        # Compute dominant direction and magnitude per variable
        for slug, v in variable_map.items():
            v["dominant_magnitude"] = max(v["magnitudes"], key=lambda m: mag_priority.get(m, 0))
            dir_counts = Counter(v["directions"])
            v["dominant_direction"] = dir_counts.most_common(1)[0][0] if dir_counts else "stable"
            unique_reasons = list(dict.fromkeys(r for r in v["reasonings"] if r))[:2]
            v["summary"] = " ".join(unique_reasons) if unique_reasons else ""
            del v["magnitudes"], v["directions"], v["reasonings"]

        domain_variable_summary = sorted(
            variable_map.values(),
            key=lambda v: (mag_priority.get(v["dominant_magnitude"], 0), v["signal_count"]),
            reverse=True,
        )

    # 8. Upsert to table
    today = now.date()
    brief_date = datetime.combine(today, datetime.min.time()).replace(tzinfo=timezone.utc)

    existing = db.execute(
        select(IntelligenceBrief).where(IntelligenceBrief.brief_date == brief_date)
    ).scalar_one_or_none()

    if existing:
        existing.narrative = narrative
        existing.clusters_json = clusters
        existing.trends_json = trends
        existing.actions_json = actions
        existing.region_filter = region
    else:
        brief = IntelligenceBrief(
            id=uuid4(),
            brief_date=brief_date,
            narrative=narrative,
            clusters_json=clusters,
            trends_json=trends,
            actions_json=actions,
            region_filter=region,
        )
        db.add(brief)

    db.commit()

    logger.info(
        "intelligence_brief_generated",
        date=str(today),
        risk_count=len(risks),
        cluster_count=len(clusters),
        region=region,
    )

    return {
        "brief_date": str(today),
        "risk_count": len(risks),
        "critical_count": sum(1 for r in risks if r.severity >= 8),
        "cluster_count": len(clusters),
        "trend_categories": len(trends),
        "action_count": len(actions),
        "domain_variable_summary": domain_variable_summary,
    }


# ── Clustering ────────────────────────────────────────────────────

# Components emitted by the severity rubric. Order kept stable so the UI
# can render the breakdown in a consistent order across clusters.
_RUBRIC_COMPONENTS: tuple[str, ...] = (
    "category", "entities", "sentiment", "source", "geo", "time",
    "language_intensity",
)


def _aggregate_cluster_rubric(cluster_risks: list[RiskItem]) -> dict:
    """Aggregate per-factor rubric data across a cluster's member risks.

    Each risk's `severity_breakdown_json` (Phase 1 severity rubric) holds
    a per-factor score + rationale + source. We roll them up so the
    cluster card can show:

        category : {avg: 7.2, dominant: "operational",
                    top_contributors: [risk_id_a, risk_id_b]}
        entities : {avg: 8.4, anchor_entities: ["Russia","Ukraine"], ...}
        ...

    Returns an empty dict when no member risk has a rubric breakdown
    persisted (legacy data) so the UI can gracefully skip the section.
    """
    breakdowns: list[tuple[str, dict]] = []
    for cr in cluster_risks:
        b = getattr(cr, "severity_breakdown_json", None)
        if isinstance(b, dict) and b.get("components"):
            breakdowns.append((str(cr.id), b))
    if not breakdowns:
        return {}

    out: dict[str, dict] = {}
    for comp in _RUBRIC_COMPONENTS:
        per_risk: list[tuple[str, float, str]] = []  # (risk_id, score, source)
        for risk_id, b in breakdowns:
            entry = (b.get("components") or {}).get(comp)
            if isinstance(entry, dict) and "score" in entry:
                per_risk.append((
                    risk_id,
                    float(entry["score"]),
                    str(entry.get("source", "")),
                ))
        if not per_risk:
            continue

        scores = [s for _, s, _ in per_risk]
        avg = round(sum(scores) / len(scores), 2)
        # Top contributors = the 2 risks with the highest per-factor score.
        per_risk.sort(key=lambda t: t[1], reverse=True)
        top_contributors = [rid for rid, _, _ in per_risk[:2]]

        out[comp] = {
            "avg": avg,
            "n": len(per_risk),
            "top_contributors": top_contributors,
            "source_mix": dict(Counter(s for _, _, s in per_risk).most_common(3)),
        }

    # Freshness adjustment + final-band summary surfaced at the top of
    # the breakdown so the UI doesn't have to re-aggregate.
    freshness_adjs = [
        float(b.get("freshness_adj", 0.0))
        for _, b in breakdowns
        if isinstance(b.get("freshness_adj"), (int, float))
    ]
    final_scores = [
        float(b.get("final_score", 0.0))
        for _, b in breakdowns
        if isinstance(b.get("final_score"), (int, float))
    ]
    out["_summary"] = {
        "freshness_adj_avg": round(sum(freshness_adjs) / len(freshness_adjs), 2)
        if freshness_adjs else 0.0,
        "final_score_avg": round(sum(final_scores) / len(final_scores), 2)
        if final_scores else 0.0,
        "n_with_breakdown": len(breakdowns),
        "n_total": len(cluster_risks),
    }
    return out


def _llm_cluster_summary(
    cluster_risks: list[RiskItem],
    primary_category: str,
    top_entities: list[str],
    top_regions: list[str],
    severity_trend: str,
    fallback_title: str,
) -> tuple[str, str]:
    """Generate a theme_title (~6-10 words) + description (2-3 sentences)
    via the LLM. Falls back to (fallback_title, "") if the call fails.

    The LLM sees: top-5 risk titles by severity, primary category,
    top entities, top regions, severity trend. It does NOT see the
    severity breakdowns (kept separate so the title isn't biased by
    rubric scores). Cost is ~$0.0005/cluster on call_llm_complex,
    cached by caller because clusters are persisted in the brief blob.
    """
    try:
        from app.agents.llm import call_llm_complex
    except Exception as exc:
        logger.warning("llm_import_failed", exc_info=exc)
        return fallback_title, ""

    # Pull the top-5 constituent risk titles by severity for context.
    top_5 = sorted(cluster_risks, key=lambda r: r.severity, reverse=True)[:5]
    risk_titles_block = "\n".join(
        f"  - [sev={r.severity}] {r.title or ''}" for r in top_5
    )

    prompt = f"""You are summarising a cluster of related risk-news items
for a CRO dashboard.

You will return a JSON object with two fields:
- "theme_title": 6 to 10 words. Name the underlying THEME, not the most
  recent headline. Avoid event-specific verbs ("launches", "warns",
  "announces"); favour the noun phrase that names the structural issue
  ("Russia-Ukraine power infrastructure attacks", "Eskom grid
  reliability deterioration", "EM sovereign downgrade pressure").
  No quotation marks, no period at the end.
- "description": 2 to 3 sentences. Explain what links these risks,
  why the cluster matters, and what to watch. Plain prose, no bullets,
  no markdown.

Cluster metadata:
  - Primary category: {primary_category}
  - Top entities: {", ".join(top_entities) or "(none)"}
  - Top regions: {", ".join(top_regions) or "(none)"}
  - Severity trend: {severity_trend}
  - Member risk count: {len(cluster_risks)}

Top member risk titles (highest severity first):
{risk_titles_block}

Return ONLY the JSON object, nothing else."""

    try:
        # call_llm_complex returns the auto-parsed JSON dict directly
        # (or {"error": ..., "raw": ...} on parse failure).
        parsed = call_llm_complex(prompt)
        if not isinstance(parsed, dict) or "error" in parsed:
            logger.warning("llm_cluster_summary_failed", parsed=parsed)
            return fallback_title, ""
        theme = str(parsed.get("theme_title") or "").strip()
        desc = str(parsed.get("description") or "").strip()
        # Sanity guards so a misbehaving LLM doesn't produce garbage
        if 5 <= len(theme.split()) <= 14 and len(desc) >= 30:
            return theme, desc
        logger.warning(
            "llm_cluster_summary_invalid_shape",
            theme_words=len(theme.split()),
            desc_len=len(desc),
        )
    except Exception as exc:
        logger.warning("llm_cluster_summary_failed", error=str(exc))

    return fallback_title, ""


def _cluster_risks(risks: list[RiskItem]) -> list[dict]:
    """Cluster risks by shared (canonicalised) entities with adaptive thresholds.

    Improvements layered on top of the original entity-overlap rule:
      • Phase 1.3 — entity names are canonicalised via entity_normalizer
        before comparison ("Russian Federation" / "Kremlin" → "Russia")
      • Phase 1.5 — temporal coherence: pairing risks more than 21 days
        apart requires one extra shared entity, so stale signals don't get
        absorbed into fresh clusters
      • Phase 1.4 — per-member fit_score (shared / union with cluster
        centroid entities) so the UI can show how strong each risk's
        membership is

    Thresholds adapt to dataset size:
      large (50+):     3+ shared (or 2+ same-category)
      medium (10-49):  2+ shared (or 1+ same-category)
      small (<10):     1+ shared (or same category alone)

    Max 15 clusters returned, sorted by (max_severity, risk_count).
    """
    from app.services.entity_normalizer import canonicals

    clusters = []
    assigned: set[str] = set()
    total = len(risks)

    # Adaptive thresholds based on dataset size
    if total >= 50:
        min_shared_strict = 3
        min_shared_with_cat = 2
        min_cluster_size = 2
    elif total >= 10:
        min_shared_strict = 2
        min_shared_with_cat = 1
        min_cluster_size = 2
    else:
        min_shared_strict = 1
        min_shared_with_cat = 0  # same category alone is enough
        min_cluster_size = 1     # allow single-risk clusters for small datasets

    # Phase 1.5 — temporal coherence threshold. Pairing risks separated
    # by more than this many days requires one EXTRA shared entity than
    # the dataset-size thresholds above. Keeps month-old news from being
    # absorbed into a fresh cluster on a thin entity match.
    TEMPORAL_GAP_DAYS = 21

    # Phase 1.3 — build the entity index with canonicalised names. Same
    # alias (e.g. "Russian Federation" + "Kremlin") collapses to the
    # canonical "Russia" so entity-overlap thresholds bite correctly.
    risk_entity_map: dict[str, set[str]] = {}
    for risk in risks:
        raw_names = [e.get("name") for e in (risk.entities_json or []) if isinstance(e, dict)]
        risk_entity_map[str(risk.id)] = canonicals(raw_names)

    for i, risk in enumerate(risks):
        rid = str(risk.id)
        if rid in assigned:
            continue

        cluster_risks = [risk]
        assigned.add(rid)
        my_entities = set(risk_entity_map.get(rid, set()))

        for j, other in enumerate(risks):
            oid = str(other.id)
            if oid in assigned:
                continue

            other_entities = risk_entity_map.get(oid, set())
            shared = my_entities & other_entities
            shared_count = len(shared)

            same_category = risk.category == other.category

            # Phase 1.5 — temporal penalty. If the seed risk and candidate
            # are more than TEMPORAL_GAP_DAYS apart, require one extra
            # shared entity for both strict and same-category paths.
            penalty = 0
            if risk.created_at and other.created_at:
                gap_days = abs((other.created_at - risk.created_at).days)
                if gap_days > TEMPORAL_GAP_DAYS:
                    penalty = 1

            if (shared_count >= (min_shared_strict + penalty) or
                    (shared_count >= (min_shared_with_cat + penalty) and same_category)):
                cluster_risks.append(other)
                assigned.add(oid)
                my_entities = my_entities | other_entities

        # Skip clusters below minimum size
        if len(cluster_risks) < min_cluster_size:
            continue

        # Build cluster metadata
        all_entities: set[str] = set()           # canonical names
        all_entities_raw: set[str] = set()       # original (for legacy callers)
        all_regions: set[str] = set()
        severities = []
        categories = Counter()
        earliest = None
        latest = None

        for cr in cluster_risks:
            raw_names = [e.get("name") for e in (cr.entities_json or []) if isinstance(e, dict)]
            all_entities_raw.update(n for n in raw_names if n)
            all_entities.update(canonicals(raw_names))
            for r in (cr.regions_json or []):
                all_regions.add(r)
            severities.append(cr.severity)
            cat = cr.category.value if hasattr(cr.category, "value") else str(cr.category)
            categories[cat] += 1

            if cr.created_at:
                if earliest is None or cr.created_at < earliest:
                    earliest = cr.created_at
                if latest is None or cr.created_at > latest:
                    latest = cr.created_at

        max_sev = max(severities)
        avg_sev = round(sum(severities) / len(severities), 1)
        primary_category = categories.most_common(1)[0][0]

        # Phase 1.4 — per-member fit_score: Jaccard similarity between
        # each member's entities and the cluster centroid (the union of
        # all cluster entities). 1.0 = entities are entirely a subset of
        # the cluster; lower = peripheral fit. Surfaces as a "strong /
        # moderate / weak fit" badge in the UI so users can see which
        # risks are core to the cluster vs incidentally sharing entities.
        fit_scores: dict[str, float] = {}
        centroid = all_entities
        for cr in cluster_risks:
            member_ents = risk_entity_map.get(str(cr.id), set())
            if not member_ents or not centroid:
                fit_scores[str(cr.id)] = 0.0
                continue
            inter = len(member_ents & centroid)
            union = len(member_ents | centroid)
            fit_scores[str(cr.id)] = round(inter / union, 3) if union > 0 else 0.0

        # Phase 1.2 — aggregate severity_rubric breakdowns across members.
        # Each risk's severity_breakdown_json (when present) holds
        # per-factor scores + rationales. Roll them up so the cluster
        # card can show WHY severity is what it is, by factor, with
        # top-contributing risks per factor.
        rubric_breakdown = _aggregate_cluster_rubric(cluster_risks)

        # Determine severity trend (is this getting worse?)
        if len(cluster_risks) >= 3 and earliest and latest:
            mid = earliest + (latest - earliest) / 2
            early_sevs = [r.severity for r in cluster_risks if r.created_at and r.created_at < mid]
            late_sevs = [r.severity for r in cluster_risks if r.created_at and r.created_at >= mid]
            if early_sevs and late_sevs:
                early_avg = sum(early_sevs) / len(early_sevs)
                late_avg = sum(late_sevs) / len(late_sevs)
                if late_avg > early_avg + 0.5:
                    severity_trend = "escalating"
                elif late_avg < early_avg - 0.5:
                    severity_trend = "de-escalating"
                else:
                    severity_trend = "stable"
            else:
                severity_trend = "stable"
        else:
            severity_trend = "stable"

        # Generate a meaningful cluster title from the highest-severity risk
        top_risk = max(cluster_risks, key=lambda r: r.severity)
        title = top_risk.title
        if len(title) > 80:
            title = title[:77] + "..."

        # Build a short impact summary
        top_entities = sorted(all_entities, key=lambda e: e.lower())[:5]
        # Display list: top-3 regions, but bias toward regions that matter most
        # to matchers/governance (e.g. "South Africa" on a SA brief). Without
        # this, alphabetical top-3 can drop SA if the cluster also spans
        # "Africa"/"EU"/"Emerging Markets"/"Global"/"India" — causing the
        # Prism framework matcher to silently skip the cluster.
        PRIORITY_REGIONS = {"South Africa"}
        prioritised = [r for r in sorted(all_regions) if r in PRIORITY_REGIONS]
        remaining = [r for r in sorted(all_regions) if r not in PRIORITY_REGIONS]
        top_regions = (prioritised + remaining)[:3]
        impact = f"Affects {', '.join(top_entities[:3])}"
        if top_regions and top_regions != ["Global"]:
            impact += f" in {', '.join(top_regions[:2])}"

        # Phase 1.1 — LLM-generated theme + description (replaces the
        # truncated top-risk-title hack). Falls back to the legacy title
        # if the LLM call fails so the cluster always has something to show.
        theme_title, description = _llm_cluster_summary(
            cluster_risks=cluster_risks,
            primary_category=primary_category,
            top_entities=top_entities[:5],
            top_regions=top_regions,
            severity_trend=severity_trend,
            fallback_title=title,
        )

        clusters.append({
            # `title` stays as the legacy (truncated) top-risk title so
            # any downstream caller that depends on it doesn't break.
            "title": title,
            # New fields: theme_title is the LLM-generated theme name;
            # description is the 2-3 sentence explainer. The UI prefers
            # theme_title over title when present.
            "theme_title": theme_title,
            "description": description,
            "category": primary_category,
            "risk_count": len(cluster_risks),
            "max_severity": max_sev,
            "avg_severity": avg_sev,
            "severity_trend": severity_trend,
            "risk_ids": [str(r.id) for r in cluster_risks],
            # Phase 1.4 — per-member fit score keyed by risk_id (str).
            # Frontend uses it to badge members as strong/moderate/weak fit.
            "fit_scores": fit_scores,
            "entities": list(top_entities),
            "regions": list(top_regions),
            # Full region set — used by the Prism framework matcher and any
            # governance drilldown that needs to know every jurisdiction
            # represented, not just the first three alphabetically.
            "all_regions": sorted(all_regions),
            "impact": impact,
            # Phase 1.2 — rubric_breakdown aggregates the 6-factor severity
            # rubric across the cluster's members. Each factor carries the
            # avg score, the dominant value (if applicable), and the IDs of
            # the top 2-3 contributing risks. Surfaces in the UI so a 8.7
            # max_severity isn't a black box.
            "rubric_breakdown": rubric_breakdown,
            "first_seen": str(earliest) if earliest else None,
            "latest": str(latest) if latest else None,
        })

    # Sort by max severity, then by risk count
    clusters.sort(key=lambda c: (c["max_severity"], c["risk_count"]), reverse=True)
    return clusters[:15]  # Top 15 clusters only


# ── Trends ────────────────────────────────────────────────────────

def _compute_trends(db: Session, region: str | None = None, days: int = 7) -> dict:
    """Compare this period's category counts vs the previous period."""
    now = datetime.now(timezone.utc)
    this_week_start = now - timedelta(days=days)
    last_week_start = now - timedelta(days=days * 2)

    def count_by_category(start: datetime, end: datetime) -> dict[str, int]:
        effective_date = func.coalesce(RiskItem.published_at, RiskItem.created_at)
        query = (
            select(RiskItem.category, func.count(RiskItem.id))
            .where(effective_date >= start, effective_date < end)
            .group_by(RiskItem.category)
        )
        if region:
            query = apply_region_filter(query, RiskItem, region)
        return {
            row[0].value if hasattr(row[0], "value") else str(row[0]): row[1]
            for row in db.execute(query).all()
        }

    this_week = count_by_category(this_week_start, now)
    last_week = count_by_category(last_week_start, this_week_start)

    trends: dict[str, dict] = {}
    for cat in set(this_week) | set(last_week):
        tw, lw = this_week.get(cat, 0), last_week.get(cat, 0)
        if lw == 0:
            direction = "new" if tw > 0 else "stable"
            pct = 0
        else:
            pct = round(((tw - lw) / lw) * 100)
            direction = "up" if pct > 10 else "down" if pct < -10 else "stable"
        trends[cat] = {
            "this_week": tw,
            "last_week": lw,
            "change_pct": pct,
            "direction": direction,
        }

    return trends


# ── Narrative ─────────────────────────────────────────────────────

def _generate_narrative(
    risks: list[RiskItem],
    clusters: list[dict],
    trends: dict,
    region: str | None,
    alert_count: int,
    days: int = 7,
) -> str:
    """Generate a story-driven narrative, not just stats."""
    region_label = f" ({region})" if region else ""
    total = len(risks)
    period = f"past {days} days" if days != 1 else "past 24 hours"

    if total == 0:
        return f"No significant risks detected in the {period}{region_label}. All monitored categories are stable."

    # Category breakdown
    cat_counts: dict[str, int] = {}
    for r in risks:
        cat = r.category.value if hasattr(r.category, "value") else str(r.category)
        cat_counts[cat] = cat_counts.get(cat, 0) + 1
    top_cat = max(cat_counts, key=cat_counts.get)

    severities = [r.severity for r in risks]
    avg_sev = round(sum(severities) / len(severities), 1)
    critical_count = sum(1 for s in severities if s >= 8)

    # Trending analysis
    trending_up = [cat for cat, t in trends.items() if t["direction"] == "up"]
    trending_down = [cat for cat, t in trends.items() if t["direction"] == "down"]

    # Escalating clusters
    escalating = [c for c in clusters if c.get("severity_trend") == "escalating"]

    # Build narrative paragraphs
    parts = []

    # Opening: overall picture
    parts.append(
        f"**Weekly Risk Intelligence Brief{region_label}**\n\n"
        f"Over the {period}, the platform identified **{total} risks** across "
        f"**{len(clusters)} threat clusters**. Average severity stands at **{avg_sev}/10** "
        f"with **{critical_count} critical-severity items** requiring immediate attention"
        f"{f', and **{alert_count} unacknowledged critical alerts** open in the queue' if alert_count > 0 else ''}."
    )

    # Key concern: top cluster
    if clusters:
        top = clusters[0]
        parts.append(
            f"\n\n**Priority Concern:** {top['title']} "
            f"(severity **{top['max_severity']}/10**, {top['risk_count']} related signals). "
            f"{top.get('impact', '')}."
        )

    # Escalation warning
    if escalating:
        esc_names = [c["title"][:50] for c in escalating[:3]]
        parts.append(
            f"\n\n**Escalating Threats:** {len(escalating)} cluster(s) show increasing severity over the period"
            f" \u2014 {', '.join(esc_names)}. These warrant close monitoring."
        )

    # Trend summary
    if trending_up:
        parts.append(
            f"\n\n**Trending Up:** {', '.join(trending_up)} risks are increasing week-over-week."
        )
    if trending_down:
        parts.append(
            f" **Improving:** {', '.join(trending_down)} risks are declining."
        )

    return "".join(parts)


# ── Actions ───────────────────────────────────────────────────────

def _generate_actions(
    clusters: list[dict],
    trends: dict,
    alert_count: int,
    days: int = 7,
) -> list[dict]:
    """Generate prioritised, specific action items."""
    period = f"past {days} days" if days != 1 else "past 24 hours"
    actions: list[dict] = []

    # Action 1-3: From top clusters
    for cluster in clusters[:3]:
        sev = cluster["max_severity"]
        cat = cluster["category"]
        entities = cluster.get("entities", [])[:3]
        entities_text = ", ".join(entities) if entities else "affected entities"
        trend = cluster.get("severity_trend", "stable")
        regions = cluster.get("regions", [])[:2]
        region_text = f" in {', '.join(regions)}" if regions and regions != ["Global"] else ""

        if sev >= 8:
            urgency = "URGENT"
            action = (
                f"Escalate {cat} risk cluster to senior management: "
                f"\"{cluster['title'][:60]}\" (severity {sev}/10, "
                f"{cluster['risk_count']} signals). "
                f"Review exposure to {entities_text}{region_text}."
            )
        elif sev >= 6:
            urgency = "REVIEW"
            escalating_note = " Severity is escalating." if trend == "escalating" else ""
            action = (
                f"Conduct detailed assessment of {cat} risks involving {entities_text}{region_text}. "
                f"{cluster['risk_count']} related signals identified.{escalating_note}"
            )
        else:
            urgency = "MONITOR"
            action = (
                f"Add {cat} risks for {entities_text}{region_text} to monitoring watchlist. "
                f"{cluster['risk_count']} signals at moderate severity."
            )

        actions.append({
            "urgency": urgency,
            "text": action,
            "cluster_title": cluster["title"],
            "category": cat,
            "severity": sev,
            "risk_count": cluster["risk_count"],
            "risk_ids": cluster.get("risk_ids", []),
        })

    # Action 4: From trending categories
    trending_up = [(cat, t) for cat, t in trends.items() if t["direction"] == "up"]
    trending_up.sort(key=lambda x: x[1]["change_pct"], reverse=True)
    if trending_up:
        cat, t = trending_up[0]
        actions.append({
            "urgency": "REVIEW",
            "text": (
                f"Investigate rising {cat} risk volume: "
                f"{t['this_week']} risks this week vs {t['last_week']} last week "
                f"(+{t['change_pct']}%). Determine if this reflects a systemic shift."
            ),
            "category": cat,
            "severity": 0,
            "risk_count": t["this_week"],
            "risk_ids": [],
        })

    # Action 5: Alert management
    if alert_count > 0:
        actions.append({
            "urgency": "REVIEW" if alert_count < 5 else "URGENT",
            "text": (
                f"Triage {alert_count} critical alert(s) from the {period}. "
                f"Ensure all are acknowledged and assigned for investigation."
            ),
            "category": "alerts",
            "severity": 0,
            "risk_count": alert_count,
            "risk_ids": [],
        })

    return actions
