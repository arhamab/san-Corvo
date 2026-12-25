// Shared state and helpers. Units are metres and seconds; +x is east, -z is north.
import * as THREE from 'three';
export { THREE };
export const G = { time: 0, hour: 16.4, cash: 250, mode: 'title', keys: {}, quality: 2, vehicles: [], peds: [], flags: {} };
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
export const pick = a => a[Math.floor(Math.random() * a.length)];
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const h2 = (x, y) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
export function noise(x, y) { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v); }
export const fbm = (x, y) => noise(x, y) * .55 + noise(x * 2.1, y * 2.1) * .28 + noise(x * 4.3, y * 4.3) * .17;

// Spatial hash of solid things: boxes (buildings) and circles (poles, trees).
const CELL = 30, cells = new Map();
const key = (a, b) => a * 4096 + b;
export function addBox(x0, x1, z0, z1, y0 = 0, top = 50) {
  const b = { x0, x1, z0, z1, y0, top };
  for (let a = Math.floor(x0 / CELL); a <= Math.floor(x1 / CELL); a++) for (let c = Math.floor(z0 / CELL); c <= Math.floor(z1 / CELL); c++) { const k = key(a, c); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b); }
  return b;
}
export function addPole(x, z, r, prop) { const b = { x, z, r, prop, pole: true }; const k = key(Math.floor(x / CELL), Math.floor(z / CELL)); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b); return b; }
// A fence: a line segment that stops cars and people on both sides, from y up to top.
export function addWall(ax, az, bx, bz, y = 0, top = y + 2.4) { const b = { wall: true, ax, az, bx, bz, y0: y, top }; for (let a = Math.floor((Math.min(ax, bx) - 1) / CELL); a <= Math.floor((Math.max(ax, bx) + 1) / CELL); a++) for (let c = Math.floor((Math.min(az, bz) - 1) / CELL); c <= Math.floor((Math.max(az, bz) + 1) / CELL); c++) { const k = key(a, c); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b); } return b; }
export function near(x, z, r, fn) {
  for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (let c = Math.floor((z - r) / CELL); c <= Math.floor((z + r) / CELL); c++) { const l = cells.get(key(a, c)); if (l) for (const b of l) fn(b); }
}
// Pushes a circle out of solids. Calls hit(nx, nz, solid) for each contact; returning true ignores that contact.
export function pushOut(p, r, y, hit) {
  near(p.x, p.z, r + 1, b => {
    if (b.off) return;
    if (b.wall) {
      if (y > b.top || y + 1.6 < b.y0) return; const ex = b.bx - b.ax, ez = b.bz - b.az, t = clamp(((p.x - b.ax) * ex + (p.z - b.az) * ez) / (ex * ex + ez * ez), 0, 1), dx = p.x - b.ax - ex * t, dz = p.z - b.az - ez * t, d = Math.hypot(dx, dz), m = r + .1;
      if (d < m && d > .0001) { if (hit && hit(dx / d, dz / d, b)) return; p.x += dx / d * (m - d); p.z += dz / d * (m - d); } return;
    }
    if (b.pole) {
      const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz), m = r + b.r;
      if (d < m && d > .001) { const nx = dx / d, nz = dz / d; if (hit && hit(nx, nz, b)) return; p.x = b.x + nx * m; p.z = b.z + nz * m; }
      return;
    }
    if (y > b.top || y + 1.5 < b.y0) return;
    const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1); let dx = p.x - cx, dz = p.z - cz; const d = Math.hypot(dx, dz);
    if (d >= r) return;
    let nx, nz, push;
    if (d > .0001) { nx = dx / d; nz = dz / d; push = r - d; }
    else { const l = p.x - b.x0, q = b.x1 - p.x, t = p.z - b.z0, u = b.z1 - p.z, m = Math.min(l, q, t, u); nx = m === l ? -1 : m === q ? 1 : 0; nz = nx ? 0 : m === t ? -1 : 1; push = m + r; }
    if (hit && hit(nx, nz, b)) return;
    p.x += nx * push; p.z += nz * push;
  });
}
export function blocked(ax, ay, az, bx, by, bz, step = 1.2) { // returns 0..1 free fraction of a sight line
  const L = Math.hypot(bx - ax, by - ay, bz - az), n = Math.ceil(L / step);
  for (let i = 1; i <= n; i++) { const t = i / n, x = lerp(ax, bx, t), y = lerp(ay, by, t), z = lerp(az, bz, t); let hit = false; near(x, z, .3, b => { if (!b.pole && x > b.x0 - .3 && x < b.x1 + .3 && z > b.z0 - .3 && z < b.z1 + .3 && y < b.top && y > b.y0) hit = true; }); if (hit) return (i - 1) / n; }
  return 1;
}
export function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
