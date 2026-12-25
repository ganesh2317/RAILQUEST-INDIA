"""FastAPI application entrypoint for RAILQUEST INDIA (Phase 0 skeleton)."""

from fastapi import FastAPI

app = FastAPI(
    title="RAILQUEST INDIA API",
    version="0.1.0",
    description="Bengaluru–Hubballi Railway Corridor & Timetable API",
)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "railquest-api"}
