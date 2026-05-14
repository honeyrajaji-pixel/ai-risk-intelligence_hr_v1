"""CLI wrapper: fit SA macro -> KPI regression models (Phase 6).

Walks every `macro_kpi_links` row, fits an OLS regression of the KPI
on the macro driver (with lag selection + log-difference option),
writes back into the elasticity_fitted / fit_r2 / fit_sample_n /
fit_method columns.

Usage:
    python -m app.scripts.fit_kpi_macro_models
    python -m app.scripts.fit_kpi_macro_models --json
"""
from __future__ import annotations

import argparse
import json as _json

from app.core.database import SyncSessionLocal
from app.services.macro.kpi_fit import fit_all_macro_to_kpi


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--json", action="store_true",
                   help="Emit one JSON line per fit.")
    args = p.parse_args()

    db = SyncSessionLocal()
    try:
        results = fit_all_macro_to_kpi(db)
    finally:
        db.close()

    if args.json:
        for r in results:
            print(_json.dumps(r, default=str))
        return

    ok = [r for r in results if not r["skipped"]]
    sk = [r for r in results if r["skipped"]]
    print(f"Fitted: {len(ok)} | Skipped: {len(sk)} | Total: {len(results)}")
    if ok:
        ok.sort(key=lambda r: -r["r2"])
        print("\nTop 10 by R2:")
        for r in ok[:10]:
            print(f"  R2={r['r2']:.3f}  n={r['n_obs']:3d}  "
                  f"{r['macro_code']:18s} -> {r['kpi_slug']:30s} "
                  f"beta={r['elasticity_fitted']:+9.4f} lag={r['lag_months']}m")
    if sk:
        print("\nSkipped:")
        for r in sk:
            print(f"  {r['macro_code']} -> {r['kpi_slug']}  ({r['reason']})")


if __name__ == "__main__":
    main()
