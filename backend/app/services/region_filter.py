"""Shared region filtering logic for all endpoints.

Supports comma-separated region values with OR logic:
  ?region=South Africa,Nigeria
  → matches risks that have EITHER "South Africa" OR "Nigeria" in regions_json
"""

from sqlalchemy import cast, String, or_


def apply_region_filter(query, model_class, region: str | None):
    """Apply region filter to a SQLAlchemy query.

    Args:
        query: The SQLAlchemy query to filter
        model_class: The model class that has `regions_json` column
        region: Comma-separated region string (e.g., "South Africa,Nigeria")

    Returns:
        The filtered query (unchanged if region is None/empty)
    """
    if not region:
        return query

    regions = [r.strip() for r in region.split(",") if r.strip()]
    if not regions:
        return query

    if len(regions) == 1:
        # Single region — simple contains
        return query.where(
            cast(model_class.regions_json, String).contains(regions[0])
        )

    # Multiple regions — OR logic
    conditions = [
        cast(model_class.regions_json, String).contains(r)
        for r in regions
    ]
    return query.where(or_(*conditions))


def region_cache_key(base_key: str, region: str | None) -> str:
    """Generate a region-aware cache key."""
    if region:
        # Normalize: sort regions for consistent cache keys
        regions = sorted(r.strip() for r in region.split(",") if r.strip())
        return f"{base_key}:region:{','.join(regions)}"
    return base_key
