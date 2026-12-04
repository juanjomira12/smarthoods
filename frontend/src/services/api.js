import { simulateLocally } from "./localModel";
import { applyNaturalLight } from "./naturalLight";

export const API_BASE_URL = import.meta.env?.VITE_API_URL || "http://127.0.0.1:8000";

/**
 * Pide la simulación a FastAPI. Si la API no responde, usa el modelo local
 * (mismos pesos) y lo indica con `engine: "local"`.
 */
export async function fetchSimulation({ hour, weather, isWeekend, autoWeather = false }) {
  const body = {
    hour: Number(hour),
    weather: autoWeather ? null : weather,
    is_weekend: Boolean(isWeekend)
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), autoWeather ? 7000 : 3000);
  try {
    const response = await fetch(`${API_BASE_URL}/api/v1/simulate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.detail || `Error HTTP ${response.status}`);
    }
    const data = await response.json();
    return applyNaturalLight({ ...data, engine: "api" });
  } catch (err) {
    if (err instanceof TypeError || err.name === "AbortError") {
      // API caída o sin red: modelo local en el navegador
      return applyNaturalLight(simulateLocally({ hour: body.hour, weather: weather || "despejado", isWeekend: body.is_weekend }));
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
