from fastapi import APIRouter

from app.api.v1 import (
    health, signals, risks, alerts, dashboard, graph,
    copilot, upload, digests, pipeline, sources,
    settings, notifications, export, briefing, watchlists,
    domains, kri, regulations, scenarios, auth, audit,
    macro, governance, verticals, retail_kpi,
)

api_router = APIRouter(prefix="/api/v1")

api_router.include_router(health.router, tags=["health"])
api_router.include_router(signals.router, prefix="/signals", tags=["signals"])
api_router.include_router(risks.router, prefix="/risks", tags=["risks"])
api_router.include_router(alerts.router, prefix="/alerts", tags=["alerts"])
api_router.include_router(dashboard.router, prefix="/dashboard", tags=["dashboard"])
api_router.include_router(graph.router, prefix="/graph", tags=["graph"])
api_router.include_router(copilot.router, prefix="/copilot", tags=["copilot"])
api_router.include_router(upload.router, prefix="/upload", tags=["upload"])
api_router.include_router(digests.router, prefix="/digests", tags=["digests"])
api_router.include_router(pipeline.router, prefix="/pipeline", tags=["pipeline"])
api_router.include_router(sources.router, prefix="/sources", tags=["sources"])
api_router.include_router(settings.router, prefix="/settings", tags=["settings"])
api_router.include_router(notifications.router, prefix="/notifications", tags=["notifications"])
api_router.include_router(export.router, prefix="/export", tags=["export"])
api_router.include_router(briefing.router, prefix="/briefing", tags=["briefing"])
api_router.include_router(watchlists.router, prefix="/watchlists", tags=["watchlists"])
api_router.include_router(domains.router, prefix="/domains", tags=["domains"])
api_router.include_router(kri.router, prefix="/kri", tags=["kri"])
api_router.include_router(regulations.router, prefix="/regulations", tags=["regulations"])
api_router.include_router(scenarios.router, prefix="/scenarios", tags=["scenarios"])
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(audit.router, prefix="/audit", tags=["audit"])
api_router.include_router(macro.macro_router, prefix="/macro", tags=["macro"])
api_router.include_router(macro.shock_router, prefix="/shock", tags=["shock"])
api_router.include_router(macro.insurance_router, prefix="/insurance", tags=["insurance"])
api_router.include_router(governance.router, prefix="/governance", tags=["governance"])
api_router.include_router(verticals.router, tags=["verticals"])
api_router.include_router(retail_kpi.router, prefix="/retail-kpi", tags=["retail-kpi"])
