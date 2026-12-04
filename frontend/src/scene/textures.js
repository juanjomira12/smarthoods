import * as THREE from "three";

// Texturas procedurales generadas con canvas: no requieren assets externos.

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(canvas, { repeat = true, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.anisotropy = 4;
  return tex;
}

// Pseudo-aleatorio determinista para que el barrio sea siempre el mismo.
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Fachada con rejilla de ventanas. Devuelve { map, emissiveMap }.
 * Cada tile representa `cols` ventanas x `rows` pisos.
 */
export function makeFacadeTextures({
  wall = "#d8cbb8",
  frame = "#6b5d4f",
  glass = "#2b3a4a",
  cols = 4,
  rows = 4,
  seed = 1,
  litRatio = 0.55,
  balcony = false
} = {}) {
  const size = 256;
  const rnd = seeded(seed);
  const base = makeCanvas(size, size);
  const emis = makeCanvas(size, size);
  const g = base.getContext("2d");
  const e = emis.getContext("2d");

  g.fillStyle = wall;
  g.fillRect(0, 0, size, size);
  // ruido sutil de revoque
  for (let i = 0; i < 900; i++) {
    const a = rnd() * 0.08;
    g.fillStyle = rnd() > 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`;
    g.fillRect(rnd() * size, rnd() * size, 2, 2);
  }
  e.fillStyle = "#000";
  e.fillRect(0, 0, size, size);

  const cw = size / cols;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    // línea de forjado entre pisos
    g.fillStyle = "rgba(0,0,0,0.12)";
    g.fillRect(0, r * rh, size, 3);
    for (let c = 0; c < cols; c++) {
      const x = c * cw + cw * 0.22;
      const y = r * rh + rh * 0.24;
      const w = cw * 0.56;
      const h = rh * 0.56;
      g.fillStyle = frame;
      g.fillRect(x - 3, y - 3, w + 6, h + 6);
      const grd = g.createLinearGradient(x, y, x + w, y + h);
      grd.addColorStop(0, glass);
      grd.addColorStop(1, "#4d6278");
      g.fillStyle = grd;
      g.fillRect(x, y, w, h);
      g.fillStyle = frame;
      g.fillRect(x + w / 2 - 1, y, 2, h);
      if (balcony) {
        g.fillStyle = "rgba(40,40,40,0.75)";
        g.fillRect(x - 5, y + h - 2, w + 10, 4);
        for (let k = 0; k < 6; k++) g.fillRect(x - 4 + (k * (w + 8)) / 5, y + h * 0.7, 1.5, h * 0.3);
      }
      if (rnd() < litRatio) {
        const warm = rnd();
        e.fillStyle = warm > 0.25 ? `rgb(255,${190 + Math.floor(rnd() * 40)},${110 + Math.floor(rnd() * 50)})` : "rgb(190,215,255)";
        e.fillRect(x, y, w, h);
      }
    }
  }
  return { map: toTexture(base), emissiveMap: toTexture(emis) };
}

export function makeShopfrontTextures({ wall = "#3b3b3b", seed = 3 } = {}) {
  const w = 256;
  const h = 128;
  const rnd = seeded(seed);
  const base = makeCanvas(w, h);
  const emis = makeCanvas(w, h);
  const g = base.getContext("2d");
  const e = emis.getContext("2d");
  g.fillStyle = wall;
  g.fillRect(0, 0, w, h);
  e.fillStyle = "#000";
  e.fillRect(0, 0, w, h);
  // vitrina
  g.fillStyle = "#1d2a36";
  g.fillRect(14, 30, 150, 86);
  const grd = g.createLinearGradient(14, 30, 164, 116);
  grd.addColorStop(0, "rgba(160,200,230,0.45)");
  grd.addColorStop(1, "rgba(20,30,40,0.1)");
  g.fillStyle = grd;
  g.fillRect(14, 30, 150, 86);
  // productos en la vitrina
  for (let i = 0; i < 9; i++) {
    g.fillStyle = `hsl(${Math.floor(rnd() * 360)},55%,55%)`;
    g.fillRect(22 + i * 15, 92 - rnd() * 24, 10, 24);
  }
  // puerta
  g.fillStyle = "#2a1f18";
  g.fillRect(182, 34, 56, 94);
  g.fillStyle = "#9cc3dc";
  g.fillRect(190, 42, 40, 50);
  // letrero
  g.fillStyle = `hsl(${Math.floor(rnd() * 360)},60%,45%)`;
  g.fillRect(0, 4, w, 20);
  e.fillStyle = "rgb(255,214,150)";
  e.fillRect(14, 30, 150, 86);
  e.fillRect(190, 42, 40, 50);
  e.fillStyle = "rgb(255,255,255)";
  e.fillRect(0, 4, w, 20);
  const map = toTexture(base, { repeat: false });
  const emissiveMap = toTexture(emis, { repeat: false });
  return { map, emissiveMap };
}

export function makeNoiseTexture({ base = "#3a3d42", spread = 18, dots = 6000, size = 256, seed = 7 } = {}) {
  const rnd = seeded(seed);
  const c = makeCanvas(size, size);
  const g = c.getContext("2d");
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < dots; i++) {
    const v = Math.floor((rnd() - 0.5) * spread);
    g.fillStyle = `rgba(${128 + v},${128 + v},${128 + v},0.18)`;
    g.fillRect(rnd() * size, rnd() * size, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  return toTexture(c);
}

export function makeGrassTexture(seed = 11) {
  const rnd = seeded(seed);
  const size = 256;
  const c = makeCanvas(size, size);
  const g = c.getContext("2d");
  g.fillStyle = "#4f7a3a";
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const l = 25 + rnd() * 25;
    g.fillStyle = `hsla(${90 + rnd() * 30},45%,${l}%,0.35)`;
    g.fillRect(rnd() * size, rnd() * size, 1, 2 + rnd() * 3);
  }
  return toTexture(c);
}

export function makePaverTexture(seed = 5, color = "#b9b2a6") {
  const rnd = seeded(seed);
  const size = 256;
  const c = makeCanvas(size, size);
  const g = c.getContext("2d");
  g.fillStyle = color;
  g.fillRect(0, 0, size, size);
  const n = 8;
  const s = size / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const v = Math.floor((rnd() - 0.5) * 24);
      g.fillStyle = `rgba(${128 + v},${120 + v},${110 + v},0.25)`;
      g.fillRect(x * s + 1, y * s + 1, s - 2, s - 2);
    }
  }
  g.strokeStyle = "rgba(60,55,50,0.45)";
  g.lineWidth = 2;
  for (let i = 0; i <= n; i++) {
    g.beginPath();
    g.moveTo(i * s, 0);
    g.lineTo(i * s, size);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i * s);
    g.lineTo(size, i * s);
    g.stroke();
  }
  return toTexture(c);
}

export function makeRoofTileTexture(color = "#9c4a35") {
  const size = 128;
  const c = makeCanvas(size, size);
  const g = c.getContext("2d");
  g.fillStyle = color;
  g.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 16) {
    g.fillStyle = "rgba(0,0,0,0.22)";
    g.fillRect(0, y + 13, size, 3);
    for (let x = (y / 16) % 2 ? 8 : 0; x < size; x += 16) {
      g.fillStyle = "rgba(0,0,0,0.15)";
      g.fillRect(x, y, 2, 14);
    }
  }
  return toTexture(c);
}

/** Gradiente radial para halos de luz (sprites y charcos de luz en el suelo). */
export function makeGlowTexture(inner = "rgba(255,220,150,1)", outer = "rgba(255,180,80,0)") {
  const size = 128;
  const c = makeCanvas(size, size);
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.35, inner.replace(/[\d.]+\)$/, "0.45)"));
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return toTexture(c, { repeat: false, srgb: true });
}
