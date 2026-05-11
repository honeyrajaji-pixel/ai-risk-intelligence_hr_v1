Set-Location C:\Vishnu\Claude\ai_risk_intelligence\backend
$env:PYTHONPATH = "C:\Vishnu\Claude\ai_risk_intelligence\backend"
Get-Content "..\\.env" | ForEach-Object {
    if ($_ -match "^([^#=\s][^=]*)=(.*)$") {
        [System.Environment]::SetEnvironmentVariable($Matches[1].Trim(), $Matches[2].Trim(), "Process")
    }
}
python -m celery -A app.workers.celery_app:celery_app worker --loglevel=info --concurrency=2 -n "arip_worker@$env:COMPUTERNAME" 2>&1 | Tee-Object -FilePath "C:\Vishnu\Claude\ai_risk_intelligence\logs\celery.log" -Append
