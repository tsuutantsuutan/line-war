'use strict';
/* LINE WAR - 3v3/4v4 team shooter. Push the cart down the rail into the enemy base. Online via MQTT relay rooms. */
const $ = id => document.getElementById(id);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), rnd = (a, b) => a + Math.random() * (b - a);
const wrapPi = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const Q = new URLSearchParams(location.search), TEST = Q.has('auto');
const TEAM = [{ n: 'BLUE', css: '#38b6ff', c: 0x38b6ff }, { n: 'ORANGE', css: '#ff8a2a', c: 0xff8a2a }];
const CLS = [
  { n: 'LIGHT', hp: 150, spd: 1.14, dash: 2, w: { n: 'VIPER SMG', dmg: 9, rate: 15, mag: 32, rl: 1.5, spr: 0.02, kick: 0.0055, fov: 68, shell: 1 }, ab: { n: 'CLOAK', cd: 16, dur: 5 }, d: '速い・脆い / SMG / ダッシュ2回 / Q:5秒透明' },
  { n: 'MEDIUM', hp: 250, spd: 1.0, dash: 1, w: { n: 'RANGER AR', dmg: 17, rate: 8, mag: 30, rl: 1.8, spr: 0.009, kick: 0.0105, fov: 56, shell: 1 }, ab: { n: 'HEAL PULSE', cd: 14, dur: 0 }, d: '万能 / アサルト / Q:周囲の味方を回復' },
  { n: 'HEAVY', hp: 350, spd: 0.86, dash: 1, w: { n: 'BULWARK LMG', dmg: 12, rate: 11, mag: 100, rl: 3.2, spr: 0.028, kick: 0.0085, fov: 64, shell: 1 }, ab: { n: 'BARRICADE', cd: 18, dur: 0 }, d: '遅い・硬い / LMG / Q:壊せる盾を設置' }
];
const GOAL = WORLD.goal;

// ------------------------------------------------------------ renderer / scenes
const holder = $('game'), renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight); holder.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x151c28); scene.fog = new THREE.Fog(0x151c28, 40, 150);
const camera = new THREE.PerspectiveCamera(82, innerWidth / innerHeight, 0.05, 300); camera.rotation.order = 'YXZ'; scene.add(camera);
const hemi = new THREE.HemisphereLight(0xb8c8e8, 0x2a2c34, 0.95); scene.add(hemi); const sun = new THREE.DirectionalLight(0xfff0dc, 0.9); sun.position.set(-30, 60, 20); scene.add(sun);
function loadMap(id) { const t = THEMES[id]; buildWorld(scene, id); scene.background.setHex(t.bg); scene.fog.color.setHex(t.fog); scene.fog.near = t.fn; scene.fog.far = t.ff; hemi.color.setHex(t.sky); hemi.groundColor.setHex(t.gnd); hemi.intensity = t.hi; sun.color.setHex(t.sun); sun.intensity = t.si; if (typeof MUS !== 'undefined') MUS.setMap(id); }
loadMap(0);
const vmScene = new THREE.Scene(), vmCam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.01, 5);
vmScene.add(new THREE.HemisphereLight(0xe0e8ff, 0x303038, 1.0)); const vmSun = new THREE.DirectionalLight(0xffffff, 0.8); vmSun.position.set(-0.5, 1, 0.8); vmScene.add(vmSun);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = vmCam.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); vmCam.updateProjectionMatrix(); });

// cart
const cart = new THREE.Group(); scene.add(cart);
{ const m = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e || 0 });
  const bxm = (w, h, d, mt, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mt); b.position.set(x, y, z); cart.add(b); return b; };
  bxm(2.6, 0.7, 3.6, m(0x3a4048), 0, 0.7, 0); bxm(2.2, 0.5, 3.2, m(0x252a31), 0, 1.2, 0); bxm(2.7, 0.14, 3.7, m(0x6a7480), 0, 0.38, 0);
  [-1, 1].forEach(s => [-1.2, 1.2].forEach(z => { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 10), m(0x15181c)); w.rotation.z = Math.PI / 2; w.position.set(s * 1.3, 0.4, z); cart.add(w); }));
  cart.userData.core = bxm(1.3, 1.3, 1.3, new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 2.1, 0);
  cart.userData.ring = new THREE.Mesh(new THREE.RingGeometry(5.7, 6.1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide })); cart.userData.ring.rotation.x = -Math.PI / 2; cart.userData.ring.position.y = 0.07; cart.add(cart.userData.ring);
  const dome = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 7, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false })); dome.position.y = 3.5; cart.add(dome); cart.userData.dome = dome; }

// ------------------------------------------------------------ audio (tiny synth)
let NB = null; const SFXV = { on: true };
function sfx(kind, vol) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume();
    if (!NB) { NB = AC.createBuffer(1, AC.sampleRate * 0.5, AC.sampleRate); const d = NB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const t = AC.currentTime; vol = (vol === undefined ? 1 : vol) * 0.25;
    const env = (g, v, d) => { g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); };
    const tone = (f0, f1, d, type, v) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = type || 'square'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + d); o.connect(g); g.connect(AC.destination); env(g, vol * (v || 1), d); o.start(t); o.stop(t + d + 0.02); };
    const noise = (f, q, d, v, type) => { const s2 = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain(); s2.buffer = NB; fl.type = type || 'bandpass'; fl.frequency.value = f; fl.Q.value = q; s2.connect(fl); fl.connect(g); g.connect(AC.destination); env(g, vol * (v || 1), d); s2.start(t, Math.random() * 0.2); s2.stop(t + d + 0.02); };
    if (kind === 'smg') { noise(2400, 0.7, 0.09, 1.6); tone(260, 60, 0.08, 'sawtooth', 0.8); tone(90, 40, 0.07, 'sine', 1.2); }
    else if (kind === 'ar') { noise(1600, 0.6, 0.13, 2); tone(170, 45, 0.12, 'sawtooth', 1); tone(70, 35, 0.1, 'sine', 1.5); }
    else if (kind === 'lmg') { noise(1000, 0.5, 0.17, 2.4); tone(120, 35, 0.16, 'sawtooth', 1.2); tone(55, 28, 0.14, 'sine', 2); }
    else if (kind === 'hit') { tone(1500, 1100, 0.045, 'square', 0.9); noise(4000, 2, 0.03, 0.6); }
    else if (kind === 'head') { tone(2400, 1800, 0.09, 'triangle', 1.2); tone(1200, 900, 0.07, 'square', 0.6); noise(5000, 2, 0.04, 0.8); }
    else if (kind === 'kill') { tone(660, 660, 0.1, 'square', 0.9); setTimeout(() => { try { const t2 = AC.currentTime, o = AC.createOscillator(), g = AC.createGain(); o.type = 'square'; o.frequency.value = 990; o.connect(g); g.connect(AC.destination); g.gain.setValueAtTime(vol, t2); g.gain.exponentialRampToValueAtTime(0.001, t2 + 0.2); o.start(t2); o.stop(t2 + 0.22); } catch (e) {} }, 90); }
    else if (kind === 'hurt') { tone(150, 55, 0.18, 'triangle', 1.3); noise(500, 1, 0.12, 1); }
    else if (kind === 'dash') { noise(900, 0.8, 0.22, 1.2); tone(200, 700, 0.15, 'sine', 0.5); }
    else if (kind === 'zip') { noise(3000, 1, 0.3, 0.8); tone(700, 300, 0.2, 'sine', 0.4); }
    else if (kind === 'ab') { tone(400, 1200, 0.25, 'sine', 1); tone(800, 2000, 0.25, 'triangle', 0.5); }
    else if (kind === 'break') { noise(300, 0.6, 0.4, 2.2); tone(110, 35, 0.3, 'sawtooth', 1); }
    else if (kind === 'assist') { tone(880, 1320, 0.12, 'triangle', 1); setTimeout(() => sfx('hit', 0.5), 80); }
    else if (kind === 'start') { tone(300, 900, 0.5, 'square', 1); }
    else if (kind === 'reload') { noise(3500, 3, 0.04, 1.2); setTimeout(() => sfx('reload2', vol * 4), 500); }
    else if (kind === 'reload2') { noise(2500, 3, 0.05, 1.4); tone(300, 200, 0.05, 'square', 0.6); }
    else if (kind === 'land') { noise(250, 0.8, 0.12, 1.2); }
    else if (kind === 'empty') { tone(1200, 800, 0.03, 'square', 0.5); }
  } catch (e) {}
}

// ------------------------------------------------------------ player state
const me = {
  name: '', team: 0, cls: 1, x: 0, y: 0, z: 60, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, hp: 250, alive: true, onGround: true, coyote: 0,
  slideT: 0, dashT: 0, dashV: [0, 0], dashC: 1, zip: null, zipCool: 0, eye: 1.65, ammo: 30, reloadT: 0, fireT: 0, abCd: 0, cloak: 0, respT: 0, inv: 0, k: 0, d: 0, evSeq: 0, events: [], hitT: 0, killT: 0, kick: 0, ads: 0, wasG: true, recAcc: 0, lastShot: 0, ks: 0, ksT: 0, fovK: 0, a: 0, dmgLog: {}
};
const R = {};                 // remote players by peer id
let GS = { map: 0, bf: 3, ph: 'lobby', tl: 480, cz: 0, w: -1, et: 0, rid: 0, ct: [0, 0] }, lastRid = 0, joined = false, locked = false, started = false;
const K = {}, mouse = { l: false, r: false }, pressed = {};
let vm = null, vmKey = '', vmKick = 0, vmReload = 0, vmBob = 0, shake = 0, vigT = 0, centerT = 0;

const spawnPoint = () => ({ x: rnd(-13, 13), z: me.team === 0 ? 61 : -61 });
function respawn() {
  const s = spawnPoint(), c = CLS[me.cls];
  Object.assign(me, { x: s.x, z: s.z, y: 0, vx: 0, vy: 0, vz: 0, yaw: me.team === 0 ? 0 : Math.PI, pitch: 0, hp: c.hp, alive: true, slideT: 0, dashT: 0, dashC: c.dash, zip: null, ammo: c.w.mag, reloadT: 0, fireT: 0, abCd: 0, cloak: 0, inv: 2 });
  $('center').innerHTML = '';
}
function setClass(i) { if (i === me.cls) return; me.cls = i; if (!me.alive || GS.ph === 'lobby') respawn(); else { feed('次のリスポーンから ' + CLS[i].n, '#9cf'); } buildClsPick(); }
function emit() { me.evSeq++; me.events.push([me.evSeq, ...arguments]); if (me.events.length > 70) me.events.shift(); }

// ------------------------------------------------------------ input
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  if (!K[e.code]) pressed[e.code] = true; K[e.code] = true;
  if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) e.preventDefault();
  if (!started) return;
  if (e.code === 'Digit1') setClass(0); if (e.code === 'Digit2') setClass(1); if (e.code === 'Digit3') setClass(2);
  if (e.code === 'Enter' && GS.ph === 'lobby' && netLeader() === NET.me) startMatch();
  if (e.code === 'KeyM' && GS.ph === 'lobby' && netLeader() === NET.me) GS.map = ((GS.map || 0) + 1) % MAP_NAMES.length;
  if (e.code === 'KeyB' && GS.ph === 'lobby' && netLeader() === NET.me) GS.bf = ((GS.bf === undefined ? 3 : GS.bf) + 1) % 5;
  if (e.code === 'KeyN') { const o = MUS.toggle(); feed('BGM ' + (o ? 'ON' : 'OFF'), '#9cf'); }
  if (e.code === 'KeyT' && GS.ph === 'lobby') { me.team ^= 1; respawn(); }
});
addEventListener('keyup', e => { K[e.code] = false; });
addEventListener('mousedown', e => { if (!started) return; if (!locked && !TEST) { renderer.domElement.requestPointerLock && renderer.domElement.requestPointerLock(); return; } if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true; });
addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === renderer.domElement; $('pause').classList.toggle('hidden', locked || !started || TEST); if (!locked) { mouse.l = mouse.r = false; } });
addEventListener('mousemove', e => { if (!locked) return; me.yaw -= e.movementX * 0.0022; me.pitch = clamp(me.pitch - e.movementY * 0.0022, -1.5, 1.5); });
$('pause').addEventListener('click', () => renderer.domElement.requestPointerLock && renderer.domElement.requestPointerLock());

// ------------------------------------------------------------ movement
const fwd3 = (o) => { const cp = Math.cos(me.pitch); o = o || new THREE.Vector3(); return o.set(-Math.sin(me.yaw) * cp, Math.sin(me.pitch), -Math.cos(me.yaw) * cp); };
function updateMe(dt) {
  me.inv = Math.max(0, me.inv - dt); me.abCd = Math.max(0, me.abCd - dt); me.cloak = Math.max(0, me.cloak - dt); me.zipCool = Math.max(0, me.zipCool - dt);
  if (K.ArrowLeft) me.yaw += 2.4 * dt; if (K.ArrowRight) me.yaw -= 2.4 * dt; if (K.ArrowUp) me.pitch = clamp(me.pitch + 1.8 * dt, -1.5, 1.5); if (K.ArrowDown) me.pitch = clamp(me.pitch - 1.8 * dt, -1.5, 1.5);
  const c = CLS[me.cls];
  me.dashC = Math.min(c.dash, me.dashC + dt * 0.55);
  if (!me.alive) { me.respT -= dt; me.vy -= WORLD.grav * dt; me.vx *= 0.9; me.vz *= 0.9; moveBody(me, 0.4, dt); if (me.respT <= 0) respawn(); else $('center').innerHTML = 'YOU DIED<small>RESPAWN ' + Math.ceil(me.respT) + '</small>'; return; }
  const c0 = Math.cos(me.yaw), s0 = Math.sin(me.yaw), fx = -s0, fz = -c0, rx = c0, rz = -s0;
  let wx = 0, wz = 0; if (K.KeyW) { wx += fx; wz += fz; } if (K.KeyS) { wx -= fx; wz -= fz; } if (K.KeyD) { wx += rx; wz += rz; } if (K.KeyA) { wx -= rx; wz -= rz; }
  const wl = Math.hypot(wx, wz); if (wl > 0) { wx /= wl; wz /= wl; }
  // grapple swing (Spider-Man style): E fires a hook where you look; hold E to swing, release to let go, SPACE = jump off
  if (pressed.KeyE && !me.zip && me.zipCool <= 0) tryGrapple();
  if (me.zip) { if (!K.KeyE || !me.zip.box.alive) endZip(); else if (pressed.Space) { me.vy += 5; endZip(); } }
  // dash / slide
  if (pressed.ShiftLeft || pressed.ShiftRight) if (me.dashC >= 1 && me.dashT <= 0) { me.dashC -= 1; me.dashT = 0.17; const dx = wl > 0 ? wx : fx, dz = wl > 0 ? wz : fz; me.dashV = [dx * 24, dz * 24]; me.slideT = 0; sfx('dash'); shake = Math.max(shake, 0.15); me.fovK = 1; }
  if ((pressed.KeyC || pressed.ControlLeft) && me.onGround && me.slideT <= 0 && Math.hypot(me.vx, me.vz) > 4) { me.slideT = 0.85; const sp = Math.max(Math.hypot(me.vx, me.vz), 9.5); me.vx = (me.vx / Math.hypot(me.vx, me.vz)) * sp; me.vz = (me.vz / Math.hypot(me.vx, me.vz)) * sp; }
  if (me.dashT > 0) { me.dashT -= dt; me.vx = me.dashV[0]; me.vz = me.dashV[1]; me.vy = Math.max(me.vy, 0); }
  else if (me.slideT > 0) { me.slideT -= dt; const f = Math.exp(-1.4 * dt); me.vx *= f; me.vz *= f; if (Math.hypot(me.vx, me.vz) < 3) me.slideT = 0; }
  else if (me.zip) { me.vx += wx * 13 * dt; me.vz += wz * 13 * dt; }
  else { const sp = 7.0 * c.spd * (1 - me.ads * 0.3), a = me.onGround ? 70 : 18;
    if (me.onGround) { me.vx += clamp(wx * sp - me.vx, -a * dt, a * dt); me.vz += clamp(wz * sp - me.vz, -a * dt, a * dt); }
    else if (wl > 0) { const cur = me.vx * wx + me.vz * wz, add = Math.min(a * dt, Math.max(0, sp - cur)); me.vx += wx * add; me.vz += wz * add; } }
  me.coyote = me.onGround ? 0.1 : me.coyote - dt;
  if (pressed.Space && me.coyote > 0) { me.vy = 8.8; me.coyote = 0; me.onGround = false; }
  if (me.dashT <= 0) me.vy -= WORLD.grav * dt;
  const hgt = me.slideT > 0 ? 1.0 : 1.8, pvy = me.vy; moveBody(me, hgt, dt);
  if (me.onGround && !me.wasG && pvy < -9) { shake = Math.max(shake, Math.min(0.7, -pvy / 25)); sfx('land', 0.8); for (let i = 0; i < 6; i++) addPart(me.x + rnd(-0.5, 0.5), me.y + 0.1, me.z + rnd(-0.5, 0.5), 0x9aa0aa, 3, 0.4, 2); }
  me.wasG = me.onGround;
  if (me.dashT > 0) addPart(me.x + rnd(-0.2, 0.2), me.y + rnd(0.3, 1.5), me.z + rnd(-0.2, 0.2), 0x7af3ff, 0.6, 0.25, 2.2); if (me.slideT > 0 && Math.random() < 0.6) addPart(me.x, me.y + 0.1, me.z, 0x9aa0aa, 2.5, 0.35, 1.8);
  if (me.zip && Math.random() < 0.5) addPart(me.x, me.y + 1, me.z, 0x7af3ff, 0.8, 0.3, 1.2);
  if (me.zip) { const g = me.zip, px = me.x, py = me.y + 1.0, pz = me.z, dx = px - g.x, dy = py - g.y, dz = pz - g.z, d = Math.hypot(dx, dy, dz) || 1, nx = dx / d, ny = dy / d, nz = dz / d;
    if (K.KeyW) { me.vx -= nx * 22 * dt; me.vy -= ny * 22 * dt; me.vz -= nz * 22 * dt; g.len = Math.max(4, Math.min(g.len, d) - 5 * dt); } if (K.KeyS) g.len = Math.min(75, g.len + 8 * dt);
    if (d > g.len) { const vn = me.vx * nx + me.vy * ny + me.vz * nz; if (vn > 0) { me.vx -= nx * vn; me.vy -= ny * vn; me.vz -= nz * vn; } me.x = g.x + nx * g.len; me.y = Math.max(0, g.y + ny * g.len - 1.0); me.z = g.z + nz * g.len; } }
  me.eye += ((me.slideT > 0 ? 0.95 : 1.65) - me.eye) * Math.min(1, dt * 14);
}
function tryGrapple() {
  fwd3(_dir); const ox = me.x, oy = me.y + me.eye, oz = me.z, h = rayWorld(ox, oy, oz, _dir.x, _dir.y, _dir.z, 70);
  if (!h.box) { me.zipCool = 0.25; sfx('empty'); return; }
  const ax = ox + _dir.x * h.t, ay = oy + _dir.y * h.t, az = oz + _dir.z * h.t, d = Math.hypot(ax - me.x, ay - me.y - 1, az - me.z) || 1;
  me.zip = { x: ax, y: ay, z: az, len: Math.max(5, d * 0.9), box: h.box }; me.slideT = 0; me.dashT = 0; me.onGround = false;
  me.vx += (ax - me.x) / d * 9; me.vy += (ay - me.y - 1) / d * 9 + 3; me.vz += (az - me.z) / d * 9; sfx('zip'); me.fovK = Math.max(me.fovK, 0.7);
  for (let i = 0; i < 6; i++) addPart(ax, ay, az, 0x66f0ff, 4, 0.3, 1.2);
}
function endZip() { me.zip = null; me.zipCool = 0.25; me.fovK = Math.max(me.fovK, 0.4); }
const ropeMat = new THREE.MeshBasicMaterial({ color: 0x7af3ff });
function makeRope() { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 5), ropeMat); m.visible = false; scene.add(m); return m; }
const _ra = new THREE.Vector3(), _rb = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function setRope(m, ax, ay, az, bx, by, bz) { _ra.set(ax, ay, az); _rb.set(bx - ax, by - ay, bz - az); const L = _rb.length() || 0.01; m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); m.scale.set(1, L, 1); m.quaternion.setFromUnitVectors(_up, _rb.divideScalar(L)); m.visible = true; }
const myRope = makeRope();

// ------------------------------------------------------------ combat
const _dir = new THREE.Vector3();
function startReload() { if (me.reloadT > 0 || me.ammo >= CLS[me.cls].w.mag) return; me.reloadT = CLS[me.cls].w.rl; vmReload = 1; sfx('reload'); }
function shoot() {
  const c = CLS[me.cls], w = c.w, ox = me.x, oy = me.y + me.eye, oz = me.z; me.ammo--; me.fireT = 1 / w.rate; me.kick = Math.min(1, me.kick + 0.25); vmKick = 1; me.cloak = 0;
  const rk = w.kick * (1 - me.ads * 0.35) * (0.8 + Math.random() * 0.4); me.pitch = clamp(me.pitch + rk, -1.5, 1.5); me.yaw += (Math.random() - 0.5) * rk * 0.9; me.recAcc += rk * 0.7; me.lastShot = 0.12; shake = Math.max(shake, 0.1 + me.cls * 0.05); ejectShell(); muzzleFlash();
  const spread = w.spr * (1 - me.ads * 0.55) * (1 + Math.min(1, Math.hypot(me.vx, me.vz) / 8) * 0.7 + (me.onGround ? 0 : 0.8));
  fwd3(_dir); const up = new THREE.Vector3(0, 1, 0), right = new THREE.Vector3().crossVectors(_dir, up).normalize(), u2 = new THREE.Vector3().crossVectors(right, _dir).normalize();
  _dir.addScaledVector(right, (Math.random() - 0.5) * 2 * spread).addScaledVector(u2, (Math.random() - 0.5) * 2 * spread).normalize();
  const dx = _dir.x, dy = _dir.y, dz = _dir.z, wh = rayWorld(ox, oy, oz, dx, dy, dz, 130); let best = wh.t, tgt = null, head = false;
  for (const id in R) { const r = R[id]; if (!r.al || r.tm === me.team) continue; const t = rayAABB(ox, oy, oz, dx, dy, dz, r.x - 0.4, r.x + 0.4, r.y, r.y + (r.sl ? 1.1 : 1.85), r.z - 0.4, r.z + 0.4); if (t >= 0 && t < best) { best = t; tgt = r; head = oy + dy * t > r.y + 1.45; } }
  const ex = ox + dx * best, ey = oy + dy * best, ez = oz + dz * best;
  tracer(ox + dx * 0.9 - _dir.z * 0.0, oy - 0.12 + dy * 0.9, oz + dz * 0.9, ex, ey, ez, TEAM[me.team].c); emit('f', me.cls, ox, oy - 0.1, oz, ex, ey, ez);
  sfx(['smg', 'ar', 'lmg'][me.cls], 0.8);
  if (tgt) { tgt.flashT = 0.12; me.dmgLog[tgt.id] = { t: performance.now(), head };  const dmg = Math.round(w.dmg * (head ? 1.7 : 1) * (1 - clamp((best - 25) / 60, 0, 0.4))); if (isBotId(tgt.id) && netLeader() === NET.me) damageBot(tgt.id, dmg, head ? 1 : 0, NET.me); else emit('h', tgt.id, dmg, head ? 1 : 0); me.hitT = 0.15; sfx(head ? 'head' : 'hit', 0.8); hitMarker(head ? 'head' : ''); dmgNumber(ex, ey, ez, dmg, head); for (let i = 0; i < 9; i++) addPart(ex, ey, ez, head ? 0xffd23a : 0xff5a40, 6, 0.4, 1.4); }
  else if (wh.box && wh.box.brk) { const dmg = w.dmg * (wh.box.id[0] === 'b' ? 1 : 1); hitBlock(wh.box.id, dmg); emit('bh', wh.box.id, dmg); spark(ex, ey, ez, 0xffb060, 6); }
  else { spark(ex, ey, ez, 0xffe9b0, 4); for (let i = 0; i < 3; i++) addPart(ex, ey, ez, 0x8d939d, 2, 0.5, 2.6); }
  if (me.ammo <= 0) startReload();
}
function hitBlock(id, dmg) { const b = WORLD.byId[id]; if (!b || !b.alive) return; b.hp -= dmg; const f = Math.max(0, b.hp / b.maxhp); b.mesh.scale.y = 1; b.mesh.material.emissive && b.mesh.material.emissive.setRGB(0.16 * f + 0.0, 0.07 * f, 0.02 * f); if (b.hp <= 0) { debris(b); for (let i = 0; i < 10; i++) addPart((b.x0 + b.x1) / 2 + rnd(-1, 1), b.y0 + rnd(0.2, 2), (b.z0 + b.z1) / 2 + rnd(-1, 1), 0x8d939d, 3, 0.9, 4); removeBox(b); sfx('break', 0.6); if (Math.hypot((b.x0 + b.x1) / 2 - me.x, (b.z0 + b.z1) / 2 - me.z) < 14) shake = Math.max(shake, 0.5); } }
function ability() {
  if (me.abCd > 0 || !me.alive) return; const c = CLS[me.cls]; me.abCd = c.ab.cd; sfx('ab');
  if (me.cls === 0) { me.cloak = c.ab.dur; }
  else if (me.cls === 1) { emit('hl', me.x, me.y + 1, me.z, 7.5, me.team, 80); me.hp = Math.min(CLS[1].hp, me.hp + 50); pulseFx(me.x, me.y, me.z, 0x66ff99); }
  else { const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), px = me.x + fx * 3.4, pz = me.z + fz * 3.4, alongZ = Math.abs(fx) > Math.abs(fz), id = 'b' + NET.me + me.evSeq;
    placeBarricade(id, px, me.y, pz, alongZ ? 0.8 : 4.4, alongZ ? 4.4 : 0.8, me.team); emit('bar', id, px, me.y, pz, alongZ ? 0.8 : 4.4, alongZ ? 4.4 : 0.8, me.team); }
}
function placeBarricade(id, x, y, z, w, d, team) {
  if (WORLD.byId[id]) return; const m = new THREE.MeshLambertMaterial({ color: team === 0 ? 0x2a7ab0 : 0xb06a20, emissive: team === 0 ? 0x08202e : 0x2e1604, transparent: true, opacity: 0.92 });
  addBox(x, z, w, d, 2.4, { id, y0: y, mat: m, hp: 320, dyn: true, until: performance.now() / 1000 + 22 });
}
function takeDamage(n, from) {
  if (!me.alive || me.inv > 0 || GS.ph === 'end') return; me.hp -= n; vigT = 1; sfx('hurt'); shake = Math.max(shake, 0.25);
  if (me.hp <= 0) { me.hp = 0; me.alive = false; me.respT = GS.ph === 'play' ? 5 : 1.5; me.d++; me.ks = 0; me.ads = 0; me.dmgLog = {}; me.zip = null; me.cloak = 0; me.vy = 3; emit('d', from || '', me.cls); const kr = R[from]; feed((kr ? kr.n : '???') + ' ▶ ' + me.name, '#f88'); }
}

// ------------------------------------------------------------ effects (tracers / sparks / debris)
const tracers = [], parts = [];
const trGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 4), _tv = new THREE.Vector3(), _tu = new THREE.Vector3(0, 1, 0);
function tracer(x0, y0, z0, x1, y1, z1, color) {
  let t = tracers.find(q => q.life <= 0); if (!t) { t = { m: new THREE.Mesh(trGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })), life: 0 }; scene.add(t.m); tracers.push(t); }
  _tv.set(x1 - x0, y1 - y0, z1 - z0); const L = _tv.length() || 0.01; t.m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); t.m.scale.set(1, L, 1); t.m.quaternion.setFromUnitVectors(_tu, _tv.divideScalar(L));
  t.m.material.color.setHex(color); t.life = 0.09; t.m.visible = true;
}
const pGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
function spark(x, y, z, color, n) { for (let i = 0; i < n; i++) addPart(x, y, z, color, 4, 0.25); }
function addPart(x, y, z, color, sp, life, big) {
  if (parts.length > 120) return; const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color })); m.position.set(x, y, z); if (big) m.scale.setScalar(big); scene.add(m);
  parts.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * sp, Math.random() * sp * 0.8, (Math.random() - 0.5) * sp), life: life * (0.6 + Math.random() * 0.8) });
}
function debris(b) { for (let i = 0; i < 16; i++) addPart(rnd(b.x0, b.x1), rnd(b.y0, b.y1), rnd(b.z0, b.z1), 0xc27a34, 7, 0.9, 2.2 + Math.random() * 2); }
function pulseFx(x, y, z, color) { const r = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.7, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })); r.rotation.x = -Math.PI / 2; r.position.set(x, y + 0.1, z); scene.add(r); parts.push({ m: r, ring: true, life: 0.6, v: new THREE.Vector3() }); }
const mzl = new THREE.PointLight(0xffc070, 0, 16, 2); scene.add(mzl); let mzT = 0;
function muzzleFlash() { fwd3(_dir); mzl.position.set(me.x + _dir.x * 1.4, me.y + me.eye + _dir.y * 1.4, me.z + _dir.z * 1.4); mzT = 0.05; }
function ejectShell() {
  fwd3(_dir); const rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw); if (parts.length > 110) return;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.07), new THREE.MeshBasicMaterial({ color: 0xd9aa3c })); m.position.set(me.x + rx * 0.22 + _dir.x * 0.4, me.y + me.eye - 0.12 + _dir.y * 0.4, me.z + rz * 0.22 + _dir.z * 0.4); scene.add(m);
  parts.push({ m, v: new THREE.Vector3(rx * rnd(2, 3.5) + rnd(-0.5, 0.5), rnd(1.5, 3), rz * rnd(2, 3.5) + rnd(-0.5, 0.5)), life: 1.1, spin: new THREE.Vector3(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)) });
}
function dmgNumber(x, y, z, dmg, head) {
  const v = new THREE.Vector3(x, y + 0.3, z).project(camera); if (v.z > 1) return; const d = document.createElement('div'); d.className = 'dn' + (head ? ' hs' : ''); d.textContent = dmg; d.style.left = ((v.x * 0.5 + 0.5) * innerWidth + rnd(-18, 18)) + 'px'; d.style.top = ((-v.y * 0.5 + 0.5) * innerHeight) + 'px'; document.body.appendChild(d); setTimeout(() => d.remove(), 800);
}
function flashScreen(c) { const e = $('flash'); e.className = 'hud'; void e.offsetWidth; e.className = 'hud on ' + c; }
function assistPop(name, pos) {
  me.a++; sfx('assist'); const e = $('ap'); e.innerHTML = 'ASSIST<small>+50  ' + name + '</small>'; e.className = 'hud'; void e.offsetWidth; e.className = 'hud on'; hitMarker('assist'); if (pos) { pulseFx(pos.x, pos.y + 0.8, pos.z, 0x4fe3ff); for (let i = 0; i < 10; i++) addPart(pos.x, pos.y + 1.2, pos.z, 0x4fe3ff, 8, 0.7, 1.4); } flashScreen('cyan'); me.hp = Math.min(CLS[me.cls].hp, me.hp + 10);
}
function victimFx(victimId, killer, nm, pos) {
  const lg = me.dmgLog[victimId]; delete me.dmgLog[victimId];
  if (killer === NET.me) { killPop(nm, pos, lg && lg.head); } else if (lg && performance.now() - lg.t < 6000) assistPop(nm, pos);
}
function hitMarker(k) { const e = $('hitm'); e.className = 'hud'; void e.offsetWidth; e.className = 'hud on ' + k; }
let slowT = 0;
function killPop(name, pos, head) {
  slowT = 0.14; if (pos) { pulseFx(pos.x, pos.y + 0.8, pos.z, head ? 0xffd23a : 0xff5a40); for (let i = 0; i < 18; i++) addPart(pos.x, pos.y + 1.2, pos.z, head ? 0xffd23a : 0xffffff, 10, 0.8, 1.6); } flashScreen(head ? 'gold' : 'red');
  me.ks = me.ksT > 0 ? me.ks + 1 : 1; me.ksT = 4; const lab = head && me.ks === 1 ? 'HEADSHOT KILL' : ['', 'ELIMINATED', 'DOUBLE KILL', 'TRIPLE KILL', 'QUAD KILL', 'RAMPAGE'][Math.min(5, me.ks)];
  const e = $('kp'); e.innerHTML = lab + '<small>' + name + '</small>'; e.className = 'hud'; void e.offsetWidth; e.className = 'hud on'; hitMarker('kill'); shake = Math.max(shake, 0.4); me.fovK = Math.max(me.fovK, 0.6);
}
function updateFx(dt) {
  mzT -= dt; mzl.intensity = mzT > 0 ? 3.5 * mzT / 0.05 : 0;
  for (const t of tracers) if (t.life > 0) { t.life -= dt; if (t.life <= 0) t.m.visible = false; else t.m.material.opacity = t.life / 0.09; }
  for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt; if (p.ring) { p.m.scale.setScalar(1 + (0.6 - p.life) * 22); p.m.material.opacity = Math.max(0, p.life / 0.6) * 0.8; } else { p.v.y -= 20 * dt; p.m.position.addScaledVector(p.v, dt); if (p.spin) { p.m.rotation.x += p.spin.x * dt; p.m.rotation.y += p.spin.y * dt; } if (p.m.position.y < 0.06) { p.m.position.y = 0.06; p.v.y = Math.abs(p.v.y) * 0.35; p.v.x *= 0.5; p.v.z *= 0.5; if (p.spin && !p.snd) { p.snd = 1; } } }
    if (p.life <= 0) { scene.remove(p.m); p.m.material.dispose(); parts.splice(i, 1); } }
}

// ------------------------------------------------------------ remote players
function nameSprite(txt, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48; const x = c.getContext('2d'); x.font = 'bold 30px Arial'; x.textAlign = 'center'; x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, 4, 256, 40); x.fillStyle = color; x.fillText(txt, 128, 36);
  const t = new THREE.CanvasTexture(c), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true })); s.scale.set(1.5, 0.28, 1); s.renderOrder = 10; return s;
}
function ensureRemote(id, pr) {
  let r = R[id];
  if (!r || r.tm !== pr.tm || r.cl !== pr.cl || r.n !== pr.n) {
    if (r) scene.remove(r.g);
    const g = MODELS.char(pr.tm, pr.cl), tag = nameSprite(String(pr.n || '?'), TEAM[pr.tm].css); tag.position.y = 2.25; g.add(tag);
    const p = pr.p || [0, 0, 0]; r = R[id] = Object.assign(r || { x: p[0], y: p[1], z: p[2], yaw: 0, lvl: 0, walk: 0 }, { id, g, tag, tm: pr.tm, cl: pr.cl, n: pr.n }); scene.add(g);
  }
  return r;
}
function applyP(id, pr, age, dt) {
  const r = ensureRemote(id, pr);
  r.hp = pr.hp; r.al = pr.al; r.k = pr.k | 0; r.d = pr.d | 0; r.sl = pr.sl; r.zp = pr.zp; r.gp = pr.gp; r.cloakOn = pr.cx; r.vx = pr.vx || 0; r.vz = pr.vz || 0;
  const tx = pr.p[0] + r.vx * age, tz = pr.p[2] + r.vz * age, ty = pr.p[1];
  const k = 1 - Math.exp(-dt * 14); if (Math.hypot(tx - r.x, tz - r.z) > 8) { r.x = tx; r.z = tz; r.y = ty; } else { r.x += (tx - r.x) * k; r.z += (tz - r.z) * k; r.y += (ty - r.y) * k; }
  r.yaw += wrapPi(pr.yw - r.yaw) * (1 - Math.exp(-dt * 12)); r.pitch = pr.pt || 0; return r;
}
function updateRemotes(dt) {
  const roster = netPeers(), ids = new Set();
  for (const p of roster) if (!p.isMe) {
    const pr = p.presence; if (!pr || !pr.p) continue; ids.add(p.peer); const r = applyP(p.peer, pr, Math.min(0.4, (Date.now() - p.at) / 1000), dt);
    procEvents(p.peer, r, pr.ev);
    if (netLeader() === p.peer && pr.gs && netLeader() !== NET.me) GS = pr.gs;
    if (netLeader() === p.peer && Array.isArray(pr.bots)) for (const a of pr.bots) { ids.add(a[0]); applyP(a[0], botPresence(a), 0.05, dt); }
  }
  if (netLeader() === NET.me) for (const b of BOTS) { const a = [b.id, b.tm, b.cl, b.x, b.y, b.z, b.yaw, b.pitch, b.hp, b.al, b.vx, b.vz, b.n, b.zip ? [b.zip.x, b.zip.y, b.zip.z] : 0]; ids.add(b.id); applyP(b.id, botPresence(a), 0, dt); }
  for (const id in R) if (!ids.has(id)) { scene.remove(R[id].g); if (R[id].rope) scene.remove(R[id].rope); delete R[id]; }
  for (const id in R) {
    const r = R[id], g = r.g, sp = Math.hypot(r.vx, r.vz);
    if (r.wasAl === undefined) r.wasAl = r.al;
    if (r.wasAl && !r.al) { r.deadT = 0; for (let i = 0; i < 22; i++) addPart(r.x + rnd(-0.3, 0.3), r.y + rnd(0.3, 1.6), r.z + rnd(-0.3, 0.3), i % 3 ? TEAM[r.tm].c : 0xffffff, 9, 0.9, 1.5 + Math.random() * 1.5); }
    if (r.al) r.deadT = 99; else r.deadT = (r.deadT === undefined ? 99 : r.deadT) + dt; r.wasAl = r.al;
    g.visible = !!r.al || r.deadT < 0.9; g.rotation.order = 'YXZ'; g.position.set(r.x, r.y, r.z); g.rotation.y = r.yaw + Math.PI; g.rotation.x = r.al ? 0 : -Math.min(1, r.deadT / 0.3) * 1.45; g.userData.inner.rotation.x = 0;
    r.walk += sp * dt * 1.8; const sw = Math.sin(r.walk) * Math.min(1, sp / 6) * 0.8;
    g.userData.legL.rotation.x = sw; g.userData.legR.rotation.x = -sw; g.userData.head.rotation.x = -r.pitch * 0.6; g.userData.armR.rotation.x = -1.2 + r.pitch * 0.5; g.userData.armL.rotation.x = -1.1 + r.pitch * 0.5;
    if (r.gp && r.al) { r.rope = r.rope || makeRope(); setRope(r.rope, r.x + 0.25, r.y + 1.35, r.z, r.gp[0], r.gp[1], r.gp[2]); } else if (r.rope) r.rope.visible = false;
    g.scale.y = r.sl ? 0.62 : 1; { const f = Math.max(0, (r.flashT || 0)); r.flashT = f - dt; const bs = r.cl === 0 ? 0.92 : r.cl === 2 ? 1.16 : 1; g.userData.inner.scale.set(bs * (1 + f * 0.6), 1 - f * 0.4, bs * (1 + f * 0.6)); } if (r.zp) { g.userData.armR.rotation.x = -3; g.userData.armL.rotation.x = -3; g.userData.armL.rotation.y = 0; }
    const lvl = r.cloakOn ? (r.tm === me.team ? 1 : 2) : 0; if (lvl !== r.lvl) { MODELS.setCloak(g, lvl); r.lvl = lvl; } r.tag.visible = lvl < 2;
  }
}
function procEvents(id, r, evs) {
  if (!Array.isArray(evs)) return; const seen = r.seq === undefined ? (r.seq = evs.length ? evs[evs.length - 1][0] : 0, true) : false; if (seen) return;
  for (const e of evs) { if (e[0] <= r.seq) continue; r.seq = e[0]; const t = e[1];
    if (t === 'f') { addPart(e[3], e[4], e[5], 0xffd070, 0.5, 0.06, 3); tracer(e[3], e[4], e[5], e[6], e[7], e[8], TEAM[r.tm].c); const d = Math.hypot(e[3] - me.x, e[5] - me.z); if (d < 60) sfx(['smg', 'ar', 'lmg'][e[2]] || 'smg', Math.max(0.1, 1 - d / 60) * 0.7); }
    else if (t === 'h') { if (e[2] === NET.me) takeDamage(e[3], id); else if (isBotId(e[2]) && netLeader() === NET.me) damageBot(e[2], e[3], e[4], id); }
    else if (t === 'bf') { botShotFx(e[2], e[3], e[4], e[5], e[6], e[7], e[8], e[9], e[10], e[11]); }
    else if (t === 'bd') { botDeathFx(e[2], e[3]); }
    else if (t === 'bh') { hitBlock(e[2], e[3]); }
    else if (t === 'bar') { placeBarricade(e[2], e[3], e[4], e[5], e[6], e[7], e[8]); }
    else if (t === 'hl') { if (e[6] === me.team && me.alive && Math.hypot(e[2] - me.x, e[4] - me.z) < e[5]) { me.hp = Math.min(CLS[me.cls].hp, me.hp + e[7]); sfx('ab', 0.5); } pulseFx(e[2], e[3] - 1, e[4], 0x66ff99); }
    else if (t === 'd') { const killer = e[2], victim = r.n; if (killer === NET.me) { me.k++; me.killT = 0.5; sfx('kill'); me.hp = Math.min(CLS[me.cls].hp, me.hp + 25); me.ammo = Math.min(CLS[me.cls].w.mag, me.ammo + Math.ceil(CLS[me.cls].w.mag * 0.25)); } victimFx(id, killer, victim, r); const kr = killer === NET.me ? { n: me.name } : R[killer]; if (killer !== NET.me || true) feed((kr ? kr.n : '???') + ' ▶ ' + victim, killer === NET.me ? '#ffd23a' : '#ddd'); }
  }
}
function feed(txt, col) { const d = document.createElement('div'); d.textContent = txt; d.style.color = col || '#fff'; $('feed').appendChild(d); setTimeout(() => d.remove(), 5000); while ($('feed').children.length > 6) $('feed').firstChild.remove(); }

// ------------------------------------------------------------ match flow (leader-authoritative cart)
function startMatch() { GS.ph = 'play'; GS.tl = 480; GS.cz = 0; GS.w = -1; GS.rid++; botsReset(); }
function leaderTick(dt) {
  if (GS.ph === 'play') {
    GS.tl -= dt; const n = [0, 0], all = [{ p: [me.x, me.y, me.z], tm: me.team, al: me.alive }]; for (const p of netPeers()) if (!p.isMe && p.presence && p.presence.p) all.push({ p: p.presence.p, tm: p.presence.tm, al: p.presence.al }); for (const b of BOTS) all.push({ p: [b.x, b.y, b.z], tm: b.tm, al: b.al });
    for (const a of all) if (a.al && Math.hypot(a.p[0], a.p[2] - GS.cz) < 6.2 && Math.abs(a.p[1] - 0) < 6) n[a.tm]++;
    GS.ct = n; const net = n[0] - n[1];
    if (net !== 0) { const sp = (1.7 + 0.6 * (Math.min(Math.abs(net), 3) - 1)) * ((n[0] > 0 && n[1] > 0) ? 0.45 : 1); GS.cz += (net > 0 ? -1 : 1) * sp * dt; }
    if (GS.cz <= -GOAL) { GS.cz = -GOAL; endMatch(0); } else if (GS.cz >= GOAL) { GS.cz = GOAL; endMatch(1); } else if (GS.tl <= 0) endMatch(Math.abs(GS.cz) < 1 ? -1 : GS.cz < 0 ? 0 : 1);
  } else if (GS.ph === 'end') { GS.et -= dt; if (GS.et <= 0) { GS.ph = 'lobby'; GS.cz = 0; GS.rid++; } }
}
function endMatch(w) { GS.ph = 'end'; GS.w = w; GS.et = 10; }
function followGS() {
  if (GS.map !== undefined && GS.map !== WORLD.map) { loadMap(GS.map); respawn(); feed('MAP: ' + MAP_NAMES[GS.map], '#9cf'); }
  if (GS.rid !== lastRid) { lastRid = GS.rid; if (GS.ph === 'play') { me.k = me.d = 0; sfx('start'); $('center').innerHTML = 'MATCH START<small>カートを敵基地へ押し込め</small>'; centerT = 2.5; } respawn(); }
}

// ------------------------------------------------------------ presence
let sendT = 0;
function sendPresence() {
  const pr = { v: 1, rm: NET.code, n: me.name, tm: me.team, cl: me.cls, p: [Math.round(me.x * 100) / 100, Math.round(me.y * 100) / 100, Math.round(me.z * 100) / 100], vx: Math.round(me.vx * 10) / 10, vz: Math.round(me.vz * 10) / 10,
    yw: Math.round(me.yaw * 100) / 100, pt: Math.round(me.pitch * 100) / 100, hp: Math.round(me.hp), al: me.alive ? 1 : 0, cx: me.cloak > 0 ? 1 : 0, sl: me.slideT > 0 ? 1 : 0, zp: me.zip ? 1 : 0, gp: me.zip ? [Math.round(me.zip.x * 10) / 10, Math.round(me.zip.y * 10) / 10, Math.round(me.zip.z * 10) / 10] : 0, k: me.k, d: me.d, ev: me.events };
  if (netLeader() === NET.me) pr.bots = botsPack(); pr.gs = { map: GS.map, bf: GS.bf, ph: GS.ph, tl: Math.round(GS.tl * 10) / 10, cz: Math.round(GS.cz * 100) / 100, w: GS.w, et: Math.round(GS.et * 10) / 10, rid: GS.rid, ct: GS.ct };
  NET.room.set(pr);
}

// ------------------------------------------------------------ HUD
function buildClsPick() {
  const el = $('clspick'); if (!el) return; el.innerHTML = CLS.map((c, i) => '<div class="' + (i === me.cls ? 'on' : '') + '" data-i="' + i + '"><b>' + (i + 1) + ' ' + c.n + '</b>HP ' + c.hp + '<br>' + c.w.n + '<br>' + c.ab.n + '<br><span style="color:#8ab">' + c.d + '</span></div>').join('');
  el.querySelectorAll('div').forEach(d => d.onclick = () => { me.cls = +d.dataset.i; buildClsPick(); });
}
function updateHUD(dt) {
  const c = CLS[me.cls], f = $('hpfill'); f.style.width = (me.hp / c.hp * 100) + '%'; f.style.background = me.hp / c.hp < 0.3 ? 'linear-gradient(#ff6a5a,#b01818)' : 'linear-gradient(#5be07a,#1f9a3c)'; $('hptxt').textContent = Math.ceil(me.hp);
  $('cls').innerHTML = '<span style="color:' + TEAM[me.team].css + '">' + TEAM[me.team].n + '</span> / ' + c.n + ' / K ' + me.k + '  D ' + me.d + '  A ' + me.a; $('abilfill').style.width = (1 - me.abCd / c.ab.cd) * 100 + '%'; $('abilfill').style.background = me.abCd > 0 ? '#678' : '#ffd23a';
  $('am').textContent = me.reloadT > 0 ? 'RELOAD' : me.ammo; $('wn').textContent = c.w.n + '  [Q] ' + c.ab.n; $('dash').textContent = 'DASH ' + '■'.repeat(Math.floor(me.dashC)) + '□'.repeat(c.dash - Math.floor(me.dashC)) + (me.zip ? '   [E]押しっぱ:スイング W:巻取 SPACE:離脱' : '   [E] グラップル');
  const m = Math.max(0, Math.ceil(GS.tl)); $('timer').textContent = GS.ph === 'lobby' ? 'WARM-UP' : Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');
  $('cartmark').style.left = (50 + GS.cz / GOAL * 50) + '%'; const ct = GS.ct || [0, 0];
  $('cstat').innerHTML = GS.ph === 'play' ? (ct[0] > 0 && ct[1] > 0 ? (ct[0] === ct[1] ? 'CONTESTED' : '<span style="color:' + (ct[0] > ct[1] ? TEAM[0].css : TEAM[1].css) + '">' + (ct[0] > ct[1] ? 'BLUE' : 'ORANGE') + ' PUSHING (CONTESTED)</span>') : ct[0] > 0 ? '<span style="color:' + TEAM[0].css + '">BLUE PUSHING x' + ct[0] + '</span>' : ct[1] > 0 ? '<span style="color:' + TEAM[1].css + '">ORANGE PUSHING x' + ct[1] + '</span>' : 'カートに近づけ') : '';
  $('cross').className = 'hud ' + (me.ads > 0.5 ? 'ads ' : '') + (me.killT > 0 ? 'kill' : me.hitT > 0 ? 'hit' : ''); me.hitT = Math.max(0, me.hitT - dt); me.killT = Math.max(0, me.killT - dt);
  $('speed').style.opacity = clamp(me.fovK * 0.8 + (me.zip ? 0.55 : 0) + (me.slideT > 0 ? 0.35 : 0), 0, 0.9); me.ksT = Math.max(0, me.ksT - dt); $('vig').style.opacity = vigT; vigT = Math.max(0, vigT - dt * 2);
  if (GS.ph === 'end') $('center').innerHTML = (GS.w < 0 ? 'DRAW' : '<span style="color:' + TEAM[GS.w].css + '">' + TEAM[GS.w].n + ' WINS</span>') + '<small>' + (GS.w === me.team ? 'VICTORY' : GS.w < 0 ? '' : 'DEFEAT') + '</small>'; else if (me.alive && centerT > 0) { centerT -= dt; if (centerT <= 0) $('center').innerHTML = ''; }
  const lb = $('lobby'); if (GS.ph === 'lobby') { const arr = [{ n: me.name, tm: me.team, cl: me.cls, me: 1 }]; for (const id in R) arr.push({ n: R[id].n, tm: R[id].tm, cl: R[id].cl }); lb.style.display = 'block';
    lb.innerHTML = '<h3>WARM-UP</h3>' + [0, 1].map(t => '<div style="color:' + TEAM[t].css + ';margin-top:6px"><b>' + TEAM[t].n + '</b></div>' + arr.filter(a => a.tm === t).map(a => '<div class="row"><span>' + (a.me ? '▶ ' : '') + a.n + '</span><span>' + CLS[a.cl].n + '</span></div>').join('')).join('') + '<div style="margin-top:10px;color:#9ab">' + (netLeader() === NET.me ? '<b style="color:#ffd23a">ENTER</b> で試合開始(ホスト)' : 'ホストの開始待ち') + '<br>T:チーム切替  1-3:クラス' + (netLeader() === NET.me ? '<br><b style="color:#ffd23a">B</b>: ボット人数 (各チーム ' + GS.bf + ' 人まで)' : '') + '<br>' + (netLeader() === NET.me ? '<b style="color:#ffd23a">M</b>: マップ変更 → ' : 'MAP: ') + MAP_NAMES[GS.map || 0] + '<br>ROOM: ' + NET.code + ' (' + arr.length + '人)</div>'; } else lb.style.display = 'none';
  const sc = $('score'); if (K.Tab) { const arr = [{ n: me.name, tm: me.team, cl: me.cls, k: me.k, d: me.d, me: 1 }]; for (const id in R) arr.push({ n: R[id].n, tm: R[id].tm, cl: R[id].cl, k: R[id].k, d: R[id].d }); sc.style.display = 'block';
    sc.innerHTML = [0, 1].map(t => '<table><tr><th style="color:' + TEAM[t].css + '">' + TEAM[t].n + '</th><th>CLASS</th><th>K</th><th>D</th></tr>' + arr.filter(a => a.tm === t).map(a => '<tr><td>' + (a.me ? '▶ ' : '') + a.n + '</td><td>' + CLS[a.cl].n + '</td><td>' + a.k + '</td><td>' + a.d + '</td></tr>').join('') + '</table>').join('<br>'); } else sc.style.display = 'none';
}

// ------------------------------------------------------------ viewmodel
let swX = 0, swY = 0, pYaw = 0, pPitch = 0;
const sstep = x => x * x * (3 - 2 * x), bump = (p, a, b) => p < a || p > b ? 0 : Math.sin((p - a) / (b - a) * Math.PI);
function updateVM(dt) {
  const key = me.cls + '_' + me.team; if (key !== vmKey) { if (vm) vmScene.remove(vm); vm = MODELS.viewmodel(me.cls, me.team); vmScene.add(vm); vmKey = key; }
  const u = vm.userData, w = CLS[me.cls].w; vmKick = Math.max(0, vmKick - dt * 9); const sp = Math.hypot(me.vx, me.vz); vmBob += dt * (me.onGround ? sp * 1.3 : 1);
  swX = clamp(swX + wrapPi(pYaw - me.yaw) * 0.5, -0.08, 0.08); swY = clamp(swY + (me.pitch - pPitch) * -0.5, -0.06, 0.06); pYaw = me.yaw; pPitch = me.pitch; swX *= Math.exp(-dt * 9); swY *= Math.exp(-dt * 9);
  const ads = me.ads, k = 1 - ads * 0.85, bobx = Math.sin(vmBob) * 0.006 * Math.min(1, sp / 7) * k, boby = Math.abs(Math.cos(vmBob)) * 0.006 * Math.min(1, sp / 7) * k;
  let rp = me.reloadT > 0 ? 1 - me.reloadT / w.rl : -1, rl = rp >= 0 ? bump(rp, 0, 1) : 0;
  vm.visible = me.alive;
  vm.position.set((0.17 + bobx) * (1 - ads) + swX * k, (-0.19 + boby) * (1 - ads) - u.sightY * ads - rl * 0.1 + swY * k, (-0.42 + vmKick * 0.05 * (1 - ads * 0.5)) + (ads ? 0.04 * ads : 0));
  vm.rotation.set(vmKick * 0.06 + rl * 0.35 + swY * 0.6, 0.04 * (1 - ads) + (me.slideT > 0 ? 0.25 : 0) + swX * 0.8 + rl * 0.3, (me.slideT > 0 ? 0.35 : 0) + rl * 0.25 + swX * 0.5);
  // reload: mag drops out, left hand fetches, new mag in, bolt racked
  const magOut = rp < 0 ? 0 : bump(rp, 0.12, 0.45) * 0.9 + (rp > 0.45 && rp < 0.55 ? 0.9 : 0) * 0 + bump(rp, 0.45, 0.75) * 0.9, hand = rp < 0 ? 0 : bump(rp, 0.08, 0.8);
  u.mag.position.y = -0.2 * (rp >= 0 && rp < 0.45 ? sstep(clamp((rp - 0.12) / 0.2, 0, 1)) : rp >= 0.45 && rp < 0.75 ? 1 - sstep(clamp((rp - 0.5) / 0.22, 0, 1)) : 0);
  u.lh.position.set(0, -0.1 * hand, (0.3 + (u.lh.userData.hz + 0.3) * 0) * hand * 0.8); u.lh.rotation.x = hand * 0.3;
  u.bolt.position.z = vmKick * 0.045 + (rp > 0.8 ? bump(rp, 0.8, 1) * 0.06 : 0);
  u.flash.visible = vmKick > 0.8; u.flash.rotation.z = Math.random() * 6; u.flash.scale.setScalar(0.8 + Math.random() * 0.6); u.dot.visible = ads > 0.85;
}

// ------------------------------------------------------------ main loop
let last = performance.now(), frameN = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now; frameN++; if (slowT > 0) { slowT -= dt; dt *= 0.3; }
  if (started) {
    followGS(); MUS.setIntensity(GS.ph === 'play' ? (GS.tl < 60 ? 2 : 1) : 0); if (NET.room && netLeader() === NET.me) leaderTick(dt); botsTick(dt);
    updateMe(dt); { const want = mouse.r && me.alive && me.reloadT <= 0 && me.slideT <= 0 && me.dashT <= 0 && (locked || TEST) ? 1 : 0; me.ads += (want - me.ads) * Math.min(1, dt * 13); if (me.lastShot > 0) me.lastShot -= dt; else if (me.recAcc > 0) { const r = Math.min(me.recAcc, dt * 0.3 + me.recAcc * dt * 5); me.pitch -= r; me.recAcc -= r; } if (pressed.KeyR) startReload(); }
    if (false) startReload(); if (pressed.KeyQ) ability();
    if (me.reloadT > 0) { me.reloadT -= dt; if (me.reloadT <= 0) me.ammo = CLS[me.cls].w.mag; }
    me.fireT -= dt; me.kick = Math.max(0, me.kick - dt * 6);
    if (mouse.l && me.alive && me.fireT <= 0 && me.reloadT <= 0 && (locked || TEST)) { if (me.ammo > 0) shoot(); else startReload(); }
    const nowS = performance.now() / 1000; for (const b of WORLD.dyn) if (b.alive && nowS > b.until) removeBox(b);
    updateRemotes(dt); updateFx(dt); updateVM(dt); updateHUD(dt);
    sendT -= dt; if (sendT <= 0 && NET.room) { sendT = 0.075; sendPresence(); }
  }
  // cart (position from leader state), status colour
  { const cz = GS.cz || 0; cart.position.z += (cz - cart.position.z) * Math.min(1, dt * 8); const ct = GS.ct || [0, 0], col = ct[0] > ct[1] ? 0x38b6ff : ct[1] > ct[0] ? 0xff8a2a : (ct[0] > 0 ? 0xffffff : 0x888f99);
    cart.userData.core.material.color.setHex(col); cart.userData.ring.material.color.setHex(col); cart.userData.dome.material.color.setHex(col); cart.userData.core.rotation.y += dt * 1.5; cart.userData.core.position.y = 2.1 + Math.sin(performance.now() / 400) * 0.12; }
  // camera
  { const c0 = CLS[me.cls], sp0 = Math.hypot(me.vx, me.vz); me.fovK = Math.max(0, me.fovK - dt * 3); const tf = 82 + Math.min(8, sp0 * 0.5) + me.fovK * 12 + (me.zip ? 8 : 0); const nf = tf + (c0.w.fov - tf) * me.ads; if (Math.abs(nf - camera.fov) > 0.01) { camera.fov = nf; camera.updateProjectionMatrix(); } }
  shake = Math.max(0, shake - dt * 2.5); const sx = (Math.random() - 0.5) * shake * 0.05, sy = (Math.random() - 0.5) * shake * 0.05;
  camera.position.set(me.x, me.y + (me.alive ? me.eye : 0.4), me.z); camera.rotation.set(me.pitch + me.kick * 0.01 + sy, me.yaw + sx, me.alive ? 0 : 0.5);
  if (me.zip && me.alive) camera.rotation.z = clamp(-(me.vx * Math.cos(me.yaw) - me.vz * Math.sin(me.yaw)) * 0.008, -0.2, 0.2);
  if (me.zip && me.alive) { fwd3(_dir); setRope(myRope, me.x + Math.cos(me.yaw) * 0.28 - Math.sin(me.yaw) * 0.3, me.y + me.eye - 0.3, me.z - Math.sin(me.yaw) * 0.28 - Math.cos(me.yaw) * 0.3, me.zip.x, me.zip.y, me.zip.z); } else myRope.visible = false;
  renderer.render(scene, camera);
  if (started) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, vmCam); renderer.autoClear = true; }
  for (const k in pressed) pressed[k] = false;
}

// ------------------------------------------------------------ boot
async function join() {
  const nm = ($('name').value || '').trim() || ('P' + Math.floor(Math.random() * 900 + 100)), room = ($('room').value || 'LW1').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'LW1';
  me.name = nm.slice(0, 10); try { localStorage.setItem('lw-name', me.name); } catch (e) {}
  $('go').disabled = true;
  try { await netJoin(room, t => { $('stat').textContent = t; }); } catch (e) { $('stat').textContent = '接続できなかった。ネット環境を確認してね'; $('go').disabled = false; return; }
  MUS.start(); MUS.setMap(WORLD.map); $('menu').classList.add('hidden'); started = true; GS.ph = 'lobby'; respawn(); sendPresence(); lastRid = GS.rid;
  $('hint').textContent = 'クリックで操作開始 / WASD 移動 / E グラップルスイング / Q アビリティ';
  setTimeout(() => { if (Q.has('team')) me.team = +Q.get('team'); else { const cnt = [0, 0]; for (const id in R) if (!isBotId(id)) cnt[R[id].tm]++; me.team = cnt[0] <= cnt[1] ? 0 : 1; } respawn(); }, 1400);
  if (!TEST) renderer.domElement.requestPointerLock && renderer.domElement.requestPointerLock();
}
$('go').onclick = join; $('name').value = (() => { try { return localStorage.getItem('lw-name') || ''; } catch (e) { return ''; } })();
buildClsPick(); requestAnimationFrame(frame);
if (TEST) { $('name').value = Q.get('name') || 'T' + Math.floor(Math.random() * 90 + 10); $('room').value = Q.get('room') || 'TEST'; if (Q.has('cls')) me.cls = +Q.get('cls'); me.team = +Q.get('team') || 0; join(); }
window.LW = { me, R, get GS() { return GS; }, WORLD, startMatch, sfx, shoot, ability, setGS: g => { GS = g; } };
