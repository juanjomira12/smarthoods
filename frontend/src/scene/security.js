import * as THREE from "three";
import { stdMat, createVehicle, createPerson } from "./models";
import { MAIN } from "./city";

// ---------------------------------------------------------------------------
// Seguridad (simulación): cámaras que giran y siguen al sospechoso, señal de
// video en vivo y patrulla que llega a detenerlo.
// ---------------------------------------------------------------------------
const ROAD_Z = MAIN.mov01Z;
const START = 128;

export const CAMERAS = {
  "CAM-01": { zone: "Parque Central", pos: [7.5, 18.5], run: [[-4, 6], [6, 6]] },
  "CAM-02": { zone: "Zona Comercial", pos: [1.5, 7.5], run: [[-8.8, 20.1], [8.4, 20.1]] },
  "CAM-03": { zone: "Centro Comunal", pos: [22, 18.5], run: [[20, 6.4], [31, 6.4]] },
  "CAM-04": { zone: "Calle Principal", pos: [-25, 7.5], run: [[-31, 20], [-19, 20]] }
};

const box = (w, h, d, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
};

function createCamera(id, [x, z]) {
  const g = new THREE.Group();
  const metal = stdMat("#8d969e", { metalness: 0.6, roughness: 0.4 });
  g.add(box(0.16, 5.6, 0.16, metal, 0, 2.8, 0));
  g.add(box(0.5, 0.7, 0.35, stdMat("#e8ecef"), 0, 1.6, 0));
  const head = new THREE.Group(); // mira hacia +z
  head.position.y = 5.7;
  head.add(box(0.42, 0.4, 0.95, stdMat("#f4f6f8", { roughness: 0.4 }), 0, 0, 0.15));
  head.add(box(0.5, 0.06, 1.15, stdMat("#cfd5da"), 0, 0.24, 0.2));
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 16), stdMat("#0b0f14", { roughness: 0.1, metalness: 0.7 }));
  lens.rotation.x = Math.PI / 2;
  lens.position.z = 0.66;
  head.add(lens);
  const led = new THREE.MeshStandardMaterial({ color: "#222222", emissive: "#22c55e", emissiveIntensity: 2 });
  head.add(box(0.07, 0.07, 0.04, led, 0.14, 0.12, 0.64));
  // haz de vigilancia
  const coneGeo = new THREE.ConeGeometry(4, 13, 28, 1, true);
  coneGeo.translate(0, -6.5, 0);
  coneGeo.rotateX(-Math.PI / 2);
  const coneMat = new THREE.MeshBasicMaterial({ color: "#38bdf8", transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.raycast = () => {};
  cone.position.z = 0.7;
  head.add(cone);
  g.add(head);
  g.position.set(x, 0.2, z);
  g.userData.selectId = id;
  return { g, head, led, coneMat, cone, look: new THREE.Vector3() };
}

function createPolice() {
  const g = createVehicle("car", 1); // blanco
  g.add(box(1.5, 0.5, 1.83, stdMat("#14532d"), 0, 0.85, 0));
  const red = new THREE.MeshStandardMaterial({ color: "#5a0000", emissive: "#ff1a1a", emissiveIntensity: 0 });
  const blue = new THREE.MeshStandardMaterial({ color: "#00125a", emissive: "#2450ff", emissiveIntensity: 0 });
  g.add(box(0.35, 0.18, 0.7, red, -0.25, 2.04, 0.38));
  g.add(box(0.35, 0.18, 0.7, blue, -0.25, 2.04, -0.38));
  g.visible = false;
  return { g, red, blue };
}

function dress(person, color) {
  const m = stdMat(color);
  person.children[0].material = m;
  return person;
}

function walkTo(obj, x, z, speed, dt) {
  const dx = x - obj.position.x;
  const dz = z - obj.position.z;
  const d = Math.hypot(dx, dz);
  const step = Math.min(d, speed * dt);
  if (d > 0.001) {
    obj.position.x += (dx / d) * step;
    obj.position.z += (dz / d) * step;
    obj.rotation.y = Math.atan2(-dz, dx);
    obj.position.y = 0.2 + Math.abs(Math.sin(performance.now() / 70)) * 0.12;
  }
  return d - step;
}

export class SecuritySystem {
  constructor(scene, traffic, onEvent) {
    this.traffic = traffic;
    this.onEvent = onEvent;
    this.cams = {};
    Object.entries(CAMERAS).forEach(([id, c]) => {
      const cam = createCamera(id, c.pos);
      scene.add(cam.g);
      this.cams[id] = cam;
    });
    this.police = createPolice();
    this.thief = dress(createPerson(5), "#15171a");
    this.thief.add(box(0.36, 0.14, 0.36, stdMat("#15171a"), 0, 1.86, 0)); // pasamontañas
    this.thief.add(box(0.5, 0.4, 0.3, stdMat("#8a5a2b"), -0.25, 1.1, 0.25)); // bolso robado
    this.victim = dress(createPerson(3), "#f3d34a");
    this.officer = dress(createPerson(0), "#14532d");
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.15, 40),
      new THREE.MeshBasicMaterial({ color: "#ef4444", transparent: true, depthWrite: false, side: THREE.DoubleSide })
    );
    this.ring.rotation.x = -Math.PI / 2;
    [this.thief, this.victim, this.officer, this.ring].forEach((o) => {
      o.visible = false;
      scene.add(o);
    });
    scene.add(this.police.g);
    this.lens = new THREE.PerspectiveCamera(40, 16 / 9, 0.3, 500);
    this.incident = null;
    this.viewing = null;
    this.ext = { x: 0, z: ROAD_Z, hx: 2.1, hz: 0.9, ignoreAxis: "x" };
  }

  get selectables() {
    return Object.values(this.cams).map((c) => c.g);
  }

  setVisible(on) {
    Object.values(this.cams).forEach((c) => {
      c.cone.visible = on;
    });
  }

  startRobbery(camId) {
    if (this.incident) return;
    const ids = Object.keys(CAMERAS);
    const id = camId || ids[Math.floor(Math.random() * ids.length)];
    const c = CAMERAS[id];
    const [a, b] = c.run;
    this.incident = { id, zone: c.zone, phase: "robo", t: 0, stopX: b[0] - 1 };
    this.victim.position.set(a[0] - 0.9, 0.2, a[1]);
    this.victim.rotation.y = 0;
    this.thief.position.set(a[0], 0.2, a[1]);
    this.thief.rotation.set(0, Math.PI, 0);
    this.thief.visible = this.victim.visible = this.ring.visible = true;
    this.viewing = id;
    this.onEvent?.({ kind: "alert", text: `ROBO detectado en ${c.zone} por ${id}` });
  }

  #sendPolice() {
    this.policeX = -START;
    this.policeV = 20;
    this.police.g.visible = true;
    this.traffic.emergency = true;
    this.traffic.externals.push(this.ext);
    this.onEvent?.({ kind: "police", text: "Patrulla en camino; los autos le abren paso" });
  }

  clear() {
    this.incident = null;
    [this.thief, this.victim, this.officer, this.ring, this.police.g].forEach((o) => {
      o.visible = false;
    });
    this.thief.rotation.set(0, 0, 0);
    this.thief.scale.y = 1;
    this.traffic.emergency = false;
    this.traffic.externals = this.traffic.externals.filter((e) => e !== this.ext);
    this.stopTraffic = false;
  }

  update(dt, t) {
    const inc = this.incident;
    if (inc) this.#run(inc, dt, t);

    Object.entries(this.cams).forEach(([id, cam]) => {
      const c = CAMERAS[id];
      const tracking = inc?.id === id && this.thief.visible;
      const mid = (c.run[0][0] + c.run[1][0]) / 2;
      const goal = tracking
        ? this.thief.position.clone().setY(1.2)
        : new THREE.Vector3(mid + Math.sin(t * 0.5 + c.pos[0]) * 7, 1, c.run[0][1]);
      if (cam.look.lengthSq() === 0) cam.look.copy(goal);
      cam.look.lerp(goal, Math.min(1, dt * (tracking ? 5 : 2)));
      cam.head.lookAt(cam.look);
      cam.coneMat.color.set(tracking ? "#ef4444" : "#38bdf8");
      cam.coneMat.opacity = tracking ? 0.13 + 0.08 * Math.sin(t * 8) : 0.06;
      cam.led.emissive.set(tracking ? "#ff2a2a" : "#22c55e");
    });
  }

  #run(inc, dt, t) {
    inc.t += dt;
    const c = CAMERAS[inc.id];
    const end = c.run[1];
    this.ring.position.set(this.thief.position.x, 0.28, this.thief.position.z);
    this.ring.scale.setScalar(1 + 0.25 * Math.sin(t * 8));

    if (inc.phase === "robo") {
      this.thief.rotation.z = Math.sin(t * 25) * 0.15; // forcejeo
      if (inc.t > 2) {
        inc.phase = "huida";
        this.thief.rotation.z = 0;
        this.#sendPolice();
      }
    } else if (inc.phase === "huida") {
      const left = walkTo(this.thief, end[0], end[1], 2.6, dt);
      this.victim.position.y = 0.2 + Math.abs(Math.sin(t * 9)) * 0.15; // pide ayuda
      if (left < 0.05) this.thief.scale.y = 0.7; // se agacha
    }

    if (this.police.g.visible) {
      const leaving = inc.phase === "retirada";
      const dist = inc.stopX - this.policeX;
      const target = leaving ? 18 : Math.min(20, Math.sqrt(Math.max(0, 12 * dist)));
      this.policeV += Math.max(-14 * dt, Math.min(8 * dt, target - this.policeV));
      if (leaving || inc.phase === "huida" || inc.phase === "robo") this.policeX += Math.max(0, this.policeV) * dt;
      this.police.g.position.set(this.policeX, 0, ROAD_Z);
      this.ext.x = this.policeX;
      const on = Math.sin(t * 16) > 0;
      this.police.red.emissiveIntensity = on ? 5 : 0.1;
      this.police.blue.emissiveIntensity = on ? 0.1 : 5;

      if (inc.phase === "huida" && dist < 0.6) {
        inc.phase = "captura";
        this.stopTraffic = true; // se detiene el tráfico para que cruce el agente
        this.officer.position.set(this.policeX, 0.2, ROAD_Z + Math.sign(end[1] - ROAD_Z) * 1.4);
        this.officer.visible = true;
        this.onEvent?.({ kind: "police", text: "La patrulla llegó al lugar" });
      }
    }
    if (inc.phase === "captura") {
      walkTo(this.thief, end[0], end[1], 2.6, dt);
      const left = walkTo(this.officer, end[0] - 0.8, end[1], 4, dt);
      if (left < 0.1) {
        inc.phase = "capturado";
        inc.t = 0;
        this.onEvent?.({ kind: "ok", text: `Sospechoso detenido en ${inc.zone}` });
      }
    } else if (inc.phase === "capturado" && inc.t > 3) {
      inc.phase = "retirada";
      this.thief.visible = this.officer.visible = this.ring.visible = false;
      this.stopTraffic = false;
    } else if (inc.phase === "retirada" && this.policeX > START) {
      this.onEvent?.({ kind: "ok", text: `Caso cerrado en ${inc.zone}` });
      this.clear();
    }
  }

  /** Coloca la lente virtual en la cámara que se está viendo. */
  lensFor(id) {
    const cam = this.cams[id];
    cam.head.getWorldPosition(this.lens.position);
    this.lens.position.y += 0.3;
    const tracking = this.incident?.id === id && this.thief.visible;
    const fov = tracking ? 26 : 48;
    this.lens.fov += (fov - this.lens.fov) * 0.12;
    this.lens.updateProjectionMatrix();
    this.lens.lookAt(cam.look);
    return this.lens;
  }
}
