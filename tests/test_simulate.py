import pytest
from fastapi.testclient import TestClient

from app.main import app
from predict import simulate_scenario

client = TestClient(app)
URL = "/api/v1/simulate"
ESCENARIO = {"hour": 12, "weather": "despejado", "is_weekend": False}


def test_simulate_scenario_devuelve_tres_predicciones():
    result = simulate_scenario(hour=20, weather="despejado", is_weekend=0)

    assert 0.05 <= result["lighting"]["demand"] <= 1.0
    assert 5.0 <= result["waste"]["fill_pct"] <= 100.0
    assert 0.05 <= result["mobility"]["congestion_level"] <= 1.0


@pytest.mark.parametrize("weather", ["despejado", "nublado", "lluvia"])
def test_a_mediodia_se_apagan_las_luces(weather):
    lighting = simulate_scenario(hour=12, weather=weather, is_weekend=0)["lighting"]

    assert lighting["lights_off"] is True
    assert lighting["demand"] == 0
    assert all(item["predicted_intensity"] == 0 for item in lighting["items"])


def test_endpoint_simulate_responde_200():
    response = client.post(URL, json=ESCENARIO)

    assert response.status_code == 200
    data = response.json()
    assert {"lighting", "waste", "mobility"} <= data.keys()
    assert data["weather_source"] == "manual"


@pytest.mark.parametrize(
    "campo, valor",
    [("hour", 25), ("weather", "nieve")],
    ids=["hora_25", "clima_invalido"],
)
def test_endpoint_rechaza_datos_invalidos(campo, valor):
    response = client.post(URL, json={**ESCENARIO, campo: valor})

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", campo]


@pytest.mark.parametrize(
    "hour, weather, mensaje",
    [(25, "despejado", "hora"), (12, "nieve", "Clima")],
    ids=["hora_25", "clima_invalido"],
)
def test_simulate_scenario_rechaza_datos_invalidos(hour, weather, mensaje):
    with pytest.raises(ValueError, match=mensaje):
        simulate_scenario(hour=hour, weather=weather, is_weekend=0)
