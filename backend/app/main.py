import json
import sys
from pathlib import Path
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
ML_PIPELINES_DIR = ROOT_DIR / "ml" / "pipelines"

for path in (str(BACKEND_DIR), str(ML_PIPELINES_DIR)):
    if path not in sys.path:
        sys.path.insert(0, path)

from predict import load_catalog, simulate_scenario  # noqa: E402
from app.schemas import SimulateRequest  # noqa: E402
from app.services.weather_service import resolve_forecast, resolve_weather  # noqa: E402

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


@app.get("/api/v1/catalog")
def get_catalog() -> dict:
    catalog = load_catalog()
    return {
        axis: [{"id": item["id"], "zone": item.get("zone") or item["name"]} for item in catalog[axis]]
        for axis in ("lighting", "waste", "mobility")
    }


@app.get("/api/v1/metrics")
def get_metrics() -> dict:
    models_dir = ROOT_DIR / "ml" / "models"
    lighting = json.loads((models_dir / "lighting_model.json").read_text(encoding="utf-8-sig"))
    zones = json.loads((models_dir / "zone_metrics.json").read_text(encoding="utf-8-sig"))
    return {
        "lighting": {
            "mae": {"LinearRegression": lighting["metrics"]["mae"]},
            "selected": "LinearRegression",
        },
        **zones,
    }


@app.get("/api/v1/forecast")
async def get_forecast(
    latitude: float = Query(default=6.2442, ge=-90.0, le=90.0),
    longitude: float = Query(default=-75.5812, ge=-180.0, le=180.0),
) -> dict:
    forecast, source = await resolve_forecast(latitude, longitude)
    items = []
    for moment, weather in forecast:
        result = simulate_scenario(hour=moment.hour, weather=weather, is_weekend=int(moment.weekday() >= 5))
        items.append({
            "time": moment.isoformat(timespec="minutes"),
            **result["scenario"],
            "lighting": result["lighting"],
            "waste": result["waste"],
            "mobility": result["mobility"],
        })
    return {"weather_source": source, "hours": len(items), "forecast": items}
