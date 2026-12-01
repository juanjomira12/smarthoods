import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { Environment } from "./environment";
import { buildCity } from "./city";
import { TrafficSim } from "./traffic";
import { nightMaterials, headlightMat, taillightMat, headPoolMat } from "./models";

export const CAMERA_VIEWS = {
  general: { label: "General", pos: [-58, 54, 82], target: [4, 0, 6] },
  cenital: { label: "Cenital", pos: [4, 165, 8.01], target: [4, 0, 8] },
  calle: { label: "Calle", pos: [-37, 2.1, 19.4], target: [8, 2.4, 10.5] },
  parque: { label: "Parque", pos: [-22, 16, 26], target: [0, 1, -1] }
};

const LABELS = {
  "LUZ-01": { axis: "lighting", icon: "◉" },
  "LUZ-02": { axis: "lighting", icon: "◉" },
  "RES-01": { axis: "waste", icon: "▣" },
  "RES-02": { axis: "waste", icon: "▣" },
  "MOV-01": { axis: "mobility", icon: "➜" },
  "MOV-02": { axis: "mobility", icon: "➜" }
};

const levelColor = (v, lo, hi) => (v >= hi ? "#ef4444" : v >= lo ? "#f59e0b" : "#22c55e");
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class NeighborhoodScene {
  constructor(container, { onSelect, onStats } = {}) {
    this.container = container;
    this.onSelect = onSelect;
    this.onStats = onStats;
    this.layers = { lighting: true, waste: true, mobility: true };
    this.data = null;
    this.selected = null;
    this.flight = null;

    const w = container.clientWidth;
    const h = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.setSize(w, h);
    this.labelRenderer.domElement.className = "label-layer";
    container.appendChild(this.labelRenderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, w / h, 0.5, 1200);
    const v = CAMERA_VIEWS.general;
    this.camera.position.set(...v.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...v.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.04;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 260;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener("start", () => {
      this.flight = null;
    });

    this.env = new Environment(this.scene);
    this.city = buildCity(this.scene);
    this.traffic = new TrafficSim(this.scene);

    this.#buildLabels();
    this.#buildSelectionRing();
    this.#bindEvents();

    this.clock = new THREE.Clock();
    this.statsTimer = 0;
    this.#loop();
  }

  // ------------------------------------------------------------------ setup
  #buildLabels() {
    this.labels = {};
    Object.entries(LABELS).forEach(([id, meta]) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `map-label axis-${meta.axis}`;
      el.innerHTML = `<span class="dot"></span><span class="lid">${id}</span><span class="val">—</span>`;
      el.addEventListener("pointerdown", (e) => e.stopPropagation());
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        this.select(id, true);
      });
      const obj = new CSS2DObject(el);
      obj.position.copy(this.city.anchors[id]);
      this.scene.add(obj);
      this.labels[id] = { obj, el, axis: meta.axis };
    });
  }

  #buildSelectionRing() {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.75, 3.0, 64),
      new THREE.MeshBasicMaterial({ color: "#60a5fa", transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.visible = false;
    ring.renderOrder = 5;
    this.scene.add(ring);
    this.selRing = ring;
  }

  #bindEvents() {
    const dom = this.renderer.domElement;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    let down = null;

    this._onDown = (e) => {
      down = { x: e.clientX, y: e.clientY };
    };
    this._onUp = (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4;
      down = null;
      if (moved) return;
      const id = this.#pick(e);
      if (id) this.select(id, true);
    };
    this._onMove = (e) => {
      if (down) return;
      const id = this.#pick(e);
      dom.style.cursor = id ? "pointer" : "grab";
      if (id !== this.hoverId) {
        if (this.hoverId) this.labels[this.hoverId]?.el.classList.remove("hover");
        this.hoverId = id;
        if (id) this.labels[id]?.el.classList.add("hover");
      }
    };
    this._onResize = () => this.resize();
    dom.addEventListener("pointerdown", this._onDown);
    dom.addEventListener("pointerup", this._onUp);
    dom.addEventListener("pointermove", this._onMove);
    window.addEventListener("resize", this._onResize);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
  }

  #pick(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const candidates = this.city.selectables.filter((o) => o.visible);
    const hits = this.raycaster.intersectObjects(candidates, true);
    for (const hit of hits) {
      if (hit.object.isSprite) continue;
      let o = hit.object;
      while (o && !o.userData.selectId) o = o.parent;
      if (!o) continue;
      const axis = LABELS[o.userData.selectId]?.axis;
      if (axis && !this.layers[axis]) continue;
      return o.userData.selectId;
    }
    return null;
  }

  // ------------------------------------------------------------------ API pública
  resize() {
    const w = this.container.clientWidth;
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.labelRenderer.setSize(w, h);
  }

  setScenario(hour, weather) {
    this.env.setTarget(hour, weather);
    this.weather = weather;
  }

  setLayers(layers) {
    this.layers = { ...layers };
    Object.values(this.labels).forEach((l) => {
      l.obj.visible = this.layers[l.axis];
    });
    Object.values(this.city.roadOverlays).flat().forEach((m) => {
      m.visible = this.layers.mobility;
    });
    Object.values(this.city.stations).forEach((s) => {
      s.children.forEach((c, i) => {
        // el hijo con índice 4 es el indicador de llenado
        if (i === 4) c.visible = this.layers.waste;
      });
    });
    if (this.selected && !this.layers[LABELS[this.selected]?.axis]) this.select(null);
  }

  setData(data) {
    this.data = data;
    if (!data) return;
    // residuos
    (data.waste?.items || []).forEach((item) => {
      const st = this.city.stations[item.id];
      const pct = item.predicted_fill_pct ?? data.waste.fill_pct;
      st?.userData.setFill(pct);
      this.#setLabel(item.id, `${Math.round(pct)}%`, levelColor(pct, 45, 75));
    });
    // iluminación
    (data.lighting?.items || []).forEach((item) => {
      const v = item.predicted_intensity ?? data.lighting.demand;
      this.#setLabel(item.id, `${Math.round(v * 100)}%`, v >= 0.65 ? "#facc15" : v >= 0.35 ? "#fde68a" : "#94a3b8");
    });
    // movilidad
    const roadLevels = {};
    (data.mobility?.items || []).forEach((item) => {
      const c = item.predicted_congestion ?? data.mobility.congestion_level;
      roadLevels[item.id] = c;
      const col = levelColor(c, 0.4, 0.65);
      (this.city.roadOverlays[item.id] || []).forEach((m) => m.material.color.set(col));
      this.#setLabel(item.id, `${Math.round(c * 100)}%`, col);
    });
    this.traffic.setCongestion(data.mobility?.congestion_level ?? 0.3, roadLevels);
  }

  #setLabel(id, text, color) {
    const l = this.labels[id];
    if (!l) return;
    l.el.querySelector(".val").textContent = text;
    l.el.style.setProperty("--status", color);
  }

  select(id, fly = false) {
    if (this.selected) this.labels[this.selected]?.el.classList.remove("selected");
    this.selected = id;
    if (!id) {
      this.selRing.visible = false;
      this.onSelect?.(null);
      return;
    }
    this.labels[id]?.el.classList.add("selected");
    const a = this.city.anchors[id];
    this.selRing.position.set(a.x, 0.3, a.z);
    const isRoad = id.startsWith("MOV");
    this.selRing.scale.setScalar(isRoad ? 1.6 : id === "LUZ-01" ? 2.6 : 1.1);
    this.selRing.visible = true;
    this.onSelect?.(id);
    if (fly) {
      const target = new THREE.Vector3(a.x, isRoad ? 0 : 1.5, a.z);
      const offset = isRoad ? new THREE.Vector3(id === "MOV-01" ? -18 : 26, 22, id === "MOV-01" ? 26 : -18) : new THREE.Vector3(14, 11, 16);
      if (id === "LUZ-01") offset.set(-18, 16, 22);
      if (id === "LUZ-02") offset.set(-10, 9, 18);
      this.flyTo(target.clone().add(offset), target);
    }
  }

  setView(key) {
    const v = CAMERA_VIEWS[key] || CAMERA_VIEWS.general;
    this.flyTo(new THREE.Vector3(...v.pos), new THREE.Vector3(...v.target));
  }

  flyTo(pos, target, duration = 1.4) {
    this.flight = {
      t: 0,
      duration,
      fromPos: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      toPos: pos,
      toTarget: target
    };
  }

  // ------------------------------------------------------------------ bucle
  #loop() {
    this.raf = requestAnimationFrame(() => this.#loop());
    const dt = Math.min(this.clock.getDelta(), 0.1);
    const t = this.clock.elapsedTime;

    if (this.flight) {
      const f = this.flight;
      f.t += dt / f.duration;
      const k = easeInOut(Math.min(1, f.t));
      this.camera.position.lerpVectors(f.fromPos, f.toPos, k);
      this.controls.target.lerpVectors(f.fromTarget, f.toTarget, k);
      if (f.t >= 1) this.flight = null;
    }
    this.controls.update();

    this.env.update(dt, t);
    const dark = this.env.darkness;
    const rain = this.env.state.rain;

    // ventanas y vitrinas
    const winI = Math.max(0, dark - 0.15) * 1.5;
    nightMaterials.forEach((m) => {
      m.emissiveIntensity = winI;
    });

    // asfalto mojado
    this.city.asphaltMat.roughness = 0.92 - rain * 0.5;
    this.city.asphaltMat.metalness = rain * 0.25;

    // luminarias
    const items = this.data?.lighting?.items || [];
    const demand = this.data?.lighting?.demand ?? 0.5;
    Object.entries(this.city.lampGroups).forEach(([gid, grp]) => {
      let level;
      if (!this.layers.lighting) level = dark > 0.45 ? 1 : 0; // alumbrado convencional on/off
      else {
        const it = items.find((i) => i.id === gid);
        level = it ? it.predicted_intensity : Math.min(1, 0.5 + 0.6 * demand) * 0.85;
      }
      grp.current = (grp.current ?? level) + (level - (grp.current ?? level)) * Math.min(1, dt * 3);
      const L = grp.current;
      const pulse = this.selected === gid ? 0.15 * (1 + Math.sin(t * 5)) : 0;
      grp.mats.bulb.emissiveIntensity = 0.15 + L * (0.6 + 2.6 * dark) + pulse * 4;
      grp.mats.glow.opacity = Math.min(1, L * (0.15 + 0.85 * dark) + pulse);
      grp.mats.pool.opacity = L * dark * 0.75;
      (grp.lights || []).forEach((pl) => {
        pl.intensity = L * dark * 60;
      });
    });

    // vehículos: faros encendidos de noche o con lluvia
    const lightsOn = Math.max(dark, rain * 0.7);
    headlightMat.emissiveIntensity = 0.3 + lightsOn * 3;
    taillightMat.emissiveIntensity = 0.4 + lightsOn * 2.2;
    headPoolMat.opacity = lightsOn * 0.4;

    const signal = this.traffic.update(dt);
    this.city.trafficLights.forEach((tl) => tl.obj.userData.setState(signal[tl.axis]));

    // flujo animado sobre las vías de datos
    Object.entries(this.city.roadOverlays).forEach(([id, meshes]) => {
      const c = this.data?.mobility?.items?.find((i) => i.id === id)?.predicted_congestion ?? 0.3;
      const pulse = this.selected === id ? 0.25 + 0.2 * Math.sin(t * 5) : 0;
      meshes.forEach((m) => {
        m.material.map.offset.x -= dt * (1.4 - c * 1.1);
        m.material.opacity = 0.38 + pulse;
      });
    });

    // peatones (más gente de día)
    const crowd = 0.25 + (1 - dark) * 0.65 - rain * 0.35;
    this.city.pedestrians.forEach((p) => {
      const u = p.userData;
      p.visible = u.rank < crowd;
      if (!p.visible) return;
      u.s = (u.s + u.speed * dt + u.perim) % u.perim;
      const { x0, x1, z0, z1 } = u.loop;
      const W = x1 - x0;
      const D = z1 - z0;
      let s = u.s;
      let x;
      let z;
      let ang;
      if (s < W) {
        x = x0 + s;
        z = z0;
        ang = 0;
      } else if ((s -= W) < D) {
        x = x1;
        z = z0 + s;
        ang = -Math.PI / 2;
      } else if ((s -= D) < W) {
        x = x1 - s;
        z = z1;
        ang = Math.PI;
      } else {
        s -= W;
        x = x0;
        z = z1 - s;
        ang = Math.PI / 2;
      }
      if (u.speed < 0) ang += Math.PI;
      p.position.set(x, 0.2 + Math.abs(Math.sin((t + u.phase) * 7)) * 0.05, z);
      p.rotation.y = ang;
    });

    this.city.animated.forEach((o) => o.userData.animate?.(t));

    if (this.selRing.visible) {
      this.selRing.material.opacity = 0.55 + 0.35 * Math.sin(t * 4);
      this.selRing.rotation.z += dt * 0.6;
    }

    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);

    this.statsTimer += dt;
    if (this.statsTimer > 0.5 && this.onStats) {
      this.statsTimer = 0;
      this.onStats({
        speed: this.traffic.averageSpeedKmh,
        vehicles: this.traffic.vehicleCount,
        signal: signal.EW
      });
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    const dom = this.renderer.domElement;
    dom.removeEventListener("pointerdown", this._onDown);
    dom.removeEventListener("pointerup", this._onUp);
    dom.removeEventListener("pointermove", this._onMove);
    window.removeEventListener("resize", this._onResize);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.renderer.dispose();
    dom.remove();
    this.labelRenderer.domElement.remove();
  }
}
