import json
from pathlib import Path
from train_models import encode_features, predict_one

ROOT_DIR = Path(__file__).resolve().parents[2]


def load_models(models_dir: Path = ROOT_DIR / "ml" / "models") -> dict[str, list[float]]:
    models = {}
    for name in ("lighting_model", "waste_model", "mobility_model"):
        data = json.loads((models_dir / f"{name}.json").read_text(encoding="utf-8-sig"))
        models[name] = data["weights"]
    return models


def load_catalog(catalog_path: Path = ROOT_DIR / "ml" / "data" / "catalog.json") -> dict:
    return json.loads(catalog_path.read_text(encoding="utf-8-sig"))


def simulate_scenario(hour: int, weather: str, is_weekend: int) -> dict:
    if not isinstance(hour, int) or not (0 <= hour <= 23):
        raise ValueError("La hora debe ser un entero entre 0 y 23.")
    if weather not in {"despejado", "nublado", "lluvia"}:
        raise ValueError("Clima no valido. Usa: despejado, nublado o lluvia.")

    models = load_models()
    catalog = load_catalog()
    x = encode_features(hour, weather, int(bool(is_weekend)))

    raw_light = predict_one(models["lighting_model"], x)
    raw_waste = predict_one(models["waste_model"], x)
    raw_mobility = predict_one(models["mobility_model"], x)

    light_val = round(max(0.05, min(1.0, raw_light)), 3)
    waste_val = round(max(5.0, min(100.0, raw_waste)), 2)
    mobility_val = round(max(0.05, min(1.0, raw_mobility)), 3)

    return {
        "scenario": {"hour": hour, "weather": weather, "is_weekend": bool(is_weekend)},
        "lighting": {
            "demand": light_val,
            "status": "alta" if light_val >= 0.65 else ("media" if light_val >= 0.35 else "baja"),
            "items": [
                {
                    **item,
                    "predicted_intensity": round(min(1.0, item["baseline_intensity"] * (0.5 + 0.6 * light_val)), 3),
                }
                for item in catalog["lighting"]
            ],
        },
        "waste": {
            "fill_pct": waste_val,
            "priority": "alta" if waste_val >= 75 else ("media" if waste_val >= 45 else "baja"),
            "items": [
                {**item, "predicted_fill_pct": waste_val}
                for item in catalog["waste"]
            ],
        },
        "mobility": {
            "congestion_level": mobility_val,
            "status": "congestionada" if mobility_val >= 0.65 else ("moderada" if mobility_val >= 0.4 else "fluida"),
            "items": [
                {**item, "predicted_congestion": mobility_val}
                for item in catalog["mobility"]
            ],
        },
    }


if __name__ == "__main__":
    for h, w, wk in [(8, "despejado", 0), (18, "lluvia", 0), (22, "despejado", 1)]:
        print(json.dumps(simulate_scenario(h, w, wk), indent=2, ensure_ascii=False))
