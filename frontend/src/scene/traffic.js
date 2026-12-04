import { createVehicle } from "./models";
import { MAIN, EXTENT, halfX, halfZ } from "./city";
import { seeded } from "./textures";

/**
 * Simulación de tráfico simple con seguimiento de vehículos y semáforo en el
 * cruce MOV-01 x MOV-02. La congestión predicha por el modelo controla
 * cuántos vehículos circulan y a qué velocidad.
 */
export class TrafficSim {
  constructor(scene) {
    this.scene = scene;
    this.rnd = seeded(77);
    this.congestion = 0.3;
    this.time = 0;
    this.externals = []; // camión y patrulla: { x, z, hx, hz, ignoreAxis }
    this.emergency = false; // los autos se apartan y el semáforo da paso
    this.halted = false; // terremoto: todos se detienen
    this.speedFactor = 1; // inundación: circulan despacio
    this.yieldShift = 0;
    this.phase = "EW";
    this.signal = { EW: "green", NS: "red" };
    const z = MAIN.mov01Z;
    const x = MAIN.mov02X;
    const stopEW = x - halfX(x) - 2.2; // línea de pare antes del cruce (coordenada u)
    const stopNS = z - halfZ(z) - 2.2;
    // u = coordenada a lo largo del sentido de marcha; fixed = posición transversal
    this.lanes = [
      { road: "MOV-01", axis: "x", dir: 1, fixed: z + 1.25, stopU: stopEW, group: "EW", max: 16 },
      { road: "MOV-01", axis: "x", dir: 1, fixed: z + 3.75, stopU: stopEW, group: "EW", max: 16, buses: true },
      { road: "MOV-01", axis: "x", dir: -1, fixed: z - 1.25, stopU: -(x + halfX(x) + 2.2), group: "EW", max: 16 },
      { road: "MOV-01", axis: "x", dir: -1, fixed: z - 3.75, stopU: -(x + halfX(x) + 2.2), group: "EW", max: 16, buses: true },
      { road: "MOV-02", axis: "z", dir: -1, fixed: x + 1.85, stopU: -(z + halfZ(z) + 2.2), group: "NS", max: 13 },
      { road: "MOV-02", axis: "z", dir: 1, fixed: x - 1.85, stopU: stopNS, group: "NS", max: 13 }
    ];
    this.lanes.forEach((lane, li) => {
      lane.cars = [];
      lane.target = 4;
      for (let k = 0; k < lane.max; k++) {
        const r = this.rnd();
        const type = lane.buses && r < 0.12 ? "bus" : r < 0.3 ? "taxi" : r < 0.38 ? "van" : "car";
        const mesh = createVehicle(type, li * 7 + k);
        mesh.visible = false;
        scene.add(mesh);
        lane.cars.push({ mesh, u: 0, v: 0, len: mesh.userData.length, active: false, vmul: 0.85 + this.rnd() * 0.3 });
      }
    });
    // distribución inicial
    this.lanes.forEach((lane) => this.#spread(lane, 5));
  }

  #spread(lane, n) {
    const step = (EXTENT * 2) / n;
    lane.cars.forEach((c, i) => {
      c.active = i < n;
      c.u = -EXTENT + i * step + this.rnd() * 3;
      c.v = 8;
      c.mesh.visible = c.active;
    });
  }

  setCongestion(level, roadLevels = {}) {
    this.congestion = level;
    this.lanes.forEach((lane) => {
      const c = roadLevels[lane.road] ?? level;
      lane.congestion = c;
      lane.target = Math.round(2 + c * (lane.max - 2));
    });
  }

  #place(lane, car) {
    const m = car.mesh;
    // con una emergencia, los carriles interiores se abren hacia afuera
    let fixed = lane.fixed;
    if (lane.road === "MOV-01") {
      const off = lane.fixed - MAIN.mov01Z;
      fixed += Math.sign(off) * (Math.abs(off) < 2 ? 0.62 : 0.2) * this.yieldShift;
    }
    if (lane.axis === "x") {
      m.position.set(car.u * lane.dir, 0, fixed);
      m.rotation.y = lane.dir > 0 ? 0 : Math.PI;
    } else {
      m.position.set(lane.fixed, 0, car.u * lane.dir);
      m.rotation.y = lane.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    }
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    // ciclo semafórico: verde EW más largo (vía principal)
    const cycle = 26;
    const t = this.time % cycle;
    if (t < 13) this.signal = { EW: "green", NS: "red" };
    else if (t < 15.5) this.signal = { EW: "amber", NS: "red" };
    else if (t < 23.5) this.signal = { EW: "red", NS: "green" };
    else this.signal = { EW: "red", NS: "amber" };

    if (this.emergency) this.signal = { EW: "green", NS: "red" };
    this.yieldShift += ((this.emergency ? 1 : 0) - this.yieldShift) * Math.min(1, dt * 3);

    this.lanes.forEach((lane) => {
      const cong = lane.congestion ?? this.congestion;
      const vmax = this.halted ? 0 : 14 * (1 - 0.72 * cong) * this.speedFactor;
      const active = lane.cars.filter((c) => c.active).sort((a, b) => b.u - a.u);
      const light = this.signal[lane.group];
      active.forEach((car, idx) => {
        const leader = active[idx - 1];
        let gap = leader ? leader.u - leader.len / 2 - (car.u + car.len / 2) : Infinity;
        // obstáculo virtual en la línea de pare
        const front = car.u + car.len / 2;
        if (light !== "green" && front <= lane.stopU + 0.3 && front > lane.stopU - (light === "amber" ? 18 : 45)) {
          const canClear = light === "amber" && lane.stopU - front < 4;
          if (!canClear) gap = Math.min(gap, lane.stopU - front);
        }
        this.externals.forEach((e) => {
          if (e.ignoreAxis === lane.axis) return;
          const onX = lane.axis === "x";
          const lateral = Math.abs((onX ? e.z : e.x) - lane.fixed);
          if (lateral > (onX ? e.hz : e.hx) + 1.15) return;
          const eu = (onX ? e.x : e.z) * lane.dir;
          if (eu > car.u) gap = Math.min(gap, eu - (onX ? e.hx : e.hz) - front);
        });
        const desired = vmax * car.vmul;
        const safe = Math.max(0, (gap - 1.8) / 1.1);
        const target = Math.min(desired, safe);
        const acc = target > car.v ? 3.2 : 9;
        car.v += Math.max(-acc * dt, Math.min(acc * dt, target - car.v));
        car.u += car.v * dt;
      });
      // reciclaje de vehículos al final del tramo
      active.forEach((car) => {
        if (car.u > EXTENT + 5) {
          const count = lane.cars.filter((c) => c.active).length;
          if (count > lane.target) {
            car.active = false;
            car.mesh.visible = false;
          } else {
            car.u = -EXTENT - 5;
          }
        }
      });
      // incorporar vehículos si se requieren más
      const actives = lane.cars.filter((c) => c.active);
      if (actives.length < lane.target) {
        const last = actives.reduce((m, c) => Math.min(m, c.u), Infinity);
        if (last > -EXTENT + 12) {
          const spare = lane.cars.find((c) => !c.active);
          if (spare) {
            spare.active = true;
            spare.u = -EXTENT - 5;
            spare.v = vmax * 0.8;
            spare.mesh.visible = true;
          }
        }
      }
      lane.cars.forEach((c) => c.active && this.#place(lane, c));
    });
    return this.signal;
  }

  /** Distancia libre por delante de un vehículo especial. */
  gapAhead(pos, dir, half) {
    let best = Infinity;
    this.lanes.forEach((lane) => {
      const parallel = Math.abs(lane.axis === "x" ? dir.x : dir.z) > 0.7;
      lane.cars.forEach((c) => {
        if (!c.active) return;
        const dx = c.mesh.position.x - pos.x;
        const dz = c.mesh.position.z - pos.z;
        const along = dx * dir.x + dz * dir.z;
        const lat = Math.abs(dx * dir.z - dz * dir.x);
        if (along <= 0 || along > 24 || lat > (parallel ? 1.7 : 1.25 + c.len / 2)) return;
        best = Math.min(best, along - half - (parallel ? c.len / 2 : 1));
      });
    });
    return best;
  }

  /** Promedio de velocidad actual (km/h) para mostrar en la interfaz. */
  get averageSpeedKmh() {
    let sum = 0;
    let n = 0;
    this.lanes.forEach((l) =>
      l.cars.forEach((c) => {
        if (c.active) {
          sum += c.v;
          n++;
        }
      })
    );
    return n ? (sum / n) * 3.6 : 0;
  }

  get vehicleCount() {
    return this.lanes.reduce((s, l) => s + l.cars.filter((c) => c.active).length, 0);
  }
}
