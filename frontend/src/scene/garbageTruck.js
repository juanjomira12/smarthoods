import * as THREE from "three";
import { stdMat, headlightMat, taillightMat } from "./models";
import { MAIN, halfX } from "./city";

// ---------------------------------------------------------------------------
// Camión recolector. Los contenedores se llenan en vivo (más rápido cuanto más
// alta es la predicción). Al llegar al 100% el camión sale, para junto a cada
// punto y su brazo lateral vacía los 3 contenedores uno por uno.
// ---------------------------------------------------------------------------
const LEN = 8;
const WID = 2.4;
const BIN_TIME = 3.2; // segundos por contenedor
const EDGE = 132;
const FILL_FACTOR = { "RES-01": 0.8, "RES-02": 1.15 }; // la zona comercial genera más

const box = (w, h, d, mat, x, y, z) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function createTruck() {
  const g = new THREE.Group(); // frente hacia +x, brazo en el costado derecho (+z)
  const green = stdMat("#1f9d55", { roughness: 0.4, metalness: 0.2 });
  const white = stdMat("#f3f6f4", { roughness: 0.4 });
  const dark = stdMat("#20262b", { roughness: 0.7 });
  const glass = stdMat("#1c2833", { roughness: 0.15, metalness: 0.6 });
  const yellow = stdMat("#f2b705", { roughness: 0.5 });
  g.add(box(LEN - 0.2, 0.4, 2, dark, 0, 0.8, 0));
  // cabina
  g.add(box(1.8, 1.9, 2.3, white, 3, 1.95, 0));
  g.add(box(0.06, 0.8, 2, glass, 3.92, 2.3, 0));
  g.add(box(1, 0.7, 2.34, glass, 3.2, 2.3, 0));
  g.add(box(0.3, 0.4, 2.4, dark, 3.95, 0.8, 0));
  // caja compactadora y tolva abierta arriba, junto al brazo
  g.add(box(3.6, 2.5, WID, green, -2.1, 2.25, 0));
  g.add(box(2.2, 1.7, WID, green, 0.85, 1.85, 0));
  g.add(box(1.7, 0.06, 1.8, dark, 0.8, 2.73, 0));
  g.add(box(3.62, 0.35, WID + 0.04, white, -2.1, 2.2, 0));
  g.add(box(0.5, 2.2, 2.2, dark, -3.95, 2.0, 0));
  [-0.55, 0.55].forEach((z) => g.add(box(0.06, 0.25, 0.6, yellow, -4.22, 1.2, z)));
  // ruedas
  const wheelGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.35, 18);
  wheelGeo.rotateX(Math.PI / 2);
  const wheels = [];
  [2.9, -1.6, -2.9].forEach((x) =>
    [1.05, -1.05].forEach((z) => {
      const w = new THREE.Mesh(wheelGeo, dark);
      w.position.set(x, 0.52, z);
      w.add(box(0.5, 0.12, 0.37, white, 0, 0, 0));
      wheels.push(w);
      g.add(w);
    })
  );
  [-0.8, 0.8].forEach((z) => {
    g.add(box(0.06, 0.25, 0.4, headlightMat, 4.12, 0.95, z));
    g.add(box(0.06, 0.25, 0.35, taillightMat, -4.22, 0.8, z));
  });
  // baliza ámbar
  const beacon = new THREE.MeshStandardMaterial({ color: "#ffb300", emissive: "#ff9d00", emissiveIntensity: 1 });
  g.add(box(0.5, 0.2, 1.2, beacon, 3, 3.0, 0));
  // brazo hidráulico (x = 0, donde se alinea el contenedor)
  g.add(box(0.2, 2.4, 0.2, yellow, 0, 1.9, WID / 2 + 0.1));
  const fork = new THREE.Group();
  [-0.55, 0.55].forEach((x) => fork.add(box(0.12, 0.14, 1, yellow, x, 0, 0.5)));
  fork.add(box(1.3, 0.16, 0.16, yellow, 0, 0, 0));
  fork.position.set(0, 1, WID / 2);
  g.add(fork);
  // basura que cae a la tolva
  const trash = new THREE.Group();
  ["#1c1c1c", "#d9d3c3", "#2e6fb5", "#c0392b", "#27ae60", "#1c1c1c"].forEach((c, i) => {
    const t = box(0.22, 0.2, 0.22, stdMat(c), 0, 0, 0);
    t.userData.o = [((i * 37) % 10) / 14 - 0.35, i * 0.12];
    trash.add(t);
  });
  trash.visible = false;
  g.add(trash);
  return { g, wheels, beacon, fork, trash };
}

function buildPath() {
  const zA = MAIN.mov01Z + 3.75; // Carrera Principal hacia el este
  const xB = 40.5; // calle local hacia el norte
  const zC = -14.3; // calle del norte hacia el oeste
  const R = 4;
  const v = (x, z) => new THREE.Vector3(x, 0, z);
  const p = new THREE.CurvePath();
  p.add(new THREE.LineCurve3(v(-EDGE, zA), v(xB - R, zA)));
  p.add(new THREE.QuadraticBezierCurve3(v(xB - R, zA), v(xB, zA), v(xB, zA - R)));
  p.add(new THREE.LineCurve3(v(xB, zA - R), v(xB, zC + R)));
  p.add(new THREE.QuadraticBezierCurve3(v(xB, zC + R), v(xB, zC), v(xB - R, zC)));
  p.add(new THREE.LineCurve3(v(xB - R, zC), v(-EDGE, zC)));
  return p;
}

export class GarbageTruck {
  constructor(scene, city, traffic, onEvent) {
    this.city = city;
    this.traffic = traffic;
    this.onEvent = onEvent;
    Object.assign(this, createTruck());
    this.g.visible = false;
    scene.add(this.g);
    this.path = buildPath();
    this.total = this.path.getLength();
    this.state = "idle";
    this.stops = [];
    this.collecting = null;
    this.s = 0;
    this.v = 0;
    this.wait = 0;
    this.dir = new THREE.Vector3(1, 0, 0);
    this.levels = {};
    this.prediction = {};
    this.ext = { x: 0, z: 0, hx: LEN / 2, hz: WID / 2 };
  }

  setPredictions(items) {
    items.forEach((i) => {
      this.prediction[i.id] = i.predicted_fill_pct;
      this.levels[i.id] ??= i.predicted_fill_pct;
    });
  }

  fillAll() {
    Object.keys(this.levels).forEach((id) => {
      if (this.collecting?.id !== id) this.levels[id] = 100;
    });
  }

  #dispatch() {
    this.stops = [];
    ["RES-02", "RES-01"].forEach((id) => {
      if ((this.levels[id] ?? 0) < 75) return; // de paso recoge los casi llenos
      const st = this.city.stations[id];
      const east = id === "RES-02";
      [0, 1, 2].forEach((k) => {
        const bin = east ? k : 2 - k;
        const x = st.position.x + (bin - 1) * 1.55;
        this.stops.push({ id, bin, first: k === 0, last: k === 2, share: 1 / (3 - k), s: east ? x + EDGE : this.total - (x + EDGE) });
      });
    });
    this.s = 0;
    this.v = 10;
    this.state = "driving";
    this.g.visible = true;
    this.traffic.externals.push(this.ext);
    const full = Object.keys(this.levels).filter((id) => this.levels[id] >= 100);
    this.onEvent?.({ kind: "waste", text: `${full.join(" y ")} al 100%: sale el camión recolector` });
  }

  #finish() {
    this.state = "idle";
    this.g.visible = false;
    this.traffic.externals = this.traffic.externals.filter((e) => e !== this.ext);
    this.onEvent?.({ kind: "ok", text: "Ruta de recolección terminada" });
  }

  update(dt, t, paused) {
    Object.keys(this.levels).forEach((id) => {
      if (this.collecting?.id !== id) {
        const rate = (this.prediction[id] / 100) * 0.9 * (FILL_FACTOR[id] ?? 1);
        this.levels[id] = Math.min(100, this.levels[id] + rate * dt);
      }
      this.city.stations[id]?.userData.setFill(this.levels[id]);
    });

    if (this.state === "idle") {
      if (!paused && Object.values(this.levels).some((l) => l >= 100)) this.#dispatch();
      else return;
    }
    this.beacon.emissiveIntensity = 1 + 2.5 * Math.max(0, Math.sin(t * 9));
    if (!paused) {
      if (this.state === "collecting") this.#collect(dt, t);
      else this.#drive(dt);
    }
    this.#pose();
  }

  #drive(dt) {
    const half = LEN / 2;
    const stop = this.stops[0];
    const dist = stop ? stop.s - this.s : Infinity;
    let safe = dist;
    // semáforo del cruce principal
    const line = MAIN.mov02X - halfX(MAIN.mov02X) - 2.2 + EDGE - half;
    if (this.traffic.signal.EW !== "green" && this.s <= line + 0.3) safe = Math.min(safe, line - this.s);
    // vehículos delante; si un cruce no se despeja en 8 s, avanza despacio
    const gap = this.traffic.gapAhead(this.g.position, this.dir, half) - 1.8;
    const atCrossing = this.s > EDGE + 20;
    this.wait = gap < 1 && atCrossing ? this.wait + dt : 0;
    if (this.wait < 8) safe = Math.min(safe, gap);
    const turning = Math.abs(this.dir.x * this.dir.z) > 0.05;
    const target = Math.min(turning ? 4 : 13, Math.max(0, safe) * 1.1);
    this.v = Math.max(0, this.v + Math.max(-9 * dt, Math.min(3.5 * dt, target - this.v)));
    this.s += this.v * dt;
    if (stop && stop.s - this.s < 0.2) {
      this.s = stop.s;
      this.v = 0;
      this.collecting = { ...stop, t: 0, from: this.levels[stop.id] };
      this.state = "collecting";
      this.stops.shift();
      if (stop.first) this.onEvent?.({ kind: "waste", text: `Recogiendo ${stop.id}` });
    }
    if (this.s >= this.total - 0.5) this.#finish();
  }

  #collect(dt, t) {
    const c = this.collecting;
    c.t += dt / BIN_TIME;
    const p = Math.min(1, c.t);
    const st = this.city.stations[c.id];
    const bin = st.children[c.bin];
    const offset = this.g.position.z - st.position.z;
    const side = Math.sign(offset); // hacia el camión
    const reach = Math.abs(offset);
    const back = 1 - smooth(0.74, 1, p);
    const pull = smooth(0.1, 0.28, p) * back;
    const lift = smooth(0.25, 0.5, p) * back;
    const shake = p > 0.52 && p < 0.7 ? Math.sin(t * 40) * 0.06 : 0;
    const dz = 0.3 * pull + (reach - 1.6) * lift;
    bin.position.y = lift * 3.2;
    bin.position.z = dz * side;
    bin.rotation.x = side * 2.15 * lift + shake;
    // la horquilla acompaña al contenedor
    const grip = smooth(0, 0.12, p);
    const forkZ = Math.max(WID / 2 - 0.4, reach - dz - 1.5);
    this.fork.position.set(0, 1 + lift * 2.6, WID / 2 + (forkZ - WID / 2) * grip * (1 - smooth(0.95, 1, p)));
    // basura cayendo
    this.trash.visible = p > 0.5 && p < 0.74;
    this.trash.children.forEach((m) => {
      const k = (p - 0.5) * 6 - m.userData.o[1];
      m.visible = k > 0 && k < 1;
      m.position.set(m.userData.o[0], 4 - k * 1.3, 0.5 - k * 0.4);
      m.rotation.set(k * 5, k * 3, 0);
    });
    const left = c.from * (1 - c.share);
    this.levels[c.id] = c.from + (left - c.from) * smooth(0.5, 0.72, p);
    if (p >= 1) {
      bin.position.y = 0;
      bin.position.z = 0;
      bin.rotation.x = 0;
      this.trash.visible = false;
      this.fork.position.set(0, 1, WID / 2);
      if (c.last) {
        this.collecting = null;
        this.onEvent?.({ kind: "ok", text: `${c.id} vaciado` });
      }
      this.state = "driving";
    }
  }

  #pose() {
    const u = Math.max(0, Math.min(1, this.s / this.total));
    this.path.getPointAt(u, this.g.position);
    this.path.getTangentAt(u, this.dir);
    this.g.rotation.y = Math.atan2(-this.dir.z, this.dir.x);
    this.wheels.forEach((w) => {
      w.rotation.z = -this.s / 0.52;
    });
    const c = Math.abs(this.dir.x);
    const n = Math.abs(this.dir.z);
    this.ext.x = this.g.position.x;
    this.ext.z = this.g.position.z;
    this.ext.hx = (c * LEN + n * WID) / 2;
    this.ext.hz = (n * LEN + c * WID) / 2;
  }

  get status() {
    if (this.state === "idle") return "En la base";
    if (this.state === "collecting") return `Vaciando ${this.collecting?.id}`;
    return this.stops.length ? `En camino a ${this.stops[0].id}` : "Regresando";
  }
}
