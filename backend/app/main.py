import sys
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
ML_PIPELINES_DIR = ROOT_DIR / "ml" / "pipelines"

for path in (str(BACKEND_DIR), str(ML_PIPELINES_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from predict import simulate_scenario  # noqa: E402
from app.schemas import SimulateRequest  # noqa: E402
from app.services.weather_service import resolve_weather  # noqa: E402

app = FastAPI(title="Smart Hoods API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check() -> dict:
    return {"status": "ok", "project": "Smart Hoods"}


@app.post("/api/v1/simulate")
async def simulate(payload: SimulateRequest) -> dict:
    weather_used, weather_source = await resolve_weather(
        requested_weather=payload.weather,
        latitude=payload.latitude,
        longitude=payload.longitude,
    )
    try:
        result = simulate_scenario(
            hour=payload.hour,
            weather=weather_used,
            is_weekend=int(payload.is_weekend),
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    result["weather_source"] = weather_source
    return result