import * as THREE from "three";

// ---------------------------------------------------------------------------
// Eventos naturales (simulación): terremoto, tormenta eléctrica e inundación.
// ---------------------------------------------------------------------------
export const DISASTERS = {
  terremoto: { label: "Terremoto", duration: 15, start: "TERREMOTO: todos a zonas abiertas", end: "El temblor terminó", weather: null },
  tormenta: { label: "Tormenta eléctrica", duration: 22, start: "TORMENTA ELÉCTRICA sobre el barrio", end: "La tormenta pasó", weather: "lluvia" },
  inundacion: { label: "Inundación", duration: 30, start: "INUNDACIÓN: evitar las calles", end: "El agua bajó", weather: "lluvia" }
};

// Desplaza cada punto según su altura: los edificios se mecen desde la base.
const quake = { uQuake: { value: 0 }, uQuakeT: { value: 0 } };
function makeSway(material) {
  if (!material.isMeshStandardMaterial || material.userData.sway) return;
  material.userData.sway = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, quake);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uQuake;\nuniform float uQuakeT;")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        if (uQuake > 0.001) {
          vec4 wq = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wq = instanceMatrix * wq;
          #endif
          wq = modelMatrix * wq;
          float hq = max(wq.y, 0.0) * 0.045 * uQuake;
          wq.x += sin(uQuakeT * 11.0 + wq.z * 0.07) * hq;
          wq.z += cos(uQuakeT * 8.0 + wq.x * 0.07) * hq * 0.7;
          mvPosition = viewMatrix * wq;
          gl_Position = projectionMatrix * mvPosition;
        }`
      );
  };
  material.customProgramCacheKey = () => "sway";
  material.needsUpdate = true;
}

export class Disasters {
  constructor(scene, onEvent) {
    this.scene = scene;
    this.onEvent = onEvent;
    this.active = null;
    this.level = 0; // intensidad suavizada 0..1
    this.shake = new THREE.Vector3();
    this.flash = 0;
    this.waterLevel = -0.3;

    scene.traverse((o) => {
      if (o.material) [].concat(o.material).forEach(makeSway);
    });

    // polvo
    const n = 900;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * 130, Math.random() * 9, (Math.random() - 0.5) * 130], i * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,0.8)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    this.dust = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), color: "#b39b7d", size: 5, transparent: true, opacity: 0, depthWrite: false })
    );
    this.dust.visible = false;
    scene.add(this.dust);

    // escombros que caen
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.3, 0.35), new THREE.MeshStandardMaterial({ color: "#a65a3e", roughness: 1 }), 160);
    this.debris.castShadow = true;
    this.debris.frustumCulled = false;
    this.debris.visible = false;
    this.bricks = Array.from({ length: 160 }, () => ({ p: new THREE.Vector3(), r: new THREE.Euler(), vy: 0, delay: 0 }));
    scene.add(this.debris);

    // agua
    this.water = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 260, 90, 90).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: "#8a6a3f", roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.93 })
    );
    this.water.visible = false;
    this.water.renderOrder = 4;
    scene.add(this.water);

    // rayos
    this.bolt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: "#eaf2ff", fog: false }));
    this.bolt.visible = false;
    scene.add(this.bolt);
    this.flashLight = new THREE.DirectionalLight("#dbe8ff", 0);
    this.flashLight.position.set(30, 90, 20);
    scene.add(this.flashLight);
    this.nextBolt = 0;
  }

  get weather() {
    return this.active ? DISASTERS[this.active].weather : null;
  }

  start(type) {
    if (!DISASTERS[type]) return;
    this.active = type;
    this.time = 0;
    this.nextBolt = 1.5;
    if (type === "terremoto") {
      this.bricks.forEach((b) => {
        // caen junto a las fachadas de las manzanas centrales
        const bx = (Math.floor(Math.random() * 5) - 2) * 26;
        const bz = (Math.floor(Math.random() * 5) - 2) * 26;
        const side = Math.random() > 0.5 ? 1 : -1;
        b.p.set(bx + (Math.random() - 0.5) * 16, 6 + Math.random() * 6, bz + side * (8 + Math.random() * 1.6));
        b.vy = 0;
        b.delay = 1 + Math.random() * 9;
      });
    }
    this.onEvent?.({ kind: "alert", text: DISASTERS[type].start });
  }

  stop() {
    if (!this.active) return;
    this.onEvent?.({ kind: "ok", text: DISASTERS[this.active].end });
    this.active = null;
  }

  #strike() {
    const x = (Math.random() - 0.5) * 220;
    const z = -60 - Math.random() * 110;
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const k = 1 - i / 12;
      pts.push(new THREE.Vector3(x + (Math.random() - 0.5) * 12 * (k + 0.2), k * 85, z + (Math.random() - 0.5) * 8));
    }
    this.bolt.geometry.dispose();
    this.bolt.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0.05), 60, 0.35, 5);
    this.bolt.visible = true;
    this.flash = 1;
  }

  update(dt, t, reducedMotion) {
    if (this.active) {
      this.time += dt;
      if (this.time > DISASTERS[this.active].duration) this.stop();
    }
    const quaking = this.active === "terremoto";
    // terremoto: sube, aguanta y se apaga
    const goal = quaking ? Math.min(1, this.time / 1.5) * Math.min(1, (DISASTERS.terremoto.duration - this.time) / 4) : 0;
    this.level += (goal - this.level) * Math.min(1, dt * 4);
    quake.uQuake.value = this.level < 0.002 ? 0 : this.level;
    quake.uQuakeT.value = t;
    const amp = this.level * (reducedMotion ? 0 : 0.55);
    this.shake.set(Math.sin(t * 37) * amp, Math.sin(t * 47 + 1) * amp * 0.7, Math.cos(t * 41) * amp);

    this.dust.visible = this.level > 0.02;
    if (this.dust.visible) {
      this.dust.material.opacity = this.level * 0.3;
      const a = this.dust.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) a.setY(i, (a.getY(i) + dt * 1.2) % 9);
      a.needsUpdate = true;
    }

    this.debris.visible = quaking || this.debrisTimer > 0;
    this.debrisTimer = quaking ? 8 : Math.max(0, (this.debrisTimer || 0) - dt); // luego se limpian
    if (this.debris.visible) {
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      this.bricks.forEach((b, i) => {
        b.delay -= dt;
        const falling = b.delay <= 0;
        if (falling && b.p.y > 0.35) {
          b.vy -= 9.8 * dt;
          b.p.y = Math.max(0.35, b.p.y + b.vy * dt);
          b.r.x += dt * 5;
          b.r.z += dt * 3;
        }
        m.compose(b.p, q.setFromEuler(b.r), new THREE.Vector3().setScalar(falling ? 1 : 0.0001));
        this.debris.setMatrixAt(i, m);
      });
      this.debris.instanceMatrix.needsUpdate = true;
    }

    // inundación
    const wet = this.active === "inundacion" && this.time < DISASTERS.inundacion.duration - 6;
    this.waterLevel += ((wet ? 0.75 : -0.3) - this.waterLevel) * Math.min(1, dt * 0.35);
    this.water.visible = this.waterLevel > -0.05;
    this.water.position.y = this.waterLevel;
    if (this.water.visible) {
      const p = this.water.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) * 0.5 + t * 2) * 0.05 + Math.cos(p.getZ(i) * 0.4 + t * 1.6) * 0.05);
      p.needsUpdate = true;
      this.water.geometry.computeVertexNormals();
    }

    // tormenta
    if (this.active === "tormenta") {
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) {
        this.#strike();
        this.nextBolt = 2 + Math.random() * 2.5;
      }
    }
    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.bolt.visible = this.flash > 0.45;
    this.flashLight.intensity = this.flash * (reducedMotion ? 0.8 : 3.5);
  }

  /** Corte eléctrico: parpadeo y apagón durante un terremoto fuerte. */
  powerFactor(t) {
    if (this.active !== "terremoto" || this.level < 0.15) return 1;
    return this.time > 4 ? 0.04 : Math.sin(t * 31) + Math.sin(t * 17) > 0 ? 1 : 0.1;
  }
}
