"""Datos sinteticos por zona. Las diferencias entre zonas son supuestos del equipo."""
import csv
import itertools
import random
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
OUT_PATH = ROOT_DIR / "ml" / "data" / "smart_hoods_zones_dataset.csv"

# eje -> (id, zona, ajuste frente al promedio)
ZONES = {
    "waste": [("RES-01", "Esquina Norte", -8.0), ("RES-02", "Zona Comercial", 6.0)],
    "mobility": [("MOV-01", "Carrera Principal", -0.10), ("MOV-02", "Cruce del Barrio", -0.02)],
}


def target_value(axis: str, hour: int, weather: str, is_weekend: int, offset: float) -> float:
    if axis == "waste":
        base = 20 + hour * 2.5 + (12 if is_weekend else 0)
        return round(min(100.0, max(5.0, base + offset + random.uniform(-4, 4))), 2)
    is_rush = hour in (7, 8, 9, 17, 18, 19) and not is_weekend
    rain = {"despejado": 0.0, "nublado": 0.08, "lluvia": 0.22}[weather]
    base = (0.75 if is_rush else 0.30) + rain
    return round(min(1.0, max(0.05, base + offset + random.uniform(-0.05, 0.05))), 3)


def main() -> None:
    random.seed(42)
    rows = []
    combos = list(itertools.product(range(24), ("despejado", "nublado", "lluvia"), (0, 1)))
    for axis, zones in ZONES.items():
        for (item_id, zone, offset), (hour, weather, is_weekend) in itertools.product(zones, combos):
            for _ in range(10):
                rows.append({
                    "axis": axis,
                    "item_id": item_id,
                    "zone": zone,
                    "hour": hour,
                    "weather": weather,
                    "is_weekend": is_weekend,
                    "target": target_value(axis, hour, weather, is_weekend, offset),
                })

    with OUT_PATH.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    print(f"Dataset por zonas: {len(rows)} filas en {OUT_PATH}")


if __name__ == "__main__":
    main()
