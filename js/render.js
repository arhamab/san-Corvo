// Renderer, wet-road reflections, bloom and colour grade.
import { THREE, G } from './core.js';
import { U, sun } from './sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
export let renderer, composer, bloom, grade; let refl, mcam;
export function initRender(canvas, scene, camera) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
  composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera)); bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .24, .5, 1); composer.addPass(bloom); composer.addPass(new OutputPass());
  grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 }, hurt: { value: 0 }, sp: { value: 0 }, cin: { value: 0 } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `uniform sampler2D tDiffuse;uniform float t,hurt,sp,cin;varying vec2 v;
 void main(){vec2 d=v-.5;float r=dot(d,d);vec3 c;vec2 o=d*r*(.006+.02*sp);c.r=texture2D(tDiffuse,v-o).r;c.g=texture2D(tDiffuse,v).g;c.b=texture2D(tDiffuse,v+o).b;
 if(sp>.02){vec3 b=vec3(0.);for(int i=1;i<5;i++)b+=texture2D(tDiffuse,v-d*r*float(i)*.09*sp).rgb;c=mix(c,b/4.,smoothstep(.04,.3,r)*.7*sp);}
 float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.02);c=mix(c,c*c*(3.-2.*c),.28);c*=1.-r*.42;c=mix(c,vec3(.6,.03,.02),hurt*smoothstep(.08,.5,r)*.7);
 c+=(fract(sin(dot(v*999.+t,vec2(12.9898,78.233)))*43758.5)-.5)*.022;gl_FragColor=vec4(c,1.);}` }); composer.addPass(grade);
  mcam = new THREE.PerspectiveCamera(); refl = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }); U.uRefl.value = refl.texture; resize(camera); addEventListener('resize', () => resize(camera));
}
export function resize(camera) {
  const w = innerWidth || 640, h = innerHeight || 360, cap = [.8, 1, Math.min(devicePixelRatio, 1.5)][G.quality], pr = Math.min(devicePixelRatio, cap) * (G.resScale || 1); U.uLite.value = G.quality ? 0 : 1; const ms = [0, 2, 4][G.quality]; if (composer.renderTarget1.samples !== ms) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); composer.renderTarget1.samples = composer.renderTarget2.samples = ms; } const sm = [1024, 1024, 2048][G.quality]; if (sun.shadow.mapSize.x !== sm) { sun.shadow.mapSize.set(sm, sm); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false); composer.setPixelRatio(pr); composer.setSize(w, h); bloom.setSize(w * pr / 2, h * pr / 2); const rs = G.quality > 1 ? .5 : .34; refl.setSize(Math.ceil(w * pr * rs), Math.ceil(h * pr * rs)); camera.aspect = w / h; camera.updateProjectionMatrix();
}
const pl = new THREE.Plane(), cp = new THREE.Vector4(), q = new THREE.Vector4(), n = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
let fr = 0, was = false;
export function render(scene, camera, dt) {
  camera.updateMatrixWorld(); const on = G.quality > 0 && !G.interior && camera.position.y < 45 && camera.position.y > .1 && camera.position.z < 640 && camera.position.z > -620; U.uReflOn.value = on ? 1 : 0; fr++;
  renderer.shadowMap.needsUpdate = fr % [4, 2, 1][G.quality] === 0;
  if (on && (G.quality > 1 || fr % 2 || !was)) {
    mcam.copy(camera, false); mcam.position.y *= -1; camera.getWorldDirection(dir); mcam.up.set(0, 1, 0); mcam.lookAt(camera.position.x + dir.x, -camera.position.y - dir.y, camera.position.z + dir.z); mcam.far = 900; mcam.updateMatrixWorld(); mcam.projectionMatrix.copy(camera.projectionMatrix);
    U.uTexM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(mcam.projectionMatrix).multiply(mcam.matrixWorldInverse);
    pl.setFromNormalAndCoplanarPoint(n, dir.set(0, .02, 0)).applyMatrix4(mcam.matrixWorldInverse); cp.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); const pm = mcam.projectionMatrix, e = pm.elements; q.set((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(q)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
    const hid = G.noReflect.filter(o => o.visible); hid.forEach(o => o.visible = false); U.uReflOn.value = 0; const tm = renderer.toneMapping, na = renderer.shadowMap.needsUpdate; renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(refl); renderer.clear(); renderer.render(scene, mcam); renderer.setRenderTarget(null); renderer.toneMapping = tm; renderer.shadowMap.needsUpdate = na; hid.forEach(o => o.visible = true); U.uReflOn.value = 1;
  }
  was = on; if (!G.quality) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; } // the fast mode draws straight to the screen
  grade.uniforms.t.value = G.time % 10; composer.render(dt);
}
