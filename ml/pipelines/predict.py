import json
import math
from functools import lru_cache
from pathlib import Path

import joblib
from train_models import encode_features, predict_one
from zone_features import encode_zone_features

ROOT_DIR = Path(__file__).resolve().parents[2]


def load_models(models_dir: Path = ROOT_DIR / "ml" / "models") -> dict[str, list[float]]:
    models = {}
    for name in ("lighting_model", "waste_model", "mobility_model"):
        data = json.loads((models_dir / f"{name}.json").read_text(encoding="utf-8-sig"))
        models[name] = data["weights"]
    return models


def load_catalog(catalog_path: Path = ROOT_DIR / "ml" / "data" / "catalog.json") -> dict:
    return json.loads(catalog_path.read_text(encoding="utf-8-sig"))


@lru_cache(maxsize=1)
def load_zone_models(path: Path = ROOT_DIR / "ml" / "models" / "zone_models.joblib") -> dict:
    return joblib.load(path)


def predict_zones(axis: str, items: list[dict], hour: int, weather: str, is_weekend: int,
                  low: float, high: float, decimals: int) -> list[float]:
    entry = load_zone_models()[axis]
    X = [
        encode_zone_features(hour, weather, is_weekend, item.get("zone") or item["name"], entry["zones"])
        for item in items
    ]
    return [round(max(low, min(high, float(v))), decimals) for v in entry["model"].predict(X)]


LIGHTS_OFF_THRESHOLD = 0.85
WEATHER_LIGHT_FACTOR = {"despejado": 1.0, "nublado": 0.6, "lluvia": 0.35}


def natural_light(hour: int, weather: str) -> float:
    """Luz natural estimada de 0 (noche) a 1 (sol maximo)."""
    elevation = max(0.0, math.sin((hour - 6) / 12 * math.pi))
    return round(elevation * WEATHER_LIGHT_FACTOR[weather], 3)


def simulate_scenario(hour: int, weather: str, is_weekend: int) -> dict:
    if not isinstance(hour, int) or not (0 <= hour <= 23):
        raise ValueError("La hora debe ser un entero entre 0 y 23.")
    if weather not in {"despejado", "nublado", "lluvia"}:
        raise ValueError("Clima no valido. Usa: despejado, nublado o lluvia.")

    models = load_models()
    catalog = load_catalog()
    x = encode_features(hour, weather, int(bool(is_weekend)))

    raw_light = predict_one(models["lighting_model"], x)

    light_val = round(max(0.05, min(1.0, raw_light)), 3)
    wk = int(bool(is_weekend))
    waste_by_zone = predict_zones("waste", catalog["waste"], hour, weather, wk, 5.0, 100.0, 2)
    mobility_by_zone = predict_zones("mobility", catalog["mobility"], hour, weather, wk, 0.05, 1.0, 3)
    # el valor general es el promedio de las zonas
    waste_val = round(sum(waste_by_zone) / len(waste_by_zone), 2)
    mobility_val = round(sum(mobility_by_zone) / len(mobility_by_zone), 3)

    # Con sol alto (o a las 12) el alumbrado se apaga por completo
    sun = natural_light(hour, weather)
    lights_off = hour == 12 or sun >= LIGHTS_OFF_THRESHOLD
    model_demand = light_val
    if lights_off:
        light_val = 0.0

    return {
        "scenario": {"hour": hour, "weather": weather, "is_weekend": bool(is_weekend)},
        "lighting": {
            "demand": light_val,
            "model_demand": model_demand,
            "natural_light": sun,
            "lights_off": lights_off,
            "status": "apagada" if lights_off else "alta" if light_val >= 0.65 else ("media" if light_val >= 0.35 else "baja"),
            "items": [
                {
                    **item,
                    "predicted_intensity": 0.0 if lights_off else round(min(1.0, item["baseline_intensity"] * (0.5 + 0.6 * light_val)), 3),
                }
                for item in catalog["lighting"]
            ],
        },
        "waste": {
            "fill_pct": waste_val,
            "priority": "alta" if waste_val >= 75 else ("media" if waste_val >= 45 else "baja"),
            "items": [
                {**item, "predicted_fill_pct": value}
                for item, value in zip(catalog["waste"], waste_by_zone)
            ],
        },
        "mobility": {
            "congestion_level": mobility_val,
            "status": "congestionada" if mobility_val >= 0.65 else ("moderada" if mobility_val >= 0.4 else "fluida"),
            "items": [
                {**item, "predicted_congestion": value}
                for item, value in zip(catalog["mobility"], mobility_by_zone)
            ],
        },
    }


if __name__ == "__main__":
    for h, w, wk in [(8, "despejado", 0), (18, "lluvia", 0), (22, "despejado", 1)]:
        print(json.dumps(simulate_scenario(h, w, wk), indent=2, ensure_ascii=False))
