from fastapi import APIRouter, Depends, File, UploadFile, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func

from app.core.database import get_db, SyncSessionLocal
from app.models.signal import RawSignal, SignalSource

router = APIRouter()


@router.post("/csv")
async def upload_csv(
    file: UploadFile = File(...),
    signal_type: str = Query("model_monitoring", description="Type: model_monitoring, fraud_alerts, credit_metrics, data_quality, operational_incidents"),
):
    """Upload a CSV file with internal risk data."""
    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are accepted")

    content = await file.read()

    from app.ingestion.csv_parser import validate_csv, parse_csv_to_signals

    df, error = validate_csv(content, signal_type)
    if error:
        raise HTTPException(status_code=400, detail=error)

    # Use sync session for CSV parsing (pandas operations are sync)
    db = SyncSessionLocal()
    try:
        new_signals = parse_csv_to_signals(df, signal_type, db)
        if new_signals:
            db.add_all(new_signals)
            db.commit()

        return {
            "message": "CSV uploaded and processed",
            "filename": file.filename,
            "signal_type": signal_type,
            "total_rows": len(df),
            "new_signals": len(new_signals),
            "duplicates_skipped": len(df) - len(new_signals),
        }
    finally:
        db.close()


@router.get("/history")
async def upload_history(db: AsyncSession = Depends(get_db)):
    """List recent CSV uploads (signals from CSV source)."""
    result = await db.execute(
        select(
            func.date(RawSignal.created_at).label("upload_date"),
            func.count(RawSignal.id).label("signal_count"),
        )
        .where(RawSignal.source == SignalSource.CSV_UPLOAD)
        .group_by(func.date(RawSignal.created_at))
        .order_by(func.date(RawSignal.created_at).desc())
        .limit(20)
    )
    return [
        {"upload_date": str(row.upload_date), "signal_count": row.signal_count}
        for row in result.all()
    ]
