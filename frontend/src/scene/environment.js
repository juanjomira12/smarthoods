import * as THREE from "three";
import { seeded } from "./textures";

const C = (hex) => new THREE.Color(hex);
const PALETTE = {
  day: { top: C("#3f86d6"), horizon: C("#bfdcf2") },
  dusk: { top: C("#4c5c9a"), horizon: C("#f2a065") },
  night: { top: C("#03060f"), horizon: C("#111b34") },
  cloudy: { top: C("#7d8995"), horizon: C("#b7c0c8") },
  rain: { top: C("#4b555e"), horizon: C("#7b858d") }
};

const WEATHER = {
  despejado: { sun: 1, fog: 0.0045, clouds: 0.25, cloudShade: 1, rain: 0, overcast: 0 },
  nublado: { sun: 0.45, fog: 0.007, clouds: 1, cloudShade: 0.8, rain: 0, overcast: 0.6 },
  lluvia: { sun: 0.25, fog: 0.011, clouds: 1, cloudShade: 0.5, rain: 1, overcast: 0.8 }
};

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Cielo, sol/luna, estrellas, nubes y lluvia. Todo interpola suavemente. */
export class Environment {
  constructor(scene) {
    this.scene = scene;
    this.state = { day: 1, dusk: 0, sunFactor: 1, fog: 0.005, clouds: 0.25, cloudShade: 1, rain: 0, overcast: 0 };
    this.sunDir = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
    this.target = { ...this.state, sunDir: this.sunDir.clone() };

    // cúpula de cielo con degradado
    this.skyUniforms = {
      top: { value: PALETTE.day.top.clone() },
      horizon: { value: PALETTE.day.horizon.clone() },
      sunDir: { value: this.sunDir.clone() },
      sunGlow: { value: 1 }
    };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(400, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: this.skyUniforms,
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform float sunGlow; varying vec3 vDir;
          void main(){
            float h = clamp(vDir.y, 0.0, 1.0);
            vec3 col = mix(horizon, top, pow(h, 0.55));
            if (vDir.y < 0.0) col = horizon * 0.9;
            float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
            col += vec3(1.0, 0.85, 0.6) * pow(s, 64.0) * sunGlow * 1.2;
            col += vec3(1.0, 0.7, 0.45) * pow(s, 6.0) * sunGlow * 0.18;
            gl_FragColor = vec4(col, 1.0);
          }`
      })
    );
    sky.renderOrder = -10;
    scene.add(sky);
    this.sky = sky;

    scene.fog = new THREE.FogExp2(PALETTE.day.horizon.clone(), 0.005);

    // luces
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#4a5a3a", 0.9);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight("#fff1d6", 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -75;
    sc.right = 75;
    sc.top = 75;
    sc.bottom = -75;
    sc.near = 1;
    sc.far = 260;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun, this.sun.target);
    this.moon = new THREE.DirectionalLight("#9fb6ff", 0.0);
    this.moon.position.set(-60, 80, -40);
    scene.add(this.moon);

    // disco solar y lunar visibles
    this.sunDisc = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 12), new THREE.MeshBasicMaterial({ color: "#fff4d1", fog: false }));
    this.moonDisc = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 12), new THREE.MeshBasicMaterial({ color: "#e6ecff", fog: false, transparent: true }));
    scene.add(this.sunDisc, this.moonDisc);

    this.#buildStars();
    this.#buildClouds();
    this.#buildRain();
  }

  #buildStars() {
    const rnd = seeded(3);
    const n = 1400;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = rnd() * Math.PI * 2;
      const ph = Math.acos(rnd() * 0.95);
      const r = 380;
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.cos(ph);
      pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: "#ffffff", size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.scene.add(this.stars);
  }

  #buildClouds() {
    const rnd = seeded(21);
    this.cloudMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1, flatShading: true, transparent: true, opacity: 0.9, depthWrite: false });
    this.clouds = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 22; i++) {
      const c = new THREE.Group();
      const puffs = 4 + Math.floor(rnd() * 4);
      for (let p = 0; p < puffs; p++) {
        const m = new THREE.Mesh(geo, this.cloudMat);
        const s = 5 + rnd() * 6;
        m.scale.set(s * 1.4, s * 0.7, s);
        m.position.set((p - puffs / 2) * 6 + rnd() * 3, rnd() * 2, rnd() * 5);
        c.add(m);
      }
      c.position.set((rnd() - 0.5) * 320, 55 + rnd() * 25, (rnd() - 0.5) * 320);
      c.userData.speed = 1.5 + rnd() * 2.5;
      c.userData.rank = rnd();
      this.clouds.add(c);
    }
    this.scene.add(this.clouds);
  }

  #buildRain() {
    const rnd = seeded(8);
    const n = 5000;
    this.rainCount = n;
    const pos = new Float32Array(n * 6);
    this.rainSpeed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (rnd() - 0.5) * 140;
      const y = rnd() * 60;
      const z = (rnd() - 0.5) * 140;
      pos.set([x, y, z, x + 0.15, y - 1.1, z + 0.05], i * 6);
      this.rainSpeed[i] = 32 + rnd() * 14;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: "#a8c4dc", transparent: true, opacity: 0, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  /** Fija el objetivo de clima/hora. `hour` puede ser decimal. */
  setTarget(hour, weather) {
    const w = WEATHER[weather] || WEATHER.despejado;
    const angle = ((hour - 6) / 12) * Math.PI;
    const elev = Math.sin(angle);
    const dir = new THREE.Vector3(Math.cos(angle), Math.max(elev, -0.3), -0.45).normalize();
    this.target = {
      day: smooth(-0.12, 0.22, elev),
      dusk: elev > -0.15 && elev < 0.35 ? 1 - Math.abs(elev - 0.08) / 0.27 : 0,
      sunFactor: w.sun,
      fog: w.fog,
      clouds: w.clouds,
      cloudShade: w.cloudShade,
      rain: w.rain,
      overcast: w.overcast,
      sunDir: dir
    };
  }

  /** Oscuridad 0..1 (1 = noche cerrada); útil para ventanas y faroles. */
  get darkness() {
    return 1 - this.state.day * (1 - this.state.overcast * 0.35);
  }

  update(dt, t) {
    const k = 1 - Math.exp(-dt * 2.2);
    const s = this.state;
    const tg = this.target;
    for (const key of ["day", "dusk", "sunFactor", "fog", "clouds", "cloudShade", "rain", "overcast"]) {
      s[key] += (tg[key] - s[key]) * k;
    }
    this.sunDir.lerp(tg.sunDir, k).normalize();

    // colores del cielo
    const top = PALETTE.night.top.clone().lerp(PALETTE.day.top, s.day);
    const hor = PALETTE.night.horizon.clone().lerp(PALETTE.day.horizon, s.day);
    const dusk = Math.max(0, s.dusk) * (1 - s.overcast * 0.7);
    top.lerp(PALETTE.dusk.top, dusk * 0.6);
    hor.lerp(PALETTE.dusk.horizon, dusk * 0.85);
    const over = s.rain > 0.5 ? PALETTE.rain : PALETTE.cloudy;
    top.lerp(over.top.clone().multiplyScalar(0.25 + s.day * 0.75), s.overcast);
    hor.lerp(over.horizon.clone().multiplyScalar(0.25 + s.day * 0.75), s.overcast);
    this.skyUniforms.top.value.copy(top);
    this.skyUniforms.horizon.value.copy(hor);
    this.skyUniforms.sunDir.value.copy(this.sunDir);
    this.skyUniforms.sunGlow.value = s.day * (1 - s.overcast);
    this.scene.fog.color.copy(hor);
    this.scene.fog.density = s.fog;

    // sol
    const sunPos = this.sunDir.clone().multiplyScalar(120);
    this.sun.position.copy(sunPos);
    this.sun.target.position.set(0, 0, 0);
    const sunCol = new THREE.Color("#fff1d6").lerp(new THREE.Color("#ff9a4d"), dusk);
    this.sun.color.copy(sunCol);
    this.sun.intensity = 2.8 * s.day * s.sunFactor;
    this.sun.castShadow = this.sun.intensity > 0.15;
    this.sunDisc.position.copy(this.sunDir.clone().multiplyScalar(360));
    this.sunDisc.visible = this.sunDir.y > -0.05 && s.overcast < 0.7;
    this.sunDisc.material.color.copy(sunCol);

    // luna (opuesta al sol)
    const moonDir = this.sunDir.clone().multiplyScalar(-1);
    moonDir.y = Math.abs(moonDir.y) * 0.8 + 0.2;
    moonDir.normalize();
    this.moon.position.copy(moonDir.clone().multiplyScalar(120));
    this.moon.intensity = 0.55 * (1 - s.day) * (1 - s.overcast * 0.6);
    this.moonDisc.position.copy(moonDir.clone().multiplyScalar(360));
    this.moonDisc.material.opacity = (1 - s.day) * (1 - s.overcast * 0.9);
    this.moonDisc.visible = this.moonDisc.material.opacity > 0.02;

    this.hemi.intensity = 0.32 + s.day * (0.85 - s.overcast * 0.2);
    this.hemi.color.set("#cfe6ff").lerp(new THREE.Color("#5068a8"), 1 - s.day);
    this.hemi.groundColor.set("#4a5a3a").lerp(new THREE.Color("#141820"), 1 - s.day);

    this.stars.material.opacity = (1 - s.day) * (1 - s.overcast);

    // nubes
    const shade = (0.25 + s.day * 0.75) * s.cloudShade;
    this.cloudMat.color.setRGB(shade, shade, shade * 1.03);
    this.cloudMat.opacity = 0.45 + s.overcast * 0.5;
    this.clouds.children.forEach((c) => {
      c.visible = c.userData.rank < s.clouds;
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 170) c.position.x = -170;
    });

    // lluvia
    this.rain.material.opacity = s.rain * 0.55;
    this.rain.visible = s.rain > 0.02;
    if (this.rain.visible) {
      const arr = this.rain.geometry.attributes.position.array;
      for (let i = 0; i < this.rainCount; i++) {
        const o = i * 6;
        const dy = this.rainSpeed[i] * dt;
        arr[o + 1] -= dy;
        arr[o + 4] -= dy;
        if (arr[o + 4] < 0) {
          arr[o + 1] = 60;
          arr[o + 4] = 58.9;
        }
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    void t;
  }
}
