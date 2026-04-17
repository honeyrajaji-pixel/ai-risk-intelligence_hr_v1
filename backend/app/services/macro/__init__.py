"""Macro shock simulator service package.

Layout:
    sources/           Real-data adapters (Yahoo, SARB, StatsSA, manual)
    seeder.py          YAML seed loader (idempotent)
    fitter.py          OLS elasticity fitting from historical series
    simulator.py       Multi-period topological cascade
    kri_eval.py        Projected-KRI threshold evaluator
"""
