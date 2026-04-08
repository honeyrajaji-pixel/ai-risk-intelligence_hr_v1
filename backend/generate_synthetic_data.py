"""Generate synthetic CSV datasets for internal risk signals."""

import pandas as pd
import numpy as np
from datetime import datetime, timedelta
import random

np.random.seed(42)
random.seed(42)

base_date = datetime(2026, 3, 1)

# 1. Model Monitoring KPIs
models = [
    ("credit_score_v3", "Credit Scoring Model v3"),
    ("pd_model_corp", "PD Model Corporate"),
    ("lgd_residential", "LGD Residential Mortgages"),
    ("fraud_detection_v2", "Fraud Detection Model v2"),
    ("ead_model_sme", "EAD Model SME"),
]
kpis = [
    ("psi", 0.20, 0.05, 0.30),
    ("auc", 0.70, 0.60, 0.95),
    ("gini", 0.40, 0.30, 0.80),
    ("ks_stat", 0.30, 0.20, 0.60),
    ("accuracy", 0.85, 0.70, 0.98),
]
rows = []
for day in range(10):
    ts = base_date + timedelta(days=day)
    for model_id, model_name in models:
        for kpi_name, threshold, kmin, kmax in kpis:
            val = round(np.random.uniform(kmin, kmax), 3)
            if kpi_name == "psi":
                status = "breach" if val > threshold else ("warning" if val > threshold * 0.9 else "normal")
            else:
                status = "breach" if val < threshold else "normal"
            rows.append({
                "timestamp": ts.strftime("%Y-%m-%dT%H:%M:%S"),
                "model_id": model_id,
                "model_name": model_name,
                "kpi_name": kpi_name,
                "kpi_value": val,
                "threshold": threshold,
                "status": status,
                "drift_score": round(np.random.uniform(0.01, 0.25), 3),
            })
pd.DataFrame(rows).to_csv("data/synthetic/model_monitoring_kpis.csv", index=False)
print(f"model_monitoring_kpis.csv: {len(rows)} rows")

# 2. Fraud Alerts
alert_types = ["unusual_transaction_pattern", "synthetic_identity", "account_takeover",
               "money_laundering", "card_fraud", "insider_trading"]
segments = ["retail", "corporate", "sme", "private_banking"]
regions = ["EU", "US", "UK", "APAC"]
descriptions = [
    "Multiple high-value transfers to new beneficiaries within 24 hours",
    "Account opened with synthetic identity documents detected by AI screening",
    "Unusual login pattern followed by immediate wire transfer",
    "Structured transactions below reporting threshold detected",
    "Card-not-present fraud pattern across multiple merchants",
    "Suspicious trading activity ahead of market announcement",
]
rows = []
for i in range(50):
    ts = base_date + timedelta(hours=random.randint(0, 240))
    rows.append({
        "timestamp": ts.strftime("%Y-%m-%dT%H:%M:%S"),
        "alert_id": f"FRD-2026-{i+1:05d}",
        "alert_type": random.choice(alert_types),
        "customer_segment": random.choice(segments),
        "amount_eur": round(random.uniform(1000, 5000000), 2),
        "risk_score": round(random.uniform(0.3, 0.99), 2),
        "region": random.choice(regions),
        "description": random.choice(descriptions),
        "status": random.choice(["open", "investigating", "closed"]),
    })
pd.DataFrame(rows).to_csv("data/synthetic/fraud_alerts.csv", index=False)
print(f"fraud_alerts.csv: {len(rows)} rows")

# 3. Credit Metrics
portfolios = ["corporate_lending", "sme_lending", "residential_mortgages",
              "consumer_credit", "trade_finance"]
rows = []
for day in range(10):
    dt = base_date + timedelta(days=day)
    for portfolio in portfolios:
        rows.append({
            "date": dt.strftime("%Y-%m-%d"),
            "portfolio": portfolio,
            "pd_avg": round(np.random.uniform(0.008, 0.06), 4),
            "lgd_avg": round(np.random.uniform(0.20, 0.55), 3),
            "exposure_eur": round(np.random.uniform(500_000_000, 10_000_000_000), 0),
            "npls_ratio": round(np.random.uniform(0.01, 0.06), 4),
            "provision_coverage": round(np.random.uniform(0.55, 0.85), 3),
            "concentration_hhi": round(np.random.uniform(0.04, 0.15), 4),
            "watchlist_count": random.randint(2, 30),
        })
pd.DataFrame(rows).to_csv("data/synthetic/credit_metrics.csv", index=False)
print(f"credit_metrics.csv: {len(rows)} rows")

# 4. Data Quality Scores
systems = [
    ("core_banking", ["customer_master", "account_ledger", "transaction_log"]),
    ("risk_datamart", ["exposure_daily", "collateral_values", "rating_history"]),
    ("payment_gateway", ["payment_orders", "settlement_records"]),
]
rows = []
for day in range(10):
    ts = base_date + timedelta(days=day, hours=6)
    for system, tables in systems:
        for table in tables:
            score = round(np.random.uniform(0.80, 0.99), 3)
            rows.append({
                "timestamp": ts.strftime("%Y-%m-%dT%H:%M:%S"),
                "system_name": system,
                "table_name": table,
                "completeness": round(np.random.uniform(0.90, 1.0), 3),
                "accuracy": round(np.random.uniform(0.88, 0.99), 3),
                "timeliness_hours": round(np.random.uniform(0.5, 8.0), 1),
                "consistency": round(np.random.uniform(0.85, 0.99), 3),
                "overall_score": score,
                "anomaly_flag": score < 0.88,
            })
pd.DataFrame(rows).to_csv("data/synthetic/data_quality_scores.csv", index=False)
print(f"data_quality_scores.csv: {len(rows)} rows")

# 5. Operational Incidents
categories = ["system_outage", "data_breach", "process_failure",
              "third_party_failure", "human_error", "compliance_breach"]
systems_affected = ["core_banking", "payment_gateway", "trading_platform",
                    "customer_portal", "risk_engine", "data_warehouse"]
root_causes = ["hardware_failure", "software_bug", "network_issue",
               "database_failover", "configuration_error", "capacity_exceeded", "vendor_issue"]
impacts = [
    "Payment processing delayed affecting customer transactions",
    "Temporary loss of access to risk reporting dashboard",
    "Data feed interruption from external market data provider",
    "Customer-facing portal unavailable during maintenance window",
    "Batch processing failure causing delayed risk calculations",
    "Unauthorized access attempt detected and blocked",
]
rows = []
for i in range(30):
    ts = base_date + timedelta(hours=random.randint(0, 240))
    rows.append({
        "timestamp": ts.strftime("%Y-%m-%dT%H:%M:%S"),
        "incident_id": f"OPS-2026-{i+1:04d}",
        "category": random.choice(categories),
        "system_affected": random.choice(systems_affected),
        "severity": random.choice(["low", "medium", "high", "critical"]),
        "duration_minutes": random.randint(5, 480),
        "impact_description": random.choice(impacts),
        "root_cause": random.choice(root_causes),
        "resolved": random.choice([True, True, True, False]),
    })
pd.DataFrame(rows).to_csv("data/synthetic/operational_incidents.csv", index=False)
print(f"operational_incidents.csv: {len(rows)} rows")

print("\nAll synthetic data generated successfully!")
