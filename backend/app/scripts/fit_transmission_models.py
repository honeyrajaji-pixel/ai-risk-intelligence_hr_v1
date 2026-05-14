"""CLI wrapper: fit Global -> SA macro regression models (Phase 5).

Walks every `macro_links` edge where `driver.scope='global'` and
`target.scope='local'`, fits an OLS regression with lag selection +
log-difference transform option, writes back to `elasticity_fitted`,
`fit_r2`, `fit_sample_n`, `fit_method`, `last_fitted_at`.

Usage:
    python -m app.scripts.fit_transmission_models
    python -m app.scripts.fit_transmission_models --json   # machine-readable

Idempotent — re-running overwrites the prior fit. The curated
elasticities are untouched, so a `--with-fit` simulator run still
has the curated values to compare against.
"""
from __future__ import annotations

import argparse
import json as _json

from app.core.database import SyncSessionLocal
from app.services.macro.transmission_fit import fit_all_global_to_local


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--json", action="store_true",
                   help="Emit one JSON line per fit (for piping into reports).")
    args = p.parse_args()

    db = SyncSessionLocal()
    try:
        results = fit_all_global_to_local(db)
    finally:
        db.close()

    if args.json:
        for r in results:
            print(_json.dumps(r, default=str))
        return

    print(f"Fitted {len(results)} edges:")
    for r in results:
        if r["skipped"]:
            print(f"  SKIP  {r['driver_code']} -> {r['target_code']}  ({r['reason']})")
        else:
            print(f"  FIT   {r['driver_code']:25s} -> {r['target_code']:25s} "
                  f"R2={r['r2']:.3f} n={r['n_obs']} "
                  f"beta={r['elasticity_fitted']:+.4f} lag={r['lag_months']}m")


if __name__ == "__main__":
    main()
