"""CSV upload parser and validator for internal risk signals."""

import io
import structlog
import pandas as pd
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.models.signal import RawSignal, SignalSource
from app.ingestion.deduplicator import compute_content_hash, signal_exists

logger = structlog.get_logger()

# Expected columns per signal type
SCHEMA_MAP = {
    "model_monitoring": {
        "required": ["timestamp", "model_id", "kpi_name", "kpi_value"],
        "title_template": "Model {model_id}: {kpi_name} = {kpi_value} ({status})",
        "content_template": "Model monitoring alert for {model_name} ({model_id}). "
                           "KPI '{kpi_name}' measured at {kpi_value} (threshold: {threshold}). "
                           "Status: {status}. Drift score: {drift_score}.",
    },
    "fraud_alerts": {
        "required": ["timestamp", "alert_id", "alert_type", "risk_score"],
        "title_template": "Fraud Alert {alert_id}: {alert_type}",
        "content_template": "Fraud alert {alert_id} of type '{alert_type}' in {customer_segment} segment. "
                           "Amount: EUR {amount_eur}. Risk score: {risk_score}. Region: {region}. "
                           "Details: {description}",
    },
    "credit_metrics": {
        "required": ["date", "portfolio", "pd_avg", "npls_ratio"],
        "title_template": "Credit Metrics: {portfolio} - PD: {pd_avg}, NPL: {npls_ratio}",
        "content_template": "Credit risk metrics for portfolio '{portfolio}' on {date}. "
                           "Average PD: {pd_avg}, LGD: {lgd_avg}. Exposure: EUR {exposure_eur}. "
                           "NPL ratio: {npls_ratio}. Provision coverage: {provision_coverage}. "
                           "Watchlist count: {watchlist_count}. HHI: {concentration_hhi}.",
    },
    "data_quality": {
        "required": ["timestamp", "system_name", "table_name", "overall_score"],
        "title_template": "Data Quality: {system_name}/{table_name} - Score: {overall_score}",
        "content_template": "Data quality report for {system_name}.{table_name}. "
                           "Completeness: {completeness}, Accuracy: {accuracy}, "
                           "Timeliness: {timeliness_hours}h, Consistency: {consistency}. "
                           "Overall score: {overall_score}. Anomaly: {anomaly_flag}.",
    },
    "operational_incidents": {
        "required": ["timestamp", "incident_id", "category", "severity"],
        "title_template": "Incident {incident_id}: {category} ({severity})",
        "content_template": "Operational incident {incident_id} - Category: {category}. "
                           "Severity: {severity}. System: {system_affected}. "
                           "Duration: {duration_minutes} minutes. "
                           "Impact: {impact_description}. Root cause: {root_cause}. "
                           "Resolved: {resolved}.",
    },
}


def validate_csv(content: bytes, signal_type: str) -> tuple[pd.DataFrame | None, str | None]:
    """Validate CSV content against expected schema."""
    if signal_type not in SCHEMA_MAP:
        return None, f"Unknown signal type: {signal_type}. Valid: {list(SCHEMA_MAP.keys())}"

    schema = SCHEMA_MAP[signal_type]

    try:
        df = pd.read_csv(io.BytesIO(content))
    except Exception as e:
        return None, f"Failed to parse CSV: {str(e)}"

    missing_cols = [col for col in schema["required"] if col not in df.columns]
    if missing_cols:
        return None, f"Missing required columns: {missing_cols}"

    if len(df) == 0:
        return None, "CSV file is empty"

    return df, None


def parse_csv_to_signals(
    df: pd.DataFrame, signal_type: str, db: Session
) -> list[RawSignal]:
    """Convert CSV rows to RawSignal objects with deduplication."""
    schema = SCHEMA_MAP[signal_type]
    new_signals = []

    for _, row in df.iterrows():
        row_dict = {k: str(v) if pd.notna(v) else "" for k, v in row.items()}

        try:
            title = schema["title_template"].format(**row_dict)
            content = schema["content_template"].format(**row_dict)
        except KeyError:
            continue

        content_hash = compute_content_hash(title, content)
        if signal_exists(db, content_hash):
            continue

        signal = RawSignal(
            source=SignalSource.CSV_UPLOAD,
            source_url=None,
            title=title,
            content=content,
            published_at=datetime.now(timezone.utc),
            content_hash=content_hash,
            metadata_json={
                "signal_type": signal_type,
                "raw_row": row_dict,
            },
            is_processed=False,
        )
        new_signals.append(signal)

    return new_signals
