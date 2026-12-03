import csv
import json
import math
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]


def encode_features(hour: int, weather: str, is_weekend: int) -> list[float]:
    is_night = 1.0 if (hour >= 18 or hour <= 5) else 0.0
    is_rush = 1.0 if (hour in (7, 8, 9, 17, 18, 19) and not is_weekend) else 0.0
    hour_norm = hour / 23.0
    w_clear = 1.0 if weather == "despejado" else 0.0
    w_cloudy = 1.0 if weather == "nublado" else 0.0
    w_rain = 1.0 if weather == "lluvia" else 0.0
    wk = 1.0 if is_weekend else 0.0
    return [1.0, hour_norm, is_night, is_rush, wk, w_clear, w_cloudy, w_rain]


def fit_linear_regression(X: list[list[float]], y: list[float], lr: float = 0.05, epochs: int = 800) -> list[float]:
    n_samples = len(X)
    n_features = len(X[0])
    weights = [0.0] * n_features

    for _ in range(epochs):
        grads = [0.0] * n_features
        for row, target in zip(X, y):
            pred = sum(w * x for w, x in zip(weights, row))
            err = pred - target
            for j in range(n_features):
                grads[j] += err * row[j]
        for j in range(n_features):
            weights[j] -= lr * (grads[j] / n_samples)

    return weights


def predict_one(weights: list[float], x: list[float]) -> float:
    return sum(w * val for w, val in zip(weights, x))


def main() -> None:
    dataset_path = ROOT_DIR / "ml" / "data" / "smart_hoods_dataset.csv"
    models_dir = ROOT_DIR / "ml" / "models"
    models_dir.mkdir(parents=True, exist_ok=True)

    X_all: list[list[float]] = []
    targets = {
        "lighting_model": [],
        "waste_model": [],
        "mobility_model": [],
    }

    with dataset_path.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            feats = encode_features(
                int(row["hour"]),
                row["weather"],
                int(row["is_weekend"]),
            )
            X_all.append(feats)
            targets["lighting_model"].append(float(row["lighting_demand"]))
            targets["waste_model"].append(float(row["waste_fill_pct"]))
            targets["mobility_model"].append(float(row["congestion_level"]))

    split_idx = int(len(X_all) * 0.8)
    X_train, X_test = X_all[:split_idx], X_all[split_idx:]

    for model_name, y_vals in targets.items():
        y_train, y_test = y_vals[:split_idx], y_vals[split_idx:]
        weights = fit_linear_regression(X_train, y_train)
        preds = [predict_one(weights, x) for x in X_test]
        mae = sum(abs(p - a) for p, a in zip(preds, y_test)) / len(y_test)
        rmse = math.sqrt(sum((p - a) ** 2 for p, a in zip(preds, y_test)) / len(y_test))

        out_file = models_dir / f"{model_name}.json"
        payload = {
            "model_name": model_name,
            "feature_order": ["bias", "hour_norm", "is_night", "is_rush", "is_weekend", "w_despejado", "w_nublado", "w_lluvia"],
            "weights": [round(w, 6) for w in weights],
            "metrics": {"mae": round(mae, 4), "rmse": round(rmse, 4)},
        }
        out_file.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(f"{model_name} guardado en {out_file} | MAE: {mae:.4f} | RMSE: {rmse:.4f}")


if __name__ == "__main__":
    main()
