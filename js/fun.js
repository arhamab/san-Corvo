// Things that happen while you roam: stunt rewards, nitro and street events.
import { G, dist, rand, pick, clamp } from './core.js';
import { PL, addPed, addThugs, crime } from './people.js';
import { spawnCar, follow } from './vehicles.js';
import { NODES, bc, surface, onRamp } from './world.js';
import { blips } from './missions.js';
import { ui } from './ui.js';
import { sfx } from './audio.js';
import { puff, spark, burst } from './fx.js';
let combo = 1, comboT = 0, drift = 0, driftT = 0, ramp = 0; const passed = new Map();
function reward(name, cash) { combo = comboT > 0 ? Math.min(5, combo + 1) : 1; comboT = 5; const c = Math.round(cash * combo); G.cash += c; G.nitro = clamp((G.nitro ?? 1) + .14, 0, 1); ui.stunt(name, c, combo); sfx('blip'); }
G.onLand = (v, air) => { if (air < .55) return; if (ramp > G.time - 4) { reward(`Ramp jump, ${air.toFixed(1)} s in the air`, 60 + air * 50); G.jumps = (G.jumps || 0) + 1; } else if (Math.abs(v.sp) > 9) reward(`Big air, ${air.toFixed(1)} s`, 25 + air * 40); G.shake = .5; };
export function updateFun(dt) {
  comboT -= dt; const v = PL.car; G.busyRoad = 0;
  if (v && v.hp > 0) {
    if (onRamp(v.x, v.z)) ramp = G.time; const sp = Math.hypot(v.vx, v.vz);
    if (v.nos) { const s = Math.sin(v.th), c = Math.cos(v.th), L = v.spec.L / 2 + .1; for (const q of [-.5, .5]) { spark(v.x - s * L + c * q, v.y + .35, v.z - c * L - s * q, v.vx * .9 - s * 5, .2, v.vz * .9 - c * 5, 2); } G.shake = Math.max(G.shake || 0, .12); }
    if (Math.abs(v.slip) > 3.6 && sp > 8 && v.air < .1) { drift += sp * dt; driftT = .35; if (drift > 12) ui.live(`Drift ${Math.round(drift)} m`); } else { driftT -= dt; if (driftT < 0 && drift) { if (drift > 14) reward(`Drift ${Math.round(drift)} m`, drift * .9); drift = 0; ui.live(''); } }
    if (sp > 17) for (const o of G.vehicles) { if (o === v || o.mode === 'parked' || !o.near) continue; const dx = o.x - v.x, dz = o.z - v.z, d = Math.hypot(dx, dz); if (d < 3.6 && !passed.has(o)) passed.set(o, { t: G.time, hp: v.hp }); } for (const [o, p] of passed) { if (G.time - p.t > .7 && !p.done) { p.done = 1; if (v.hp >= p.hp - .01) reward('Near miss', 20); } if (G.time - p.t > 5) passed.delete(o); }
  } else { drift = 0; }
  events(dt);
}
/* street events */
let ev = null, nextEv = 25; const end = (t, cash) => { if (!ev) return; ev.off(); ev = null; nextEv = rand(35, 60); if (cash) { G.cash += cash; ui.cash(cash); sfx('ok'); ui.banner(t, `+$${cash}`, 'win'); G.nitro = 1; G.save(); } else if (t) ui.toast(t); };
export const eventState = () => ev;
export function startEvent(kind) {
  if (ev) return; const F = PL, blip = o => { const b = { o, c: '#ff8ae0' }; blips.push(b); return () => { const i = blips.indexOf(b); if (i >= 0) blips.splice(i, 1); }; };
  const c = NODES.slice(0, 169).filter(n => { const d = dist(n, F); return d > 45 && d < 150; }); if (!c.length) return; const n = pick(c), x = n.x + (n.x > 500 ? -10.5 : 10.5), z = n.z + (n.z > 500 ? -10.5 : 10.5); sfx('ring');
  if (kind === 'snatch') { const p = addPed(x, z); p.snatch = p.keep = 1; const un = blip(p); ev = { kind, p, goal: 'Street event: catch the bag snatcher', o: p, t: 80, off() { un(); p.snatch = p.keep = 0; }, step() { if (p.beat || p.dead) end('Bag returned', 180); } }; }
  if (kind === 'thugs') { const l = addThugs(x, z, 3), un = l.map(blip); ev = { kind, l, goal: 'Street event: chase off three of Crane’s men', o: l[0], t: 110, off() { un.forEach(f => f()); l.forEach(p => { p.keep = 0; if (!p.beat) p.thug = 0; }); }, step() { const k = l.filter(p => p.beat || p.dead).length; ev.goal = `Street event: chase off Crane’s men, ${k} of 3`; ev.o = l.find(p => !p.beat) || l[0]; if (k === 3) end('Street cleared', 260); } }; }
  if (kind === 'van') { const v = spawnCar('van', n.x, n.z, 0, { mode: 'idle', color: '#3c5a48', hp: 120, kind: 'traffic' }); v.keep = 1; const un = blip(v); let to = null; const h = G.onCarHit; G.onCarHit = (o, f) => { if (o === v && f > 3) { const m = Math.round(20 + f * 4); G.cash += m; ui.cash(m); burst(v.x, 1.6, v.z, 18); } }; ev = { kind, v, goal: 'Street event: ram Crane’s cash van, money falls out', o: v, t: 95, off() { un(); v.keep = 0; v.mode = 'loose'; G.onCarHit = h; }, step(dt) { if (!to || dist(v, to) < 25) { to = pick(NODES.slice(0, 169).filter(q => dist(q, v) > 150)); v.path = null; } follow(v, to, dist(v, PL) < 60 ? 19 : 11, dt, 6); G.bar = { t: 'Cash van', v: v.hp / v.max }; if (v.hp <= 0) { G.bar = null; end('Van cracked open', 350); crime(1.05); } } }; const off = ev.off; ev.off = () => { G.bar = null; off(); }; }
  if (ev) ui.toast(ev.goal + '. Pink marker on the map.', 5);
}
function events(dt) {
  if (ev) { if (G.mission || G.interior || G.mode !== 'play') return end(''); ev.t -= dt; if (ev.t < 0 || dist(ev.o, PL) > 420) return end('They got away.'); ev.step(dt); return; }
  if (G.mission || G.interior || G.stars || PL.z > 560 || G.mode !== 'play') return; nextEv -= dt; if (nextEv < 0) { nextEv = 40; const k = ['snatch', 'thugs', 'van'].filter(q => q !== G.lastEv && (q !== 'van' || PL.car)); G.lastEv = pick(k); startEvent(G.lastEv); }
}
