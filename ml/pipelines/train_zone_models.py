import csv
import json
from pathlib import Path

import joblib
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error
from sklearn.model_selection import train_test_split

from zone_features import encode_zone_features

ROOT_DIR = Path(__file__).resolve().parents[2]
DATASET_PATH = ROOT_DIR / "ml" / "data" / "smart_hoods_zones_dataset.csv"
MODELS_PATH = ROOT_DIR / "ml" / "models" / "zone_models.joblib"
METRICS_PATH = ROOT_DIR / "ml" / "models" / "zone_metrics.json"


def main() -> None:
    with DATASET_PATH.open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    models, metrics = {}, {}
    for axis in ("waste", "mobility"):
        data = [r for r in rows if r["axis"] == axis]
        zones = sorted({r["zone"] for r in data})
        X = [
            encode_zone_features(int(r["hour"]), r["weather"], int(r["is_weekend"]), r["zone"], zones)
            for r in data
        ]
        y = [float(r["target"]) for r in data]
        # train_test_split mezcla los datos antes de separarlos
        X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

        candidates = {
            "LinearRegression": LinearRegression(),
            "RandomForest": RandomForestRegressor(n_estimators=100, max_depth=8, random_state=42),
        }
        mae = {}
        for name, model in candidates.items():
            model.fit(X_train, y_train)
            mae[name] = round(float(mean_absolute_error(y_test, model.predict(X_test))), 4)

        best = min(mae, key=mae.get)
        models[axis] = {"model": candidates[best], "zones": zones}
        metrics[axis] = {"mae": mae, "selected": best}
        print(f"{axis}: {mae} -> elegido {best}")

    joblib.dump(models, MODELS_PATH, compress=3)
    METRICS_PATH.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(f"Guardado en {MODELS_PATH} y {METRICS_PATH}")


if __name__ == "__main__":
    main()
