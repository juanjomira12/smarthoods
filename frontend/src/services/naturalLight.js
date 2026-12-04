// Regla de control: con sol alto, el alumbrado se apaga por completo.
// Misma lógica que natural_light() en ml/pipelines/predict.py.
const WEATHER_FACTOR = { despejado: 1, nublado: 0.6, lluvia: 0.35 };
const LIGHTS_OFF_THRESHOLD = 0.85;

/** Luz natural estimada de 0 (noche) a 1 (sol máximo). */
export function naturalLight(hour, weather) {
  const elevation = Math.max(0, Math.sin(((hour - 6) / 12) * Math.PI));
  return Math.round(elevation * (WEATHER_FACTOR[weather] ?? 1) * 1000) / 1000;
}

export function applyNaturalLight(data) {
  const { hour, weather } = data.scenario;
  const light = naturalLight(hour, weather);
  const off = hour === 12 || light >= LIGHTS_OFF_THRESHOLD;
  const lighting = { ...data.lighting, natural_light: light, lights_off: off };
  if (off) {
    lighting.model_demand = data.lighting.model_demand ?? data.lighting.demand;
    lighting.demand = 0;
    lighting.status = "apagada";
    lighting.items = data.lighting.items.map((i) => ({ ...i, predicted_intensity: 0 }));
  }
  return { ...data, lighting };
}
