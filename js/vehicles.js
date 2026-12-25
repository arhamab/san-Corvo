// Car physics, traffic and collisions.
import { THREE, G, clamp, lerp, damp, smooth, angDiff, dist, rand, pick, pushOut, near } from './core.js';
import { SPEC, makeCar, PAINTS, EXOTIC, SHOWCOL } from './models.js';
import { surface, rd, bc, N, hillRoad, signal, onRamp, knock, NODES, route } from './world.js';
import { U } from './sky.js';
import { puff, spark, skid } from './fx.js';
import { sfx } from './audio.js';
export function spawnCar(type, x, z, th, opt = {}) {
  const spec = { ...SPEC[type], ...(opt.spec || {}) }, m = makeCar(type, opt.color || pick(PAINTS), opt.kind); G.city.add(m);
  const v = { type, spec, m, x, z, y: surface(x, z), th, vx: 0, vz: 0, vy: 0, yaw: 0, steer: 0, hp: opt.hp || 100, max: opt.hp || 100, kind: opt.kind, mode: opt.mode || 'parked', pitch: 0, roll: 0, sp: 0, slip: 0, air: 0, bp: 0, br: 0, spin: 0, inp: { t: 0, s: 0, hb: 0 }, mass: type === 'van' ? 2 : type === 'limo' ? 1.7 : type === 'suv' ? 1.5 : 1.1, owned: opt.owned, id: Math.random(), horn: 0 };
  G.vehicles.push(v); place(v); return v;
}
export function removeCar(v) { G.city.remove(v.m); v.m.paint.dispose(); const i = G.vehicles.indexOf(v); if (i >= 0) G.vehicles.splice(i, 1); v.gone = true; }
function place(v) { const m = v.m; m.position.set(v.x, v.y, v.z); m.rotation.set(0, 0, 0); m.rotation.order = 'YXZ'; m.rotation.y = v.th; m.rotation.x = v.pitch; m.rotation.z = v.roll; m.inner.rotation.x = v.bp; m.inner.rotation.z = v.br; for (const w of m.wheels) { w.rotation.y = w.front ? -v.steer : 0; w.spin.rotation.x = v.spin; } }
export function step(v, dt) {
  const s = v.spec, i = v.inp, sn = Math.sin(v.th), cs = Math.cos(v.th); let vf = v.vx * sn + v.vz * cs, vr = -v.vx * cs + v.vz * sn; const grounded = v.air < .08, dead = v.hp <= 0; let acc = 0;
  if (grounded) {
    if (i.t > 0 && !dead) acc = vf < -1 ? 16 : s.power * (v.boost || 1) * (v.nos ? 2.1 : 1) * i.t * Math.max(0, 1 - Math.pow(Math.max(0, vf) / (s.vmax * (v.nos ? 1.25 : 1)), 1.7)) * (vf < 9 ? 1 : .82); else if (i.t < 0) acc = vf > 1 ? 19 * i.t : dead ? 0 : 7.5 * i.t * Math.max(0, 1 + vf / 13);
    const before = vf; vf += acc * dt; const roll = (i.t ? .15 : 1.7) + Math.abs(vf) * .012 + (i.hb ? 6.5 : 0) + (dead ? 3 : 0) + (offroad(v) ? 1.2 + Math.abs(vf) * .06 : 0); vf -= Math.sign(vf) * Math.min(Math.abs(vf), roll * dt);
    const gd = (surface(v.x + sn, v.z + cs) - surface(v.x - sn, v.z - cs)) / 2; if (Math.abs(gd) < 1 && (Math.abs(vf) > .6 || i.t)) vf -= gd * 7 * dt;
    const g = (i.hb ? 1.5 : s.grip / (1 + Math.abs(vr) * .1)) * (G.rain ? .72 : 1); vr *= Math.exp(-g * dt);
    const lim = .62 / (1 + Math.abs(vf) * .048), tgt = clamp(i.s, -1, 1) * lim; v.steer += clamp(tgt - v.steer, -dt * 2.6, dt * 2.6);
    const wb = s.wz[1] - s.wz[0]; let yr = vf / wb * Math.tan(v.steer) * (i.hb && Math.abs(vf) > 6 ? 1.65 : 1); yr = clamp(yr, -2.4, 2.4); v.yaw = damp(v.yaw, yr, i.hb ? 5 : 11, dt);
    v.ax = damp(v.ax || 0, (vf - before) / dt, 8, dt); v.slip = vr;
    const sl = Math.abs(vr) > 3.2 || (i.hb && Math.abs(vf) > 5); v.skidding = sl; if (sl && v.near) { skid(v); if (Math.random() < dt * 26) puff(v.x - sn * 1.5 + rand(-.8, .8), v.y + .2, v.z - cs * 1.5 + rand(-.8, .8), .5, 1.1, .32); }
  }
  v.th -= v.yaw * dt; const a = Math.sin(v.th), b = Math.cos(v.th); // sideways speed is kept in world space so the car can drift
  v.vx = vf * sn - vr * cs; v.vz = vf * cs + vr * sn; v.sp = vf; v.x += v.vx * dt; v.z += v.vz * dt; v.spin += vf / s.wr * dt;
  collide(v, dt); const gy = surface(v.x, v.z), rp = onRamp(v.x, v.z); if (v.rp > 1.4 && !rp && vf > 8) v.vy = clamp(vf * .28, 3, 11.5); v.rp = rp; v.vy -= 22 * dt; v.y += v.vy * dt;
  if (v.y <= gy) { const up = (gy - (v.py ?? gy)) / dt; if (v.vy < -9 && v.player) { sfx('thud', .5); v.bp += .05; } v.y = gy; v.vy = clamp(up, -3, 9) * (Math.abs(vf) > 10 ? .9 : 0); if (Math.abs(gy - (v.py ?? gy)) < .2 && gy < 1 && !onRamp(v.x, v.z)) v.vy = 0; if (v.air > .5 && v.player && G.onLand) G.onLand(v, v.air); v.air = 0; } else v.air += dt; v.py = gy;
  if (v.air < .15 && v.y < gy + .5) { const f = surface(v.x + a * 1.5, v.z + b * 1.5), r = surface(v.x - a * 1.5, v.z - b * 1.5), l = surface(v.x + b * .9, v.z - a * .9), q = surface(v.x - b * .9, v.z + a * .9); const tp = clamp(-Math.atan2(f - r, 3), -.5, .5), tr = clamp(Math.atan2(l - q, 1.8), -.4, .4); v.pitch = damp(v.pitch, tp, 14, dt); v.roll = damp(v.roll, tr, 14, dt); if (v.y < gy + .3 && !(v.vy > 2.5)) v.y = damp(v.y, Math.max(gy, (f + r) / 2), 20, dt); } else v.pitch = damp(v.pitch, .12, 1, dt);
  v.bp = damp(v.bp, clamp(-(v.ax || 0) * .0032, -.045, .06), 7, dt); v.br = damp(v.br, clamp(v.yaw * vf * .0042, -.075, .075), 7, dt);
  if (gy < -1.9 && v.y < -1.75) { v.sunk = (v.sunk || 0) + dt; v.vx *= .95; v.vz *= .95; if (v.y < -2.6) v.hp = 0; }
  const hp = v.hp / v.max; if (hp < .4 && v.near && Math.random() < dt * (hp <= 0 ? 22 : 9)) puff(v.x + a * 1.8, v.y + .9, v.z + b * 1.8, .5, 2.4, hp <= 0 ? .06 : .25, 1.6); if (hp <= 0 && v.near && Math.random() < dt * 14) spark(v.x + a * 1.7, v.y + .9, v.z + b * 1.7, 0, 1.5, 0, 1);
}
const offroad = v => v.z > 600 ? !(hillRoad(v.x, v.z) && Math.abs(hillRoad(v.x, v.z).off) < 7) : v.x < -582 && Math.abs(v.z + 270) > 11 || v.z < -1190;
export function damage(v, d, by) { if (v.god) return; v.hp = Math.max(0, v.hp - d); if (v.player) G.shake = Math.min(1, (G.shake || 0) + d * .05); }
function collide(v, dt) {
  const s = v.spec, R = s.W * .52, off = s.L / 2 - R; let hit = 0;
  for (const o of [off, 0, -off]) { const sn = Math.sin(v.th), cs = Math.cos(v.th), p = { x: v.x + sn * o, z: v.z + cs * o }, ox = p.x, oz = p.z;
    pushOut(p, R, v.y, (nx, nz, b) => { if (b.dir && v.vx * b.dir.x + v.vz * b.dir.z > 0) return true; const into = v.vx * nx + v.vz * nz; if (b.pole && b.prop && into < -4) { knock(b, -nx, -nz, -into); v.vx *= .9; v.vz *= .9; if (v.near) { sfx('crash', .35, p); for (let k = 0; k < 8; k++) spark(b.x, .8, b.z, v.vx * .3, 3, v.vz * .3); } damage(v, 1.5); return true; } if (into < 0) { v.vx -= nx * into * 1.18; v.vz -= nz * into * 1.18; const tx = -nz, tz = nx, t = v.vx * tx + v.vz * tz; v.vx -= tx * t * .06; v.vz -= tz * t * .06; if (o) v.yaw += clamp((sn * nz - cs * nx) * into * -.03 * Math.sign(o), -.5, .5); hit = Math.max(hit, -into); } });
    v.x += p.x - ox; v.z += p.z - oz; }
  if (hit > 3) { damage(v, (hit - 3) * (v.player ? .85 : 1.1) * (v.armor || 1)); if (v.near) { sfx('crash', clamp(hit / 22, .1, 1), v); for (let k = 0; k < Math.min(18, hit); k++) spark(v.x + Math.sin(v.th) * 2, v.y + .5, v.z + Math.cos(v.th) * 2, v.vx * .4, 3, v.vz * .4); } v.bump = hit; }
}
const CALM = new Set(['traffic', 'recover', 'parked']); // these never shunt each other, so one bump cannot start a pile-up
export function carsCollide() {
  const L = G.vehicles.filter(v => v.near); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j]; if (Math.abs(a.x - b.x) > 6 || Math.abs(a.z - b.z) > 6 || Math.abs(a.y - b.y) > 2 || (CALM.has(a.mode) && CALM.has(b.mode))) continue; let best = 0, nx = 0, nz = 0, oa = 0, ob = 0;
    for (const p of [-1, 0, 1]) for (const q of [-1, 0, 1]) { const ra = a.spec.W * .5, rb = b.spec.W * .5, la = (a.spec.L / 2 - ra) * p, lb = (b.spec.L / 2 - rb) * q, dx = a.x + Math.sin(a.th) * la - b.x - Math.sin(b.th) * lb, dz = a.z + Math.cos(a.th) * la - b.z - Math.cos(b.th) * lb, d = Math.hypot(dx, dz) || .01, o = ra + rb - d; if (o > best) { best = o; nx = dx / d; nz = dz / d; oa = la; ob = lb; } }
    if (!best) continue; const im = 1 / a.mass, jm = 1 / b.mass, T = im + jm; a.x += nx * best * im / T; a.z += nz * best * im / T; b.x -= nx * best * jm / T; b.z -= nz * best * jm / T;
    const rv = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; if (rv >= 0) continue; const J = -1.25 * rv / T; for (const [c, k, o] of [[a, im, oa], [b, -jm, ob]]) { if (c.mode === 'traffic' || c.mode === 'parked') { if (-rv > 2) { if (c.mode === 'traffic') c.wasTraffic = 1; c.mode = 'loose'; c.t = 0; } else continue; } c.vx += nx * J * k; c.vz += nz * J * k; c.yaw += clamp((Math.sin(c.th) * nz - Math.cos(c.th) * nx) * J * k * o * .09, -2, 2); }
    if (-rv > 3) { const d = -rv - 3; damage(a, d * (a.player ? .6 : 1) * (b.player ? (b.ram || 1.3) : 1) * (a.armor || 1)); damage(b, d * (b.player ? .6 : 1) * (a.player ? (a.ram || 1.3) : 1) * (b.armor || 1)); const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2; sfx('crash', clamp(-rv / 20, .15, 1), { x: mx, z: mz }); for (let k = 0; k < Math.min(20, -rv * 1.4); k++) spark(mx, a.y + .6, mz, -nx * 3, 3, -nz * 3); if (a.player || b.player) { const o = a.player ? b : a; G.onCarHit && G.onCarHit(o, -rv); } }
  }
}
// Physics driver used by police, racers and fleeing targets.
export function driveTo(v, tx, tz, want, dt) {
  const d = Math.hypot(tx - v.x, tz - v.z), a = angDiff(v.th, Math.atan2(tx - v.x, tz - v.z)); v.stuck = Math.abs(v.sp) < 1.2 && want > 3 ? (v.stuck || 0) + dt : Math.max(0, (v.stuck || 0) - dt * 2); if (v.stuck > 1.3) v.rev = 1.2;
  if (v.rev > 0) { v.rev -= dt; v.stuck = 0; v.inp.t = -1; v.inp.s = Math.sign(a) || 1; v.inp.hb = 0; return d; }
  const turn = Math.abs(a), sp = want * (turn > .35 ? clamp(1.25 - turn * .75, .22, 1) : 1); v.inp.s = clamp(-a * 2.4, -1, 1); v.inp.t = v.sp < sp ? 1 : v.sp > sp + 3 ? -1 : 0; v.inp.hb = turn > 1.1 && v.sp > 13 ? 1 : 0; return d;
}
export function follow(v, target, want, dt, direct = 45) { // GPS-style pursuit along the road graph
  const D = dist(v, target); v.rt = (v.rt || 0) - dt; if (D < direct || (v.z > 610 && D < 90)) { v.path = null; return driveTo(v, target.x + (target.vx || 0) * .25, target.z + (target.vz || 0) * .25, want, dt); }
  if (!v.path || v.rt < 0) { v.path = route(v, target); v.rt = rand(2.5, 4); if (v.path.length > 1) { const a = v.path[0], b = v.path[1]; if ((b.x - a.x) * (v.x - a.x) + (b.z - a.z) * (v.z - a.z) > 0) v.path.shift(); } }
  let n = v.path[0]; if (D > 75) v.last = 0; if (n && v.path.length === 1 && Math.hypot(n.x - v.x, n.z - v.z) < 14) v.last = 1; if (!n || v.last) return driveTo(v, target.x, target.z, want, dt); if (Math.hypot(n.x - v.x, n.z - v.z) < 11 && v.path.length > 1) { v.path.shift(); n = v.path[0]; } const nx = v.path[1]; let w = want; if (nx) { const a = Math.atan2(n.x - v.x, n.z - v.z), b = Math.atan2(nx.x - n.x, nx.z - n.z); if (Math.abs(angDiff(a, b)) > .6) w = Math.min(want, 11 + Math.hypot(n.x - v.x, n.z - v.z) * .5); } return driveTo(v, n.x, n.z, w, dt);
}
/* ---- lane-following traffic ---- */
const LANE = 3.3; function seg(v, i, j, dx, dz) { v.seg = { i, j, dx, dz }; const rx = -dz, rz = dx, x = rd(i), z = rd(j); v.a = { x: x + dx * 10 + rx * LANE, z: z + dz * 10 + rz * LANE }; v.b = { x: x + dx * (90 - 13.5) + rx * LANE, z: z + dz * (90 - 13.5) + rz * LANE }; v.c = null; v.len = 66.5; v.u = 0; }
export function traffic(v, dt, P) {
  const s = v.seg, sp = Math.hypot(v.vx, v.vz); let want = v.cruise; const fx = Math.sin(v.th), fz = Math.cos(v.th);
  for (const o of G.vehicles) if (o !== v) { const dx = o.x - v.x, dz = o.z - v.z; if (Math.abs(dx) > 26 || Math.abs(dz) > 26) continue; const f = dx * fx + dz * fz, l = Math.abs(dx * -fz + dz * fx); if (f > 0 && f < 9 + sp * 1.3 && l < 1.9) { want = Math.min(want, Math.max(0, (f - 7) * .9)); if (f < 9 && o.player && Math.random() < dt * .5) sfx('horn', .3, v); } }
  for (const p of G.walkers) { const dx = p.x - v.x, dz = p.z - v.z; if (Math.abs(dx) > 16 || Math.abs(dz) > 16 || p.st === 'down') continue; const f = dx * fx + dz * fz, l = Math.abs(dx * -fz + dz * fx); if (f > 0 && f < 6 + sp && l < 1.7) { want = 0; if (p.hero && Math.random() < dt * .6) sfx('horn', .3, v); } }
  if (!v.c) { const left = v.len - v.u; if (left < 22) { const g = signal(s.i + s.dx, s.j + s.dz, s.dx ? 1 : 0); if (g !== 2 && !(g === 1 && left < 7)) want = Math.min(want, left < 1.5 ? 0 : left * .55); else want = Math.min(want, 9); } }
  else want = Math.min(want, v.straight ? 11 : 6.5); v.braking = want < sp - .8 || want < .5; const ns = sp + clamp(want - sp, -11 * dt, 3.6 * dt); v.u += ns * dt;
  if (v.u >= v.len) { v.u -= v.len; if (!v.c) { const i = s.i + s.dx, j = s.j + s.dz, op = [[s.dx, s.dz], [s.dx, s.dz], [-s.dz, s.dx], [s.dz, -s.dx]].filter(o => i + o[0] >= 0 && i + o[0] < N && j + o[1] >= 0 && j + o[1] < N); const o = op.length ? pick(op) : [-s.dx, -s.dz], from = v.b, u = v.u; v.next = [i, j, o[0], o[1]]; const h = {}; seg(h, i, j, o[0], o[1]); v.straight = o[0] === s.dx && o[1] === s.dz; v.a = from; v.b = h.a; v.c = v.straight ? { x: (from.x + h.a.x) / 2, z: (from.z + h.a.z) / 2 } : s.dx ? { x: h.a.x, z: from.z } : { x: from.x, z: h.a.z }; v.len = v.straight ? Math.hypot(h.a.x - from.x, h.a.z - from.z) : (Math.hypot(v.c.x - from.x, v.c.z - from.z) + Math.hypot(h.a.x - v.c.x, h.a.z - v.c.z)) * .85; v.u = u; } else { const u = v.u; seg(v, ...v.next); v.u = u; } }
  const t = clamp(v.u / v.len, 0, 1); let x, z, dx, dz; if (v.c) { const k = 1 - t; x = k * k * v.a.x + 2 * k * t * v.c.x + t * t * v.b.x; z = k * k * v.a.z + 2 * k * t * v.c.z + t * t * v.b.z; dx = 2 * k * (v.c.x - v.a.x) + 2 * t * (v.b.x - v.c.x); dz = 2 * k * (v.c.z - v.a.z) + 2 * t * (v.b.z - v.c.z); } else { x = lerp(v.a.x, v.b.x, t); z = lerp(v.a.z, v.b.z, t); dx = v.b.x - v.a.x; dz = v.b.z - v.a.z; }
  const L = Math.hypot(dx, dz) || 1, th = Math.atan2(dx, dz); v.steer = damp(v.steer, clamp(-angDiff(v.th, th) * 6, -.5, .5), 8, dt); v.th += angDiff(v.th, th) * (1 - Math.exp(-14 * dt)); v.x = damp(v.x, x, 12, dt); v.z = damp(v.z, z, 12, dt); v.vx = dx / L * ns; v.vz = dz / L * ns; v.sp = ns; v.spin += ns / v.spec.wr * dt; v.y = surface(v.x, v.z); v.bp = damp(v.bp, v.braking && ns > 1 ? .02 : 0, 5, dt); v.pitch = v.roll = 0;
}
export function spawnTraffic(P, min = 85, max = 200) {
  for (let k = 0; k < 14; k++) { const i = Math.floor(rand(N)), j = Math.floor(rand(N)), d = pick([[1, 0], [-1, 0], [0, 1], [0, -1]]); if (i + d[0] < 0 || i + d[0] >= N || j + d[1] < 0 || j + d[1] >= N) continue; const h = {}; seg(h, i, j, ...d); const u = rand(8, 58), x = h.a.x + d[0] * u, z = h.a.z + d[1] * u, D = Math.hypot(x - P.x, z - P.z); if (D < min || D > max || G.vehicles.some(o => Math.hypot(o.x - x, o.z - z) < 12)) continue; const r = Math.random(), taxi = r < .12, type = taxi ? 'sedan' : r < .4 ? 'sedan' : r < .56 ? 'suv' : r < .66 ? 'van' : pick(EXOTIC); const v = spawnCar(type, x, z, Math.atan2(...d), { mode: 'traffic', kind: taxi ? 'taxi' : 'traffic', color: taxi ? '#e8a81e' : SHOWCOL[type] && Math.random() < .6 ? SHOWCOL[type] : type === 'van' ? pick(['#d9d7d2', '#8a8f96', '#2f4d6e']) : undefined }); if (taxi) v.taxi = 1; seg(v, i, j, ...d); v.u = u; v.cruise = rand(11, 16); v.vx = d[0] * 10; v.vz = d[1] * 10; return v; }
}
const parkedAt = new Set(); export function spawnParked(P) { const i = clamp(Math.floor((P.x + 540) / 90 + rand(-2, 2)), 0, 11), j = clamp(Math.floor((P.z + 540) / 90 + rand(-2, 2)), 0, 11), side = Math.random() < .5 ? 1 : -1, o = rand(-24, 24), x = bc(i) + 38.4 * side, z = bc(j) + o; if (Math.hypot(x - P.x, z - P.z) < 70 || G.vehicles.some(q => Math.hypot(q.x - x, q.z - z) < 7)) return; const t = Math.random() < .55 ? pick(EXOTIC) : pick(['sedan', 'suv', 'sedan', 'van']); spawnCar(t, x, z, side > 0 ? Math.PI : 0, { mode: 'parked', kind: 'traffic', color: SHOWCOL[t] && Math.random() < .7 ? SHOWCOL[t] : undefined }); }
let tick = 0;
export function updateVehicles(dt) {
  const P = G.focus, night = U.uNight.value > .25 || G.rain; tick -= dt; if (tick < 0 && !G.interior && G.mode !== 'title') { tick = .35; const T = G.vehicles.filter(v => ['traffic', 'loose'].includes(v.mode)).length, K = G.vehicles.filter(v => v.mode === 'parked').length, cap = [14, 24, 32][G.quality]; if (T < cap) spawnTraffic(P); if (K < cap * .7) spawnParked(P); for (const v of [...G.vehicles]) if (!v.player && !v.keep && !v.owned && dist(v, P) > (v.kind === 'police' ? 420 : 290)) removeCar(v); }
  for (const v of [...G.vehicles]) { const d = dist(v, P); v.near = d < 180; v.m.visible = d < 330; const cs = d < 75; if (v.cs !== cs) { v.cs = cs; v.m.traverse(o => { if (o.isMesh) o.castShadow = cs; }); } for (const w of v.m.wheels) w.visible = d < 150; for (const q of v.m.fine) q.visible = d < 80; if (v.mode === 'traffic') { if (v.hp <= 0) { v.mode = 'loose'; } else traffic(v, dt, P); }
    else if (v.mode === 'parked' && !v.vx && !v.vz) { } else { if (v.mode === 'loose') { v.t += dt; v.inp.t = 0; v.inp.s = 0; v.inp.hb = v.t > .8 ? 1 : 0; if (v.wasTraffic && v.t > 3 && v.hp > 25 && v.next !== 0) { v.mode = 'recover'; v.rec = 0; v.goal = v.seg && !v.c ? [v.seg.i + v.seg.dx, v.seg.j + v.seg.dz] : v.next ? [v.next[0], v.next[1]] : null; if (!v.goal) v.mode = 'loose'; } if (Math.abs(v.vx) + Math.abs(v.vz) < .05) v.vx = v.vz = 0; } if (v.mode === 'recover') { const [i, j] = v.goal; v.rec = (v.rec || 0) + dt; if (v.rec > 14) { v.mode = 'loose'; v.wasTraffic = 0; } if (driveTo(v, rd(i), rd(j), 8, dt) < 10) { const o = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(o => i + o[0] >= 0 && i + o[0] < N && j + o[1] >= 0 && j + o[1] < N).sort((a, b) => Math.abs(angDiff(v.th, Math.atan2(...a))) - Math.abs(angDiff(v.th, Math.atan2(...b))))[0]; seg(v, i, j, ...o); v.mode = 'traffic'; } }
      if (d < 420 || v.keep) { const n = Math.max(1, Math.ceil(dt / .02), Math.ceil((Math.abs(v.vx) + Math.abs(v.vz)) * dt / .45)); for (let k = 0; k < n; k++) step(v, dt / n); } }
    const pk = v.mode === 'parked'; v.m.setLights(!pk && (night || v.player), !pk && (v.inp.t < 0 && v.sp > .5 || v.inp.hb || v.braking && v.mode === 'traffic'), v.siren, v.hp <= 0); if (v.m.visible) place(v); }
  carsCollide();
}
