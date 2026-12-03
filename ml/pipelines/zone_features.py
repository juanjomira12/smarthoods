from train_models import encode_features


def encode_zone_features(hour: int, weather: str, is_weekend: int, zone: str, zones: list[str]) -> list[float]:
    if zone not in zones:
        raise ValueError(f"Zona desconocida para el modelo: {zone}")
    return encode_features(hour, weather, is_weekend) + [1.0 if zone == z else 0.0 for z in zones]
