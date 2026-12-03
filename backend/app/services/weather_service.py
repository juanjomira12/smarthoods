from datetime import datetime, timedelta

import httpx

from app.config import API_TIMEOUT_SECONDS, OPEN_METEO_URL


def map_weather_code(code: int | None) -> str:
    if code is None:
        return "despejado"
    if code in (51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99):
        return "lluvia"
    if code in (1, 2, 3, 45, 48):
        return "nublado"
    return "despejado"


async def resolve_weather(
    requested_weather: str | None,
    latitude: float,
    longitude: float,
    timeout_seconds: float = API_TIMEOUT_SECONDS,
) -> tuple[str, str]:
    if requested_weather in {"despejado", "nublado", "lluvia"}:
        return requested_weather, "manual"

    params = {
        "latitude": latitude,
        "longitude": longitude,
        "current": "weather_code",
    }

    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            response = await client.get(OPEN_METEO_URL, params=params)
            response.raise_for_status()
            data = response.json()
            weather_code = data.get("current", {}).get("weather_code")
            return map_weather_code(weather_code), "open-meteo"
    except Exception:
        return "despejado", "fallback_local"


async def resolve_forecast(
    latitude: float,
    longitude: float,
    hours: int = 24,
    timeout_seconds: float = API_TIMEOUT_SECONDS,
) -> tuple[list[tuple[datetime, str]], str]:
    """Clima de las proximas horas; si Open-Meteo falla, usa un respaldo local."""
    params = {
        "latitude": latitude,
        "longitude": longitude,
        "hourly": "weather_code",
        "forecast_hours": hours,
        "timezone": "auto",
    }

    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            response = await client.get(OPEN_METEO_URL, params=params)
            response.raise_for_status()
            hourly = response.json()["hourly"]
        forecast = [
            (datetime.fromisoformat(time), map_weather_code(code))
            for time, code in zip(hourly["time"], hourly["weather_code"])
        ][:hours]
        if len(forecast) != hours:
            raise ValueError("Pronostico incompleto")
        return forecast, "open-meteo"
    except Exception:
        start = datetime.now().replace(minute=0, second=0, microsecond=0)
        return [(start + timedelta(hours=i), "despejado") for i in range(hours)], "fallback_local"
