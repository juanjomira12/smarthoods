import { CAMERAS } from "../scene/security";
import { DISASTERS } from "../scene/disasters";

const PHASES = {
  robo: "Robo en curso",
  huida: "El sospechoso huye. Patrulla en camino",
  captura: "La policía está en el lugar",
  capturado: "Sospechoso detenido",
  retirada: "La patrulla se retira"
};

const ADVICE = {
  terremoto: "Tráfico detenido y apagón. Aléjate de las fachadas.",
  tormenta: "Rayos y lluvia fuerte. Busca refugio.",
  inundacion: "Las calles se llenan de agua. Los autos van despacio."
};

/** Aviso grande en el centro superior mientras dura un suceso. */
export function AlertBanner({ live, onStop }) {
  const { incident, disaster } = live;
  if (!incident && !disaster) return null;
  const solved = incident && ["capturado", "retirada"].includes(incident.phase);
  return (
    <div className="alerts" role="alert">
      {incident && (
        <div className={`alert ${solved ? "solved" : ""}`}>
          <strong>{solved ? "Robo resuelto" : "Alerta de robo"}: {incident.zone}</strong>
          <span>{PHASES[incident.phase]}. Cámara {incident.id}</span>
        </div>
      )}
      {disaster && (
        <div className="alert natural">
          <strong>{DISASTERS[disaster].label}</strong>
          <span>{ADVICE[disaster]}</span>
          <button onClick={onStop}>Terminar</button>
        </div>
      )}
    </div>
  );
}

/** Ventana con la imagen en vivo de una cámara de seguridad. */
export function CameraFeed({ id, incident, hour, onCanvas, onSelect, onClose }) {
  const hot = incident?.id === id && !["retirada"].includes(incident.phase);
  return (
    <section className={`feed ${hot ? "hot" : ""}`} aria-label={`Cámara ${id}`}>
      <header>
        <span className="rec">REC</span>
        <b>{id}</b>
        <span className="zone">{CAMERAS[id].zone}</span>
        <button className="close" onClick={onClose} aria-label="Cerrar cámara">×</button>
      </header>
      <div className="screen">
        <canvas ref={onCanvas} width={400} height={225} />
        <span className="stamp">{hour}</span>
        {hot && <span className="track-tag">Siguiendo al sospechoso</span>}
      </div>
      <nav aria-label="Elegir cámara">
        {Object.keys(CAMERAS).map((c) => (
          <button key={c} className={c === id ? "active" : ""} onClick={() => onSelect(c)}>
            {c}
          </button>
        ))}
      </nav>
    </section>
  );
}

/** Botones para provocar sucesos y registro de lo que pasa en el barrio. */
export default function ControlCenter({ live, log, camId, autoEvents, onAuto, onFill, onFollow, onRobbery, onDisaster, onCamera }) {
  return (
    <section className="control">
      <h2>Centro de control (simulación)</h2>
      <div className="truck-row">
        <div>
          <b>Camión recolector</b>
          <span>{live.truck}</span>
        </div>
        <button onClick={live.truckOut ? onFollow : onFill}>{live.truckOut ? "Seguir camión" : "Llenar al 100%"}</button>
      </div>
      <div className="event-grid">
        <button className="danger" onClick={onRobbery} disabled={Boolean(live.incident)}>Robo</button>
        {Object.entries(DISASTERS).map(([k, d]) => (
          <button key={k} onClick={() => onDisaster(k)} disabled={Boolean(live.disaster)}>
            {d.label}
          </button>
        ))}
      </div>
      <div className="control-foot">
        <label className="switch">
          <input type="checkbox" checked={autoEvents} onChange={(e) => onAuto(e.target.checked)} />
          <span className="track" />
          Sucesos al azar
        </label>
        <button onClick={() => onCamera(camId ? null : "CAM-01")}>{camId ? "Cerrar cámaras" : "Ver cámaras"}</button>
      </div>
      {log.length > 0 && (
        <ul className="log" aria-label="Registro de sucesos">
          {log.slice(0, 6).map((e) => (
            <li key={e.id} className={e.kind}>
              <time>{e.at}</time>
              {e.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
