// 人物：程序生成的潮玩滑手（humans.js）+ KayKit CC0 动作（anims2.glb）
// 下半身用走/跑/待机动作混合，上半身空手跟着摆臂，持枪时用两骨 IK 把双手放到枪上。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { buildHuman, HUMAN_PROP as PR } from './humans.js?v=10';

const A = { base: null, clips: {}, looks: {}, height: 1, gait: {} };
const UPPER = new Set(['spine', 'chest', 'head', 'upperarml', 'lowerarml', 'wristl', 'handl', 'handslotl', 'upperarmr', 'lowerarmr', 'wristr', 'handr', 'handslotr']);
const ARMS = new Set(['upperarml', 'lowerarml', 'wristl', 'handl', 'upperarmr', 'lowerarmr', 'wristr', 'handr']);
const sub = (clip, keep, name) => { const c = clip.clone(); c.name = name; c.tracks = c.tracks.filter(t => keep(t.name.split('.')[0]) && !(t.name.startsWith('hips.position') && false)); return c; };
export const TARGET_H = 1.78;   // 人物身高（米）

export async function loadActors(ids) {
  const L = new GLTFLoader();
  const [fig, an] = await Promise.all([L.loadAsync('./assets/chars2/ActionFigure.glb'), L.loadAsync('./assets/chars2/anims2.glb')]);
  A.base = fig.scene;
  const by = Object.fromEntries(an.animations.map(a => [a.name, a]));
  // 下半身只要腿和臀；上半身空手摆臂
  A.clips.idle = by.idle; A.clips.walk = by.walk; A.clips.run = by.sprint; A.clips.die = by.die; A.clips.drive = by.drive; A.clips.fall = by.fall; A.clips.cheer = by.cheer;
  for (const id of ids) {
    const sc = SkeletonUtils.clone(A.base); buildHuman(id, sc);
    sc.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    A.looks[id] = sc;
  }
  // 量身高：待机姿势下头顶
  const probe = SkeletonUtils.clone(A.looks[ids[0]]);
  const mx = new THREE.AnimationMixer(probe); mx.clipAction(A.clips.idle).play(); mx.update(0);
  const bones = {}; probe.traverse(o => { if (o.isBone) bones[o.name] = o; });
  applyProps(bones); probe.updateMatrixWorld(true); probe.traverse(o => { if (o.isSkinnedMesh) o.skeleton.update(); });
  const box = new THREE.Box3().setFromObject(probe, true);
  A.scale = TARGET_H / (box.max.y - box.min.y || 1); A.footY = box.min.y;   // 长腿缩放后脚底低于原点，要抬回地面
  return A;
}
function applyProps(b) {
  b.head.scale.setScalar(PR.head); b.upperlegl.scale.setScalar(PR.leg); b.upperlegr.scale.setScalar(PR.leg);
  b.upperarml.scale.setScalar(PR.arm); b.upperarmr.scale.setScalar(PR.arm);
}

export class Actor {
  constructor(look) {
    this.look = look;
    this.root = new THREE.Group();                 // 位置 + 朝向（世界）
    this.model = SkeletonUtils.clone(A.looks[look]);
    this.model.scale.setScalar(A.scale); this.baseY = this.model.position.y = -A.footY * A.scale;
    this.root.add(this.model);
    this.bones = {}; this.model.traverse(o => { if (o.isBone) this.bones[o.name] = o; if (o.isSkinnedMesh) this.mesh = o; });
    this.legP = { l: this.bones.upperlegl.position.clone(), r: this.bones.upperlegr.position.clone() };
    this.rest = {}; for (const n of ['upperlegl', 'upperlegr', 'lowerlegl', 'lowerlegr', 'lowerarml', 'lowerarmr']) this.rest[n] = this.bones[n].quaternion.clone();
    this.mixer = new THREE.AnimationMixer(this.model);
    this.act = {};
    for (const k of ['idle', 'walk', 'run', 'die', 'drive', 'fall', 'cheer']) { const a = this.mixer.clipAction(A.clips[k]); a.play(); a.setEffectiveWeight(0); this.act[k] = a; }
    this.act.idle.setEffectiveWeight(1); this.act.die.setLoop(THREE.LoopOnce, 1); this.act.die.clampWhenFinished = true;
    this.act.walk.timeScale = 0; this.act.run.timeScale = 0;
    this.phase = Math.random(); this.speed = 0; this.moveK = 0; this.runK = 0; this.aimK = 0; this.dead = false; this.deadT = 0; this.seat = false; this.air = 0;
    this.yaw = 0; this.aimPitch = 0; this.flinch = 0; this.kick = 0;
    this.gun = makePistol(); this.gun.visible = false; this.bones.handr.add(this.gun);
  }
  // o: { speed(m/s 地面速度), armed, aim, seat, air, dt }
  update(dt, o) {
    const ease = (c, t, r) => c + (t - c) * (1 - Math.exp(-r * dt));
    this.root.rotation.y = this.yaw;
    if (this.dead) {
      this.deadT += dt; for (const k in this.act) this.act[k].setEffectiveWeight(k === 'die' ? 1 : 0);
      this.mixer.update(dt * 1.1); this.post(dt, o, true); return;
    }
    const sp = o.speed || 0;
    this.moveK = ease(this.moveK, sp > 0.3 ? 1 : 0, 10);
    this.runK = ease(this.runK, sp > 3.6 ? 1 : 0, 7);
    this.aimK = ease(this.aimK, o.armed ? 1 : 0, o.armed ? 14 : 6);
    this.air = ease(this.air, o.air ? 1 : 0, 10);
    const seat = !!o.seat;
    const mk = this.moveK * (1 - this.air), wRun = mk * this.runK, wWalk = mk - wRun;
    const wFall = this.air * (seat ? 0 : 1);
    this.act.cheer.setEffectiveWeight(o.handsUp ? 1 : 0);
    if (o.handsUp) { for (const k of ['idle', 'walk', 'run', 'fall', 'drive']) this.act[k].setEffectiveWeight(0); }
    else if (seat) { this.act.drive.setEffectiveWeight(1); this.act.idle.setEffectiveWeight(0); this.act.walk.setEffectiveWeight(0); this.act.run.setEffectiveWeight(0); this.act.fall.setEffectiveWeight(0); }
    else { this.act.drive.setEffectiveWeight(0); this.act.idle.setEffectiveWeight(Math.max(0, 1 - mk - wFall)); this.act.walk.setEffectiveWeight(wWalk); this.act.run.setEffectiveWeight(wRun); this.act.fall.setEffectiveWeight(wFall); }
    // 步频跟着地面速度走，避免滑步（长腿：一步走得更远）
    const stride = 1.55 + 0.9 * this.runK;                 // 每个循环前进的米数（量过后调的）
    const cps = mk > 0.02 ? Math.max(0.6, sp) / (stride * (1 + this.runK * 0.33)) : 0;
    this.phase = (this.phase + cps * dt) % 1;
    this.act.walk.time = this.phase * A.clips.walk.duration; this.act.run.time = this.phase * A.clips.run.duration;
    this.mixer.update(dt);
    this.post(dt, o, false);
  }
  post(dt, o, dead) {
    const b = this.bones;
    applyProps(b);
    b.upperlegl.position.copy(this.legP.l); b.upperlegr.position.copy(this.legP.r);
    if (dead) return;
    // 长腿：腿和小臂的摆幅按比例收小，跑步时放开一些
    if (!o.seat) {
      const sw = PR.swing + (0.8 - PR.swing) * this.runK;
      for (const n of ['upperlegl', 'upperlegr', 'lowerlegl', 'lowerlegr']) damp(b[n], this.rest[n], sw);
      for (const n of ['lowerarml', 'lowerarmr']) damp(b[n], this.rest[n], PR.elbow);
      // 原走路动画上身前倾太多：脊柱往回扶直一点
      rotModel(this, b.spine, _x.set(1, 0, 0), -0.19 * this.runK * this.moveK);   // 只有跑步动作前倾太多；慢走动作本身是直的
    }
    // 走路更像真人：看两只脚谁在前 → 手臂反向摆、肩膀反向扭、步子分开时身体略低（上下起伏）
    this.gaitS = 0;
    if (!o.seat && this.moveK > 0.05) {
      this.root.updateMatrixWorld(true);
      const fw = _f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      const h = b.hips.getWorldPosition(_a), fl = b.footl.getWorldPosition(_b2).sub(h).dot(fw), fr = b.footr.getWorldPosition(_c).sub(h).dot(fw);
      const s = Math.max(-1, Math.min(1, (fr - fl) / (TARGET_H * 0.42))), mk = this.moveK * (1 - this.air);
      this.gaitS = s * mk;
      rotModel(this, b.spine, _y.set(0, 1, 0), -s * 0.11 * mk);          // 右脚在前 → 左肩在前
      rotModel(this, b.head, _y.set(0, 1, 0), s * 0.08 * mk);            // 头保持朝前
      this.model.position.y = this.baseY - 0.035 * Math.abs(s) * mk * (1 - 0.6 * this.runK);
    } else this.model.position.y = this.baseY;
    // 受击抖一下
    if (this.flinch > 0) { this.flinch = Math.max(0, this.flinch - dt * 5); rotModel(this, b.chest, _x.set(1, 0, 0), -this.flinch * 0.35); }
    if (o.seat) { this.gun.visible = false; this.handsOnWheel(); return; }
    if (o.handsUp) { this.gun.visible = false; return; }
    const arm = this.aimK;
    if (arm < 0.98) {   // 空手：上臂收回身体两侧（原动画是短手臂比例）
      const a = -(0.62 + 0.08 * this.moveK) * (1 - arm);
      rotModel(this, b.upperarml, _z.set(0, 0, 1), a); rotModel(this, b.upperarmr, _z.set(0, 0, 1), -a);
      // 手臂跟对侧腿反向摆（跑步摆得更大），小臂前摆时多弯一点
      const sw = this.gaitS * (0.24 + 0.26 * this.runK) * (1 - arm);
      rotModel(this, b.upperarml, _x.set(1, 0, 0), -sw); rotModel(this, b.upperarmr, _x.set(1, 0, 0), sw);
      rotModel(this, b.lowerarml, _x.set(1, 0, 0), -Math.max(0, sw) * 0.6); rotModel(this, b.lowerarmr, _x.set(1, 0, 0), -Math.max(0, -sw) * 0.6);
    }
    this.gun.visible = !!o.armed;
    if (arm > 0.02) this.aimPose(arm);
  }
  // 持枪：双手在胸前握枪，枪口朝瞄准方向（俯仰跟着 aimPitch）
  aimPose(k) {
    const b = this.bones, m = this.model;
    m.updateMatrixWorld(true);
    const sh = b.upperarmr.getWorldPosition(_a), shl = b.upperarml.getWorldPosition(_b2);
    const mid = _c.addVectors(sh, shl).multiplyScalar(0.5);
    const fwd = _f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const pitch = this.aimPitch - this.kick * 0.25;
    const dir = _d.set(fwd.x * Math.cos(pitch), Math.sin(pitch), fwd.z * Math.cos(pitch)).normalize();
    const reach = TARGET_H * 0.34;
    const grip = _g.copy(mid).addScaledVector(dir, reach).add(_t.set(0, -0.06, 0)).addScaledVector(_r.set(-fwd.z, 0, fwd.x), 0.02);
    const right = _r.set(-fwd.z, 0, fwd.x);          // 人物左手边 = +right？（朝向 fwd 时右手在 -right）
    ik(this, b.upperarmr, b.lowerarmr, b.wristr, grip, _p.copy(sh).addScaledVector(right, -0.4).add(_t.set(0, -0.5, 0)), k);
    const gl = _gl.copy(grip).addScaledVector(dir, -0.03).addScaledVector(right, 0.05).add(_t.set(0, -0.03, 0));
    ik(this, b.upperarml, b.lowerarml, b.wristl, gl, _p.copy(shl).addScaledVector(right, 0.4).add(_t.set(0, -0.5, 0)), k);
    // 枪：放在右手里，枪口朝 dir
    m.updateMatrixWorld(true);
    const g = this.gun; g.scale.setScalar(1.35 / b.handr.getWorldScale(_t).x);
    const hq = b.handr.getWorldQuaternion(_q1).invert();
    _q2.setFromUnitVectors(_t.set(0, 0, 1), dir); g.quaternion.copy(hq).multiply(_q2);
    g.position.set(0, 0, 0);
  }
  handsOnWheel() {
    const b = this.bones; this.model.updateMatrixWorld(true);
    const fwd = _f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), right = _r.set(-fwd.z, 0, fwd.x);
    const sh = b.upperarmr.getWorldPosition(_a), shl = b.upperarml.getWorldPosition(_b2);
    const mid = _c.addVectors(sh, shl).multiplyScalar(0.5).addScaledVector(fwd, TARGET_H * 0.25).add(_t.set(0, -0.18, 0));
    const steer = this.steer || 0;
    ik(this, b.upperarmr, b.lowerarmr, b.wristr, _g.copy(mid).addScaledVector(right, -0.16).add(_t.set(0, steer * 0.06, 0)), _p.copy(sh).addScaledVector(right, -0.5).add(_t.set(0, -0.4, 0)), 1);
    ik(this, b.upperarml, b.lowerarml, b.wristl, _gl.copy(mid).addScaledVector(right, 0.16).add(_t.set(0, -steer * 0.06, 0)), _p.copy(shl).addScaledVector(right, 0.5).add(_t.set(0, -0.4, 0)), 1);
  }
  die() { if (this.dead) return; this.dead = true; this.deadT = 0; this.act.die.reset(); this.act.die.play(); this.gun.visible = false; }
  revive() { this.dead = false; this.act.die.stop(); this.act.die.play(); this.act.die.setEffectiveWeight(0); this.act.die.reset(); this.act.die.setLoop(THREE.LoopOnce, 1); }
  // 命中判定用：胸口和头的世界坐标
  hitSpheres() {
    const b = this.bones; const c = b.chest.getWorldPosition(new THREE.Vector3()); const h = b.head.getWorldPosition(new THREE.Vector3()); h.y += 0.12;
    return [{ p: c, r: 0.32, head: false }, { p: h, r: 0.2, head: true }, { p: this.root.position.clone().setY(this.root.position.y + 0.55), r: 0.3, head: false }];
  }
}
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _a = new THREE.Vector3(), _b2 = new THREE.Vector3(), _c = new THREE.Vector3(), _f = new THREE.Vector3(), _d = new THREE.Vector3(),
  _g = new THREE.Vector3(), _gl = new THREE.Vector3(), _t = new THREE.Vector3(), _r = new THREE.Vector3(), _p = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
function damp(bone, rest, k) { bone.quaternion.copy(rest.clone().slerp(bone.quaternion, k)); }
// 绕人物自身坐标系里的轴转骨骼
function rotModel(act, bone, axis, ang) {
  if (!ang) return;
  act.model.getWorldQuaternion(_q1);
  const wAxis = axis.clone().applyQuaternion(_q1);
  const pq = bone.parent.getWorldQuaternion(_q2);
  const local = wAxis.applyQuaternion(pq.clone().invert());
  _q3.setFromAxisAngle(local.normalize(), ang); bone.quaternion.premultiply(_q3);
}
// 把骨骼 bone 转到让 (child 世界位置 - bone 世界位置) 指向 target（世界方向），k 是混合
function aimBone(bone, child, target, k) {
  bone.updateMatrixWorld(true);
  const bp = bone.getWorldPosition(new THREE.Vector3()), cp = child.getWorldPosition(new THREE.Vector3());
  const cur = cp.sub(bp).normalize(), want = target.clone().sub(bp).normalize();
  const dq = new THREE.Quaternion().setFromUnitVectors(cur, want);
  if (k < 1) dq.slerp(new THREE.Quaternion(), 1 - k);
  const wq = bone.getWorldQuaternion(new THREE.Quaternion());
  const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(pq.invert().multiply(dq.multiply(wq)));
  bone.updateMatrixWorld(true);
}
// 两骨 IK：上臂 a，小臂 b，末端 c（手腕）。pole 决定手肘朝哪边
function ik(act, a, b, c, target, pole, k) {
  a.updateMatrixWorld(true);
  const pa = a.getWorldPosition(new THREE.Vector3()), pb = b.getWorldPosition(new THREE.Vector3()), pc = c.getWorldPosition(new THREE.Vector3());
  const l1 = pa.distanceTo(pb), l2 = pb.distanceTo(pc);
  const t = target.clone(), dv = t.clone().sub(pa); let d = dv.length();
  const maxD = (l1 + l2) * 0.999; if (d > maxD) { dv.setLength(maxD); t.copy(pa).add(dv); d = maxD; }
  d = Math.max(d, Math.abs(l1 - l2) + 1e-3);
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), ang = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const dir = dv.clone().normalize();
  const pv = pole.clone().sub(pa); const perp = pv.sub(dir.clone().multiplyScalar(pv.dot(dir))).normalize();
  const elbow = pa.clone().addScaledVector(dir, Math.cos(ang) * l1).addScaledVector(perp, Math.sin(ang) * l1);
  aimBone(a, b, elbow, k);
  aimBone(b, c, t, k);
}
function makePistol() {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0x2a2a34 }), acc = new THREE.MeshLambertMaterial({ color: 0xff4d8a });
  const slide = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.045, 0.2), mat); slide.position.set(0, 0.03, 0.06);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.045), mat); grip.position.set(0, -0.02, -0.01); grip.rotation.x = -0.25;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.037, 0.01, 0.12), acc); stripe.position.set(0, 0.05, 0.05);
  g.add(slide, grip, stripe);
  const flash = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), new THREE.MeshBasicMaterial({ color: 0xffe28a, transparent: true, opacity: 0.9 }));
  flash.rotation.x = Math.PI / 2; flash.position.set(0, 0.03, 0.24); flash.visible = false; g.add(flash); g.userData.flash = flash;
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
export { A as ACTORS };
