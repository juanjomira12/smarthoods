import * as THREE from "three";
import {
  makeFacadeTextures,
  makeShopfrontTextures,
  makeRoofTileTexture,
  makeGlowTexture,
  seeded
} from "./textures";

// ---------------------------------------------------------------------------
// Registro compartido: materiales que reaccionan a la noche (ventanas, vitrinas)
// ---------------------------------------------------------------------------
export const nightMaterials = [];

const matCache = new Map();
export function stdMat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.02, ...opts }));
  }
  return matCache.get(key);
}

function shadowed(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 12);
const SPHERE = new THREE.SphereGeometry(1, 16, 12);

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = shadowed(new THREE.Mesh(BOX, mat));
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  return m;
}

function cyl(r, h, mat, x = 0, y = 0, z = 0) {
  const m = shadowed(new THREE.Mesh(CYL, mat));
  m.scale.set(r, h, r);
  m.position.set(x, y, z);
  return m;
}

// ---------------------------------------------------------------------------
// Fachadas
// ---------------------------------------------------------------------------
const FACADE_STYLES = {
  ladrillo: { wall: "#a65a3e", frame: "#e8e0d0", glass: "#24313d", litRatio: 0.5 },
  crema: { wall: "#e4d6bd", frame: "#7a6a58", glass: "#26364a", litRatio: 0.55 },
  blanco: { wall: "#eceae4", frame: "#4f5b66", glass: "#1f3346", litRatio: 0.6, balcony: true },
  azul: { wall: "#8fb0c9", frame: "#f1f1f1", glass: "#1d2c3c", litRatio: 0.5 },
  terracota: { wall: "#c9825c", frame: "#f3e9da", glass: "#2b3440", litRatio: 0.5 },
  moderno: { wall: "#6d7780", frame: "#2b3036", glass: "#3d5d7a", litRatio: 0.65, balcony: true },
  verde: { wall: "#9fbf9a", frame: "#ffffff", glass: "#24343f", litRatio: 0.5 },
  amarillo: { wall: "#e7c66b", frame: "#5e4b2c", glass: "#283746", litRatio: 0.5 }
};

const facadeBase = new Map();
function facadeTex(style, seed) {
  const key = `${style}-${seed % 3}`;
  if (!facadeBase.has(key)) {
    facadeBase.set(key, makeFacadeTextures({ ...FACADE_STYLES[style], seed: 10 + (seed % 3) * 17 }));
  }
  return facadeBase.get(key);
}

const facadeMatCache = new Map();
/** Material de fachada con repetición ajustada al tamaño de la cara (ventanas ~2.5 m x 3 m). */
function facadeMaterial(style, seed, faceWidth, floors) {
  const rx = Math.max(0.25, Math.round((faceWidth / 10) * 4) / 4);
  const ry = floors / 4;
  const key = `${style}-${seed % 3}-${rx}-${ry}`;
  if (facadeMatCache.has(key)) return facadeMatCache.get(key);
  const base = facadeTex(style, seed);
  const map = base.map.clone();
  const emissiveMap = base.emissiveMap.clone();
  [map, emissiveMap].forEach((t) => {
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
  });
  const mat = new THREE.MeshStandardMaterial({
    map,
    emissiveMap,
    emissive: new THREE.Color("#ffffff"),
    emissiveIntensity: 0,
    roughness: 0.9
  });
  nightMaterials.push(mat);
  facadeMatCache.set(key, mat);
  return mat;
}

function facadeBox(w, h, d, style, seed, floors, roofMat) {
  const front = facadeMaterial(style, seed, w, floors);
  const side = facadeMaterial(style, seed, d, floors);
  const bottom = stdMat("#555");
  // orden de caras BoxGeometry: +x, -x, +y, -y, +z, -z
  const mesh = shadowed(new THREE.Mesh(BOX, [side, side, roofMat, bottom, front, front]));
  mesh.scale.set(w, h, d);
  return mesh;
}

// ---------------------------------------------------------------------------
// Edificios
// ---------------------------------------------------------------------------
const ROOF_COLORS = ["#9c4a35", "#7b3b2c", "#5b5f66", "#8a5a3a", "#6e3326"];
const roofTileMats = ROOF_COLORS.map((c) => {
  const t = makeRoofTileTexture(c);
  t.repeat.set(2, 2);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 });
});

function gableRoofGeometry(w, d, rise) {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 - 0.3, 0);
  shape.lineTo(w / 2 + 0.3, 0);
  shape.lineTo(0, rise);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: d + 0.6, bevelEnabled: false });
  geo.translate(0, 0, -(d + 0.6) / 2);
  return geo;
}

/** Casa unifamiliar con techo a dos aguas, puerta, ventanas y jardín. */
export function createHouse({ w = 7, d = 8, floors = 1, style = "crema", seed = 1 }) {
  const rnd = seeded(seed * 31 + 7);
  const g = new THREE.Group();
  const h = floors * 3;
  const body = facadeBox(w, h, d, style, seed, floors, stdMat("#6a5c50"));
  body.position.y = h / 2;
  g.add(body);

  const roof = shadowed(new THREE.Mesh(gableRoofGeometry(w, d, 1.6 + rnd() * 0.8), roofTileMats[seed % roofTileMats.length]));
  roof.position.y = h;
  if (rnd() > 0.5) roof.rotation.y = Math.PI / 2;
  if (roof.rotation.y !== 0) {
    roof.geometry.dispose();
    roof.geometry = gableRoofGeometry(d, w, 1.6 + rnd() * 0.8);
  }
  g.add(roof);

  // puerta y escalón (frente = +z)
  g.add(box(1.2, 2.2, 0.15, stdMat("#5a3a24"), w * 0.25, 1.1, d / 2 + 0.05));
  g.add(box(1.8, 0.2, 0.8, stdMat("#9a948a"), w * 0.25, 0.1, d / 2 + 0.4));
  // chimenea
  if (rnd() > 0.4) g.add(box(0.7, 1.8, 0.7, stdMat("#7d4a3a"), -w * 0.25, h + 1.2, -d * 0.15));
  return g;
}

/** Edificio de apartamentos con azotea equipada. */
export function createApartment({ w = 12, d = 12, floors = 5, style = "blanco", seed = 1, shops = false }) {
  const rnd = seeded(seed * 13 + 3);
  const g = new THREE.Group();
  const groundH = shops ? 3.6 : 0;
  const upperFloors = floors - (shops ? 1 : 0);
  const h = upperFloors * 3;
  const roofMat = stdMat("#8b8f94");

  if (shops) g.add(createShopGround({ w, d, seed }));

  const body = facadeBox(w, h, d, style, seed, upperFloors, roofMat);
  body.position.y = groundH + h / 2;
  g.add(body);

  const top = groundH + h;
  // pretil
  const parapet = stdMat("#b9b5ad");
  g.add(box(w + 0.2, 0.6, 0.3, parapet, 0, top + 0.3, d / 2));
  g.add(box(w + 0.2, 0.6, 0.3, parapet, 0, top + 0.3, -d / 2));
  g.add(box(0.3, 0.6, d, parapet, w / 2, top + 0.3, 0));
  g.add(box(0.3, 0.6, d, parapet, -w / 2, top + 0.3, 0));
  // tanque de agua y equipos
  g.add(cyl(0.9, 1.6, stdMat("#3d6d8f"), w * 0.25, top + 0.8, -d * 0.2));
  for (let i = 0; i < 3; i++) {
    g.add(box(1.1, 0.7, 0.9, stdMat("#cfd3d6"), -w * 0.3 + i * 1.5, top + 0.35, d * 0.25));
  }
  if (rnd() > 0.5) {
    // antena
    g.add(cyl(0.05, 3, stdMat("#888"), -w * 0.3, top + 1.5, -d * 0.3));
  }
  return g;
}

const shopTexCache = new Map();
const AWNING_COLORS = ["#c0392b", "#2e86c1", "#27ae60", "#d68910", "#8e44ad", "#16a085"];
/** Planta baja comercial: vitrinas iluminadas y toldos. */
export function createShopGround({ w = 12, d = 12, seed = 1 }) {
  const g = new THREE.Group();
  const h = 3.6;
  const key = seed % 4;
  if (!shopTexCache.has(key)) shopTexCache.set(key, makeShopfrontTextures({ seed: 40 + key * 9 }));
  const tex = shopTexCache.get(key);
  const front = new THREE.MeshStandardMaterial({
    map: tex.map,
    emissiveMap: tex.emissiveMap,
    emissive: new THREE.Color("#ffffff"),
    emissiveIntensity: 0,
    roughness: 0.6
  });
  nightMaterials.push(front);
  const wall = stdMat("#4a4642");
  const mesh = shadowed(new THREE.Mesh(BOX, [wall, wall, wall, wall, front, wall]));
  mesh.scale.set(w, h, d);
  mesh.position.y = h / 2;
  g.add(mesh);

  const awning = shadowed(new THREE.Mesh(BOX, stdMat(AWNING_COLORS[seed % AWNING_COLORS.length], { roughness: 0.7 })));
  awning.scale.set(w * 0.9, 0.12, 1.6);
  awning.position.set(0, h - 0.4, d / 2 + 0.75);
  awning.rotation.x = 0.28;
  g.add(awning);
  return g;
}

/** Centro comunal: volumen bajo con cubierta, columnas y reloj. */
export function createCommunityCenter() {
  const g = new THREE.Group();
  const body = facadeBox(16, 6, 10, "amarillo", 2, 2, stdMat("#7a7a7a"));
  body.position.y = 3;
  g.add(body);
  g.add(box(17.5, 0.5, 11.5, stdMat("#e8e2d4"), 0, 6.25, 0));
  for (let i = 0; i < 5; i++) g.add(cyl(0.3, 5.6, stdMat("#f1ede4"), -6 + i * 3, 2.8, 5.7));
  g.add(box(16, 0.4, 2.2, stdMat("#d9d2c2"), 0, 0.2, 6.2));
  // torre del reloj
  const tower = box(3, 5, 3, stdMat("#e4c76d"), 0, 8.5, -1);
  g.add(tower);
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), stdMat("#ffffff", { emissive: "#fff2c4", emissiveIntensity: 0.2 }));
  clock.position.set(0, 9.2, 0.52);
  g.add(clock);
  const spire = shadowed(new THREE.Mesh(new THREE.ConeGeometry(2.3, 2.6, 4), stdMat("#7b3b2c")));
  spire.position.set(0, 12.3, -1);
  spire.rotation.y = Math.PI / 4;
  g.add(spire);
  return g;
}

// ---------------------------------------------------------------------------
// Árboles (instanciados para rendimiento)
// ---------------------------------------------------------------------------
export class TreeBatch {
  constructor() {
    this.items = [];
  }
  add(x, z, scale = 1, kind = 0) {
    this.items.push({ x, z, scale, kind });
  }
  build() {
    const group = new THREE.Group();
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1, 7);
    trunkGeo.translate(0, 0.5, 0);
    const canopyGeos = [
      new THREE.IcosahedronGeometry(1, 1),
      new THREE.ConeGeometry(1, 2.4, 8),
      new THREE.DodecahedronGeometry(1, 0)
    ];
    const canopyMats = [
      stdMat("#3f7d3a", { flatShading: true }),
      stdMat("#2f6431", { flatShading: true }),
      stdMat("#5c9443", { flatShading: true })
    ];
    const trunk = new THREE.InstancedMesh(trunkGeo, stdMat("#6b4a32"), this.items.length);
    trunk.castShadow = true;
    const canopies = canopyGeos.map((geo, i) => {
      const count = this.items.filter((t) => t.kind === i).length;
      const m = new THREE.InstancedMesh(geo, canopyMats[i], Math.max(1, count));
      m.count = count;
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    });
    const counters = [0, 0, 0];
    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const rnd = seeded(99);
    this.items.forEach((t, idx) => {
      const s = t.scale;
      const trunkH = 2.2 * s;
      mtx.compose(new THREE.Vector3(t.x, 0, t.z), q, new THREE.Vector3(s, trunkH, s));
      trunk.setMatrixAt(idx, mtx);
      const r = (1.5 + rnd() * 0.5) * s;
      const cy = t.kind === 1 ? trunkH + 1.0 * s : trunkH + r * 0.7;
      q.setFromEuler(new THREE.Euler(0, rnd() * Math.PI, 0));
      const sy = t.kind === 1 ? s * 1.2 : r * 0.9;
      mtx.compose(new THREE.Vector3(t.x, cy, t.z), q, new THREE.Vector3(t.kind === 1 ? s * 1.3 : r, sy, t.kind === 1 ? s * 1.3 : r));
      canopies[t.kind].setMatrixAt(counters[t.kind]++, mtx);
      q.identity();
    });
    group.add(trunk, ...canopies);
    return group;
  }
}

// ---------------------------------------------------------------------------
// Mobiliario urbano
// ---------------------------------------------------------------------------
const glowTex = makeGlowTexture();
const coolGlowTex = makeGlowTexture("rgba(210,230,255,1)", "rgba(160,200,255,0)");
export const POOL_GEO = new THREE.PlaneGeometry(1, 1);
POOL_GEO.rotateX(-Math.PI / 2);

/** Materiales compartidos por grupo de luminarias (permite atenuar por ID). */
export function createLampMaterials() {
  return {
    bulb: new THREE.MeshStandardMaterial({ color: "#fff6dd", emissive: "#ffd58a", emissiveIntensity: 1 }),
    glow: new THREE.SpriteMaterial({ map: glowTex, color: "#ffd9a0", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 }),
    pool: new THREE.MeshBasicMaterial({ map: glowTex, color: "#ffcf87", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })
  };
}

/** Luminaria LED de calle. `dir` orienta el brazo hacia la vía. */
export function createStreetLamp(mats, { height = 6, dir = 0, park = false } = {}) {
  const g = new THREE.Group();
  const poleMat = stdMat(park ? "#2d3a33" : "#4a525a", { metalness: 0.6, roughness: 0.4 });
  g.add(cyl(0.12, height, poleMat, 0, height / 2, 0));
  g.add(cyl(0.25, 0.5, poleMat, 0, 0.25, 0));
  const head = new THREE.Group();
  head.rotation.y = dir;
  if (park) {
    head.add(cyl(0.35, 0.5, poleMat, 0, height + 0.25, 0));
    const bulb = new THREE.Mesh(SPHERE, mats.bulb);
    bulb.scale.setScalar(0.32);
    bulb.position.set(0, height + 0.05, 0);
    head.add(bulb);
  } else {
    const arm = box(1.6, 0.1, 0.1, poleMat, 0.8, height - 0.1, 0);
    head.add(arm);
    head.add(box(0.9, 0.18, 0.4, stdMat("#2f343a", { metalness: 0.5 }), 1.5, height - 0.2, 0));
    const bulb = box(0.7, 0.06, 0.28, mats.bulb, 1.5, height - 0.31, 0);
    bulb.castShadow = false;
    head.add(bulb);
  }
  g.add(head);

  const armX = park ? 0 : Math.cos(dir) * 1.5;
  const armZ = park ? 0 : -Math.sin(dir) * 1.5;
  const sprite = new THREE.Sprite(mats.glow);
  sprite.scale.setScalar(park ? 2.4 : 3);
  sprite.position.set(armX, height - (park ? 0 : 0.35), armZ);
  g.add(sprite);

  const pool = new THREE.Mesh(POOL_GEO, mats.pool);
  pool.scale.setScalar(park ? 9 : 12);
  pool.position.set(armX, 0.06, armZ);
  pool.renderOrder = 2;
  g.add(pool);
  return g;
}

export function createBench(color = "#7a5230") {
  const g = new THREE.Group();
  const wood = stdMat(color);
  const iron = stdMat("#2b2b2b", { metalness: 0.5 });
  g.add(box(2, 0.1, 0.5, wood, 0, 0.5, 0));
  g.add(box(2, 0.45, 0.08, wood, 0, 0.85, -0.25));
  g.add(box(0.08, 0.5, 0.5, iron, -0.85, 0.25, 0));
  g.add(box(0.08, 0.5, 0.5, iron, 0.85, 0.25, 0));
  return g;
}

/** Fuente circular con agua animada. */
export function createFountain() {
  const g = new THREE.Group();
  const stone = stdMat("#c9c2b4");
  const rim = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(4, 4.2, 0.8, 32), stone));
  rim.position.y = 0.4;
  g.add(rim);
  const water = new THREE.Mesh(
    new THREE.CylinderGeometry(3.7, 3.7, 0.1, 32),
    new THREE.MeshStandardMaterial({ color: "#3a86b8", roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.85 })
  );
  water.position.y = 0.72;
  g.add(water);
  g.add(cyl(0.5, 2.2, stone, 0, 1.1, 0));
  const bowl = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.6, 0.4, 24), stone));
  bowl.position.y = 2.2;
  g.add(bowl);
  const jet = new THREE.Mesh(
    new THREE.ConeGeometry(0.35, 1.6, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: "#bfe6ff", transparent: true, opacity: 0.55, emissive: "#6fb7e8", emissiveIntensity: 0.2 })
  );
  jet.position.y = 3.1;
  jet.rotation.x = Math.PI;
  g.add(jet);
  g.userData.animate = (t) => {
    jet.scale.y = 1 + Math.sin(t * 6) * 0.08;
    water.material.opacity = 0.8 + Math.sin(t * 2) * 0.05;
  };
  return g;
}

export function createPlayground() {
  const g = new THREE.Group();
  const red = stdMat("#d64541");
  const yellow = stdMat("#f4c430");
  const blue = stdMat("#2e86de");
  // columpio
  g.add(box(0.15, 2.6, 0.15, red, -2, 1.3, -0.8));
  g.add(box(0.15, 2.6, 0.15, red, -2, 1.3, 0.8));
  g.add(box(0.15, 2.6, 0.15, red, 2, 1.3, -0.8));
  g.add(box(0.15, 2.6, 0.15, red, 2, 1.3, 0.8));
  g.add(box(4.2, 0.15, 0.15, red, 0, 2.6, 0));
  g.add(box(0.8, 0.08, 0.35, blue, -1, 0.7, 0));
  g.add(box(0.8, 0.08, 0.35, blue, 1, 0.7, 0));
  // tobogán
  const slide = box(0.9, 0.1, 3.6, yellow, 0, 1.0, 3.4);
  slide.rotation.x = 0.55;
  g.add(slide);
  g.add(box(1.4, 2, 1.4, blue, 0, 1, 1.4));
  // arena
  const sand = new THREE.Mesh(new THREE.CircleGeometry(4.8, 24), stdMat("#e2cf9a"));
  sand.rotation.x = -Math.PI / 2;
  sand.position.y = 0.03;
  sand.receiveShadow = true;
  g.add(sand);
  return g;
}

export function createBusStop() {
  const g = new THREE.Group();
  const metal = stdMat("#5d6d7e", { metalness: 0.6, roughness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({ color: "#a9d6ef", transparent: true, opacity: 0.35, roughness: 0.1 });
  g.add(box(4, 0.15, 1.6, metal, 0, 2.6, 0));
  g.add(box(0.1, 2.6, 0.1, metal, -1.9, 1.3, -0.7));
  g.add(box(0.1, 2.6, 0.1, metal, 1.9, 1.3, -0.7));
  g.add(box(3.8, 2.2, 0.05, glass, 0, 1.4, -0.7));
  const ad = box(1.2, 1.8, 0.1, new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#9fd4ff", emissiveIntensity: 0.6 }), 1.9, 1.3, 0);
  g.add(ad);
  g.add(box(2.6, 0.1, 0.5, stdMat("#7a5230"), -0.3, 0.55, -0.35));
  return g;
}

/** Semáforo con lámparas controlables. */
export function createTrafficLight(dir = 0) {
  const g = new THREE.Group();
  const pole = stdMat("#2f343a", { metalness: 0.6 });
  g.add(cyl(0.1, 4.5, pole, 0, 2.25, 0));
  const head = new THREE.Group();
  head.rotation.y = dir;
  head.add(box(0.5, 1.4, 0.4, stdMat("#1d1f22"), 0, 4.1, 0.25));
  const mk = (color) => new THREE.MeshStandardMaterial({ color: "#222", emissive: color, emissiveIntensity: 0 });
  const lamps = { red: mk("#ff2a2a"), amber: mk("#ffb300"), green: mk("#2bff6a") };
  const geo = new THREE.CircleGeometry(0.15, 16);
  [["red", 4.55], ["amber", 4.1], ["green", 3.65]].forEach(([k, y]) => {
    const m = new THREE.Mesh(geo, lamps[k]);
    m.position.set(0, y, 0.46);
    head.add(m);
  });
  g.add(head);
  g.userData.setState = (state) => {
    lamps.red.emissiveIntensity = state === "red" ? 3 : 0;
    lamps.amber.emissiveIntensity = state === "amber" ? 3 : 0;
    lamps.green.emissiveIntensity = state === "green" ? 3 : 0;
  };
  return g;
}

// ---------------------------------------------------------------------------
// Contenedores de residuos (punto limpio con 3 contenedores de 1100 L)
// ---------------------------------------------------------------------------
export function createWasteStation() {
  const g = new THREE.Group();
  const kinds = [
    { color: "#2e8b57", label: "orgánico" },
    { color: "#2e6fb5", label: "reciclable" },
    { color: "#5f6a6a", label: "no aprovechable" }
  ];
  const lids = [];
  kinds.forEach((k, i) => {
    const bin = new THREE.Group();
    const mat = stdMat(k.color, { roughness: 0.6 });
    bin.add(box(1.3, 1.25, 1.0, mat, 0, 0.75, 0));
    const lidPivot = new THREE.Group();
    lidPivot.position.set(0, 1.4, -0.5);
    const lid = box(1.36, 0.1, 1.06, stdMat(k.color, { roughness: 0.4 }), 0, 0, 0.53);
    lidPivot.add(lid);
    bin.add(lidPivot);
    lids.push(lidPivot);
    const wheelMat = stdMat("#1b1b1b");
    [[-0.5, -0.35], [0.5, -0.35], [-0.5, 0.35], [0.5, 0.35]].forEach(([x, z]) => {
      const w = cyl(0.12, 0.08, wheelMat, x, 0.12, z);
      w.rotation.z = Math.PI / 2;
      bin.add(w);
    });
    bin.position.x = (i - 1) * 1.55;
    g.add(bin);
  });

  // losa base
  const pad = box(5.4, 0.08, 2.2, stdMat("#9e9a92"), 0, 0.04, 0);
  g.add(pad);

  // indicador de llenado (columna con nivel)
  const gauge = new THREE.Group();
  gauge.position.set(3.2, 0, 0);
  gauge.add(cyl(0.06, 3.4, stdMat("#555", { metalness: 0.5 }), 0, 1.7, 0));
  const tube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 2, 16),
    new THREE.MeshStandardMaterial({ color: "#ffffff", transparent: true, opacity: 0.18, depthWrite: false })
  );
  tube.position.y = 2.2;
  gauge.add(tube);
  const fillMat = new THREE.MeshStandardMaterial({ color: "#22c55e", emissive: "#22c55e", emissiveIntensity: 0.6 });
  const fillGeo = new THREE.CylinderGeometry(0.18, 0.18, 1, 16);
  fillGeo.translate(0, 0.5, 0);
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.position.y = 1.2;
  gauge.add(fill);
  g.add(gauge);

  // bolsas acumuladas (visibles cuando el llenado es alto)
  const bags = new THREE.Group();
  const bagMat = stdMat("#1c1c1c", { roughness: 0.3, metalness: 0.1 });
  [[-2.4, 1.3], [-1.2, 1.4], [0.4, 1.35], [1.7, 1.25], [-0.4, 1.7]].forEach(([x, z], i) => {
    const b = shadowed(new THREE.Mesh(SPHERE, bagMat));
    b.scale.set(0.42, 0.36 + (i % 2) * 0.08, 0.42);
    b.position.set(x, 0.32, z);
    bags.add(b);
  });
  g.add(bags);

  g.userData.setFill = (pct) => {
    const f = Math.max(0.02, Math.min(1, pct / 100));
    fill.scale.y = f * 2;
    const color = pct >= 75 ? "#ef4444" : pct >= 45 ? "#f59e0b" : "#22c55e";
    fillMat.color.set(color);
    fillMat.emissive.set(color);
    lids.forEach((l, i) => {
      l.rotation.x = pct >= 75 ? -(0.35 + i * 0.12) : pct >= 60 ? -0.12 : 0;
    });
    bags.children.forEach((b, i) => {
      b.visible = pct >= 75 + i * 4 || (pct >= 60 && i === 0);
    });
  };
  g.userData.setFill(40);
  return g;
}

// ---------------------------------------------------------------------------
// Vehículos y peatones
// ---------------------------------------------------------------------------
const CAR_COLORS = ["#c0392b", "#ecf0f1", "#2c3e50", "#7f8c8d", "#2471a3", "#1e8449", "#d4ac0d", "#922b21", "#17202a"];
const glassMat = new THREE.MeshStandardMaterial({ color: "#1c2833", roughness: 0.15, metalness: 0.6 });
const wheelMat = new THREE.MeshStandardMaterial({ color: "#151515", roughness: 0.9 });
export const headlightMat = new THREE.MeshStandardMaterial({ color: "#fffbe6", emissive: "#fff3c2", emissiveIntensity: 0.3 });
export const taillightMat = new THREE.MeshStandardMaterial({ color: "#6b0000", emissive: "#ff1a1a", emissiveIntensity: 0.4 });
export const headPoolMat = new THREE.MeshBasicMaterial({ map: coolGlowTex, color: "#fff2cc", transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
const WHEEL_GEO = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 14);
WHEEL_GEO.rotateZ(Math.PI / 2);

/** Vehículo orientado hacia +x. type: car | taxi | bus | van */
export function createVehicle(type = "car", seed = 0) {
  const g = new THREE.Group();
  let L = 4.2;
  let W = 1.8;
  let bodyH = 0.8;
  let color = CAR_COLORS[seed % CAR_COLORS.length];
  if (type === "taxi") color = "#f7c600";
  if (type === "bus") {
    L = 11;
    W = 2.5;
    bodyH = 2.6;
    color = seed % 2 ? "#1f8a4c" : "#d35400";
  }
  if (type === "van") {
    L = 5;
    W = 2;
    bodyH = 1.9;
    color = "#e5e8e8";
  }
  const paint = stdMat(color, { roughness: 0.35, metalness: 0.4 });
  const body = box(L, bodyH, W, paint, 0, 0.45 + bodyH / 2, 0);
  g.add(body);
  if (type === "car" || type === "taxi") {
    g.add(box(L * 0.52, 0.65, W * 0.9, glassMat, -L * 0.06, 0.45 + bodyH + 0.32, 0));
    g.add(box(L * 0.46, 0.08, W * 0.86, paint, -L * 0.06, 0.45 + bodyH + 0.66, 0));
    if (type === "taxi") g.add(box(0.6, 0.22, 0.3, stdMat("#ffffff", { emissive: "#ffffff", emissiveIntensity: 0.4 }), -L * 0.06, 0.45 + bodyH + 0.8, 0));
  } else {
    // ventanas laterales para bus / furgoneta
    const winH = type === "bus" ? 1.0 : 0.7;
    g.add(box(L * 0.92, winH, W + 0.02, glassMat, -L * 0.02, 0.45 + bodyH * 0.7, 0));
    g.add(box(0.05, winH * 1.1, W * 0.9, glassMat, L / 2 + 0.01, 0.45 + bodyH * 0.7, 0));
  }
  const wx = L / 2 - (type === "bus" ? 1.8 : 0.9);
  [[wx, W / 2], [wx, -W / 2], [-wx, W / 2], [-wx, -W / 2]].forEach(([x, z]) => {
    const w = new THREE.Mesh(WHEEL_GEO, wheelMat);
    w.position.set(x, 0.36, z);
    w.castShadow = true;
    g.add(w);
  });
  [W / 2 - 0.3, -W / 2 + 0.3].forEach((z) => {
    const hl = box(0.06, 0.18, 0.35, headlightMat, L / 2 + 0.01, 0.75, z);
    hl.castShadow = false;
    g.add(hl);
    const tl = box(0.06, 0.18, 0.35, taillightMat, -L / 2 - 0.01, 0.8, z);
    tl.castShadow = false;
    g.add(tl);
  });
  const pool = new THREE.Mesh(POOL_GEO, headPoolMat);
  pool.scale.set(7, 1, 3.5);
  pool.position.set(L / 2 + 3.2, 0.07, 0);
  g.add(pool);
  g.userData.length = L;
  return g;
}

const SKIN = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#ffdbac"];
const CLOTH = ["#c0392b", "#2980b9", "#27ae60", "#8e44ad", "#f39c12", "#34495e", "#16a085", "#e84393"];
export function createPerson(seed = 0) {
  const g = new THREE.Group();
  const cloth = stdMat(CLOTH[seed % CLOTH.length]);
  const legs = stdMat("#2c3e50");
  g.add(box(0.42, 0.75, 0.26, cloth, 0, 1.15, 0));
  g.add(box(0.16, 0.8, 0.18, legs, 0, 0.4, 0.1));
  g.add(box(0.16, 0.8, 0.18, legs, 0, 0.4, -0.1));
  const head = shadowed(new THREE.Mesh(SPHERE, stdMat(SKIN[seed % SKIN.length])));
  head.scale.setScalar(0.17);
  head.position.y = 1.72;
  g.add(head);
  return g;
}
