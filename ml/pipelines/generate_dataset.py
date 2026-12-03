import csv
import itertools
import random
from pathlib import Path

random.seed(42)

hours = list(range(24))
weathers = ["despejado", "nublado", "lluvia"]
weekend_flags = [0, 1]

rows = []
for hour, weather, is_weekend in itertools.product(hours, weathers, weekend_flags):
    for _ in range(10):
        is_night = 1 if (hour >= 18 or hour <= 5) else 0
        weather_light_boost = {"despejado": 0.0, "nublado": 0.15, "lluvia": 0.25}[weather]
        lighting_demand = min(
            1.0,
            max(0.05, (0.85 if is_night else 0.15) + weather_light_boost + random.uniform(-0.05, 0.05)),
        )

        base_waste = 20 + (hour * 2.5) + (12 if is_weekend else 0)
        waste_fill_pct = min(100.0, max(5.0, base_waste + random.uniform(-8, 8)))

        is_rush = 1 if (hour in [7, 8, 9, 17, 18, 19] and not is_weekend) else 0
        weather_traffic = {"despejado": 0.0, "nublado": 0.08, "lluvia": 0.22}[weather]
        congestion_level = min(
            1.0,
            max(0.05, (0.75 if is_rush else 0.30) + weather_traffic + random.uniform(-0.08, 0.08)),
        )

        rows.append({
            "hour": hour,
            "weather": weather,
            "is_weekend": is_weekend,
            "lighting_demand": round(lighting_demand, 3),
            "waste_fill_pct": round(waste_fill_pct, 2),
            "congestion_level": round(congestion_level, 3),
        })

out_path = Path(__file__).resolve().parents[2] / "ml" / "data" / "smart_hoods_dataset.csv"
out_path.parent.mkdir(parents=True, exist_ok=True)
with out_path.open("w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    writer.writeheader()
    writer.writerows(rows)

print(f"Dataset generado con {len(rows)} filas en {out_path}")
