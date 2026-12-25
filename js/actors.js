// Real human characters: loads the models, shares one set of motion clips, and picks the right move.
import { THREE, G, clamp, damp, lerp, pick } from './core.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
const L = new GLTFLoader(); L.register(q => { q.textureLoader = new THREE.TextureLoader(); return { name: 'plain-images' }; }); // plain image loading works under the page's security rules
 const models = {}, clips = {}; export const gunModels = {};
const load = async n => { const { default: s } = await import(`../cast/${n}.js`), b = Uint8Array.from(atob(s), c => c.charCodeAt(0)); return L.parseAsync(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), ''); }; const HIP = 1.02;
export const CROWD = ['m0', 'm1', 'm2', 'm3', 'f0', 'f1', 'f2', 'f3'], CASTN = ['zara', 'odessa', 'imani', 'pike', 'clerk', 'cop', 'thug0', 'thug1']; export const isF = n => /^f|zara|odessa|imani/.test(n);
function prep(n, g) {
  g.scene.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; const m = o.material; m.envMapIntensity = .6; if (n.startsWith('hero')) { const k = m.name; o.castShadow = !/Eye|details/.test(k); o.receiveShadow = true; if (/Hair/.test(k)) { m.alphaTest = .35; m.transparent = false; m.roughness = .55; m.side = THREE.DoubleSide; } if (/Skin/.test(k)) { m.color.multiply(new THREE.Color(.95, .98, 1.04)); m.roughness = Math.max(m.roughness, .52); } if (m.transparent) { m.depthWrite = false; } } else { o.castShadow = o.receiveShadow = true; m.color.setScalar(.92); } for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = 4; });
  let hip; g.scene.traverse(o => { if (o.name === 'Hips') hip = o; }); g.hip = hip.position.y; models[n] = g;
}
export async function loadPeople(step) {
  const mv = await load('moves'); for (const c of mv.animations) clips[c.name] = c; step(); const all = ['hero' + (G.outfit0 || 0), ...CASTN, ...CROWD]; let k = 0; await Promise.all(all.map(async n => { prep(n, await load(n)); step(++k / all.length); })); for (const g of ['pistol', 'rifle']) gunModels[g] = (await load(g)).scene; buildGuns();
}
export async function needModel(n) { if (!models[n]) prep(n, await load(n)); }
function buildGuns() { // the shotgun and SMG share the rifle and pistol grips, so the hands always fit
  const met = new THREE.MeshStandardMaterial({ color: '#24252a', roughness: .34, metalness: .8 }), pol = new THREE.MeshStandardMaterial({ color: '#101013', roughness: .6 }), wood = new THREE.MeshStandardMaterial({ color: '#4a2c1a', roughness: .5 });
  const bb = m => new THREE.Box3().setFromObject(m); G.gunBox = { pistol: bb(gunModels.pistol), rifle: bb(gunModels.rifle) };
  const cylZ = (r, l, y, z, mt) => { const q = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 12).rotateX(Math.PI / 2), mt); q.position.set(0, y, z); return q; }, box = (w, h, d, y, z, mt, rx = 0) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mt); q.position.set(0, y, z); q.rotation.x = rx; return q; };
  G.gunParts = { cylZ, box, met, pol, wood };
}
const N2 = { idle: 1, walk: 1.38, run: 4.3, pistol_walk: 1.3, pistol_run: 3.9, pistol_strafe_left: 1.3, pistol_strafe_right: 1.3, rifle_walk: 1.3, rifle_run: 3.9, rifle_strafe_left: 1.3, rifle_strafe_right: 1.3 }; const ONCE = new Set(['punch', 'hit_front', 'shot_chest', 'death_backward', 'death_forward', 'knockdown', 'get_up_face_up', 'rifle_reload', 'jump_air']);
const clipCache = {};
function clipFor(n, id, bones, k) { const key = n + id; if (clipCache[key]) return clipCache[key]; const c = clips[id].clone(); c.tracks = c.tracks.filter(t => bones.has(t.name.split('.')[0])); for (const t of c.tracks) if (t.name === 'Hips.position') { t.values = t.values.slice(); for (let i = 0; i < t.values.length; i++) t.values[i] *= k; } return clipCache[key] = c; }
let uid = 0;
export function makeActor(n) {
  const src = models[n], o = new THREE.Group(), s = clone(src.scene); o.add(s); o.kind = n; o.b = {}; o.meshes = []; s.traverse(q => { if (q.isBone || !q.isMesh) o.b[q.name] = q; if (q.isSkinnedMesh || q.isMesh) { o.meshes.push(q); q.frustumCulled = false; if (q.name.startsWith('lod')) { o.lod = q; q.visible = false; } } }); o.hi = o.meshes.filter(m => m !== o.lod); o.mixer = new THREE.AnimationMixer(s); o.bones = new Set(Object.keys(o.b)); o.k = src.hip / HIP; o.acts = {}; o.fem = isF(n); o.seed = Math.random() * 10; o.uid = uid++; o.pitch = 0; o.recoil = 0; o.jaw = 0; o.jq = o.b.Jaw && o.b.Jaw.quaternion.clone(); play(o, 'idle', 0); o.mixer.update(o.seed); return o;
}
export function dropActor(o) { o.mixer.stopAllAction(); o.removeFromParent(); for (const m of o.meshes) if (m.skeleton) m.skeleton.dispose(); }
export function play(o, id, fade = .18, scale = 1) {
  if (o.cur === id) { o.acts[id].timeScale = scale; return; } let a = o.acts[id]; if (!a) { a = o.acts[id] = o.mixer.clipAction(clipFor(o.kind, id, o.bones, o.k)); if (ONCE.has(id)) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; } }
  const p = o.acts[o.cur]; a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.timeScale = scale; a.play(); if (p) { if (fade) a.crossFadeFrom(p, fade, false); else p.stop(); } if (!ONCE.has(id) && !p) a.time = o.seed % a.getClip().duration; o.cur = id;
}
const Q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
// st: move | air | punch | down | dead | talk | fight | aim | dance | cower. gun: null | pistol | rifle
export function animate(o, st, sp, dt, gun = null, side = 0) {
  o.sp = damp(o.sp || 0, sp, 12, dt); const v = Math.abs(o.sp), g = gun === 'rifle' ? 'rifle' : gun ? 'pistol' : null; let id = 'idle', ts = 1;
  if (st === 'dead') id = o.dieFwd ? 'death_forward' : 'death_backward'; else if (st === 'down') id = 'knockdown'; else if (st === 'rise') { id = 'get_up_face_up'; ts = 1.6; } else if (st === 'punch') { id = 'punch'; ts = 1.7; } else if (st === 'air') id = 'jump_air'; else if (st === 'dance') id = o.uid % 2 ? 'dance_groove' : 'dance_bounce'; else if (st === 'cower') id = 'crouch'; else if (st === 'reload' && v < .4) { id = 'rifle_reload'; ts = 1.3; }
  else if (st === 'aim' || st === 'reload') { if (v < .3) id = g === 'rifle' ? 'rifle_aim' : 'pistol_aim'; else if (v > 3) { id = g + '_run'; ts = v / N2[id]; } else { id = Math.abs(side) > .5 ? `${g}_strafe_${side > 0 ? 'right' : 'left'}` : g + '_walk'; ts = v / N2[id] * (o.sp < 0 ? -1 : 1); } }
  else if (v < .18) id = st === 'talk' ? 'talk_gestures' : st === 'fight' ? 'fight_idle' : o.still || (g ? g + '_idle' : 'idle'); else if (v < 2.7) { id = 'walk'; ts = v / N2.walk; } else { id = g ? g + '_run' : 'run'; ts = clamp(v / N2.run, .6, 1.75); }
  if (st !== 'punch' || o.cur !== 'punch') play(o, id, ONCE.has(id) ? .1 : .2, ts); o.skip = (o.skip || 0) + dt; if (o.far && o.skip < .06) return; if (o.bent) o.b.Spine2.quaternion.copy(o.sq); o.bent = false; o.mixer.update(o.skip); o.skip = 0;
  if ((st === 'aim' || o.recoil > .01) && o.b.Spine2) { o.recoil = damp(o.recoil, 0, 13, dt); qa.setFromAxisAngle(X, o.pitch * .85 - o.recoil * .16); const b = o.b.Spine2; (o.sq = o.sq || new THREE.Quaternion()).copy(b.quaternion); o.bent = true; o.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(Q); o.getWorldQuaternion(qb); Q.premultiply(qb.invert()); const inv = Q.clone().invert(); b.quaternion.premultiply(inv.multiply(qa).multiply(Q)); }
  if (o.jq) { o.jaw = damp(o.jaw, o.talk || 0, 22, dt); if (o.jaw > .01) { qa.setFromAxisAngle(X, o.jaw * .2); o.b.Jaw.quaternion.copy(o.jq).multiply(qa); } else o.b.Jaw.quaternion.copy(o.jq); }
}
export function lod(o, d) { const far = d > 26; o.far = d > 34; if (o.lod && o.isFar !== far) { o.isFar = far; o.lod.visible = far; for (const m of o.hi) m.visible = !far; } const cs = d < 45; if (o.cs !== cs) { o.cs = cs; for (const m of o.meshes) m.castShadow = cs; } }
export const crowd = () => makeActor(pick(CROWD));
