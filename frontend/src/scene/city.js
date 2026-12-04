import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  createHouse,
  createApartment,
  createShopGround,
  createCommunityCenter,
  createStreetLamp,
  createLampMaterials,
  createBench,
  createFountain,
  createPlayground,
  createBusStop,
  createTrafficLight,
  createWasteStation,
  createVehicle,
  createPerson,
  TreeBatch,
  stdMat,
  headPoolMat
} from "./models";
import { makeNoiseTexture, makeGrassTexture, makePaverTexture, seeded } from "./textures";

// ---------------------------------------------------------------------------
// Trazado urbano: retícula de vías cada 26 m.
//   MOV-01 "Carrera Principal" -> vía horizontal en z = 13 (4 carriles)
//   MOV-02 "Cruce del Barrio"  -> vía vertical en x = 13 (2 carriles)
// ---------------------------------------------------------------------------
export const LINES = [-117, -91, -65, -39, -13, 13, 39, 65, 91, 117];
export const MAIN = { mov01Z: 13, mov02X: 13 };
export const EXTENT = 125;
const SIDEWALK = 2.5;
const SLAB_H = 0.2;

export const halfX = (x) => (x === MAIN.mov02X ? 3.75 : 3); // vías verticales
export const halfZ = (z) => (z === MAIN.mov01Z ? 5 : 3); // vías horizontales

function blockRect(i, j) {
  return {
    x0: LINES[i] + halfX(LINES[i]),
    x1: LINES[i + 1] - halfX(LINES[i + 1]),
    z0: LINES[j] + halfZ(LINES[j]),
    z1: LINES[j + 1] - halfZ(LINES[j + 1]),
    cx: (LINES[i] + LINES[i + 1]) / 2,
    cz: (LINES[j] + LINES[j + 1]) / 2
  };
}

/** Une mallas estáticas con el mismo material para reducir draw calls. */
function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const toRemove = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.userData.keep) return;
    const key = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}`;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, cast: o.castShadow, recv: o.receiveShadow, geos: [] });
    let g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) {
      if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
    }
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    buckets.get(key).geos.push(g);
    toRemove.push(o);
  });
  toRemove.forEach((o) => o.parent.remove(o));
  const merged = new THREE.Group();
  buckets.forEach(({ mat, cast, recv, geos }) => {
    const geo = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!geo) return;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = recv;
    merged.add(m);
  });
  // los objetos multi-material permanecen como hijos; se fijan sus matrices
  const keep = [];
  root.traverse((o) => {
    if (o !== root && o.isMesh) keep.push(o);
  });
  keep.forEach((o) => {
    o.matrixWorld.decompose(o.position, o.quaternion, o.scale);
    merged.add(o);
  });
  return merged;
}

export function buildCity(scene) {
  const rnd = seeded(2024);
  const staticRoot = new THREE.Group();
  const dynamicRoot = new THREE.Group();
  const trees = new TreeBatch();
  const selectables = [];
  const anchors = {};
  const animated = [];

  // --------------------------- suelo y asfalto ---------------------------
  const grassTex = makeGrassTexture();
  grassTex.repeat.set(160, 160);
  const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1, color: "#9fb58a" }));
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.05;
  outerGround.receiveShadow = true;
  scene.add(outerGround);

  const asphaltTex = makeNoiseTexture({ base: "#33363b", spread: 40, dots: 9000 });
  asphaltTex.repeat.set(60, 60);
  const asphaltMat = new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.92, metalness: 0.0, color: "#a7abb1" });
  const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(EXTENT * 2, EXTENT * 2), asphaltMat);
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.receiveShadow = true;
  scene.add(asphalt);

  const paverTex = makePaverTexture();
  paverTex.repeat.set(6, 6);
  const sidewalkMat = new THREE.MeshStandardMaterial({ map: paverTex, roughness: 0.85 });
  const curbMat = stdMat("#bdb8ad");
  const lotGrassTex = makeGrassTexture(4);
  lotGrassTex.repeat.set(4, 4);
  const lotGrassMat = new THREE.MeshStandardMaterial({ map: lotGrassTex, roughness: 1 });
  const plazaTex = makePaverTexture(9, "#c9bba1");
  plazaTex.repeat.set(5, 5);
  const plazaMat = new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.8 });

  function slab(r) {
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, SLAB_H, d), sidewalkMat);
    m.position.set((r.x0 + r.x1) / 2, SLAB_H / 2, (r.z0 + r.z1) / 2);
    m.receiveShadow = true;
    staticRoot.add(m);
    // bordillo
    const curb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, SLAB_H * 0.9, d + 0.2), curbMat);
    curb.position.copy(m.position);
    curb.position.y = SLAB_H * 0.45;
    staticRoot.add(curb);
  }

  function lot(r, mat, inset = SIDEWALK) {
    const w = r.x1 - r.x0 - inset * 2;
    const d = r.z1 - r.z0 - inset * 2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((r.x0 + r.x1) / 2, SLAB_H + 0.01, (r.z0 + r.z1) / 2);
    m.receiveShadow = true;
    staticRoot.add(m);
    return { x0: r.x0 + inset, x1: r.x1 - inset, z0: r.z0 + inset, z1: r.z1 - inset };
  }

  const place = (obj, x, z, rotY = 0, parent = staticRoot) => {
    obj.position.set(x, SLAB_H, z);
    obj.rotation.y = rotY;
    parent.add(obj);
    return obj;
  };

  // --------------------------- marcas viales ---------------------------
  const whiteMark = stdMat("#e8e8e2", { roughness: 0.6 });
  const yellowMark = stdMat("#e0b324", { roughness: 0.6 });
  const markGeo = new THREE.PlaneGeometry(1, 1);
  markGeo.rotateX(-Math.PI / 2);
  const whiteDashes = [];
  const yellowDashes = [];
  const solids = [];

  function segmentsAlong(cross, halfOf) {
    const segs = [];
    let start = -EXTENT;
    for (const c of cross) {
      segs.push([start, c - halfOf(c) - 0.6]);
      start = c + halfOf(c) + 0.6;
    }
    segs.push([start, EXTENT]);
    return segs;
  }

  // vías horizontales (a lo largo de x)
  LINES.forEach((z) => {
    const segs = segmentsAlong(LINES, halfX);
    const main = z === MAIN.mov01Z;
    segs.forEach(([a, b]) => {
      if (main) {
        solids.push({ x: (a + b) / 2, z: z - 0.15, w: b - a, d: 0.12, mat: yellowMark });
        solids.push({ x: (a + b) / 2, z: z + 0.15, w: b - a, d: 0.12, mat: yellowMark });
        for (let x = a + 1; x < b - 2; x += 5) {
          whiteDashes.push({ x: x + 1.25, z: z - 2.5, w: 2.5, d: 0.14 });
          whiteDashes.push({ x: x + 1.25, z: z + 2.5, w: 2.5, d: 0.14 });
        }
      } else {
        for (let x = a + 1; x < b - 2; x += 5) whiteDashes.push({ x: x + 1.25, z, w: 2.5, d: 0.14 });
      }
    });
  });
  // vías verticales (a lo largo de z)
  LINES.forEach((x) => {
    const segs = segmentsAlong(LINES, halfZ);
    const main = x === MAIN.mov02X;
    segs.forEach(([a, b]) => {
      for (let z = a + 1; z < b - 2; z += 5) {
        (main ? yellowDashes : whiteDashes).push({ x, z: z + 1.25, w: 0.14, d: 2.5 });
      }
    });
  });

  // pasos de cebra en las intersecciones del barrio
  const zebra = [];
  LINES.filter((l) => Math.abs(l) <= 65).forEach((X) => {
    LINES.filter((l) => Math.abs(l) <= 65).forEach((Z) => {
      const hx = halfX(X);
      const hz = halfZ(Z);
      [-1, 1].forEach((sgn) => {
        const zc = Z + sgn * (hz + 1.6);
        for (let x = X - hx + 0.5; x <= X + hx - 0.4; x += 1) zebra.push({ x, z: zc, w: 0.5, d: 2.4 });
        const xc = X + sgn * (hx + 1.6);
        for (let z = Z - hz + 0.5; z <= Z + hz - 0.4; z += 1) zebra.push({ x: xc, z, w: 2.4, d: 0.5 });
      });
    });
  });

  function instancedMarks(list, mat) {
    const m = new THREE.InstancedMesh(markGeo, mat, list.length);
    const mtx = new THREE.Matrix4();
    list.forEach((d, i) => {
      mtx.makeScale(d.w, 1, d.d);
      mtx.setPosition(d.x, 0.02, d.z);
      m.setMatrixAt(i, mtx);
    });
    m.receiveShadow = true;
    scene.add(m);
  }
  instancedMarks(whiteDashes.concat(zebra), whiteMark);
  instancedMarks(yellowDashes, yellowMark);
  solids.forEach((s) => {
    const m = new THREE.Mesh(markGeo, s.mat);
    m.scale.set(s.w, 1, s.d);
    m.position.set(s.x, 0.02, s.z);
    m.receiveShadow = true;
    staticRoot.add(m);
  });

  // --------------------------- luminarias ---------------------------
  const lampGroups = {
    "LUZ-01": { mats: createLampMaterials(), objects: [] },
    "LUZ-02": { mats: createLampMaterials(), objects: [] },
    general: { mats: createLampMaterials(), objects: [] }
  };
  // luces reales (pocas, por rendimiento) en las luminarias con datos
  const realLightSlots = { "LUZ-01": [0, 2, 3], "LUZ-02": [2, 5, 9, 12] };
  function addLamp(groupId, x, z, dir, opts = {}) {
    const grp = lampGroups[groupId];
    const lamp = createStreetLamp(grp.mats, { dir, ...opts });
    if (realLightSlots[groupId]?.includes(grp.objects.length)) {
      const pl = new THREE.PointLight("#ffd08a", 0, 20, 1.6);
      const arm = opts.park ? 0 : 1.5;
      pl.position.set(Math.cos(dir) * arm, (opts.height || 6) - 0.6, -Math.sin(dir) * arm);
      lamp.add(pl);
      (grp.lights ||= []).push(pl);
    }
    lamp.position.set(x, SLAB_H, z);
    if (groupId !== "general") {
      lamp.userData.selectId = groupId;
      selectables.push(lamp);
    }
    grp.objects.push(lamp);
    dynamicRoot.add(lamp);
    return lamp;
  }

  // Calle Principal (MOV-01): ambos andenes, brazo hacia la calzada
  const z01 = MAIN.mov01Z;
  const lampOk = (x, avoid = []) =>
    Math.abs(x - MAIN.mov02X) >= 7 && LINES.every((l) => Math.abs(x - l) >= 5) && avoid.every(([a, b]) => x < a || x > b);
  for (let x = -60; x <= 64; x += 13) {
    if (lampOk(x, [[-33.5, -28.5]])) addLamp("LUZ-02", x, z01 - 5 - 0.6, -Math.PI / 2); // anden norte, brazo hacia +z
    if (lampOk(x + 6, [[-6.5, 2], [27.5, 32.5]])) addLamp("LUZ-02", x + 6, z01 + 5 + 0.6, Math.PI / 2); // anden sur
  }
  anchors["LUZ-02"] = new THREE.Vector3(-21, 7, z01);

  // resto de calles del barrio
  [-39, -13, 39].forEach((Z) => {
    for (let x = -58; x <= 58; x += 18) {
      if (LINES.some((l) => Math.abs(x - l) < 5)) continue;
      addLamp("general", x, Z - halfZ(Z) - 0.6, -Math.PI / 2);
    }
  });
  [-39, -13, 39].forEach((X) => {
    for (let z = -58; z <= 58; z += 18) {
      if (LINES.some((l) => Math.abs(z - l) < 5)) continue;
      addLamp("general", X + halfX(X) + 0.6, z, Math.PI);
    }
  });
  for (let z = -58; z <= 58; z += 16) {
    if (LINES.some((l) => Math.abs(z - l) < 6)) continue;
    addLamp("general", MAIN.mov02X - halfX(MAIN.mov02X) - 0.6, z, 0);
  }

  // --------------------------- manzanas ---------------------------
  const STYLES = ["ladrillo", "crema", "blanco", "azul", "terracota", "verde", "amarillo"];
  let seedCounter = 1;
  const nextSeed = () => seedCounter++;

  function streetTrees(r, spacing = 9, sides = [0, 1, 2, 3]) {
    const off = 1.0;
    sides.forEach((s) => {
      if (s === 0 || s === 1) {
        const z = s === 0 ? r.z0 + off : r.z1 - off;
        for (let x = r.x0 + 3; x < r.x1 - 2; x += spacing) trees.add(x, z, 0.8 + rnd() * 0.25, rnd() > 0.7 ? 2 : 0);
      } else {
        const x = s === 2 ? r.x0 + off : r.x1 - off;
        for (let z = r.z0 + 3; z < r.z1 - 2; z += spacing) trees.add(x, z, 0.8 + rnd() * 0.25, rnd() > 0.7 ? 2 : 0);
      }
    });
  }

  /** Dos filas de casas (norte mirando a -z, sur mirando a +z) con patios arbolados. */
  function residentialBlock(r, { treeSides = [2, 3] } = {}) {
    slab(r);
    const L = lot(r, lotGrassMat);
    const width = L.x1 - L.x0;
    const n = Math.max(1, Math.floor(width / 7.5));
    const w = width / n - 0.8;
    for (let k = 0; k < n; k++) {
      const x = L.x0 + (k + 0.5) * (width / n);
      const floors = rnd() > 0.6 ? 2 : 1;
      const d = 6 + rnd() * 0.8;
      const style = STYLES[Math.floor(rnd() * STYLES.length)];
      place(createHouse({ w, d, floors, style, seed: nextSeed() }), x, L.z1 - d / 2 - 0.6, 0);
      const style2 = STYLES[Math.floor(rnd() * STYLES.length)];
      const d2 = 6 + rnd() * 0.8;
      place(createHouse({ w, d: d2, floors: rnd() > 0.6 ? 2 : 1, style: style2, seed: nextSeed() }), x, L.z0 + d2 / 2 + 0.6, Math.PI);
      if (rnd() > 0.35) trees.add(x + (rnd() - 0.5) * 3, (L.z0 + L.z1) / 2 + (rnd() - 0.5) * 1.5, 0.7 + rnd() * 0.3, Math.floor(rnd() * 3));
    }
    streetTrees(r, 9, treeSides);
  }

  function apartmentBlock(r, { shopsFacing = null, tall = false } = {}) {
    slab(r);
    const L = lot(r, plazaMat);
    const width = L.x1 - L.x0;
    const depth = L.z1 - L.z0;
    if (shopsFacing) {
      // fila de edificios con comercio en planta baja hacia la vía principal
      const n = 3;
      const bw = width / n - 0.4;
      const bd = Math.min(8, depth * 0.48);
      for (let k = 0; k < n; k++) {
        const x = L.x0 + (k + 0.5) * (width / n);
        const floors = 2 + Math.floor(rnd() * 3);
        const style = STYLES[Math.floor(rnd() * STYLES.length)];
        const z = shopsFacing === "+z" ? L.z1 - bd / 2 : L.z0 + bd / 2;
        place(createApartment({ w: bw, d: bd, floors, style, seed: nextSeed(), shops: true }), x, z, shopsFacing === "+z" ? 0 : Math.PI);
      }
      // trasera: torre o patio
      const zBack = shopsFacing === "+z" ? L.z0 + 3.5 : L.z1 - 3.5;
      if (tall) {
        place(createApartment({ w: width * 0.5, d: 6.5, floors: 6 + Math.floor(rnd() * 2), style: "moderno", seed: nextSeed() }), L.x0 + width * 0.3, zBack, shopsFacing === "+z" ? Math.PI : 0);
        trees.add(L.x1 - 3, zBack, 0.9, 0);
      } else {
        for (let x = L.x0 + 2; x < L.x1 - 1; x += 4.5) trees.add(x, zBack, 0.85 + rnd() * 0.2, Math.floor(rnd() * 3));
      }
    } else {
      const n = 2;
      for (let k = 0; k < n; k++) {
        const bw = width / n - 2;
        const bd = depth - 4;
        const x = L.x0 + (k + 0.5) * (width / n);
        place(
          createApartment({ w: bw, d: bd, floors: tall ? 6 + Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 3), style: STYLES[Math.floor(rnd() * STYLES.length)], seed: nextSeed() }),
          x,
          (L.z0 + L.z1) / 2,
          rnd() > 0.5 ? 0 : Math.PI
        );
      }
      streetTrees(r, 10, [0, 1]);
    }
  }

  function fillerBlock(r) {
    // manzanas lejanas: volumetría simple que forma el horizonte urbano
    slab(r);
    const L = lot(r, plazaMat);
    const width = L.x1 - L.x0;
    const n = rnd() > 0.5 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const x = L.x0 + (k + 0.5) * (width / n);
      place(
        createApartment({ w: width / n - 2, d: L.z1 - L.z0 - 3, floors: 2 + Math.floor(rnd() * 6), style: STYLES[Math.floor(rnd() * STYLES.length)], seed: nextSeed() }),
        x,
        (L.z0 + L.z1) / 2,
        rnd() > 0.5 ? 0 : Math.PI
      );
    }
  }

  function parkBlock(r) {
    slab(r);
    const L = lot(r, lotGrassMat, 1.5);
    const cx = (L.x0 + L.x1) / 2;
    const cz = (L.z0 + L.z1) / 2;
    // caminos en cruz y anillo
    const pathMat = plazaMat;
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(L.x1 - L.x0, 2.4), pathMat);
    p1.rotation.x = -Math.PI / 2;
    p1.position.set(cx, SLAB_H + 0.02, cz);
    const p2 = new THREE.Mesh(new THREE.PlaneGeometry(2.4, L.z1 - L.z0), pathMat);
    p2.rotation.x = -Math.PI / 2;
    p2.position.set(cx, SLAB_H + 0.02, cz);
    const ring = new THREE.Mesh(new THREE.RingGeometry(5, 6.6, 40), pathMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(cx, SLAB_H + 0.025, cz);
    [p1, p2, ring].forEach((m) => {
      m.receiveShadow = true;
      staticRoot.add(m);
    });

    const fountain = createFountain();
    fountain.traverse((o) => {
      o.userData.keep = true;
    });
    place(fountain, cx, cz, 0, dynamicRoot);
    animated.push(fountain);

    // bancas alrededor de la fuente
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      place(createBench(), cx + Math.cos(a) * 7.6, cz + Math.sin(a) * 7.6, -a - Math.PI / 2);
    }
    // juegos infantiles en un cuadrante
    place(createPlayground(), L.x0 + 4.2, L.z1 - 4.2, 0.3);
    // árboles en los cuadrantes
    [
      [L.x1 - 3, L.z0 + 3],
      [L.x1 - 6.5, L.z0 + 2.2],
      [L.x1 - 2.5, L.z0 + 6.5],
      [L.x0 + 3, L.z0 + 3],
      [L.x0 + 6.5, L.z0 + 2.5],
      [L.x0 + 2.5, L.z0 + 6.2],
      [L.x1 - 3, L.z1 - 3],
      [L.x1 - 6.5, L.z1 - 2.4],
      [L.x1 - 2.6, L.z1 - 6.4]
    ].forEach(([x, z], i) => trees.add(x, z, 0.95 + rnd() * 0.35, i % 3));
    streetTrees(r, 7, [0, 1, 2, 3]);

    // luminarias del parque (LUZ-01)
    [
      [cx - 7.5, cz - 1.8],
      [cx + 7.5, cz + 1.8],
      [cx - 1.8, cz + 7.5],
      [cx + 1.8, cz - 7.5],
      [cx - 4.8, cz - 4.8],
      [cx + 4.8, cz + 4.8]
    ].forEach(([x, z]) => addLamp("LUZ-01", x, z, 0, { park: true, height: 4 }));
    anchors["LUZ-01"] = new THREE.Vector3(cx, 6.5, cz);
  }

  function commercialPlaza(r) {
    // Zona Comercial: locales hacia la Carrera Principal y plaza con mercado
    slab(r);
    const L = lot(r, plazaMat);
    const width = L.x1 - L.x0;
    const n = 3;
    const bw = width / n - 0.3;
    for (let k = 0; k < n; k++) {
      const x = L.x0 + (k + 0.5) * (width / n);
      place(createApartment({ w: bw, d: 7, floors: 2 + (k % 2), style: STYLES[(k + 3) % STYLES.length], seed: nextSeed(), shops: true }), x, L.z0 + 3.5, Math.PI);
    }
    // puestos de mercado
    const canopyColors = ["#e74c3c", "#f1c40f", "#3498db", "#2ecc71"];
    for (let k = 0; k < 4; k++) {
      const stall = new THREE.Group();
      const mat = stdMat(canopyColors[k]);
      const wood = stdMat("#8b5a2b");
      const add = (w, h, d, m, x, y, z) => {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
        b.position.set(x, y, z);
        b.castShadow = true;
        b.receiveShadow = true;
        stall.add(b);
      };
      add(2.6, 0.9, 1.4, wood, 0, 0.45, 0);
      [[-1.2, -0.6], [1.2, -0.6], [-1.2, 0.6], [1.2, 0.6]].forEach(([x, z]) => add(0.08, 2.4, 0.08, wood, x, 1.2, z));
      add(3, 0.12, 1.9, mat, 0, 2.45, 0);
      for (let f = 0; f < 5; f++) add(0.35, 0.3, 0.35, stdMat(["#e67e22", "#c0392b", "#27ae60", "#f4d03f", "#8e44ad"][f]), -1 + f * 0.5, 1.05, 0);
      place(stall, L.x0 + 2.5 + k * ((width - 5) / 3), L.z1 - 3.2, 0);
    }
    trees.add(L.x0 + 1.5, L.z1 - 1.2, 0.8, 2);
    trees.add(L.x1 - 1.5, L.z1 - 1.2, 0.8, 2);
  }

  function communityBlock(r) {
    slab(r);
    const L = lot(r, plazaMat);
    const cc = createCommunityCenter();
    cc.scale.setScalar(0.8);
    place(cc, (L.x0 + L.x1) / 2, L.z0 + 5.2, 0);
    trees.add(L.x0 + 1.6, L.z1 - 1.6, 0.9, 0);
    trees.add(L.x1 - 1.6, L.z1 - 1.6, 0.9, 0);
    for (let k = 0; k < 3; k++) place(createBench("#5d4037"), L.x0 + 4 + k * 3.2, L.z1 - 0.9, Math.PI);
  }

  for (let i = 0; i < LINES.length - 1; i++) {
    for (let j = 0; j < LINES.length - 1; j++) {
      const r = blockRect(i, j);
      const key = `${r.cx},${r.cz}`;
      const ring = Math.max(Math.abs(r.cx), Math.abs(r.cz));
      switch (key) {
        case "0,0":
          parkBlock(r);
          break;
        case "0,26":
          commercialPlaza(r);
          break;
        case "26,0":
          communityBlock(r);
          break;
        case "-26,0":
          apartmentBlock(r, { shopsFacing: "+z" });
          break;
        case "-26,26":
          apartmentBlock(r, { shopsFacing: "-z" });
          break;
        case "26,26":
          apartmentBlock(r, { shopsFacing: "-z", tall: true });
          break;
        default:
          if (ring <= 26) residentialBlock(r);
          else if (ring <= 52) {
            if (r.cz === 26 || r.cz === 0) apartmentBlock(r, { shopsFacing: r.cz === 0 ? "+z" : "-z" });
            else if (rnd() > 0.7) apartmentBlock(r, {});
            else residentialBlock(r, { treeSides: [0, 1] });
          } else if (ring <= 78) fillerBlock(r);
          else if (rnd() > 0.35) fillerBlock(r);
          else {
            slab(r);
            lot(r, lotGrassMat);
            for (let k = 0; k < 5; k++) trees.add(r.cx + (rnd() - 0.5) * 14, r.cz + (rnd() - 0.5) * 14, 1 + rnd() * 0.4, Math.floor(rnd() * 3));
          }
      }
    }
  }

  // --------------------------- puntos de residuos ---------------------------
  const stations = {};
  const res01 = createWasteStation();
  res01.position.set(2.5, SLAB_H, -16 - 1.3);
  res01.userData.selectId = "RES-01";
  dynamicRoot.add(res01);
  selectables.push(res01);
  stations["RES-01"] = res01;
  anchors["RES-01"] = new THREE.Vector3(2.5, 4.6, -17.3);

  const res02 = createWasteStation();
  res02.position.set(-2.5, SLAB_H, MAIN.mov01Z + 5 + 1.15);
  res02.userData.selectId = "RES-02";
  dynamicRoot.add(res02);
  selectables.push(res02);
  stations["RES-02"] = res02;
  anchors["RES-02"] = new THREE.Vector3(-2.5, 4.6, MAIN.mov01Z + 6.3);

  // --------------------------- mobiliario de la vía principal ---------------------------
  place(createBusStop(), -31, MAIN.mov01Z - 5 - 1.4, 0);
  place(createBusStop(), 30, MAIN.mov01Z + 5 + 1.4, Math.PI);

  const trafficLights = [];
  const X2 = MAIN.mov02X;
  const hx = halfX(X2);
  const hz = halfZ(z01);
  [
    { x: X2 - hx - 0.7, z: z01 + hz + 0.7, dir: -Math.PI / 2, axis: "EW" },
    { x: X2 + hx + 0.7, z: z01 - hz - 0.7, dir: Math.PI / 2, axis: "EW" },
    { x: X2 + hx + 0.7, z: z01 + hz + 0.7, dir: 0, axis: "NS" },
    { x: X2 - hx - 0.7, z: z01 - hz - 0.7, dir: Math.PI, axis: "NS" }
  ].forEach((t) => {
    const tl = createTrafficLight(t.dir);
    tl.traverse((o) => {
      o.userData.keep = true;
    });
    place(tl, t.x, t.z, 0, dynamicRoot);
    trafficLights.push({ obj: tl, axis: t.axis });
  });

  // los autos estacionados no llevan luces encendidas
  const parked = (car) => {
    car.children.filter((c) => c.material === headPoolMat).forEach((c) => car.remove(c));
    return car;
  };

  // --------------------------- autos estacionados en calles locales ---------------------------
  [-39, -13, 39].forEach((Z) => {
    for (let x = -60; x < 60; x += 7.5) {
      if (LINES.some((l) => Math.abs(x - l) < 9) || rnd() > 0.45) continue;
      const car = createVehicle(rnd() > 0.85 ? "van" : "car", Math.floor(rnd() * 20));
      car.position.set(x, 0, Z + halfZ(Z) - 1.1);
      car.rotation.y = Math.PI;
      staticRoot.add(parked(car));
    }
  });
  [-39, 39].forEach((X) => {
    for (let z = -60; z < 60; z += 7.5) {
      if (LINES.some((l) => Math.abs(z - l) < 9) || rnd() > 0.45) continue;
      const car = createVehicle("car", Math.floor(rnd() * 20));
      car.position.set(X - halfX(X) + 1.1, 0, z);
      car.rotation.y = Math.PI / 2;
      staticRoot.add(parked(car));
    }
  });

  // --------------------------- montañas del valle ---------------------------
  const mountainMat = new THREE.MeshStandardMaterial({ color: "#4f6b4a", roughness: 1, flatShading: true });
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * Math.PI * 2 + rnd() * 0.15;
    const rad = 300 + rnd() * 90;
    const h = 60 + rnd() * 90;
    const m = new THREE.Mesh(new THREE.ConeGeometry(70 + rnd() * 50, h, 7, 2), mountainMat);
    m.position.set(Math.cos(a) * rad, h / 2 - 4, Math.sin(a) * rad);
    m.rotation.y = rnd() * Math.PI;
    scene.add(m);
  }

  // --------------------------- vías de movilidad (capa de datos) ---------------------------
  const flowTex = makeFlowTexture();
  const roadOverlays = { "MOV-01": [], "MOV-02": [] };
  function overlay(id, x, z, w, d, rotY, offsetSign) {
    const tex = flowTex.clone();
    tex.needsUpdate = true;
    tex.repeat.set(Math.max(w, d) / 6, 1);
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: "#22c55e", transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
    const geo = new THREE.PlaneGeometry(Math.max(w, d), Math.min(w, d));
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, 0.04, z);
    m.rotation.y = rotY;
    m.renderOrder = 3;
    m.userData.selectId = id;
    m.userData.flowSign = offsetSign;
    roadOverlays[id].push(m);
    selectables.push(m);
    dynamicRoot.add(m);
  }
  const span = 116;
  overlay("MOV-01", 0, z01 + 2.5, span * 2, 4.6, 0, 1);
  overlay("MOV-01", 0, z01 - 2.5, span * 2, 4.6, Math.PI, 1);
  overlay("MOV-02", X2 + 1.85, 0, span * 2, 3.4, Math.PI / 2, 1);
  overlay("MOV-02", X2 - 1.85, 0, span * 2, 3.4, -Math.PI / 2, 1);
  anchors["MOV-01"] = new THREE.Vector3(-46, 3, z01);
  anchors["MOV-02"] = new THREE.Vector3(X2, 3, -46);

  // --------------------------- peatones ---------------------------
  const pedestrians = [];
  const loops = [];
  for (let i = 3; i <= 5; i++) {
    for (let j = 3; j <= 5; j++) {
      const r = blockRect(i, j);
      loops.push({ x0: r.x0 + 1.2, x1: r.x1 - 1.2, z0: r.z0 + 1.2, z1: r.z1 - 1.2 });
    }
  }
  for (let k = 0; k < 46; k++) {
    const p = createPerson(k);
    const loop = loops[k % loops.length];
    const perim = 2 * (loop.x1 - loop.x0 + loop.z1 - loop.z0);
    p.userData = { loop, perim, s: rnd() * perim, speed: (1.1 + rnd() * 0.6) * (rnd() > 0.5 ? 1 : -1), phase: rnd() * 10, rank: rnd() };
    p.traverse((o) => {
      o.userData.keep = true;
    });
    dynamicRoot.add(p);
    pedestrians.push(p);
  }

  // --------------------------- montaje final ---------------------------
  scene.add(trees.build());
  const mergedStatic = mergeStatic(staticRoot);
  scene.add(mergedStatic);
  scene.add(dynamicRoot);

  return {
    asphaltMat,
    lampGroups,
    stations,
    roadOverlays,
    trafficLights,
    selectables,
    anchors,
    animated,
    pedestrians
  };
}

function makeFlowTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d");
  g.clearRect(0, 0, 256, 64);
  const grd = g.createLinearGradient(0, 0, 0, 64);
  grd.addColorStop(0, "rgba(255,255,255,0.15)");
  grd.addColorStop(0.5, "rgba(255,255,255,0.55)");
  grd.addColorStop(1, "rgba(255,255,255,0.15)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 64);
  // chevrones de sentido de circulación
  g.fillStyle = "rgba(255,255,255,0.95)";
  for (let k = 0; k < 2; k++) {
    const x = 60 + k * 128;
    g.beginPath();
    g.moveTo(x, 14);
    g.lineTo(x + 26, 32);
    g.lineTo(x, 50);
    g.lineTo(x + 10, 50);
    g.lineTo(x + 36, 32);
    g.lineTo(x + 10, 14);
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
