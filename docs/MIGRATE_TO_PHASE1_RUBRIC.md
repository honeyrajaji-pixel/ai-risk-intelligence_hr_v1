# Migrating an existing Risk Nexus instance to Phase 1 (severity rubric + HITL)

This runbook covers moving a Risk Nexus instance that's been running on
`main` for a while to the `feature/domain-layer` branch — without losing
any of the risks it has accumulated.

`alembic upgrade head` handles schema, but several pieces of state changed
in this branch as **data**, not schema:

| What | Where it lives | Migrated by |
|---|---|---|
| New macro variables (`sarb_repo`, `sa_house_price_index`) | `macro_variables` table | step 1 of `sync_after_migration` |
| 8 new retail-cascade `macro_links` (Taylor rule, Phillips, etc.) | `macro_links` | step 1 |
| Insurance synthetic-anchored micros (motor / life / property) | code (`_TARGET_TO_ANCHOR`) | code pull |
| Card-spend-velocity KRI bands | `kri_thresholds` (via YAML seed) | step 3 |
| 3 new insurance KRI rows (`catastrophe_exposure`, `underwriting_margin`, `reinsurance_cost`) | `kri_thresholds` | step 4 |
| Direction corrections on 6 existing KRI rows | `kri_thresholds.direction` UPDATE | step 5 |
| Severity rubric breakdown + status on every risk | `risk_items.severity_breakdown_json` + `severity_status` | step 6 |
| 10y of macro_series_points (sarb_repo, hpi, etc.) | `macro_series_points` | step 7 (optional) |

The sync script (`backend/app/scripts/sync_after_migration.py`) runs all
of the above, idempotently. Re-running it on an already-synced system is a
no-op (~1 second).

---

## On the target system

```bash
# 1. Pull the branch
git fetch origin
git checkout feature/domain-layer
git pull

# 2. Bring the schema up to head
cd backend
python -m alembic upgrade head

# 3. Sync data — runs steps 1-6 by default
python -m app.scripts.sync_after_migration

# 4. (Optional) regenerate historical macro series — needed only if the
#    target system has no macro_series_points for sarb_repo / sa_hpi.
#    Slow on cold DB (10y monthly across ~13 variables).
python -m app.scripts.sync_after_migration --with-history
```

The script prints what it did at the end. A fresh system should see:

```
step 1 (macro graph reseed):       {'variables': 13, 'macro_links': 19, …}
step 2 (insurance baselines):      {'domain': 1, 'micros': 13, 'baselines': 13, 'kris': 13, …}
step 3 (phase 5 retail seeder):    {'ran': True}
step 4 (KRI thresholds seeder):    {'created': 3, 'skipped': 24}     # 3 new insurance rows
step 5 (KRI direction fixes):      {'updated': 6, 'already_correct': 0, 'skipped_missing': 0}
step 6 (severity rubric backfill): {'updated': N, 'queue': M, 'by_band': {…}}
```

The `updated` count in step 6 is the number of risks on that system that
got a rubric breakdown attached. The `queue` count is how many landed in
`pending_review` (severity ≥ 8) — those will show up in **Alerts &
Review → Severity Review Queue** in the UI.

## Re-running individual steps

If something failed mid-way (e.g. step 6 timed out on a system with
20k+ risks), re-run just that step:

```bash
python -m app.scripts.sync_after_migration --only 6
```

Step numbers are stable — see the script's docstring.

## Restart services after data sync

The CMD launchers haven't moved on `feature/domain-layer`:

```cmd
start "" /B cmd /c start_uvicorn.cmd
start "" /B cmd /c start_celery.cmd
start "" /B cmd /c start_frontend.cmd
```

Then open `http://localhost:3000/alerts` → **Severity Review Queue** tab to
see the rubric-flagged backlog.
