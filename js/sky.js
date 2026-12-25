// Time of day, sky dome, sea, sun and moon light.
import { THREE, G, lerp, clamp, smooth, damp } from './core.js';
const C = h => new THREE.Color(h);
//        hour  zenith     middle     horizon    sun       sunI hemi  fog       night
const K = [[0, '#050818', '#0b1230', '#1c1d42', '#8fa8ff', .9, 1.5, '#141735', 1],
[5, '#0a1030', '#28264f', '#7a4a60', '#8fa8ff', .8, 1.3, '#332a4a', .9],
[6.4, '#3a5a94', '#c58a86', '#ffb27a', '#ffc08a', 2, .9, '#c79a8c', .3],
[8.5, '#2f74c4', '#7fb3e2', '#cfe3ee', '#fff1da', 3.6, 1.2, '#b9d2e0', 0],
[16, '#3a78c2', '#8fbbe0', '#dfe8ea', '#fff0d6', 3.7, 1.15, '#bccdd6', 0],
[17.4, '#2f68b4', '#94b6d6', '#f3dcb8', '#ffdcaa', 4, 1.05, '#c9c4b8', .12],
[18.4, '#33568f', '#c9a088', '#ffb870', '#ffb066', 3.3, .95, '#c09a80', .5],
[19.2, '#1f3566', '#8a6470', '#f28a50', '#ff8a50', 1.7, .85, '#7c5c5e', .9],
[20.6, '#0a1030', '#20244c', '#4d3a56', '#8fa8ff', .85, 1.35, '#232640', 1],
[24, '#050818', '#0b1230', '#1c1d42', '#8fa8ff', .9, 1.5, '#141735', 1]].map(k => k.map((v, i) => typeof v === 'string' ? C(v) : v));
export const U = { uZen: { value: C('#000') }, uMid: { value: C('#000') }, uHor: { value: C('#000') }, uSunC: { value: C('#000') }, uSun: { value: new THREE.Vector3(0, .1, -1) }, uNight: { value: 0 }, uTime: { value: 0 }, uFog: { value: C('#000') }, uWet: { value: 0 }, uLite: { value: 0 }, uRefl: { value: null }, uReflOn: { value: 0 }, uTexM: { value: new THREE.Matrix4() } };
export const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}`;
const SKY = `uniform vec3 uZen,uMid,uHor,uSunC,uSun,uFog;uniform float uNight,uTime;
vec3 skyBase(vec3 d){float y=max(d.y,0.);float s=max(dot(d,uSun),0.);
 vec3 c=mix(uHor,uMid,smoothstep(0.,.2,y));c=mix(c,uZen,smoothstep(.12,.62,y));
 float w=.35+.65*pow(max(dot(normalize(vec3(d.x,.001,d.z)),normalize(vec3(uSun.x,.001,uSun.z)))*.5+.5,0.),2.);
 c=mix(mix(uZen,uMid,.65),c,mix(1.,w,smoothstep(.3,.0,y)));
 c+=uSunC*(pow(s,8.)*.16+pow(s,60.)*.45);return c;}`;
export let sun, hemi, sky, water, envScene;
export function initSky(scene) {
  const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...U, uDisc: { value: 1 } }, vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: NOISE + SKY + `uniform float uDisc;varying vec3 vD;void main(){vec3 d=normalize(vD);vec3 c=skyBase(d);float s=max(dot(d,uSun),0.);
 if(d.y>0.){vec2 p=d.xz/(d.y+.16);float n=fbm(p*vec2(.75,1.7)+uTime*.004);float n2=fbm(p*vec2(1.6,4.2)+3.+uTime*.006);
 float cl=smoothstep(.46,.78,n*.68+n2*.4)*smoothstep(.015,.16,d.y);
 vec3 lit=mix(uMid*.55+uZen*.35,uHor*1.25+uSunC*.32,smoothstep(.25,1.,s*.8+(1.-d.y)*.35));lit=mix(lit,mix(uZen,uMid,.6)*1.4,uNight*smoothstep(.0,-.2,uSun.y));
 c=mix(c,lit,cl*.82);
 vec2 q=d.xz/(d.y+.4)*90.;float st=h21(floor(q));vec2 f=fract(q)-.5;c+=step(.985,st)*smoothstep(.16,.0,length(f))*uNight*smoothstep(.1,.4,d.y)*(1.-cl)*(.5+.5*sin(uTime*2.+st*999.))*1.2*smoothstep(.05,-.1,uSun.y);
 vec3 m=normalize(vec3(.5,.62,-.6));float md=dot(d,m);c+=vec3(.85,.9,1.)*(smoothstep(.9994,.9996,md)*2.2+pow(max(md,0.),300.)*.25)*smoothstep(.05,-.12,uSun.y);}
 c+=uDisc*uSunC*smoothstep(.9988,.9994,s)*4.5*smoothstep(-.03,.0,d.y);
 c=mix(c,uFog,smoothstep(.0,-.12,d.y));gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` });
  sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 40, 24), mat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  envScene = new THREE.Scene(); const m2 = mat.clone(); Object.assign(m2.uniforms, U); m2.uniforms.uDisc = { value: 0 }; envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), m2));
  // dark lower half keeps reflections grounded
  water = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: NOISE + SKY + `varying vec3 vW;void main(){vec3 V=cameraPosition-vW;float D=length(V);V/=D;vec2 p=vW.xz;float t=uTime;
 float e=.4;vec2 a=p*.09+vec2(t*.22,t*.13),b=p*.32+vec2(-t*.5,t*.35);
 float n0=fbm(a)+.4*vn(b),nx=fbm(a+vec2(e*.09,0.))+.4*vn(b+vec2(e*.32,0.)),nz=fbm(a+vec2(0.,e*.09))+.4*vn(b+vec2(0.,e*.32));
 float k=1.6/(1.+D*.0035);vec3 N=normalize(vec3((n0-nx)*k,1.*.34,(n0-nz)*k));
 vec3 R=reflect(-V,N);R.y=abs(R.y)+.02;float f=.04+.96*pow(1.-max(dot(N,V),0.),4.);
 vec3 deep=mix(vec3(.01,.07,.1),vec3(.006,.012,.035),uNight)+uMid*.05;vec3 c=mix(deep,skyBase(normalize(R)),clamp(f,.06,.92));
 c+=uSunC*pow(max(dot(normalize(R),uSun),0.),220.)*4.*step(0.,uSun.y+.05);
 float lane=smoothstep(.55,1.,vn(p*vec2(.03,.012)))*uNight*smoothstep(900.,0.,abs(p.y+650.))*.12;c+=vec3(1.,.6,.3)*lane*n0;
 c=mix(c,mix(uFog,uHor,.35),1.-exp(-D*D*.00000022));gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}` }));
  water.position.y = -1.7; scene.add(water);
  sun = new THREE.DirectionalLight('#fff', 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera; c.left = c.bottom = -95; c.right = c.top = 95; c.near = 1; c.far = 700; sun.shadow.bias = -.0006; sun.shadow.normalBias = .06; scene.add(sun, sun.target);
  hemi = new THREE.HemisphereLight('#fff', '#443', 1); scene.add(hemi); scene.fog = new THREE.FogExp2('#fff', .0012);
}
let envT = -99, lastHour = -99, pm, rt;
export function updateSky(renderer, scene, dt, focus) {
  if (G.mode !== 'title' && !G.paused) { const slow = G.hour > 17.4 && G.hour < 20 ? .4 : 1; G.hour = (G.hour + dt * slow / 55) % 24; }
  const h = G.hour; let i = 0; while (i < K.length - 2 && K[i + 1][0] <= h) i++; const a = K[i], b = K[i + 1], t = (h - a[0]) / (b[0] - a[0]);
  U.uZen.value.lerpColors(a[1], b[1], t); U.uMid.value.lerpColors(a[2], b[2], t); U.uHor.value.lerpColors(a[3], b[3], t); U.uSunC.value.lerpColors(a[4], b[4], t); U.uFog.value.lerpColors(a[7], b[7], t); U.uNight.value = lerp(a[8], b[8], t); U.uTime.value = G.time;
  const el = Math.sin((h - 6.1) / 12.9 * Math.PI) * .95 * (h > 6 && h < 19.1 ? 1 : .6), az = (18.5 - h) * .22 + .13; U.uSun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
  const night = h > 20 || h < 5.6, D = night ? new THREE.Vector3(.5, .75, -.45).normalize() : U.uSun.value.clone(); D.y = Math.max(D.y, .34); D.normalize();
  const inside = !!G.interior;
  sun.color.copy(U.uSunC.value); sun.intensity = inside ? 0 : lerp(a[5], b[5], t) * (G.rain ? .45 : 1);
  const s = 95 / 1024, fx = Math.round(focus.x / s / 8) * s * 8, fz = Math.round(focus.z / s / 8) * s * 8; sun.target.position.set(fx, focus.y, fz); sun.position.set(fx, focus.y, fz).addScaledVector(D, 380);
  hemi.color.copy(U.uMid.value).lerp(new THREE.Color('#fff'), .35 + .4 * (1 - U.uNight.value)); hemi.groundColor.copy(U.uHor.value).multiplyScalar(.35); hemi.intensity = lerp(a[6], b[6], t);
  if (inside) { hemi.color.set('#ffe6cc'); hemi.groundColor.set('#5a4a5a'); hemi.intensity = .75; }
  scene.fog.color.copy(U.uFog.value); U.uWet.value = damp(U.uWet.value, G.rain ? 1 : 0, .5, dt); scene.fog.density = inside ? 0 : G.rain ? .0022 : .00072;
  sky.position.copy(G.camera.position); water.position.x = Math.round(focus.x / 100) * 100; water.position.z = Math.round(focus.z / 100) * 100;
  if (G.time - envT > 12 || Math.abs(h - lastHour) > .4) { envT = G.time; lastHour = h; pm = pm || new THREE.PMREMGenerator(renderer); const n = pm.fromScene(envScene, .02); if (rt) rt.dispose(); rt = n; scene.environment = rt.texture; }
}
