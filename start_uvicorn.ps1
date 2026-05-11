Set-Location C:\Vishnu\Claude\ai_risk_intelligence\backend
$env:PYTHONPATH = "C:\Vishnu\Claude\ai_risk_intelligence\backend"
Get-Content "..\\.env" | ForEach-Object {
    if ($_ -match "^([^#=\s][^=]*)=(.*)$") {
        [System.Environment]::SetEnvironmentVariable($Matches[1].Trim(), $Matches[2].Trim(), "Process")
    }
}
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload 2>&1 | Tee-Object -FilePath "C:\Vishnu\Claude\ai_risk_intelligence\logs\uvicorn.log" -Append
