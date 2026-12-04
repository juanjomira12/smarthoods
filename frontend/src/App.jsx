import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchSimulation } from "./services/api";
import { MODEL_METRICS } from "./services/localModel";
import SceneView from "./components/SceneView";
import ControlCenter, { AlertBanner, CameraFeed } from "./components/ControlCenter";
import { CAMERA_VIEWS } from "./scene/NeighborhoodScene";
import "./App.css";

const WEATHER_OPTIONS = [
  { key: "despejado", label: "Despejado", icon: "☀" },
  { key: "nublado", label: "Nublado", icon: "☁" },
  { key: "lluvia", label: "Lluvia", icon: "☂" },
  { key: "auto", label: "Real", icon: "⌁" }
];

const AXES = {
  lighting: { label: "Iluminación", color: "#facc15" },
  waste: { label: "Residuos", color: "#34d399" },
  mobility: { label: "Movilidad", color: "#60a5fa" }
};

const ID_AXIS = { LUZ: "lighting", RES: "waste", MOV: "mobility" };

const statusTone = (s) =>
  ({ alta: "bad", congestionada: "bad", media: "warn", moderada: "warn", baja: "good", fluida: "good", apagada: "good" })[s] || "neutral";

function fmtHour(h) {
  return `${String(h).padStart(2, "0")}:00`;
}

function dayPart(h) {
  if (h >= 6 && h < 12) return "Mañana";
  if (h >= 12 && h < 18) return "Tarde";
  if (h >= 18 && h < 21) return "Anochecer";
  return "Noche";
}

export default function App() {
  const [hour, setHour] = useState(19);
  const [weatherKey, setWeatherKey] = useState("lluvia");
  const [isWeekend, setIsWeekend] = useState(false);
  const [layers, setLayers] = useState({ lighting: true, waste: true, mobility: true });
  const [view, setView] = useState({ key: "general", n: 0 });
  const [simData, setSimData] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [focusReq, setFocusReq] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [playing, setPlaying] = useState(false);
  const [live, setLive] = useState({ speed: 0, vehicles: 0, signal: "green", levels: {}, truck: "En la base" });
  const [log, setLog] = useState([]);
  const [camId, setCamId] = useState(null);
  const [feedCanvas, setFeedCanvas] = useState(null);
  const [autoEvents, setAutoEvents] = useState(false);
  const sceneApi = useRef(null);
  const reqId = useRef(0);

  const autoWeather = weatherKey === "auto";
  const effectiveWeather = autoWeather ? simData?.scenario?.weather || "despejado" : weatherKey;

  const runSimulation = useCallback(async (params) => {
    const id = ++reqId.current;
    setLoading(true);
    setErrorMsg("");
    try {
      const data = await fetchSimulation(params);
      if (id === reqId.current) setSimData(data);
    } catch (err) {
      if (id === reqId.current) setErrorMsg(err.message || "No se pudo ejecutar la simulación.");
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, []);

  // simulación automática al cambiar el escenario
  useEffect(() => {
    const t = setTimeout(
      () => runSimulation({ hour, weather: autoWeather ? null : weatherKey, isWeekend, autoWeather }),
      playing ? 0 : 180
    );
    return () => clearTimeout(t);
  }, [hour, weatherKey, isWeekend, autoWeather, playing, runSimulation]);

  // reproducción del ciclo de 24 h
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setHour((h) => (h + 1) % 24), 1500);
    return () => clearInterval(t);
  }, [playing]);

  const feed = useMemo(() => ({ id: camId, canvas: feedCanvas }), [camId, feedCanvas]);
  const hourRef = useRef(hour);
  hourRef.current = hour;
  const addLog = useCallback((e) => {
    setLog((l) => [{ ...e, id: `${Date.now()}-${Math.random()}`, at: fmtHour(hourRef.current) }, ...l].slice(0, 30));
  }, []);

  const selectFromPanel = (id) => {
    setSelectedId(id);
    setFocusReq({ id, n: Date.now() });
  };

  const selected = (() => {
    if (!selectedId || !simData) return null;
    const axis = ID_AXIS[selectedId.slice(0, 3)];
    const item = simData[axis]?.items?.find((i) => i.id === selectedId);
    return item ? { axis, item } : null;
  })();

  const lighting = simData?.lighting;
  const waste = simData?.waste;
  const mobility = simData?.mobility;

  return (
    <div className="app">
      <SceneView
        hour={hour}
        weather={effectiveWeather}
        simData={simData}
        layers={layers}
        view={view}
        focusReq={focusReq}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onStats={setLive}
        onEvent={addLog}
        onCamera={setCamId}
        feed={feed}
        apiRef={sceneApi}
      />

      {/* -------- cabecera flotante -------- */}
      <header className="hud-top">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            <svg viewBox="0 0 24 24" width="22" height="22">
              <path d="M3 21V10l5-4 5 4v11M13 21V6l4-3 4 3v15M2 21h20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
            </svg>
          </span>
          <div>
            <h1>Smart Hoods</h1>
            <p>Gemelo digital del barrio · predicciones ML</p>
          </div>
        </div>
        <div className="clock">
          <span className="clock-time">{fmtHour(hour)}</span>
          <span className="clock-meta">
            {dayPart(hour)} · {isWeekend ? "Fin de semana" : "Entre semana"} · {WEATHER_OPTIONS.find((w) => w.key === effectiveWeather)?.label}
          </span>
        </div>
        <div className={`engine ${simData?.engine === "api" ? "on" : "off"}`} title={simData?.engine === "api" ? "Predicciones servidas por FastAPI" : "La API no responde: se usa el mismo modelo en el navegador"}>
          <span className="pulse" />
          {loading ? "Calculando…" : simData?.engine === "api" ? "API conectada" : "Modelo local"}
        </div>
      </header>

      <AlertBanner live={live} onStop={() => sceneApi.current?.stopDisaster()} />
      {camId && <CameraFeed id={camId} incident={live.incident} hour={fmtHour(hour)} onCanvas={setFeedCanvas} onSelect={setCamId} onClose={() => setCamId(null)} />}

      {/* -------- vistas de cámara -------- */}
      <nav className="views" aria-label="Vistas de cámara">
        {Object.entries(CAMERA_VIEWS).map(([key, v]) => (
          <button key={key} className={view.key === key ? "active" : ""} onClick={() => setView({ key, n: Date.now() })}>
            {v.label}
          </button>
        ))}
      </nav>

      <div className="legend">
        <span><i style={{ background: "#22c55e" }} /> Normal</span>
        <span><i style={{ background: "#f59e0b" }} /> Media</span>
        <span><i style={{ background: "#ef4444" }} /> Crítica</span>
        <span className="hint">Arrastra para rotar · rueda para zoom · clic derecho para desplazar</span>
      </div>

      {/* -------- panel lateral -------- */}
      <aside className="panel">
        <section>
          <h2>Escenario</h2>
          <div className="hour-row">
            <button className={`play ${playing ? "on" : ""}`} onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pausar ciclo" : "Reproducir ciclo de 24 h"}>
              {playing ? (
                <svg viewBox="0 0 24 24" width="16" height="16"><path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor" /></svg>
              ) : (
                <svg viewBox="0 0 24 24" width="16" height="16"><path d="M8 5l11 7-11 7z" fill="currentColor" /></svg>
              )}
            </button>
            <div className="slider-wrap">
              <input type="range" min={0} max={23} value={hour} onChange={(e) => setHour(Number(e.target.value))} aria-label="Hora del día" style={{ "--p": `${(hour / 23) * 100}%` }} />
              <div className="ticks">
                <span>00</span>
                <span>06</span>
                <span>12</span>
                <span>18</span>
                <span>23</span>
              </div>
            </div>
          </div>

          <div className="segmented" role="radiogroup" aria-label="Clima">
            {WEATHER_OPTIONS.map((w) => (
              <button key={w.key} role="radio" aria-checked={weatherKey === w.key} className={weatherKey === w.key ? "active" : ""} onClick={() => setWeatherKey(w.key)} title={w.key === "auto" ? "Clima actual de Medellín vía Open-Meteo (requiere la API)" : w.label}>
                <span className="ico">{w.icon}</span>
                {w.label}
              </button>
            ))}
          </div>

          <label className="switch">
            <input type="checkbox" checked={isWeekend} onChange={(e) => setIsWeekend(e.target.checked)} />
            <span className="track" />
            Fin de semana
          </label>
          {autoWeather && simData && (
            <p className="note">Fuente del clima: {simData.weather_source === "open-meteo" ? "Open-Meteo (tiempo real)" : simData.engine === "local" ? "sin API, se asume despejado" : "respaldo local"}</p>
          )}
        </section>

        <ControlCenter
          live={live}
          log={log}
          camId={camId}
          autoEvents={autoEvents}
          onAuto={(on) => {
            setAutoEvents(on);
            sceneApi.current?.setAutoEvents(on);
          }}
          onFill={() => sceneApi.current?.fillContainers()}
          onFollow={() => sceneApi.current?.followTruck()}
          onRobbery={() => sceneApi.current?.startRobbery()}
          onDisaster={(d) => sceneApi.current?.startDisaster(d)}
          onCamera={setCamId}
        />

        {errorMsg && <div className="err">{errorMsg}</div>}

        <section>
          <h2>Predicciones del modelo</h2>
          <Kpi
            axis="lighting"
            title="Demanda de iluminación"
            value={lighting ? Math.round(lighting.demand * 100) : null}
            unit="%"
            status={lighting?.status}
            enabled={layers.lighting}
            onToggle={() => setLayers((l) => ({ ...l, lighting: !l.lighting }))}
            items={lighting?.items?.map((i) => ({ id: i.id, name: i.zone, value: `${Math.round(i.predicted_intensity * 100)}%` }))}
            onItem={selectFromPanel}
            selectedId={selectedId}
          />
          <Kpi
            axis="waste"
            title="Llenado previsto por el modelo"
            value={waste ? Math.round(waste.fill_pct) : null}
            unit="%"
            status={waste?.priority}
            statusPrefix="prioridad"
            enabled={layers.waste}
            onToggle={() => setLayers((l) => ({ ...l, waste: !l.waste }))}
            items={waste?.items?.map((i) => ({ id: i.id, name: i.zone, value: `${Math.round(live.levels?.[i.id] ?? i.predicted_fill_pct)}% ahora` }))}
            onItem={selectFromPanel}
            selectedId={selectedId}
          />
          <Kpi
            axis="mobility"
            title="Congestión vial"
            value={mobility ? Math.round(mobility.congestion_level * 100) : null}
            unit="%"
            status={mobility?.status}
            enabled={layers.mobility}
            onToggle={() => setLayers((l) => ({ ...l, mobility: !l.mobility }))}
            items={mobility?.items?.map((i) => ({ id: i.id, name: i.name, value: `${Math.round(i.predicted_congestion * 100)}%` }))}
            onItem={selectFromPanel}
            selectedId={selectedId}
            extra={
              <div className="live">
                <span><b>{Math.round(live.speed)}</b> km/h prom.</span>
                <span><b>{live.vehicles}</b> vehículos</span>
                <span className={`sig sig-${live.signal}`}>Semáforo principal</span>
              </div>
            }
          />
        </section>

        {selected && <Detail selected={selected} simData={simData} levels={live.levels} onClose={() => setSelectedId(null)} />}

        <footer className="metrics">
          Error medio (MAE): luz {MODEL_METRICS.lighting?.mae} · residuos {MODEL_METRICS.waste?.mae} pts · movilidad {MODEL_METRICS.mobility?.mae}
        </footer>
      </aside>
    </div>
  );
}

function Kpi({ axis, title, value, unit, status, statusPrefix, enabled, onToggle, items, onItem, selectedId, extra }) {
  const meta = AXES[axis];
  return (
    <div className={`kpi ${enabled ? "" : "disabled"}`} style={{ "--axis": meta.color }}>
      <div className="kpi-head">
        <span className="kpi-label">{meta.label}</span>
        <label className="switch small" title={enabled ? "Ocultar capa" : "Mostrar capa"}>
          <input type="checkbox" checked={enabled} onChange={onToggle} aria-label={`Capa ${meta.label}`} />
          <span className="track" />
        </label>
      </div>
      <div className="kpi-body">
        <div className="kpi-value">
          {value ?? "—"}
          <small>{unit}</small>
        </div>
        <div className="kpi-side">
          <span className="kpi-title">{title}</span>
          {status && (
            <span className={`badge ${statusTone(status)}`}>
              {statusPrefix ? `${statusPrefix} ` : ""}
              {status}
            </span>
          )}
        </div>
      </div>
      <div className="bar">
        <span style={{ width: `${value ?? 0}%` }} />
      </div>
      {items && (
        <ul className="items">
          {items.map((it) => (
            <li key={it.id}>
              <button className={selectedId === it.id ? "active" : ""} onClick={() => onItem(it.id)} disabled={!enabled}>
                <span className="iid">{it.id}</span>
                <span className="iname">{it.name}</span>
                <span className="ival">{it.value}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {extra}
    </div>
  );
}

function Detail({ selected, simData, levels, onClose }) {
  const { axis, item } = selected;
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [item.id]);
  let rows = [];
  let advice = "";
  if (axis === "lighting") {
    const v = item.predicted_intensity;
    rows = [
      ["Zona", item.zone],
      ["Intensidad base", `${Math.round(item.baseline_intensity * 100)}%`],
      ["Luz natural", `${Math.round((simData.lighting.natural_light ?? 0) * 100)}%`],
      ["Intensidad recomendada", `${Math.round(v * 100)}%`],
      ["Demanda del barrio", `${Math.round(simData.lighting.demand * 100)}% (${simData.lighting.status})`]
    ];
    const saving = Math.max(0, Math.round((1 - v) * 100));
    advice = v === 0 ? "Apagada: hay suficiente luz del sol. Ahorro del 100%." : v < 0.35 ? `Atenuar luminarias: ahorro estimado del ${saving}% frente a encendido pleno.` : v < 0.65 ? `Regulación media; ahorro estimado del ${saving}%.` : "Mantener iluminación alta por seguridad y visibilidad.";
  } else if (axis === "waste") {
    const v = item.predicted_fill_pct;
    const now = levels?.[item.id] ?? v;
    const liters = Math.round((item.capacity_liters * now) / 100);
    rows = [
      ["Zona", item.zone],
      ["Capacidad", `${item.capacity_liters} L × 3 contenedores`],
      ["Llenado previsto", `${v}%`],
      ["Nivel ahora (simulado)", `${Math.round(now)}% (≈ ${liters} L c/u)`],
      ["Prioridad", simData.waste.priority]
    ];
    advice = now >= 100 ? "Lleno: el camión sale automáticamente." : now >= 75 ? "Programar recolección inmediata en la próxima ruta." : now >= 45 ? "Incluir en la ruta del día." : "Sin necesidad de recolección por ahora.";
  } else {
    const v = item.predicted_congestion;
    rows = [
      ["Vía", item.name],
      ["Carriles", `${item.lanes} por sentido`],
      ["Congestión prevista", `${Math.round(v * 100)}%`],
      ["Estado", simData.mobility.status]
    ];
    advice = v >= 0.65 ? "Extender el verde del semáforo y sugerir rutas alternas." : v >= 0.4 ? "Tráfico moderado: vigilar el cruce principal." : "Circulación fluida.";
  }
  return (
    <section ref={ref} className="detail" style={{ "--axis": AXES[axis].color }}>
      <div className="detail-head">
        <div>
          <span className="kpi-label">{AXES[axis].label}</span>
          <h3>{item.id}</h3>
        </div>
        <button className="close" onClick={onClose} aria-label="Cerrar detalle">
          ×
        </button>
      </div>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="advice">{advice}</p>
    </section>
  );
}
