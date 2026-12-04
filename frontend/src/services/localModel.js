// Réplica en el navegador de ml/pipelines/predict.py.
// Usa los mismos pesos entrenados (ml/models/*.json) y el catálogo de IDs,
// para que la escena funcione aunque la API de FastAPI no esté levantada.
import lightingModel from "@ml/models/lighting_model.json";
import wasteModel from "@ml/models/waste_model.json";
import mobilityModel from "@ml/models/mobility_model.json";
import catalog from "@ml/data/catalog.json";

function encodeFeatures(hour, weather, isWeekend) {
  const isNight = hour >= 18 || hour <= 5 ? 1 : 0;
  const isRush = [7, 8, 9, 17, 18, 19].includes(hour) && !isWeekend ? 1 : 0;
  return [
    1,
    hour / 23,
    isNight,
    isRush,
    isWeekend ? 1 : 0,
    weather === "despejado" ? 1 : 0,
    weather === "nublado" ? 1 : 0,
    weather === "lluvia" ? 1 : 0
  ];
}

const dot = (w, x) => w.reduce((s, wi, i) => s + wi * x[i], 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

export function simulateLocally({ hour, weather, isWeekend }) {
  const x = encodeFeatures(hour, weather, isWeekend);
  const light = round(clamp(dot(lightingModel.weights, x), 0.05, 1), 3);
  const waste = round(clamp(dot(wasteModel.weights, x), 5, 100), 2);
  const mob = round(clamp(dot(mobilityModel.weights, x), 0.05, 1), 3);

  return {
    scenario: { hour, weather, is_weekend: Boolean(isWeekend) },
    lighting: {
      demand: light,
      status: light >= 0.65 ? "alta" : light >= 0.35 ? "media" : "baja",
      items: catalog.lighting.map((item) => ({
        ...item,
        predicted_intensity: round(Math.min(1, item.baseline_intensity * (0.5 + 0.6 * light)), 3)
      }))
    },
    waste: {
      fill_pct: waste,
      priority: waste >= 75 ? "alta" : waste >= 45 ? "media" : "baja",
      items: catalog.waste.map((item) => ({ ...item, predicted_fill_pct: waste }))
    },
    mobility: {
      congestion_level: mob,
      status: mob >= 0.65 ? "congestionada" : mob >= 0.4 ? "moderada" : "fluida",
      items: catalog.mobility.map((item) => ({ ...item, predicted_congestion: mob }))
    },
    weather_source: "manual",
    engine: "local"
  };
}

export const MODEL_METRICS = {
  lighting: lightingModel.metrics,
  waste: wasteModel.metrics,
  mobility: mobilityModel.metrics
};
