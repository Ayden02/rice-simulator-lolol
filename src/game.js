// Rice Simulator (realistic edition) — unofficial fan project. Map data © OpenStreetMap contributors (ODbL).
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { CSM } from 'three/addons/csm/CSM.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const store = { get(k, d) { try { const v = localStorage.getItem('rice-sim-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('rice-sim-' + k, JSON.stringify(v)); } catch (e) { } } };
const setLoad = (p, m) => { $('bar').firstElementChild.style.width = (p * 100) + '%'; if (m) $('loadmsg').textContent = m; };
const nextFrame = () => new Promise(r => setTimeout(r, 0));

// ───────────────────────── geometry helpers
function pip(px, pz, a) { let c = false; const n = a.length >> 1; for (let i = 0, j = n - 1; i < n; j = i++) { const xi = a[2 * i], zi = a[2 * i + 1], xj = a[2 * j], zj = a[2 * j + 1]; if ((zi > pz) !== (zj > pz) && px < (xj - xi) * (pz - zi) / (zj - zi) + xi) c = !c; } return c; }
function area2(a) { let s = 0; const n = a.length >> 1; for (let i = 0; i < n; i++) { const j = (i + 1) % n; s += a[2 * i] * a[2 * j + 1] - a[2 * j] * a[2 * i + 1]; } return s / 2; }
function centroid(a) { let x = 0, z = 0; const n = a.length >> 1; for (let i = 0; i < n; i++) { x += a[2 * i]; z += a[2 * i + 1]; } return [x / n, z / n]; }
function bbox(a) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); z0 = Math.min(z0, a[i + 1]); z1 = Math.max(z1, a[i + 1]); } return [x0, z0, x1, z1]; }
const closest = { x: 0, z: 0, d: 0 };
function closestOnRing(px, pz, a, best) { const n = a.length >> 1; for (let i = 0, j = n - 1; i < n; j = i++) { const ax = a[2 * j], az = a[2 * j + 1], bx = a[2 * i], bz = a[2 * i + 1]; const dx = bx - ax, dz = bz - az; const l2 = dx * dx + dz * dz; let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const cx = ax + dx * t, cz = az + dz * t; const d = (px - cx) * (px - cx) + (pz - cz) * (pz - cz); if (d < best.d) { best.d = d; best.x = cx; best.z = cz; } } }
const v2s = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push(new THREE.Vector2(a[i], a[i + 1])); return o; };

// Geometry accumulator. Every triangle gets surface-aligned UVs in metres / s, so one tiling texture works on walls, roofs and ground.
class Acc {
  constructor(s = 2) { this.p = []; this.c = []; this.u = []; this.s = s; }
  tri(ax, ay, az, bx, by, bz, cx, cy, cz, col, up) {
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (up && ny < 0) { let t; t = bx; bx = cx; cx = t; t = by; by = cy; cy = t; t = bz; bz = cz; cz = t; nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const hl = Math.hypot(nx, nz), s = this.s; let gx = 1, gz = 0; if (hl > 0.02) { gx = nx / hl; gz = nz / hl; }
    const U = (x, z) => hl > 0.02 ? (-x * gz + z * gx) / s : x / s, V = (x, y, z) => hl > 0.02 ? (y * hl - (x * gx + z * gz) * ny) / s : z / s;
    this.p.push(ax, ay, az, bx, by, bz, cx, cy, cz); for (let i = 0; i < 3; i++) this.c.push(col.r, col.g, col.b);
    this.u.push(U(ax, az), V(ax, ay, az), U(bx, bz), V(bx, by, bz), U(cx, cz), V(cx, cy, cz));
  }
  quad(a, b, c, d, col) { this.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], col); this.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], col); }
  mesh(mat) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeVertexNormals(); g.computeBoundingSphere(); return new THREE.Mesh(g, mat);
  }
}
const C = h => new THREE.Color(h);
const tint = (hex, r, amt = 0.08) => { const c = C(hex); c.multiplyScalar(1 + (r() - 0.5) * 2 * amt); return c; };
function fillPoly(acc, ring, y, col, holes = []) {
  const pts = v2s(ring), hs = holes.map(v2s); let faces; try { faces = THREE.ShapeUtils.triangulateShape(pts, hs); } catch (e) { return; }
  const all = pts.concat(...hs); for (const f of faces) { const a = all[f[0]], b = all[f[1]], c = all[f[2]]; acc.tri(a.x, y, a.y, b.x, y, b.y, c.x, y, c.y, col, true); }
}
function fillBand(acc, contour, yC, holes, yH, col) {
  const pts = v2s(contour), hs = holes.map(v2s); let faces; try { faces = THREE.ShapeUtils.triangulateShape(pts, hs); } catch (e) { return; }
  const all = [], ys = []; pts.forEach(p => { all.push(p); ys.push(yC); }); hs.forEach((h, i) => h.forEach(p => { all.push(p); ys.push(yH[i]); }));
  for (const f of faces) { const a = all[f[0]], b = all[f[1]], c = all[f[2]]; acc.tri(a.x, ys[f[0]], a.y, b.x, ys[f[1]], b.y, c.x, ys[f[2]], c.y, col, true); }
}
// walls; `out` pushes the face outward (for plinths, cornices and bands) and adds a top ledge
function walls(acc, ring, y0, y1, col, isHole, out = 0) {
  const n = ring.length >> 1; if (n < 3) return; let A = area2(ring); if (isHole) A = -A; const s = A > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; let ax = ring[2 * i], az = ring[2 * i + 1], bx = ring[2 * j], bz = ring[2 * j + 1]; const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz); if (len < 0.05) continue;
    if (out) { const nx = dz / len * s * out, nz = -dx / len * s * out, ex = dx / len * out, ez = dz / len * out; const ax0 = ax, az0 = az, bx0 = bx, bz0 = bz; ax += nx - ex; az += nz - ez; bx += nx + ex; bz += nz + ez; acc.quad([ax0, y1, az0], [bx0, y1, bz0], [bx, y1, bz], [ax, y1, az], col); }
    acc.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], col);
  }
}
function ribbon(acc, p, w, y, col, offset = 0) {
  const n = p.length >> 1; if (n < 2) return; const L = [], Rr = [];
  for (let i = 0; i < n; i++) {
    const x = p[2 * i], z = p[2 * i + 1]; let nx = 0, nz = 0, px = 0, pz = 0;
    if (i > 0) { const dx = x - p[2 * i - 2], dz = z - p[2 * i - 1], l = Math.hypot(dx, dz) || 1; px = -dz / l; pz = dx / l; nx += px; nz += pz; }
    let qx = px, qz = pz; if (i < n - 1) { const dx = p[2 * i + 2] - x, dz = p[2 * i + 3] - z, l = Math.hypot(dx, dz) || 1; qx = -dz / l; qz = dx / l; nx += qx; nz += qz; }
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; const m = 1 / Math.max(0.5, nx * qx + nz * qz);
    L.push(x + nx * (offset + w / 2) * m, z + nz * (offset + w / 2) * m); Rr.push(x + nx * (offset - w / 2) * m, z + nz * (offset - w / 2) * m);
  }
  for (let i = 0; i < n - 1; i++) { acc.tri(L[2 * i], y, L[2 * i + 1], Rr[2 * i], y, Rr[2 * i + 1], Rr[2 * i + 2], y, Rr[2 * i + 3], col, true); acc.tri(L[2 * i], y, L[2 * i + 1], Rr[2 * i + 2], y, Rr[2 * i + 3], L[2 * i + 2], y, L[2 * i + 3], col, true); }
}

// ───────────────────────── renderer, lighting, post-processing
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const isTouch = matchMedia('(pointer:coarse)').matches; if (isTouch) document.body.classList.add('touch');
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.5;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xbcd9ee, 0.00048);
const camera = new THREE.PerspectiveCamera(55, 1, 0.3, 9000);
const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x6f7a55, 0.5); scene.add(hemi);
const csm = new CSM({ maxFar: 420, cascades: 3, mode: 'practical', parent: scene, shadowMapSize: 2048, lightDirection: new THREE.Vector3(-0.5, -1, -0.4).normalize(), camera, lightIntensity: 4, lightNear: 1, lightFar: 2400, lightMargin: 350 });
csm.fade = true; csm.lights.forEach((l, i) => { l.shadow.normalBias = [0.12, 0.35, 0.9][i] || 0.9; l.shadow.bias = [-0.00008, -0.0002, -0.0005][i] || -0.0005; });
const litMats = [];
function reg(m, extra) { // every lit material must go through here, or it would be lit once per shadow cascade
  csm.setupMaterial(m); const prev = m.onBeforeCompile; if (extra) { m.onBeforeCompile = (sh, r) => { prev && prev(sh, r); extra(sh); }; m.customProgramCacheKey = () => extra.key; } m.envMapIntensity = 1; litMats.push(m); return m;
}
const std = o => reg(new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0 }, o)));
const TL = new THREE.TextureLoader(); let texPending = 0, texDone = null; const texturesReady = new Promise(r => texDone = r);
function tex(name, srgb) { texPending++; const t = TL.load('./tex/' + name, () => { if (--texPending === 0) texDone(); }, undefined, () => { if (--texPending === 0) texDone(); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
const pbr = (name, o = {}, extra) => reg(new THREE.MeshStandardMaterial(Object.assign({ map: tex(name + '_a.jpg', true), normalMap: tex(name + '_n.jpg'), roughness: 0.9, metalness: 0, vertexColors: true, side: THREE.DoubleSide }, o)), extra);
const macro = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.rgb *= 0.66 + 0.8 * texture2D( map, vMapUv * 0.043 ).g;'); }; macro.key = 'macro';

// sky, image-based lighting, clouds, stars
const sky = new Sky(); sky.scale.setScalar(450000); scene.add(sky);
Object.assign(sky.material.uniforms.turbidity, { value: 2.2 }); sky.material.uniforms.rayleigh.value = 2.1; sky.material.uniforms.mieCoefficient.value = 0.004; sky.material.uniforms.mieDirectionalG.value = 0.82;
const pmrem = new THREE.PMREMGenerator(renderer); const envScene = new THREE.Scene(); const envSky = new Sky(); envSky.scale.setScalar(450000); envSky.material.uniforms = sky.material.uniforms; envScene.add(envSky); let envRT = null;
function refreshEnv() { const rt = pmrem.fromScene(envScene, 0, 1, 20000); scene.environment = rt.texture; if (envRT) envRT.dispose(); envRT = rt; }
const cloudU = { t: { value: 0 }, sun: { value: new THREE.Vector3(0, 1, 0) }, lit: { value: C('#ffffff') }, shade: { value: C('#8fa0b8') }, cover: { value: 0.74 } };
const clouds = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: false, uniforms: cloudU,
  vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
  fragmentShader: `varying vec3 w;uniform float t,cover;uniform vec3 sun,lit,shade;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+vec2(17.,9.);a*=.5;}return s;}
  void main(){vec2 p=w.xz*.00032+vec2(t*.004,t*.0015);float d=fbm(p)+.35*fbm(p*3.1+4.);float a=smoothstep(cover,cover+.26,d);
  float d2=fbm(p+normalize(sun.xz+vec2(.001))*.035)+.35*fbm((p+sun.xz*.035)*3.1+4.);float sh=clamp((d2-d)*3.+.55,0.,1.);
  float fade=1.-smoothstep(9000.,26000.,length(w.xz-cameraPosition.xz));gl_FragColor=vec4(mix(lit,shade,sh*.55+a*.1),a*fade*.92);}` }));
clouds.rotation.x = Math.PI / 2; clouds.position.y = 2600; clouds.renderOrder = -5; clouds.frustumCulled = false; clouds.userData.noAO = true; scene.add(clouds);
const starGeo = new THREE.BufferGeometry(); { const r = rng(88), p = []; for (let i = 0; i < 1400; i++) { const a = r() * 6.283, y = r() * 0.95 + 0.03, k = Math.sqrt(1 - y * y); p.push(Math.cos(a) * k * 7000, y * 7000, Math.sin(a) * k * 7000); } starGeo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); }
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); stars.frustumCulled = false; scene.add(stars);

const composer = new EffectComposer(renderer); const renderPass = new RenderPass(scene, camera);
const gtao = new GTAOPass(scene, camera, 4, 4); gtao.blendIntensity = 0.85; gtao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.4, scale: 1.15, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
{ const ov = gtao.overrideVisibility.bind(gtao); gtao.overrideVisibility = function () { ov(); const cache = this._visibilityCache; this.scene.traverse(o => { if (o.userData.noAO) { if (!cache.has(o)) cache.set(o, o.visible); o.visible = false; } }); }; }
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.22, 0.55, 2.4); const outPass = new OutputPass(); const smaa = new SMAAPass(4, 4);
for (const p of [renderPass, gtao, bloom, outPass, smaa]) composer.addPass(p);
let quality = store.get('quality', isTouch ? 'medium' : 'high'), shadowsOn = true;
function applyQuality() {
  const q = quality; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q === 'high' ? 1.5 : q === 'medium' ? 1.25 : 1));
  gtao.enabled = q === 'high'; bloom.enabled = q !== 'low'; smaa.enabled = q !== 'low';
  shadowsOn = q !== 'low' && $('shadows').checked; csm.lights.forEach(l => { l.castShadow = shadowsOn; });
  resize(); if (W) updateSky();
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); csm.updateFrustums(); }
addEventListener('resize', resize);
// ───────────────────────── world state
let W = null; const B = []; // collidable buildings
const CELL = 40, grid = new Map(), tgrid = new Map(); const gk = (i, j) => i * 100003 + j;
const mats = {}; const nightMats = [];
let sallyBox = null, berm = null;
const namedB = []; const zones = [];
const dyn = { fountains: [], clouds: null };

function addCollider(o) { // o: {p, q, h, top, slope, n}
  o.bb = bbox(o.p); B.push(o);
  for (let i = Math.floor(o.bb[0] / CELL); i <= Math.floor(o.bb[2] / CELL); i++) for (let j = Math.floor(o.bb[1] / CELL); j <= Math.floor(o.bb[3] / CELL); j++) { const k = gk(i, j); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(o); }
}
function near(x, z) { return grid.get(gk(Math.floor(x / CELL), Math.floor(z / CELL))) || EMPTY; } const EMPTY = [];
const inB = (b, x, z) => x >= b.bb[0] && x <= b.bb[2] && z >= b.bb[1] && z <= b.bb[3] && pip(x, z, b.p) && !(b.q && b.q.some(h => pip(x, z, h)));
function topAt(b, x, z) { if (!b.slope) return b.h; closest.d = 1e9; closestOnRing(x, z, b.p, closest); if (b.q) for (const h of b.q) closestOnRing(x, z, h, closest); return b.h + Math.min(b.slope, Math.sqrt(closest.d) * 0.62); }
function groundAt(x, z, y) {
  let g = 0;
  if (berm) { const lx = (x - berm.x) * berm.ux + (z - berm.z) * berm.uz, lz = -(x - berm.x) * berm.uz + (z - berm.z) * berm.ux; g = clamp((berm.half - Math.max(Math.abs(lx), Math.abs(lz))) * berm.k, 0, berm.h); }
  for (const b of near(x, z)) if (inB(b, x, z)) { const t = topAt(b, x, z); if (t <= y + 0.62 && t > g) g = t; }
  return g;
}
function collide(pos, y, r) {
  for (let it = 0; it < 2; it++) {
    for (const b of near(pos.x, pos.z)) {
      if (pos.x < b.bb[0] - r || pos.x > b.bb[2] + r || pos.z < b.bb[1] - r || pos.z > b.bb[3] + r) continue;
      if (b.h <= y + 0.62) continue;
      closest.d = 1e9; closestOnRing(pos.x, pos.z, b.p, closest); if (b.q) for (const h of b.q) closestOnRing(pos.x, pos.z, h, closest);
      const d = Math.sqrt(closest.d), inside = inB(b, pos.x, pos.z);
      if (inside) { if (topAt(b, pos.x, pos.z) <= y + 0.62) continue; const dx = closest.x - pos.x, dz = closest.z - pos.z, l = d || 1; pos.x = closest.x + dx / l * r; pos.z = closest.z + dz / l * r; }
      else if (d < r) { const dx = pos.x - closest.x, dz = pos.z - closest.z, l = d || 1e-3; pos.x = closest.x + dx / l * r; pos.z = closest.z + dz / l * r; }
    }
    if (y < 3) { const i0 = Math.floor(pos.x / 12), j0 = Math.floor(pos.z / 12); for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const a = tgrid.get(gk(i, j)); if (!a) continue; for (let k = 0; k < a.length; k += 2) { const dx = pos.x - a[k], dz = pos.z - a[k + 1], d = Math.hypot(dx, dz), rr = r + 0.4; if (d < rr && d > 1e-4) { pos.x = a[k] + dx / d * rr; pos.z = a[k + 1] + dz / d * rr; } } } }
  }
}
function blocked(x, z, y) { for (const b of near(x, z)) if (b.h > y && inB(b, x, z)) return true; return false; }

// ───────────────────────── build world
const M = {}; const glassLitMats = []; const waterTex = [];
function initMaterials() {
  M.brick = pbr('brick', { roughness: 0.9 }); M.brick.normalScale.set(0.9, 0.9);
  M.stone = pbr('stone', { roughness: 0.82 }); M.tile = pbr('tile', { roughness: 0.72 }); M.tile.normalScale.set(1.3, 1.3);
  M.gravel = pbr('gravel', { roughness: 0.95 }); M.shingle = pbr('asphalt', { roughness: 0.92 });
  const flat = { side: THREE.FrontSide, depthWrite: false };
  M.lawn = pbr('lawn', Object.assign({ roughness: 0.96 }, flat), macro); M.lawn.normalScale.set(0.7, 0.7);
  M.asphalt = pbr('asphalt', Object.assign({ roughness: 0.9 }, flat), macro); M.path = pbr('path', Object.assign({ roughness: 0.86 }, flat));
  M.paint = std(Object.assign({ vertexColors: true, roughness: 0.7 }, flat));
  const wn = tex('water_n.jpg'); waterTex.push(wn); M.water = std(Object.assign({ color: 0x2f5f78, roughness: 0.06, metalness: 0.55, normalMap: wn, vertexColors: false }, flat)); M.water.normalScale.set(0.35, 0.35);
  M.glass = std({ color: 0x2c3a47, roughness: 0.07, metalness: 0.92, side: THREE.DoubleSide }); M.glass.envMapIntensity = 1.25;
  M.glassLit = std({ color: 0x2c3a47, roughness: 0.2, metalness: 0.5, emissive: 0xffd49a, emissiveIntensity: 0, side: THREE.DoubleSide }); glassLitMats.push(M.glassLit);
  // curtain wall: procedural mullion grid
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d'); g.fillStyle = '#6f8fa0'; g.fillRect(0, 0, 256, 256); const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(10,30,50,.25)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#dfe5e8'; g.lineWidth = 7; for (let i = 0; i <= 256; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
  const ct = new THREE.CanvasTexture(cv); ct.wrapS = ct.wrapT = THREE.RepeatWrapping; ct.colorSpace = THREE.SRGBColorSpace; ct.anisotropy = 8;
  M.curtain = std({ map: ct, roughness: 0.1, metalness: 0.8, vertexColors: true, side: THREE.DoubleSide }); M.curtain.envMapIntensity = 1.2;
  M.bark = pbr('bark', { vertexColors: false, side: THREE.FrontSide, roughness: 0.95 });
  const leafFix = sh => {
    sh.uniforms.uTime = leafTime; sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\t#ifdef USE_INSTANCING\n\tfloat ph = instanceMatrix[3].x * 0.31 + instanceMatrix[3].z * 0.17;\n\ttransformed.x += sin( uTime * 1.1 + ph + position.y * 0.6 ) * 0.07 * position.y * 0.12;\n\ttransformed.z += cos( uTime * 0.9 + ph * 1.3 + position.x * 0.5 ) * 0.06 * position.y * 0.12;\n\t#endif');
  }; leafFix.key = 'leaf';
  M.leaf = reg(new THREE.MeshStandardMaterial({ map: tex('leaf.png', true), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 }), leafFix); M.leaf.envMapIntensity = 0.7;
}
const leafTime = { value: 0 };

// windows as real geometry: a stone surround with a reflective pane, arched on ground floors of campus brick buildings
function addWindows(A, ring, isHole, y0, y1, style, r) {
  const n = ring.length >> 1; let Ar = area2(ring); if (isHole) Ar = -Ar; const s = Ar > 0 ? 1 : -1; const H = y1 - y0;
  const S = style === 'brick' ? { fh: 3.9, bay: 3.5, w: 1.25, h: 2.05, sill: 0.95, frame: A.stone, fc: C('#e9dfca'), fw: 0.16 } : style === 'house' ? { fh: 3.1, bay: 4.4, w: 1.0, h: 1.35, sill: 1.0, frame: A.stone, fc: C('#f6f3ec'), fw: 0.1 } : { fh: 3.8, bay: 0, w: 0, h: 1.75, sill: 1.0 };
  const floors = Math.min(40, Math.max(1, Math.round(H / S.fh))), fh = H / floors;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n; const ax = ring[2 * i], az = ring[2 * i + 1], dx0 = ring[2 * j] - ax, dz0 = ring[2 * j + 1] - az, len = Math.hypot(dx0, dz0); if (len < 2.7) continue;
    const dx = dx0 / len, dz = dz0 / len, nx = dz * s, nz = -dx * s;
    const P = (t, y, o) => [ax + dx * t + nx * o, y, az + dz * t + nz * o];
    for (let f = 0; f < floors; f++) {
      const yb = y0 + f * fh + S.sill, yt = yb + Math.min(S.h, fh - S.sill - 0.45); if (yt - yb < 0.7 || yt > y1 - 0.3) continue;
      if (style === 'city') { if (len < 4) continue; const g = r() < 0.22 ? A.glassLit : A.glass; g.quad(P(0.5, yb, 0.03), P(len - 0.5, yb, 0.03), P(len - 0.5, yt, 0.03), P(0.5, yt, 0.03), WHITE); continue; }
      const cnt = Math.max(1, Math.floor((len - 0.7) / S.bay)), sp = len / cnt; const arch = style === 'brick' && f === 0 && yt - yb > 1.6;
      for (let k = 0; k < cnt; k++) {
        const c = (k + 0.5) * sp, hw = S.w / 2, g = r() < 0.26 ? A.glassLit : A.glass; const top = arch ? yt - hw : yt;
        S.frame.quad(P(c - hw - S.fw, yb - S.fw, 0.05), P(c + hw + S.fw, yb - S.fw, 0.05), P(c + hw + S.fw, top + (arch ? 0 : S.fw), 0.05), P(c - hw - S.fw, top + (arch ? 0 : S.fw), 0.05), S.fc);
        g.quad(P(c - hw, yb, 0.085), P(c + hw, yb, 0.085), P(c + hw, top, 0.085), P(c - hw, top, 0.085), WHITE);
        // mullions
        S.frame.quad(P(c - 0.03, yb, 0.1), P(c + 0.03, yb, 0.1), P(c + 0.03, top, 0.1), P(c - 0.03, top, 0.1), S.fc); S.frame.quad(P(c - hw, (yb + top) / 2 - 0.03, 0.1), P(c + hw, (yb + top) / 2 - 0.03, 0.1), P(c + hw, (yb + top) / 2 + 0.03, 0.1), P(c - hw, (yb + top) / 2 + 0.03, 0.1), S.fc);
        // sill
        S.frame.quad(P(c - hw - S.fw - 0.05, yb - S.fw - 0.1, 0.14), P(c + hw + S.fw + 0.05, yb - S.fw - 0.1, 0.14), P(c + hw + S.fw + 0.05, yb - S.fw, 0.14), P(c - hw - S.fw - 0.05, yb - S.fw, 0.14), S.fc);
        if (arch) { const SEG = 8, ro = hw + S.fw; for (let q = 0; q < SEG; q++) { const a0 = Math.PI * q / SEG, a1 = Math.PI * (q + 1) / SEG; const p0 = P(c, top, 0.05), p1 = P(c + Math.cos(a0) * ro, top + Math.sin(a0) * ro, 0.05), p2 = P(c + Math.cos(a1) * ro, top + Math.sin(a1) * ro, 0.05); S.frame.tri(...p0, ...p1, ...p2, S.fc); const g0 = P(c, top, 0.085), g1 = P(c + Math.cos(a0) * hw, top + Math.sin(a0) * hw, 0.085), g2 = P(c + Math.cos(a1) * hw, top + Math.sin(a1) * hw, 0.085); g.tri(...g0, ...g1, ...g2, WHITE); } }
      }
    }
  }
}
const WHITE = new THREE.Color(1, 1, 1);

async function buildWorld() {
  const r = rng(1912); initMaterials();
  const A = { brick: new Acc(1.3), stone: new Acc(2), tile: new Acc(2.4), gravel: new Acc(3), shingle: new Acc(3), curtain: new Acc(3), glass: new Acc(2), glassLit: new Acc(2) };
  const layer = (acc, mat, order) => { if (!acc.p.length) return; const m = acc.mesh(mat); m.renderOrder = order; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); return m; };
  const Ar = W.areas; let acc;
  // base ground, then mapped surfaces
  acc = new Acc(5); { const k = 6000, c = C('#f0f2dc'); acc.tri(-k, -0.06, -k, -k, -0.06, k, k, -0.06, k, c, true); acc.tri(-k, -0.06, -k, k, -0.06, k, k, -0.06, -k, c, true); } { const gm = pbr('lawn', { roughness: 0.97, side: THREE.FrontSide }, macro); gm.normalScale.set(0.5, 0.5); const g = acc.mesh(gm); g.receiveShadow = true; scene.add(g); }
  acc = new Acc(5); for (const p of Ar.grass) fillPoly(acc, p, 0.02, tint('#ffffff', r, 0.05)); for (const p of Ar.garden) fillPoly(acc, p, 0.02, tint('#e9f2dc', r, 0.05)); for (const p of Ar.wood) fillPoly(acc, p, 0.02, tint('#c4d2b4', r, 0.04)); for (const o of Ar.pitch) fillPoly(acc, o.p, 0.02, tint(o.s === 'baseball' ? '#f2ffe2' : '#e6ffd6', r, 0.02)); layer(acc, M.lawn, 1);
  acc = new Acc(3); for (const p of Ar.parking) fillPoly(acc, p, 0.02, tint('#ffffff', r, 0.04)); for (const o of W.roads) ribbon(acc, o.p, o.w, 0.02, o.k ? C('#f2f2f2') : C('#ffffff')); layer(acc, M.asphalt, 3);
  acc = new Acc(3); for (const o of Ar.court) fillPoly(acc, o.p, 0.02, C(o.s === 'tennis' ? '#3d6f9f' : '#8a6a58')); for (const p of Ar.track) fillPoly(acc, p, 0.02, C('#a8523c')); for (const p of Ar.sand) fillPoly(acc, p, 0.02, C('#d9cba0'));
  for (const o of W.roads) if (o.k && o.w >= 9) { ribbon(acc, o.p, 0.13, 0.02, C('#d8b23a'), 0.13); ribbon(acc, o.p, 0.13, 0.02, C('#d8b23a'), -0.13); if (o.w >= 12) { ribbon(acc, o.p, 0.12, 0.02, C('#e8e8e4'), o.w / 2 - 0.5); ribbon(acc, o.p, 0.12, 0.02, C('#e8e8e4'), -o.w / 2 + 0.5); } } layer(acc, M.paint, 4);
  await nextFrame(); setLoad(0.3, 'Paving roads…');
  acc = new Acc(3); for (const p of W.paved) fillPoly(acc, p, 0.02, C('#ffffff')); for (const o of W.paths) ribbon(acc, o.p, o.w, 0.02, o.on ? C('#ffffff') : C('#e2e2e2')); layer(acc, M.path, 7);
  acc = new Acc(7); for (const p of Ar.water) fillPoly(acc, p, 0.02, WHITE); for (const p of Ar.pool) fillPoly(acc, p, 0.02, WHITE); layer(acc, M.water, 8);
  await nextFrame(); setLoad(0.4, 'Laying brick…');

  const housePal = ['#f3ede0', '#e6dccb', '#d9e0e4', '#e8d3c0', '#cfd6c8', '#f0e4c8', '#c9a590', '#dfe3e6'], houseRoof = ['#b9aea6', '#c9bcae', '#a6a8b0', '#d0b8a6', '#9d9a96']; let bi = 0;
  for (const b of W.buildings) {
    const h = b.h; bi++;
    if (b.k === 'canopy') { const col = C('#f0ebe0'); fillPoly(A.stone, b.p, h, col, b.q); fillPoly(A.stone, b.p, h - 0.35, col, b.q); walls(A.stone, b.p, h - 0.35, h, col, false); continue; }
    if (b.k === 'stand') { const col = (bi % 2) ? C('#c9ccd0') : C('#b6bbc2'); walls(A.stone, b.p, Math.max(0, h - 0.9), h, C('#a9adb3'), false); for (const q of b.q) walls(A.stone, q, Math.max(0, h - 0.9), h, C('#a9adb3'), true); fillPoly(A.gravel, b.p, h, col, b.q); }
    else {
      const k = b.k; let wa, wc, style;
      if (k === 'brick') { wa = A.brick; wc = tint('#dcd6d2', r, 0.06); style = 'brick'; }
      else if (k === 'glass') { wa = A.curtain; wc = tint('#ffffff', r, 0.04); style = null; }
      else if (k === 'house') { wa = A.stone; wc = tint(housePal[Math.floor(r() * housePal.length)], r, 0.04); style = 'house'; }
      else { wa = A.stone; wc = tint(h > 30 ? '#c3ccd4' : '#d9d5cc', r, 0.08); style = 'city'; }
      walls(wa, b.p, 0, h, wc, false); for (const q of b.q) walls(wa, q, 0, h, wc, true);
      if (style) { addWindows(A, b.p, false, 0, h, style, r); for (const q of b.q) addWindows(A, q, true, 0, h, style, r); }
      if (k === 'brick') { const sc = C('#e6dcc6'); walls(A.stone, b.p, 0, 0.75, sc, false, 0.07); const fl = Math.max(1, Math.round(h / 3.9)); if (fl >= 2) walls(A.stone, b.p, h / fl - 0.1, h / fl + 0.14, sc, false, 0.05); walls(A.stone, b.p, h - 0.55, h - 0.12, sc, false, b.r ? 0.06 : 0.16); }
      if (b.r) {
        const tileA = b.on ? A.tile : A.shingle, rc = b.on ? tint('#ffffff', r, 0.07) : tint(houseRoof[Math.floor(r() * houseRoof.length)], r, 0.06), hr = h + b.ri, er = b.e || b.p;
        const ph = b.q.map(q => ({ q, used: false }));
        for (const [io, ihs] of b.r) { fillPoly(tileA, io, hr, rc, ihs); for (const ih of ihs) { const ins = ph.filter(o => !o.used && pip(o.q[0], o.q[1], ih)); ins.forEach(o => o.used = true); fillBand(tileA, ih, hr, ins.map(o => o.q), ins.map(() => h), rc); } }
        const rest = ph.filter(o => !o.used).map(o => o.q);
        fillBand(tileA, er, h - 0.03, b.r.map(x => x[0]).concat(rest), b.r.map(() => hr).concat(rest.map(() => h)), rc);
        if (b.e) { fillPoly(A.stone, er, h - 0.16, C('#e9e0cd'), b.q); walls(A.stone, er, h - 0.16, h - 0.03, C('#d9cfba'), false); }
      } else {
        fillPoly(A.gravel, b.p, h, k === 'glass' ? C('#e9ecee') : b.on ? tint('#f0ebe0', r, 0.04) : tint('#d8d6d0', r, 0.06), b.q);
        if (h > 5) { walls(A.stone, b.p, h, h + 0.7, C('#e6dcc6'), false, k === 'brick' ? 0.04 : 0); for (const q of b.q) walls(A.stone, q, h, h + 0.7, C('#e6dcc6'), true); }
      }
    }
    const o = { p: b.p, q: b.q.length ? b.q : null, h, slope: b.r ? b.ri : 0, n: b.n }; addCollider(o);
    if (b.n && b.on) { const c = centroid(b.p); namedB.push({ n: b.n, x: c[0], z: c[1], a: Math.abs(area2(b.p)), b: o }); }
    if (bi % 200 === 0) { await nextFrame(); setLoad(0.4 + 0.3 * bi / W.buildings.length); }
  }
  buildLandmarks(r, A);
  const add = (acc, mat, shadow = true) => { if (!acc.p.length) return; const m = acc.mesh(mat); m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; scene.add(m); return m; };
  add(A.brick, M.brick); add(A.stone, M.stone); add(A.tile, M.tile); add(A.gravel, M.gravel); add(A.shingle, M.shingle); add(A.curtain, M.curtain);
  const g1 = add(A.glass, M.glass, false), g2 = add(A.glassLit, M.glassLit, false); if (g1) g1.userData.noAO = true; if (g2) g2.userData.noAO = true;
  await nextFrame(); setLoad(0.8, 'Planting live oaks…');
  buildTrees(r);
  for (const n of W.named) zones.push({ n: n.n, p: n.p, bb: bbox(n.p) });
  for (const c of W.colleges) zones.push({ n: c.n, c: c.c, r: c.r * 0.8 });
}

const MC = {}; const mcol = (c, o) => { const k = c + JSON.stringify(o || ''); return MC[k] || (MC[k] = std(Object.assign({ color: c }, o))); };
function box(w, h, d, col, x, y, z, parent, ry = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), col.isMaterial ? col : mcol(col)); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; parent.add(m); return m; }
const squareRing = (x, z, half, ux, uz) => { const o = []; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) o.push(x + (a * ux - b * uz) * half, z + (a * uz + b * ux) * half); return o; };

function buildLandmarks(r, A) {
  const S = W.sally, [ux, uz] = S.u, ang = Math.atan2(-uz, ux); const stone = C('#e6dcc6');
  // Sallyport tower block over the passage
  walls(A.brick, S.tower, S.clear, S.towerH, WHITE, false); addWindows(A, S.tower, false, S.clear + 0.6, S.towerH, 'brick', r); fillPoly(A.stone, S.tower, S.clear, C('#d9cdb6')); fillPoly(A.tile, S.tower, S.towerH, WHITE); walls(A.stone, S.tower, S.towerH - 0.5, S.towerH + 0.9, stone, false, 0.14); walls(A.stone, S.tower, S.clear, S.clear + 0.3, stone, false, 0.06);
  const sh = new THREE.Shape(); const hw = S.w / 2; sh.moveTo(-hw, 0); sh.lineTo(-hw, S.clear); sh.lineTo(hw, S.clear); sh.lineTo(hw, 0); sh.lineTo(hw - 0.55, 0); sh.lineTo(hw - 0.55, 3.9); sh.absarc(0, 3.9, hw - 0.55, 0, Math.PI, false); sh.lineTo(-hw + 0.55, 0); sh.lineTo(-hw, 0);
  const ag = new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: false }); const am = std({ color: 0xe4d8c2, map: M.stone.map, normalMap: M.stone.normalMap, roughness: 0.8 });
  for (const s of [-1, 1]) { const m = new THREE.Mesh(ag, am); m.position.set(S.c[0] + ux * s * (S.len / 2 - 0.1), 0, S.c[1] + uz * s * (S.len / 2 - 0.1)); m.rotation.y = ang + Math.PI / 2; m.translateZ(-0.3); m.castShadow = m.receiveShadow = true; scene.add(m); }
  sallyBox = { x: S.c[0], z: S.c[1], ux, uz, hl: S.len / 2, hw: S.w / 2 };
  const bronze = std({ color: 0x4f5c48, roughness: 0.42, metalness: 0.85 }), granite = std({ color: 0xbdb6aa, map: M.stone.map, normalMap: M.stone.normalMap, roughness: 0.6 }), white = std({ color: 0xf4f2ec, roughness: 0.6 });
  for (const p of W.pois) {
    const [x, z] = p.c; const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = p.k === 'willy' ? ang + Math.PI : ang; scene.add(g);
    if (p.k === 'willy') {
      box(7, 0.35, 7, granite, 0, 0.175, 0, g); box(5.2, 0.35, 5.2, granite, 0, 0.525, 0, g); box(2.6, 2.3, 2.2, granite, 0, 1.85, 0, g); box(2.9, 0.25, 2.5, granite, 0, 3.1, 0, g);
      const cap = (rad, len, x0, y0, z0, rx = 0, rz = 0) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(rad, len, 6, 12), bronze); m.position.set(x0, y0, z0); m.rotation.set(rx, 0, rz); m.castShadow = true; g.add(m); return m; };
      box(1.0, 0.95, 1.1, bronze, -0.05, 3.7, 0, g); cap(0.36, 0.55, -0.05, 4.65, 0); const hd = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), bronze); hd.position.set(0, 5.42, 0); hd.castShadow = true; g.add(hd);
      cap(0.17, 0.6, 0.42, 4.12, 0.24, 0, Math.PI / 2); cap(0.17, 0.6, 0.42, 4.12, -0.24, 0, Math.PI / 2); cap(0.15, 0.6, 0.82, 3.72, 0.24); cap(0.15, 0.6, 0.82, 3.72, -0.24); cap(0.11, 0.5, 0.05, 4.55, 0.5, 0, 0.5); cap(0.11, 0.5, 0.05, 4.55, -0.5, 0, 0.5);
      addCollider({ p: squareRing(x, z, 3.5, ux, uz), q: null, h: 0.35, slope: 0 }); addCollider({ p: squareRing(x, z, 1.45, ux, uz), q: null, h: 5.4, slope: 0 });
    } else if (p.k === 'campanile') {
      const H = 38.1, w = 5.2, ring = squareRing(x, z, w / 2, ux, uz); walls(A.brick, ring, 0, 29, WHITE, false); walls(A.stone, ring, 0, 1.1, stone, false, 0.1); walls(A.stone, ring, 28.6, 29.6, stone, false, 0.28); fillPoly(A.stone, squareRing(x, z, w / 2 + 0.28, ux, uz), 29.6, stone);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const pr = squareRing(x + (a * ux - b * uz) * (w / 2 - 0.5), z + (a * uz + b * ux) * (w / 2 - 0.5), 0.5, ux, uz); walls(A.brick, pr, 29.6, 34.2, WHITE, false); }
      const top = squareRing(x, z, w / 2 + 0.3, ux, uz); walls(A.stone, top, 34.2, 34.75, stone, false); fillPoly(A.stone, top, 34.2, stone); const apex = [x, H, z]; for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; A.tile.tri(top[2 * i], 34.75, top[2 * i + 1], top[2 * j], 34.75, top[2 * j + 1], ...apex, WHITE, true); }
      addCollider({ p: ring, q: null, h: H, slope: 0, n: 'The Campanile' });
    } else if (p.k === 'sky') {
      const half = 17, hgt = 3.6, top = 6.5; const gm = pbr('lawn', { roughness: 0.96, vertexColors: false, side: THREE.FrontSide }, macro); const geo = new THREE.CylinderGeometry(top * Math.SQRT2, half * Math.SQRT2, hgt, 4, 1); const uv = geo.attributes.uv, pos = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 5, pos.getZ(i) / 5 + pos.getY(i) / 5);
      const m = new THREE.Mesh(geo, gm); m.position.y = hgt / 2; m.rotation.y = Math.PI / 4; m.receiveShadow = true; g.add(m); berm = { x, z, ux, uz, half, h: hgt, k: hgt / (half - top) };
      const s2 = new THREE.Shape(); const R = 11; s2.moveTo(-R, -R); s2.lineTo(R, -R); s2.lineTo(R, R); s2.lineTo(-R, R); s2.lineTo(-R, -R); const hole = new THREE.Path(); const a = 2.15; hole.moveTo(-a, -a); hole.lineTo(-a, a); hole.lineTo(a, a); hole.lineTo(a, -a); hole.lineTo(-a, -a); s2.holes.push(hole);
      const roof = new THREE.Mesh(new THREE.ExtrudeGeometry(s2, { depth: 0.28, bevelEnabled: false }), white); roof.rotation.x = -Math.PI / 2; roof.position.y = hgt + 5.2; roof.castShadow = roof.receiveShadow = true; g.add(roof);
      for (const [a2, b2] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 5.2, 8), white); c.position.set(a2 * 5.6, hgt + 2.6, b2 * 5.6); c.castShadow = true; g.add(c); }
    } else if (p.k === 'heizer') {
      const st = std({ color: 0x8f8a86, map: M.stone.map, normalMap: M.stone.normalMap, roughness: 0.55 }); box(16, 0.25, 6, granite, 0, 0.125, 0, g); box(4.6, 0.7, 2.2, st, -5, 0.6, 0, g); box(0.7, 4.6, 2.2, st, 0, 2.55, 0, g); const c = box(4.6, 0.7, 2.2, st, 5, 1.9, 0, g); c.rotation.z = Math.PI / 4;
      addCollider({ p: squareRing(x, z, 1.3, ux, uz), q: null, h: 4.8, slope: 0 });
    } else if (p.k === 'fountain') {
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.2, 0.55, 32), granite); basin.position.y = 0.275; basin.castShadow = basin.receiveShadow = true; g.add(basin);
      const wm = std({ color: 0x3f7f9a, roughness: 0.05, metalness: 0.5, normalMap: waterTex[0] }); const wat = new THREE.Mesh(new THREE.CircleGeometry(2.7, 32), wm); wat.rotation.x = -Math.PI / 2; wat.position.y = 0.57; g.add(wat);
      const jet = new THREE.Mesh(new THREE.ConeGeometry(0.3, 2.2, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xf0f8ff, transparent: true, opacity: 0.5, depthWrite: false })); jet.position.y = 1.6; jet.userData.noAO = true; g.add(jet); dyn.fountains.push(jet);
      const ring = []; for (let i = 0; i < 12; i++) ring.push(x + Math.cos(i / 12 * 6.283) * 3.2, z + Math.sin(i / 12 * 6.283) * 3.2); addCollider({ p: ring, q: null, h: 0.56, slope: 0 });
    } else {
      const rr = rng(Math.round(x * 31 + z * 17)); const mats = [std({ color: 0x4a5560, roughness: 0.35, metalness: 0.9 }), std({ color: 0x8a5a3c, roughness: 0.5, metalness: 0.85 }), std({ color: 0x9aa0a6, roughness: 0.25, metalness: 0.95 }), std({ color: 0x9a9388, roughness: 0.7 }), bronze]; const mat = mats[Math.floor(rr() * mats.length)];
      box(1.5, 0.5, 1.5, granite, 0, 0.25, 0, g);
      if (/Edgar|George R\. Brown/.test(p.n || '')) { const c1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.75, 6, 10), bronze); c1.position.y = 1.1; const c2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.5, 6, 10), bronze); c2.position.y = 1.95; const hd = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), bronze); hd.position.y = 2.55; for (const m of [c1, c2, hd]) { m.castShadow = true; g.add(m); } }
      else { const k = Math.floor(rr() * 4); const geo = k === 0 ? new THREE.TorusKnotGeometry(0.8, 0.2, 96, 12) : k === 1 ? new THREE.IcosahedronGeometry(1.1, 0) : k === 2 ? new THREE.TorusGeometry(1.0, 0.26, 16, 40) : new THREE.CylinderGeometry(0.22, 0.7, 3.2, 5); const m = new THREE.Mesh(geo, mat); m.position.y = k === 3 ? 2.1 : 1.9; m.rotation.set(rr(), rr() * 3, rr()); m.castShadow = true; g.add(m); }
      addCollider({ p: squareRing(x, z, 0.8, ux, uz), q: null, h: 2.6, slope: 0 });
    }
  }
}

// live oaks: bark-textured trunk and limbs, canopy of alpha-cut leaf cards with outward-bent normals
function treeProto(seed) {
  const r = rng(seed), parts = []; const H = 3.4 + r() * 0.8;
  const cyl = (r0, r1, len, px, py, pz, rx, rz) => { const g = new THREE.CylinderGeometry(r1, r0, len, 7, 1, true); g.translate(0, len / 2, 0); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * len / 2.4); const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz, 'YXZ')); m.setPosition(px, py, pz); g.applyMatrix4(m); parts.push(g); };
  cyl(0.42, 0.3, H, 0, 0, 0, 0, 0); const limbs = 5 + Math.floor(r() * 2);
  for (let i = 0; i < limbs; i++) { const a = i / limbs * 6.283 + r() * 0.6, tilt = 0.75 + r() * 0.35, len = 4.5 + r() * 2; cyl(0.2, 0.07, len, 0, H - 0.5, 0, Math.cos(a) * tilt, Math.sin(a) * tilt); }
  const bark = mergeGeometries(parts);
  const N = 54, pos = [], nor = [], uv = [], idx = []; const cy = H + 3.3, R = 6.4, Rv = 3.1; const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
  for (let i = 0; i < N; i++) {
    const th = r() * 6.283, ph = Math.acos(1 - r() * 1.25), rad = 0.55 + 0.45 * Math.pow(r(), 0.5); const dx = Math.sin(ph) * Math.cos(th), dy = Math.cos(ph), dz = Math.sin(ph) * Math.sin(th);
    const cx = dx * R * rad, cyy = cy + dy * Rv * rad, cz = dz * R * rad, size = 2.3 + r() * 1.5; e.set((r() - 0.5) * 1.6, r() * 6.283, (r() - 0.5) * 1.6); q.setFromEuler(e);
    const n0 = new THREE.Vector3(dx, dy * 1.3 + 0.35, dz).normalize(); const b = pos.length / 3;
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { v.set(a * size, 0, c * size).applyQuaternion(q); pos.push(cx + v.x, cyy + v.y, cz + v.z); nor.push(n0.x, n0.y, n0.z); uv.push((a + 1) / 2, (c + 1) / 2); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const leaves = new THREE.BufferGeometry(); leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); leaves.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); leaves.setIndex(idx);
  return { bark, leaves };
}
function buildTrees(r) {
  const T = W.trees, n = T.length >> 1, TILE = 420, tiles = new Map(), protos = [treeProto(11), treeProto(29), treeProto(47)];
  for (let i = 0; i < n; i++) { const v = Math.floor(r() * 3); const k = gk(Math.floor(T[2 * i] / TILE), Math.floor(T[2 * i + 1] / TILE)) * 3 + v; let a = tiles.get(k); if (!a) tiles.set(k, a = { v, t: [] }); a.t.push(T[2 * i], T[2 * i + 1]); }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color(); const pal = ['#8aa870', '#9cb87c', '#7d9a66', '#a9c486', '#90ac72'];
  for (const { v, t } of tiles.values()) {
    const c = t.length >> 1, bark = new THREE.InstancedMesh(protos[v].bark, M.bark, c), leaves = new THREE.InstancedMesh(protos[v].leaves, M.leaf, c);
    for (let i = 0; i < c; i++) {
      const x = t[2 * i], z = t[2 * i + 1], sc = 0.72 + r() * 0.55; q.setFromAxisAngle(up, r() * 6.283); m.compose(p.set(x, 0, z), q, s.set(sc, sc * (0.9 + r() * 0.25), sc)); bark.setMatrixAt(i, m); leaves.setMatrixAt(i, m);
      col.set(pal[Math.floor(r() * pal.length)]).multiplyScalar(0.92 + r() * 0.2); leaves.setColorAt(i, col);
      const k = gk(Math.floor(x / 12), Math.floor(z / 12)); let a = tgrid.get(k); if (!a) tgrid.set(k, a = []); a.push(x, z);
    }
    bark.castShadow = bark.receiveShadow = true; leaves.castShadow = leaves.receiveShadow = true; bark.computeBoundingSphere(); leaves.computeBoundingSphere(); leaves.userData.noAO = true; scene.add(bark, leaves);
  }
}
// ───────────────────────── characters: smooth jointed figures (hips, knees, shoulders, elbows)
const SKIN = ['#f1d3b8', '#e0b48f', '#c68f66', '#a26a45', '#7a4a2e', '#55331f'], HAIR = ['#2a1f19', '#0f0e10', '#4f3523', '#7a5634', '#a9773f', '#d9b56a', '#8a3b22', '#b9b4ae', '#d98aa6', '#4a6fb0'], CLOTH = ['#00205b', '#f3efe6', '#1f2126', '#7c7e7f', '#9a1a1f', '#2f6b4f', '#d9a93a', '#c9623a', '#6b4a8a', '#7fb0d0', '#e3a1b4', '#4a3a2c'];
const DEF = { name: '', top: 'hoodie', skin: SKIN[1], hair: HAIR[0], cloth: CLOTH[0] };
let look = Object.assign({}, DEF, store.get('look', {}));
const HG = { torso: new THREE.CapsuleGeometry(0.165, 0.3, 6, 14), hips: new THREE.CapsuleGeometry(0.15, 0.08, 6, 14), head: new THREE.SphereGeometry(0.112, 18, 14), hair: new THREE.SphereGeometry(0.122, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), neck: new THREE.CylinderGeometry(0.045, 0.05, 0.1, 10), uarm: new THREE.CapsuleGeometry(0.05, 0.22, 4, 10), farm: new THREE.CapsuleGeometry(0.043, 0.22, 4, 10), hand: new THREE.SphereGeometry(0.045, 10, 8), thigh: new THREE.CapsuleGeometry(0.078, 0.3, 4, 10), shin: new THREE.CapsuleGeometry(0.06, 0.32, 4, 10), shoe: new THREE.CapsuleGeometry(0.052, 0.14, 4, 8), hood: new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6) };
HG.uarm.translate(0, -0.16, 0); HG.farm.translate(0, -0.15, 0); HG.thigh.translate(0, -0.21, 0); HG.shin.translate(0, -0.21, 0); HG.shoe.rotateX(Math.PI / 2);
function makeHuman(o, shadows = true) {
  const g = new THREE.Group(), Mm = c => std({ color: c, roughness: 0.8 });
  const mTop = Mm(o.cloth), mSkin = std({ color: o.skin, roughness: 0.6 }), mHair = Mm(o.hair), mPants = Mm(o.pants || '#2c3a55'), mShoe = Mm('#eeeae2'), mSleeve = Mm(o.cloth);
  const body = new THREE.Group(); g.add(body);
  const add = (geo, mat, x, y, z, par = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadows; m.receiveShadow = shadows; par.add(m); return m; };
  const piv = (x, y, z, par = body) => { const p = new THREE.Group(); p.position.set(x, y, z); par.add(p); return p; };
  const torso = add(HG.torso, mTop, 0, 1.22, 0); torso.scale.set(1.08, 1, 0.72); const hips = add(HG.hips, mPants, 0, 0.95, 0); hips.scale.set(1.08, 1, 0.76);
  add(HG.neck, mSkin, 0, 1.5, 0); const head = add(HG.head, mSkin, 0, 1.63, 0); head.scale.set(0.95, 1.14, 1.02); const hair = add(HG.hair, mHair, 0, 1.645, 0.012); hair.scale.set(0.98, 1.12, 1.06);
  const hood = add(HG.hood, mTop, 0, 1.47, 0.11); hood.rotation.x = 2.1; hood.scale.set(1, 0.8, 0.8);
  const mk = side => { const sh = piv(side * 0.235, 1.43, 0); add(HG.uarm, mTop, 0, 0, 0, sh); const el = piv(0, -0.31, 0, sh); const fa = add(HG.farm, mSleeve, 0, 0, 0, el); add(HG.hand, mSkin, 0, -0.33, 0, el); const hp = piv(side * 0.095, 0.93, 0); add(HG.thigh, mPants, 0, 0, 0, hp); const kn = piv(0, -0.42, 0, hp); add(HG.shin, mPants, 0, 0, 0, kn); add(HG.shoe, mShoe, 0, -0.455, -0.05, kn); return { sh, el, hp, kn, fa }; };
  const L = mk(-1), R = mk(1);
  const h = { g, body, L, R, hood, phase: 0 };
  h.apply = l => { mTop.color.set(l.cloth); mSkin.color.set(l.skin); mHair.color.set(l.hair); hood.visible = l.top === 'hoodie'; mSleeve.color.set(l.top === 'hoodie' ? l.cloth : l.skin); };
  h.apply(o); return h;
}
function animHuman(h, speed, dt, mode) {
  const { L, R } = h;
  if (mode === 'bike') { h.phase += dt * (2 + speed * 0.9); const s = Math.sin(h.phase), c = Math.cos(h.phase); L.hp.rotation.x = 1.15 + s * 0.42; R.hp.rotation.x = 1.15 - s * 0.42; L.kn.rotation.x = -1.35 - c * 0.42; R.kn.rotation.x = -1.35 + c * 0.42; L.sh.rotation.x = R.sh.rotation.x = 1.0; L.el.rotation.x = R.el.rotation.x = 0.25; L.sh.rotation.z = -0.12; R.sh.rotation.z = 0.12; h.body.rotation.x = -0.34; h.body.position.set(0, 0.1, 0.16); return; }
  h.body.rotation.x = 0; h.body.position.set(0, 0, 0); L.sh.rotation.z = -0.07; R.sh.rotation.z = 0.07;
  const to = (o, v) => { o.rotation.x = lerp(o.rotation.x, v, 0.2); };
  if (mode === 'air') { to(L.hp, 0.5); to(R.hp, -0.2); to(L.kn, -0.7); to(R.kn, -0.4); to(L.sh, 0.9); to(R.sh, -0.5); to(L.el, 0.6); to(R.el, 0.6); return; }
  if (speed > 0.2) {
    h.phase += dt * (3.0 + speed * 1.3); const run = clamp((speed - 4.5) / 3.5, 0, 1), amp = Math.min(1.05, 0.42 + speed * 0.075), s = Math.sin(h.phase), c = Math.cos(h.phase);
    L.hp.rotation.x = s * amp; R.hp.rotation.x = -s * amp; L.kn.rotation.x = -(0.15 + Math.max(0, -c) * (0.9 + run * 0.7)) * amp; R.kn.rotation.x = -(0.15 + Math.max(0, c) * (0.9 + run * 0.7)) * amp;
    L.sh.rotation.x = -s * amp * 0.75; R.sh.rotation.x = s * amp * 0.75; L.el.rotation.x = R.el.rotation.x = 0.25 + run * 1.1; h.body.position.y = -Math.abs(s) * 0.03 + 0.015; h.body.rotation.x = -run * 0.12;
  } else { for (const k of [L.hp, R.hp, L.kn, R.kn, L.sh, R.sh]) to(k, 0); to(L.el, 0.12); to(R.el, 0.12); }
}
function makeBike() {
  const g = new THREE.Group(), fr = std({ color: 0x00205b, roughness: 0.3, metalness: 0.7 }), bl = std({ color: 0x18181b, roughness: 0.75 }), ch = std({ color: 0xc9ccd0, roughness: 0.25, metalness: 0.95 }), wg = new THREE.TorusGeometry(0.33, 0.028, 8, 32), rg = new THREE.TorusGeometry(0.305, 0.012, 6, 32);
  const wheels = []; for (const z of [-0.54, 0.54]) { const w = new THREE.Mesh(wg, bl); w.rotation.y = Math.PI / 2; w.position.set(0, 0.36, z); w.castShadow = true; g.add(w); wheels.push(w); w.add(new THREE.Mesh(rg, ch)); for (let i = 0; i < 6; i++) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.6, 4), ch); sp.rotation.z = i * Math.PI / 6; w.add(sp); } }
  const tube = (x1, y1, z1, x2, y2, z2, m = fr, t = 0.026) => { const d = new THREE.Vector3(x2 - x1, y2 - y1, z2 - z1), l = d.length(); const me = new THREE.Mesh(new THREE.CylinderGeometry(t, t, l, 10), m); me.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2); me.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); me.castShadow = true; g.add(me); };
  tube(0, 0.36, 0.54, 0, 0.82, 0.18, fr, 0.014); tube(0, 0.82, 0.18, 0, 0.86, -0.36); tube(0, 0.86, -0.36, 0, 0.36, -0.54, ch, 0.016); tube(0, 0.36, 0.54, 0, 0.4, 0.02, fr, 0.014); tube(0, 0.4, 0.02, 0, 0.82, 0.18); tube(0, 0.4, 0.02, 0, 0.86, -0.36); tube(0, 0.86, -0.36, 0, 1.02, -0.38, ch, 0.016); tube(-0.24, 1.02, -0.38, 0.24, 1.02, -0.38, bl, 0.016); tube(0, 0.82, 0.18, 0, 0.93, 0.2, ch, 0.014);
  const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.16, 4, 8), bl); seat.rotation.x = Math.PI / 2; seat.scale.set(1.3, 1, 0.5); seat.position.set(0, 0.95, 0.2); seat.castShadow = true; g.add(seat);
  return { g, wheels };
}

// ───────────────────────── player
const P = { x: 0, y: 0, z: 0, vy: 0, yaw: 0, speed: 0, ground: true, bike: false, fp: false, moveX: 0, moveZ: 0 };
let human, bike; const bikeState = { x: 0, z: 0, yaw: 0 };
const cam = { yaw: 0, pitch: 0.22, dist: 6.5, shoulder: 0.5 };
const keys = new Set(); const stick = { x: 0, y: 0, on: false };
let mode = 'load', fun = false, northUp = false, showFps = false;
const npcs = []; let graph = null;

function initPlayer() {
  human = makeHuman(look); scene.add(human.g); bike = makeBike(); scene.add(bike.g);
  const [ax, az] = W.quadAxis; P.x = W.spawn[0]; P.z = W.spawn[1]; P.yaw = Math.atan2(ax, az); cam.yaw = P.yaw; // spawn in the Academic Quad facing Lovett Hall and the Sallyport
  const tmp = { x: P.x, z: P.z }; collide(tmp, 0, 0.5); P.x = tmp.x; P.z = tmp.z;
  bikeState.x = P.x + az * 2.2; bikeState.z = P.z - ax * 2.2; bikeState.yaw = P.yaw;
}
function initNPCs() {
  const nodes = new Map(), list = []; const id = (x, z) => { const k = Math.round(x * 10) + '_' + Math.round(z * 10); let n = nodes.get(k); if (!n) { n = { x, z, e: [] }; nodes.set(k, n); list.push(n); } return n; };
  for (const p of W.paths) { if (!p.on) continue; let prev = null; for (let i = 0; i < p.p.length; i += 2) { const n = id(p.p[i], p.p[i + 1]); if (prev && prev !== n) { prev.e.push(n); n.e.push(prev); } prev = n; } }
  const ok = list.filter(n => n.e.length && pip(n.x, n.z, W.campus)); graph = ok; if (!ok.length) return;
  const r = rng(42); const pants = ['#2c3a55', '#3a3a3e', '#6b6457', '#1f2a3a', '#7d8a99'];
  for (let i = 0; i < 36; i++) {
    const a = ok[Math.floor(r() * ok.length)]; const h = makeHuman({ top: r() < 0.5 ? 'hoodie' : 'tee', skin: SKIN[Math.floor(r() * SKIN.length)], hair: HAIR[Math.floor(r() * 8)], cloth: CLOTH[Math.floor(r() * CLOTH.length)], pants: pants[Math.floor(r() * pants.length)] }, false);
    h.g.scale.setScalar(0.94 + r() * 0.12); scene.add(h.g); npcs.push({ h, a, b: a.e[Math.floor(r() * a.e.length)], t: r(), sp: 1.25 + r() * 0.6, r });
  }
}
function stepNPCs(dt) {
  const on = $('people').checked;
  for (const n of npcs) {
    const dx = n.b.x - n.a.x, dz = n.b.z - n.a.z, len = Math.hypot(dx, dz) || 0.01; n.t += n.sp * dt / len;
    if (n.t >= 1) { const prev = n.a; n.a = n.b; const opts = n.a.e.filter(e => e !== prev); n.b = opts.length ? opts[Math.floor(n.r() * opts.length)] : prev; n.t = 0; continue; }
    const x = n.a.x + dx * n.t, z = n.a.z + dz * n.t; const d2 = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2;
    n.h.g.visible = on && d2 < 260 * 260; if (!n.h.g.visible) continue;
    n.h.g.position.set(x, 0, z); n.h.g.rotation.y = Math.atan2(-dx, -dz); if (d2 < 150 * 150) animHuman(n.h, n.sp, dt, 'walk');
  }
}

// ───────────────────────── input
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
  if (mode === 'title') { if (e.code === 'Enter') startPlay(); return; }
  if (e.repeat) return; keys.add(e.code);
  if (mode !== 'play') { if (e.code === 'Escape' || e.code === 'KeyM' && !$('mapdlg').classList.contains('hidden') || e.code === 'KeyP' && !$('settings').classList.contains('hidden')) closeDialogs(); return; }
  switch (e.code) {
    case 'KeyE': toggleBike(); break; case 'KeyB': callBike(); break; case 'KeyV': P.fp = !P.fp; break; case 'KeyM': openMap(); break; case 'KeyP': openSettings(); break;
    case 'KeyC': crawl.active ? 0 : startCrawl(); break; case 'KeyY': northUp = !northUp; break; case 'Backquote': showFps = !showFps; $('fps').classList.toggle('hidden', !showFps); break;
    case 'Space': if (P.ground && !P.bike) { P.vy = 6.6; P.ground = false; } break;
  }
});
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
let dragging = false, lastX = 0, lastY = 0;
const lookBy = (dx, dy, k) => { cam.yaw -= dx * k; cam.pitch = clamp(cam.pitch + dy * k, -0.5, 1.35); };
canvas.addEventListener('mousedown', e => { if (mode !== 'play') return; dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.focus(); });
addEventListener('mouseup', () => dragging = false);
addEventListener('mousemove', e => { if (mode !== 'play') return; if (document.pointerLockElement === canvas) lookBy(e.movementX, e.movementY, 0.0026); else if (dragging) { lookBy(e.clientX - lastX, e.clientY - lastY, 0.0052); lastX = e.clientX; lastY = e.clientY; } });
canvas.addEventListener('dblclick', () => { if (mode !== 'play') return; try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => { }); } catch (e) { } });
canvas.addEventListener('wheel', e => { e.preventDefault(); if (mode === 'play') cam.dist = clamp(cam.dist * (e.deltaY > 0 ? 1.1 : 0.9), 2.2, 60); }, { passive: false });
// touch
let moveId = null, lookId = null, mo = { x: 0, y: 0 }, lo = { x: 0, y: 0 };
canvas.addEventListener('touchstart', e => { if (mode !== 'play') return; e.preventDefault(); for (const t of e.changedTouches) { if (t.clientX < innerWidth * 0.45 && moveId == null) { moveId = t.identifier; mo = { x: t.clientX, y: t.clientY }; const s = $('stick'); s.style.display = 'block'; s.style.left = (t.clientX - 55) + 'px'; s.style.top = (t.clientY - 55) + 'px'; stick.on = true; } else if (lookId == null) { lookId = t.identifier; lo = { x: t.clientX, y: t.clientY }; } } }, { passive: false });
canvas.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) { if (t.identifier === moveId) { let dx = (t.clientX - mo.x) / 50, dy = (t.clientY - mo.y) / 50; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } stick.x = dx; stick.y = dy; $('stick').firstElementChild.style.transform = `translate(${dx * 32}px,${dy * 32}px)`; } else if (t.identifier === lookId) { lookBy(t.clientX - lo.x, t.clientY - lo.y, 0.006); lo = { x: t.clientX, y: t.clientY }; } } }, { passive: false });
const tend = e => { for (const t of e.changedTouches) { if (t.identifier === moveId) { moveId = null; stick.x = stick.y = 0; stick.on = false; $('stick').style.display = 'none'; $('stick').firstElementChild.style.transform = ''; } if (t.identifier === lookId) lookId = null; } };
canvas.addEventListener('touchend', tend); canvas.addEventListener('touchcancel', tend);
$('tjump').addEventListener('touchstart', e => { e.preventDefault(); keys.add('Space'); if (P.ground && !P.bike) { P.vy = 6.6; P.ground = false; } }); $('tjump').addEventListener('touchend', () => keys.delete('Space'));
$('tbike').addEventListener('click', () => { if (Math.hypot(P.x - bikeState.x, P.z - bikeState.z) > 3 && !P.bike) callBike(); toggleBike(); });

function toggleBike() { if (P.bike) { P.bike = false; bikeState.x = P.x; bikeState.z = P.z; bikeState.yaw = P.yaw; const sx = Math.cos(P.yaw), sz = -Math.sin(P.yaw); const t = { x: P.x + sx * 0.8, z: P.z + sz * 0.8 }; collide(t, P.y, 0.4); P.x = t.x; P.z = t.z; P.speed = 0; } else if (Math.hypot(P.x - bikeState.x, P.z - bikeState.z) < 3 && P.ground) { P.bike = true; P.x = bikeState.x; P.z = bikeState.z; P.yaw = bikeState.yaw; P.speed = 0; } }
function callBike() { if (P.bike) return; const sx = Math.cos(P.yaw), sz = -Math.sin(P.yaw); const t = { x: P.x + sx * 1.6, z: P.z + sz * 1.6 }; collide(t, P.y, 0.5); bikeState.x = t.x; bikeState.z = t.z; bikeState.yaw = P.yaw; toast('Your bike rolls up.', 1400); }

// ───────────────────────── simulation
const tmpP = { x: 0, z: 0 }; let sallySide = 0, sallyCool = 0, lastZone = '', nearTimer = 0;
function stepPlayer(dt) {
  let f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0), s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  if (stick.on) { f = -stick.y; s = stick.x; }
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw); let mx = -sy * f + cy * s, mz = -cy * f - sy * s; const ml = Math.hypot(mx, mz); const moving = ml > 0.08; if (ml > 1) { mx /= ml; mz /= ml; }
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const max = P.bike ? (sprint ? 15 : 10.5) : (sprint ? 8.2 : 4.3), target = moving ? max * Math.min(1, ml) : 0;
  if (P.bike) P.speed += clamp(target - P.speed, -(moving ? 9 : 5) * dt, 7 * dt); else P.speed = lerp(P.speed, target, 1 - Math.exp(-dt * 12));
  if (moving) { const want = Math.atan2(-mx, -mz); let d = want - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); const rate = (P.bike ? 2.6 + 6 / (1 + P.speed * 0.4) : 13) * dt; P.yaw += clamp(d, -rate, rate); }
  const dirx = -Math.sin(P.yaw), dirz = -Math.cos(P.yaw); let dist = P.speed * dt; const steps = Math.max(1, Math.ceil(dist / 0.3));
  for (let i = 0; i < steps; i++) { tmpP.x = P.x + dirx * dist / steps; tmpP.z = P.z + dirz * dist / steps; collide(tmpP, P.y, P.bike ? 0.55 : 0.38); P.x = tmpP.x; P.z = tmpP.z; }
  P.x = clamp(P.x, WB[0] + 5, WB[2] - 5); P.z = clamp(P.z, WB[1] + 5, WB[3] - 5);
  // vertical
  if (fun && keys.has('Space') && !P.bike) { P.vy = Math.min(P.vy + 34 * dt, 11); P.ground = false; if (P.y > 220) P.vy = Math.min(P.vy, 0); }
  const g = groundAt(P.x, P.z, P.y);
  if (P.ground) { if (g < P.y - 0.65) P.ground = false; else P.y = lerp(P.y, g, 1 - Math.exp(-dt * 22)); }
  if (!P.ground) { P.vy -= (fun && P.vy < 0 && keys.has('Space') ? 6 : 21) * dt; P.y += P.vy * dt; if (P.y <= g && P.vy <= 0) { P.y = g; P.vy = 0; P.ground = true; } }
  // visuals
  human.g.position.set(P.x, P.y, P.z); human.g.rotation.y = P.yaw; human.g.visible = !P.fp;
  animHuman(human, P.speed, dt, P.bike ? 'bike' : P.ground ? 'walk' : 'air');
  if (P.bike) { bikeState.x = P.x; bikeState.z = P.z; bikeState.yaw = P.yaw; for (const w of bike.wheels) w.rotation.x -= P.speed * dt / 0.36; }
  bike.g.position.set(bikeState.x, P.bike ? P.y : groundAt(bikeState.x, bikeState.z, 0.5), bikeState.z); bike.g.rotation.y = bikeState.yaw; bike.g.rotation.z = P.bike ? 0 : 0.16;
  // sallyport
  if (sallyBox) { const lx = (P.x - sallyBox.x) * sallyBox.ux + (P.z - sallyBox.z) * sallyBox.uz, lz = -(P.x - sallyBox.x) * sallyBox.uz + (P.z - sallyBox.z) * sallyBox.ux; sallyCool -= dt; if (Math.abs(lz) < sallyBox.hw && Math.abs(lx) < sallyBox.hl && P.y < 6) { if (!sallySide) sallySide = lx < 0 ? -1 : 1; } else { if (sallySide && Math.abs(lz) < sallyBox.hw + 2 && Math.sign(lx) === -sallySide && sallyCool < 0) { sallyCool = 20; toast(sallySide < 0 ? 'You walked through the Sallyport into the Academic Quad, the way new students do at matriculation.' : 'You walked out through the Sallyport. Campus superstition says students who do that before commencement won’t graduate on time.', 6500); } if (Math.abs(lx) > sallyBox.hl + 0.5 || Math.abs(lz) > sallyBox.hw + 0.5) sallySide = 0; } }
}
function stepCamera(dt) {
  if (P.fp) { const eye = P.bike ? 1.75 : 1.66; camera.position.set(P.x, P.y + eye, P.z); const p = -cam.pitch; camera.rotation.set(0, 0, 0); camera.rotation.order = 'YXZ'; camera.rotation.y = cam.yaw; camera.rotation.x = clamp(p + 0.2, -1.3, 1.3); return; }
  const tx = P.x + Math.cos(cam.yaw) * cam.shoulder, tz = P.z - Math.sin(cam.yaw) * cam.shoulder, ty = P.y + (P.bike ? 1.75 : 1.6);
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), dx = Math.sin(cam.yaw) * cp, dz = Math.cos(cam.yaw) * cp; let d = cam.dist * (P.bike ? 1.25 : 1);
  for (let t = 0.6; t <= d; t += 0.5) { const y = ty + sp * t; if (blocked(tx + dx * t, tz + dz * t, y)) { d = Math.max(0.6, t - 0.6); break; } }
  camera.position.set(tx + dx * d, Math.max(ty + sp * d, 0.35), tz + dz * d); camera.lookAt(tx, ty + 0.1, tz);
}

// ───────────────────────── sky & time
let liveTime = store.get('live', false), manualHour = 13.5, hourNow = 13.5; const sunDir = new THREE.Vector3(), lightDir = new THREE.Vector3(); let envEl = 999, nightK = 0;
function houstonNow() { const d = new Date(); let parts; try { parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(d); } catch (e) { return { clock: d.getHours() + d.getMinutes() / 60, utc: d.getUTCHours() + d.getUTCMinutes() / 60 }; } const g = t => +parts.find(p => p.type === t).value; return { clock: g('hour') + g('minute') / 60 + g('second') / 3600, utc: d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600 }; }
const fmtClock = h => { const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60); return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`; };
function updateSky() {
  const now = houstonNow(); const d = new Date(); const doy = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5);
  const lon = W.origin[1], lat = W.origin[0] * Math.PI / 180; let solar;
  if (liveTime) { hourNow = now.clock; solar = now.utc + lon / 15; } else { hourNow = manualHour; solar = manualHour + (now.utc + lon / 15 - now.clock); }
  const dec = -23.44 * Math.PI / 180 * Math.cos(2 * Math.PI / 365 * (doy + 10)), H = (solar - 12) * 15 * Math.PI / 180;
  const up = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), east = -Math.cos(dec) * Math.sin(H), north = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(H);
  sunDir.set(east, up, -north).normalize(); const el = Math.asin(clamp(up, -1, 1)) * 180 / Math.PI;
  const day = smooth(-6, 8, el), dusk = Math.exp(-(((el - 1) / 8) ** 2)), night = 1 - smooth(-10, -2, el); nightK = night;
  sky.material.uniforms.sunPosition.value.copy(sunDir);
  const sc = C('#ff8a3c').lerp(C('#fff1dc'), smooth(0, 22, el));
  if (el > -2) { lightDir.copy(sunDir); if (lightDir.y < 0.1) { lightDir.y = 0.1; lightDir.normalize(); } csm.lights.forEach((l, i) => { l.color.copy(sc); l.intensity = (shadowsOn || i === 0) ? 4.3 * smooth(-2, 14, el) : 0; }); }
  else { lightDir.copy(sunDir).multiplyScalar(-1); if (lightDir.y < 0.4) { lightDir.y = 0.4; lightDir.normalize(); } csm.lights.forEach((l, i) => { l.color.set('#a9bcff'); l.intensity = (shadowsOn || i === 0) ? 0.9 : 0; }); }
  csm.lightDirection.copy(lightDir).multiplyScalar(-1);
  hemi.intensity = 0.3 + 1.1 * (1 - day); hemi.color.copy(C('#6f86d0').lerp(C('#dbe8ff'), day)); hemi.groundColor.copy(C('#2c3550').lerp(C('#8a8f72'), day));
  const fog = C('#0c1226').lerp(C('#c3d5e6'), day).lerp(C('#e2a77e'), dusk * 0.55); fog.multiplyScalar(0.25 + 0.95 * day); scene.fog.color.copy(fog);
  cloudU.sun.value.copy(sunDir); cloudU.lit.value.copy(C('#1a2038').lerp(C('#ffffff'), day).lerp(C('#ffc08c'), dusk * 0.6)).multiplyScalar(0.3 + 1.15 * day); cloudU.shade.value.copy(C('#0a0e1c').lerp(C('#b9c6d8'), day).lerp(C('#8a6f7a'), dusk * 0.5)).multiplyScalar(0.3 + 0.75 * day);
  stars.material.opacity = night * 0.9; for (const m of glassLitMats) m.emissiveIntensity = night * 7 + dusk * (1 - day) * 2;
  const envK = 0.25 + 0.9 * day; for (const m of litMats) if (!m.userData.envFixed) m.envMapIntensity = (m.userData.envBase || (m.userData.envBase = m.envMapIntensity)) * envK;
  if (Math.abs(el - envEl) > 0.4) { envEl = el; refreshEnv(); }
  const txt = fmtClock(hourNow); $('ctext').textContent = txt; $('csub').textContent = liveTime ? 'Houston time' : manualHour === 13.5 ? 'Daylight view' : 'Time set manually'; $('todv').textContent = txt; if (liveTime) $('tod').value = hourNow; $('live').checked = liveTime;
  const tn = $('timenote'); if (tn) tn.firstChild.textContent = liveTime ? `Live Houston time, ${fmtClock(now.clock)}. ` : `Daylight view at ${txt} · Houston time is ${fmtClock(now.clock)}. `; const tb = $('timebtn'); if (tb) tb.textContent = liveTime ? 'Use daylight view' : 'Use live time';
}

// ───────────────────────── HUD: toast, zone, near, minimap, map
let toastT = 0; function toast(t, ms = 3000) { const e = $('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('show'), ms); }
let bannerT = 0; function banner(t) { const e = $('banner'); e.textContent = t.toUpperCase(); e.classList.add('show'); clearTimeout(bannerT); bannerT = setTimeout(() => e.classList.remove('show'), 3200); }
function updateZone() {
  let z = ''; for (const o of zones) { if (o.p ? (P.x >= o.bb[0] && P.x <= o.bb[2] && P.z >= o.bb[1] && P.z <= o.bb[3] && pip(P.x, P.z, o.p)) : Math.hypot(P.x - o.c[0], P.z - o.c[1]) < o.r) { z = o.n; break; } }
  if (!z) z = pip(P.x, P.z, W.campus) ? 'Rice University' : 'Houston';
  if (z !== lastZone) { lastZone = z; $('zone').textContent = z; if (z !== 'Houston') banner(z); }
  // nearest named thing
  let best = null, bd = 1e9; for (const b of namedB) { const d0 = Math.hypot(b.x - P.x, b.z - P.z); if (d0 > 160) continue; closest.d = 1e9; closestOnRing(P.x, P.z, b.b.p, closest); const d = inB(b.b, P.x, P.z) ? 0 : Math.sqrt(closest.d); if (d < bd) { bd = d; best = b; } }
  let label = '', sub = ''; if (best && bd < 14) label = best.n;
  for (const p of W.pois) { const d = Math.hypot(p.c[0] - P.x, p.c[1] - P.z); if (d < (p.k === 'sky' ? 22 : 9)) { label = p.n; sub = p.a ? p.a : ''; if (p.k === 'campanile') sub = '125 feet · 1912'; if (p.k === 'willy') sub = 'Sculpted by John Angel'; break; } }
  $('near').firstElementChild.textContent = label; $('near').lastElementChild.textContent = sub;
  const pr = $('prompt'); const nb = Math.hypot(P.x - bikeState.x, P.z - bikeState.z) < 3; if (!isTouch && (P.bike || nb)) { pr.innerHTML = `<kbd>E</kbd>${P.bike ? 'Get off bike' : 'Ride bike'}`; pr.classList.remove('hidden'); } else pr.classList.add('hidden');
}
let mapImg = null, WB = [-1000, -1000, 1000, 1000]; const MS = 1; // px per metre
function renderMap() {
  const c = document.createElement('canvas'); const w = WB[2] - WB[0], h = WB[3] - WB[1]; c.width = Math.ceil(w * MS); c.height = Math.ceil(h * MS); const g = c.getContext('2d'); g.fillStyle = '#b7c3a2'; g.fillRect(0, 0, c.width, c.height); g.setTransform(MS, 0, 0, MS, -WB[0] * MS, -WB[1] * MS);
  const path = (a, close) => { g.beginPath(); for (let i = 0; i < a.length; i += 2) i ? g.lineTo(a[i], a[i + 1]) : g.moveTo(a[i], a[i + 1]); if (close) g.closePath(); };
  const fill = (arr, col, get = x => x) => { g.fillStyle = col; for (const a of arr) { path(get(a), true); g.fill(); } };
  g.fillStyle = '#c9d6ae'; path(W.campus, true); g.fill();
  fill(W.areas.grass, '#a6cd8b'); fill(W.areas.garden, '#98c680'); fill(W.areas.wood, '#86b877'); fill(W.areas.parking, '#b9bbbe'); fill(W.areas.pitch, '#7dbb6c', o => o.p); fill(W.areas.court, '#6f97bd', o => o.p); fill(W.areas.track, '#c9826c'); fill(W.areas.water, '#7fb5d0'); fill(W.areas.pool, '#8fd0e6');
  g.lineCap = g.lineJoin = 'round'; for (const k of [0, 1]) { g.strokeStyle = k ? '#fbfaf6' : '#e9e7e1'; for (const r of W.roads) if (r.k === k) { g.lineWidth = r.w; path(r.p); g.stroke(); } }
  fill(W.paved, '#efe8d8'); g.strokeStyle = '#f3ecdc'; for (const p of W.paths) { g.lineWidth = Math.max(1.6, p.w); path(p.p); g.stroke(); }
  for (const b of W.buildings) { if (b.k === 'canopy') continue; g.fillStyle = b.k === 'stand' ? '#a9b0ba' : b.on ? '#c98f76' : '#a9a7a2'; path(b.p, true); for (const q of b.q) { g.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 2) g.lineTo(q[i], q[i + 1]); g.closePath(); } g.fill('evenodd'); }
  g.strokeStyle = 'rgba(0,32,91,.55)'; g.lineWidth = 2; g.setLineDash([8, 6]); path(W.campus, true); g.stroke(); g.setLineDash([]);
  mapImg = c;
}
const mctx = $('minimap').getContext('2d');
function drawMini() {
  const S = 264, sc = 1.15; mctx.save(); mctx.clearRect(0, 0, S, S); mctx.beginPath(); mctx.arc(S / 2, S / 2, S / 2, 0, 6.3); mctx.clip(); mctx.translate(S / 2, S / 2); if (!northUp) mctx.rotate(cam.yaw); mctx.scale(sc, sc); mctx.drawImage(mapImg, (WB[0] - P.x) * MS, (WB[1] - P.z) * MS, mapImg.width, mapImg.height);
  mctx.fillStyle = 'rgba(255,255,255,.9)'; for (const n of npcs) if (n.h.g.visible) { mctx.beginPath(); mctx.arc(n.h.g.position.x - P.x, n.h.g.position.z - P.z, 1.6, 0, 6.3); mctx.fill(); }
  if (!P.bike) { mctx.fillStyle = '#00205b'; mctx.beginPath(); mctx.arc(bikeState.x - P.x, bikeState.z - P.z, 2.4, 0, 6.3); mctx.fill(); }
  mctx.restore(); mctx.save(); mctx.translate(S / 2, S / 2); mctx.rotate(northUp ? -P.yaw : cam.yaw - P.yaw); mctx.fillStyle = '#fff'; mctx.strokeStyle = '#00205b'; mctx.lineWidth = 2.5; mctx.beginPath(); mctx.moveTo(0, -11); mctx.lineTo(7.5, 8); mctx.lineTo(0, 4); mctx.lineTo(-7.5, 8); mctx.closePath(); mctx.fill(); mctx.stroke(); mctx.restore();
  if (!northUp) { mctx.save(); mctx.translate(S / 2, S / 2); mctx.rotate(cam.yaw); mctx.fillStyle = '#fff'; mctx.font = '600 17px Inter,sans-serif'; mctx.textAlign = 'center'; mctx.shadowColor = 'rgba(0,0,0,.7)'; mctx.shadowBlur = 4; mctx.fillText('N', 0, -S / 2 + 22); mctx.restore(); }
}
let mapView = null;
function openMap() {
  mode = 'map'; exitLock(); $('mapdlg').classList.remove('hidden'); const cv = $('bigmap'); const pad = 60; const cb = bbox(W.campus); const x0 = cb[0] - pad, z0 = cb[1] - pad, w = cb[2] - cb[0] + pad * 2, h = cb[3] - cb[1] + pad * 2; const k = 0.9; cv.width = Math.round(w * k); cv.height = Math.round(h * k); const g = cv.getContext('2d');
  g.drawImage(mapImg, (x0 - WB[0]) * MS, (z0 - WB[1]) * MS, w * MS, h * MS, 0, 0, cv.width, cv.height); mapView = { x0, z0, k };
  g.textAlign = 'center'; g.textBaseline = 'middle'; const placed = []; const put = (t, x, y, font, col) => { g.font = font; const tw = g.measureText(t).width + 8; const bx = [x - tw / 2, y - 8, x + tw / 2, y + 8]; if (placed.some(p => !(bx[2] < p[0] || bx[0] > p[2] || bx[3] < p[1] || bx[1] > p[3]))) return; placed.push(bx); g.lineWidth = 3.5; g.strokeStyle = 'rgba(255,255,255,.85)'; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); };
  const X = x => (x - x0) * k, Y = z => (z - z0) * k;
  for (const c of W.colleges) put(c.n, X(c.c[0]), Y(c.c[1]), '600 12.5px Inter,sans-serif', '#00205b');
  for (const b of namedB.slice().sort((a, b) => b.a - a.a)) { if (b.a < 700) continue; put(b.n.length > 30 ? b.n.slice(0, 28) + '…' : b.n, X(b.x), Y(b.z), '500 11px Inter,sans-serif', '#3a2a22'); }
  for (const z of W.named) put(z.n, X(z.c[0]), Y(z.c[1]), 'italic 500 11px Inter,sans-serif', '#2f6b3a');
  g.save(); g.translate(X(P.x), Y(P.z)); g.rotate(-P.yaw); g.beginPath(); g.arc(0, 0, 20, 0, 6.3); g.fillStyle = 'rgba(230,195,106,.35)'; g.fill(); g.fillStyle = '#e6c36a'; g.strokeStyle = '#00205b'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -17); g.lineTo(11, 12); g.lineTo(0, 6); g.lineTo(-11, 12); g.closePath(); g.fill(); g.stroke(); g.restore();
}
$('bigmap').addEventListener('click', e => { const cv = $('bigmap'), r = cv.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width * cv.width / mapView.k + mapView.x0, z = (e.clientY - r.top) / r.height * cv.height / mapView.k + mapView.z0; if (crawl.active) { endCrawl(false); toast('College crawl cancelled. Teleporting would be cheating.', 3500); } teleport(x, z); closeDialogs(); });
function teleport(x, z) { if (P.bike) toggleBike(); const t = { x, z }; for (let i = 0; i < 4; i++) collide(t, 0, 0.6); P.x = t.x; P.z = t.z; P.y = 0; P.vy = 0; P.ground = true; P.speed = 0; }
function exitLock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { } }
function closeDialogs() { for (const id of ['mapdlg', 'settings', 'chardlg']) $(id).classList.add('hidden'); if (mode !== 'load') { mode = playing ? 'play' : 'title'; $('title').classList.toggle('hidden', playing); } canvas.focus(); keys.clear(); }
function openSettings() { mode = 'menu'; exitLock(); $('settings').classList.remove('hidden'); }
$('gear').onclick = openSettings; $('mapbtn').onclick = openMap; $('mapclose').onclick = closeDialogs; $('resume').onclick = closeDialogs;
$('totitle').onclick = () => { playing = false; closeDialogs(); mode = 'title'; $('hud').classList.add('hidden'); $('title').classList.remove('hidden'); };
$('live').onchange = e => { liveTime = e.target.checked; store.set('live', liveTime); updateSky(); }; $('timebtn').onclick = () => { liveTime = !liveTime; store.set('live', liveTime); updateSky(); }; $('tod').oninput = e => { liveTime = false; store.set('live', false); manualHour = +e.target.value; updateSky(); };
$('fun').onchange = e => { fun = e.target.checked; if (fun) toast('Jetpack on. Hold Space to fly, let go to drop.', 3500); }; $('shadows').onchange = applyQuality; $('quality').value = quality; $('quality').onchange = e => { quality = e.target.value; store.set('quality', quality); autoQ = false; applyQuality(); };
for (const id of ['settings', 'chardlg', 'mapdlg']) $(id).addEventListener('mousedown', e => { if (e.target === $(id)) closeDialogs(); });

// customize
function swatches(id, list, key) { const el = $(id); el.innerHTML = ''; for (const c of list) { const b = document.createElement('button'); b.style.background = c; b.setAttribute('aria-label', key + ' ' + c); b.className = look[key] === c ? 'on' : ''; b.onclick = () => { look[key] = c; refreshChar(); }; el.appendChild(b); } }
function refreshChar() { swatches('skinsw', SKIN, 'skin'); swatches('hairsw', HAIR, 'hair'); swatches('clothsw', CLOTH, 'cloth'); for (const b of $('topseg').children) b.className = b.dataset.v === look.top ? 'on' : ''; $('pname').value = look.name; if (human) human.apply(look); store.set('look', look); }
for (const b of $('topseg').children) b.onclick = () => { look.top = b.dataset.v; refreshChar(); };
$('pname').oninput = e => { look.name = e.target.value.slice(0, 18); store.set('look', look); };
$('custom').onclick = () => { $('title').classList.add('hidden'); $('chardlg').classList.remove('hidden'); refreshChar(); };
$('creset').onclick = () => { look = Object.assign({}, DEF); refreshChar(); }; $('cdone').onclick = closeDialogs;

// college crawl
const crawl = { active: false, t: 0, done: new Set() };
function startCrawl() { crawl.active = true; crawl.t = 0; crawl.done.clear(); const ul = $('clist'); ul.innerHTML = ''; for (const c of W.colleges) { const li = document.createElement('li'); li.textContent = c.n.replace(' College', ''); li.dataset.n = c.n; ul.appendChild(li); } $('crawl').classList.remove('hidden'); $('crawlbtn').classList.add('hidden'); const best = store.get('best', null); toast(`College crawl: touch all ${W.colleges.length} residential colleges as fast as you can.` + (best ? ` Your best: ${fmtT(best)}.` : ''), 4500); }
function endCrawl(won) { crawl.active = false; $('crawl').classList.add('hidden'); $('crawlbtn').classList.remove('hidden'); if (won) { const best = store.get('best', null); const rec = !best || crawl.t < best; if (rec) store.set('best', crawl.t); toast(`All ${W.colleges.length} colleges in ${fmtT(crawl.t)}.` + (rec ? ' New personal best.' : ` Best: ${fmtT(best)}.`), 7000); } }
const fmtT = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
function stepCrawl(dt) { if (!crawl.active) return; crawl.t += dt; $('ctime').textContent = fmtT(crawl.t); for (const c of W.colleges) { if (crawl.done.has(c.n)) continue; if (Math.hypot(P.x - c.c[0], P.z - c.c[1]) < c.r) { crawl.done.add(c.n); for (const li of $('clist').children) if (li.dataset.n === c.n) li.className = 'done'; banner(c.n); if (crawl.done.size === W.colleges.length) endCrawl(true); } } }
$('crawlbtn').onclick = () => { startCrawl(); canvas.focus(); }; $('cquit').onclick = () => endCrawl(false);

// ───────────────────────── flow
let playing = false;
function startPlay() { playing = true; mode = 'play'; $('title').classList.add('hidden'); $('hud').classList.remove('hidden'); canvas.focus(); lastZone = ''; if (!store.get('seen', false)) { store.set('seen', true); toast(isTouch ? 'Drag left side to move, right side to look.' : 'WASD to move, drag the mouse to look, E to ride your bike. Double-click to lock the mouse.', 6000); } }
$('play').onclick = startPlay;

let autoQ = store.get('quality', null) == null, slowT = 0, perfT = 0;
function perfWatch(dt) { if (!autoQ || quality === 'low' || mode !== 'play') return; perfT += dt; if (perfT < 4) return; if (dt > 1 / 24) slowT += dt; else slowT = Math.max(0, slowT - dt * 0.5); if (slowT > 2.5) { slowT = 0; perfT = 0; quality = quality === 'high' ? 'medium' : 'low'; $('quality').value = quality; applyQuality(); toast('Graphics quality lowered to ' + quality + ' to keep things smooth. You can change it in settings.', 4500); } }
let last = performance.now(), acc025 = 0, fpsN = 0, fpsT = 0, skyT = 99, titleA = 0.6;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.05, (now - last) / 1000); last = now;
  skyT += dt; if (skyT > (liveTime ? 20 : 1e9)) { skyT = 0; updateSky(); }
  if (mode === 'play') { stepPlayer(dt); stepCrawl(dt); stepCamera(dt); acc025 += dt; if (acc025 > 0.2) { acc025 = 0; updateZone(); } drawMini(); }
  else if (mode === 'title' || mode === 'load') { titleA += dt * 0.035; const S = W.sally, cx = S.c[0], cz = S.c[1]; const a = Math.atan2(-S.u[1], -S.u[0]) + Math.sin(titleA) * 0.9; camera.position.set(cx + Math.cos(a) * 150, 46 + Math.sin(titleA * 1.7) * 8, cz + Math.sin(a) * 150); camera.lookAt(cx + S.u[0] * 30, 12, cz + S.u[1] * 30); if (human) { human.g.position.set(P.x, 0, P.z); human.g.rotation.y = P.yaw; bike.g.position.set(bikeState.x, 0, bikeState.z); bike.g.rotation.y = bikeState.yaw; bike.g.rotation.z = 0.16; } }
  if (mode !== 'load') stepNPCs(dt);
  for (const j of dyn.fountains) j.scale.y = 1 + Math.sin(now * 0.006 + j.id) * 0.12;
  leafTime.value = now * 0.001; cloudU.t.value = now * 0.001; for (const t of waterTex) t.offset.set(now * 0.00002, now * 0.000013); clouds.position.x = camera.position.x; clouds.position.z = camera.position.z;
  camera.updateMatrixWorld(); csm.update();
  if (quality === 'low') renderer.render(scene, camera); else composer.render(dt);
  perfWatch(dt);
  if (showFps) { fpsN++; fpsT += dt; if (fpsT > 0.5) { $('fps').textContent = Math.round(fpsN / fpsT) + ' fps · ' + renderer.info.render.triangles.toLocaleString() + ' tris'; fpsN = fpsT = 0; } }
}

(async function main() {
  try {
    setLoad(0.05, 'Loading campus…'); const res = await fetch('./world.json'); if (!res.ok) throw new Error('world.json ' + res.status); W = await res.json();
    setLoad(0.2, 'Mowing the quads…'); let b = [1e9, 1e9, -1e9, -1e9]; for (const o of W.buildings) { const q = bbox(o.p); b = [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])]; } WB = [Math.floor(b[0]) - 20, Math.floor(b[1]) - 20, Math.ceil(b[2]) + 20, Math.ceil(b[3]) + 20];
    await nextFrame(); await buildWorld(); setLoad(0.9, 'Drawing the map…'); await nextFrame(); renderMap(); initPlayer(); initNPCs(); setLoad(0.95, 'Loading textures…'); await Promise.race([texturesReady, new Promise(r => setTimeout(r, 15000))]); applyQuality(); updateSky(); refreshChar();
    setLoad(1, 'Ready'); mode = 'title'; requestAnimationFrame(frame);
    setTimeout(() => { $('loading').style.opacity = 0; $('title').classList.remove('hidden'); setTimeout(() => $('loading').classList.add('hidden'), 650); }, 150);
    window.__rice = { sim: (ks, sec) => { keys.clear(); ks.forEach(k => keys.add(k)); for (let i = 0; i < sec * 60; i++) { stepPlayer(1 / 60); stepCrawl(1 / 60); } keys.clear(); updateZone(); }, toggleBike, look: (x, z, yaw, pitch, dist, y) => { P.x = x; P.z = z; P.y = y || 0; P.ground = !y; P.vy = 0; if (yaw != null) { cam.yaw = yaw; P.yaw = yaw; } if (pitch != null) cam.pitch = pitch; if (dist) cam.dist = dist; }, P, cam, W, B, teleport, startPlay, groundAt, sunDir, renderer, setTime: h => { liveTime = false; manualHour = h; updateSky(); }, setQuality: q => { quality = q; autoQ = false; applyQuality(); }, csm, scene };
  } catch (e) { console.error(e); $('loadmsg').textContent = 'Could not load the campus: ' + e.message; }
})();
