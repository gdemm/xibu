// 霓虹湾画风：卡通分层光照 + 蓝紫色长阴影 + 人物黑描边（原创实现，参考明亮漫画风）
import * as THREE from 'three';

let grad = null;
function gradTex() {
  if (grad) return grad;
  const d = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);   // 三阶：暗 / 中 / 亮
  grad = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat); grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  return grad;
}
const cache = new Map();
function toonOf(m) {
  if (!m || m.isMeshToonMaterial || m.isMeshBasicMaterial || m.isShaderMaterial || m.isPointsMaterial || m.isLineBasicMaterial) return m;
  if (!(m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial)) return m;
  let t = cache.get(m); if (t) return t;
  t = new THREE.MeshToonMaterial({ color: m.color, map: m.map || null, emissive: m.emissive || 0, emissiveMap: m.emissiveMap || null, emissiveIntensity: m.emissiveIntensity ?? 1,
    vertexColors: m.vertexColors, transparent: m.transparent, opacity: m.opacity, side: m.side, alphaTest: m.alphaTest, depthWrite: m.depthWrite, fog: m.fog !== false, gradientMap: gradTex() });
  t.name = m.name; t.userData = m.userData; if (m.polygonOffset) { t.polygonOffset = true; t.polygonOffsetFactor = m.polygonOffsetFactor; t.polygonOffsetUnits = m.polygonOffsetUnits; }
  cache.set(m, t); return t;
}
const _b = new THREE.Box3(), _s = new THREE.Vector3();
function outline(o) {
  // 反向外壳描边：只给人物（蒙皮网格）。共用骨骼，沿法线外扩
  if (o.userData.olDone || !o.isSkinnedMesh) return; o.userData.olDone = true;
  const mat = new THREE.MeshBasicMaterial({ color: 0x1a1030, side: THREE.BackSide, fog: true });
  mat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n { vec3 nV = normalize(normalMatrix * normal); gl_Position.xy += normalize(nV.xy + 1e-5) * 0.009 * gl_Position.w; }'); };   // 屏幕空间等宽描边
  const h = new THREE.SkinnedMesh(o.geometry, mat); h.bind(o.skeleton, o.bindMatrix); h.userData.olDone = true; h.userData.toon = true;
  h.frustumCulled = o.frustumCulled; h.castShadow = false; h.receiveShadow = false; h.renderOrder = o.renderOrder;
  o.add(h); h.position.set(0, 0, 0); h.quaternion.identity(); h.scale.set(1, 1, 1);
  h.onBeforeRender = () => { h.visible = o.visible; };
}
function convert(o, shadows) {
  if (!o.isMesh || o.userData.toon) return; o.userData.toon = true;
  o.material = Array.isArray(o.material) ? o.material.map(toonOf) : toonOf(o.material);
  if (!shadows) return;
  o.receiveShadow = true;
  const g = o.geometry; const m0 = Array.isArray(o.material) ? o.material[0] : o.material;
  if (!g || !m0 || !m0.isMeshToonMaterial) { o.castShadow = false; return; }   // 天空、霓虹、发光牌不投影
  if (!g.boundingBox) g.computeBoundingBox(); o.updateWorldMatrix(true, false);
  _b.copy(g.boundingBox); if (!o.isInstancedMesh) _b.applyMatrix4(o.matrixWorld); _b.getSize(_s);
  // 平的东西（地面、道路、斑马线）和远处天际线、云不投影
  o.castShadow = _s.y > 0.25 && (o.isInstancedMesh || _b.max.y < 40) && !(m0.transparent && m0.opacity < 0.6);
}
export function setupToon(scene, renderer, env, quality) {
  const shadows = quality !== 'low';
  renderer.shadowMap.enabled = shadows; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = true;
  const sun = env.sun;
  if (shadows) {
    sun.castShadow = true; const s = quality === 'high' ? 2048 : 1024; sun.shadow.mapSize.set(s, s);
    const c = sun.shadow.camera; c.left = c.bottom = -42; c.right = c.top = 42; c.near = 1; c.far = 220; c.updateProjectionMatrix();
    sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.09; scene.add(sun.target);
  }
  const T = { renderer, scene, shadows, sun, t: 0, dir: new THREE.Vector3(-0.55, 1, 0.42).normalize() };
  scene.traverse(o => convert(o, shadows));
  return T;
}
export function updateToon(T, dt, focus) {
  if (!T) return;
  T.t -= dt; if (T.t <= 0) { T.t = 0.5; T.scene.traverse(o => { convert(o, T.shadows); }); }   // 新出现的人、车、道具
  if (T.shadows && focus) {   // 阴影跟着玩家走；太阳方向固定成斜射，影子拉长
    if (Math.abs(T.sun.position.y - (T.lastY ?? -1)) > 1e-3) T.baseY = T.sun.position.y;
    const y = Math.max(0.35, (T.baseY ?? 60) / 80);
    T.sun.target.position.set(Math.round(focus.x), 0, Math.round(focus.z));
    T.sun.position.set(T.sun.target.position.x - 70 * 0.62, 70 * y, T.sun.target.position.z + 70 * 0.48);
    T.lastY = T.sun.position.y; T.sun.target.updateMatrixWorld();
  }
}
