'use strict';
/* Arena: point-symmetric map around the cart rail (z axis). Team 0 (blue) base at z=+60, team 1 (orange) at z=-60.
   Everything is axis-aligned boxes so collision + hitscan stay trivial and identical on every client. */
const WORLD = { boxes: [], byId: {}, zips: [], scene: null, root: null, map: -1, grav: 26, dyn: [], goal: 50, half: { x: 30, z: 70 } };
const STEP = 1.15;

function wTex(draw, w, h, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep[0], rep[1]); return t;
}
const edgeMat = new THREE.LineBasicMaterial({ color: 0x07090c });

function addBox(cx, cz, w, d, h, o) {
  o = o || {}; const y0 = o.y0 || 0, id = o.id !== undefined ? o.id : WORLD.boxes.length;
  const b = { id, x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, y0, y1: y0 + h, hp: o.hp || Infinity, maxhp: o.hp || Infinity, brk: !!o.hp, alive: true, mesh: null, until: o.until || 0 };
  const geo = new THREE.BoxGeometry(w, h, d), m = new THREE.Mesh(geo, o.mat);
  m.position.set(cx, y0 + h / 2, cz); m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat)); b.mesh = m; WORLD.root.add(m);
  WORLD.boxes.push(b); WORLD.byId[id] = b; if (o.dyn) WORLD.dyn.push(b); return b;
}
function removeBox(b) { if (!b.alive) return; b.alive = false; b.mesh.visible = false; }

// ---- collision for a standing/sliding AABB-ish body (square footprint, radius R)
const PR = 0.34;
function overlapXZ(b, x, z) { return x + PR > b.x0 && x - PR < b.x1 && z + PR > b.z0 && z - PR < b.z1; }
function moveBody(p, hgt, dt) {
  // x
  p.x += p.vx * dt; resolveAxis(p, hgt, 'x');
  p.z += p.vz * dt; resolveAxis(p, hgt, 'z');
  p.y += p.vy * dt; p.onGround = false;
  for (const b of WORLD.boxes) if (b.alive && overlapXZ(b, p.x, p.z) && p.y < b.y1 && p.y + hgt > b.y0) {
    if (p.vy <= 0 && p.y - p.vy * dt >= b.y1 - 0.05) { p.y = b.y1; p.vy = 0; p.onGround = true; } else if (p.vy > 0) { p.y = b.y0 - hgt - 0.001; p.vy = 0; }
  }
  if (p.y <= 0) { p.y = 0; if (p.vy < 0) p.vy = 0; p.onGround = true; }
  const hx = WORLD.half.x - PR, hz = WORLD.half.z - PR; p.x = Math.max(-hx, Math.min(hx, p.x)); p.z = Math.max(-hz, Math.min(hz, p.z));
}
function resolveAxis(p, hgt, ax) {
  for (const b of WORLD.boxes) {
    if (!b.alive || !overlapXZ(b, p.x, p.z) || !(p.y < b.y1 - 0.001 && p.y + hgt > b.y0 + 0.001)) continue;
    if (b.y1 - p.y <= STEP && (p.onGround || p.y > 0.01 || true) && p.vy <= 0.5) { p.y = b.y1; p.onGround = true; if (p.vy < 0) p.vy = 0; continue; }   // step up onto stairs / low cover
    if (ax === 'x') { p.x = (p.x < (b.x0 + b.x1) / 2) ? b.x0 - PR : b.x1 + PR; p.vx = 0; } else { p.z = (p.z < (b.z0 + b.z1) / 2) ? b.z0 - PR : b.z1 + PR; p.vz = 0; }
  }
}

// ---- hitscan
function rayAABB(ox, oy, oz, dx, dy, dz, x0, x1, y0, y1, z0, z1) {
  let t0 = 0, t1 = 1e9;
  const o = [ox, oy, oz], d = [dx, dy, dz], lo = [x0, y0, z0], hi = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return -1; continue; }
    let a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i]; if (a > b) { const t = a; a = b; b = t; }
    if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1;
  }
  return t0;
}
function rayWorld(ox, oy, oz, dx, dy, dz, max) {
  let best = max, box = null;
  for (const b of WORLD.boxes) if (b.alive) { const t = rayAABB(ox, oy, oz, dx, dy, dz, b.x0, b.x1, b.y0, b.y1, b.z0, b.z1); if (t >= 0 && t < best) { best = t; box = b; } }
  if (dy < -1e-6) { const t = -oy / dy; if (t > 0 && t < best) { best = t; box = null; } }
  return { t: best, box };
}

// ---- build
const MAP_NAMES = ['FACTORY 工場', 'CITY 市街地', 'FOREST 森', 'SPACE 宇宙'];
const THEMES = [
  { bg: 0x151c28, fog: 0x151c28, fn: 40, ff: 150, sky: 0xb8c8e8, gnd: 0x2a2c34, hi: 0.95, sun: 0xfff0dc, si: 0.9, grav: 26 },
  { bg: 0x2b3a58, fog: 0x2b3a58, fn: 50, ff: 190, sky: 0xc8d4ff, gnd: 0x3a3340, hi: 1.0, sun: 0xffb878, si: 1.0, grav: 26 },
  { bg: 0x9cc7d8, fog: 0xa9cfc0, fn: 35, ff: 140, sky: 0xe4f6ff, gnd: 0x3c5a34, hi: 1.05, sun: 0xfff2c8, si: 1.0, grav: 24 },
  { bg: 0x03040c, fog: 0x070a18, fn: 60, ff: 260, sky: 0x8fa8ff, gnd: 0x221a38, hi: 0.85, sun: 0xa8c0ff, si: 0.8, grav: 13 }
];
function clearWorld() {
  if (WORLD.root) { WORLD.scene.remove(WORLD.root); WORLD.root.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  WORLD.root = new THREE.Group(); WORLD.scene.add(WORLD.root); WORLD.boxes.length = 0; WORLD.byId = {}; WORLD.dyn.length = 0; WORLD.zips = [];
}
const winBase = {};
function winMat(wr, hr, tint, lit) {
  const key = tint + '_' + lit; if (!winBase[key]) winBase[key] = wTex((x, w, h) => { x.fillStyle = tint; x.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) { const on = Math.random() < lit; x.fillStyle = on ? (Math.random() < 0.5 ? '#ffd88a' : '#9fe0ff') : '#161b24'; x.fillRect(i * 8 + 1, j * 8 + 2, 5, 4); } }, 32, 64);
  const t = winBase[key].clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(wr, hr); return new THREE.MeshLambertMaterial({ map: t });
}
function buildWorld(scene, id) {
  WORLD.scene = scene; clearWorld(); WORLD.map = id; WORLD.grav = THEMES[id].grav; const root = WORLD.root;
  const L = (c) => new THREE.MeshLambertMaterial({ color: c }), LE = (c, e) => new THREE.MeshLambertMaterial({ color: c, emissive: e });
  const B = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); root.add(b); return b; };
  const grid = (c0, c1, n) => wTex((x, w, h) => { x.fillStyle = c0; x.fillRect(0, 0, w, h); for (let i = 0; i < n; i++) { const v = Math.random() * 18 | 0; x.fillStyle = 'rgba(255,255,255,' + (v / 255) + ')'; x.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); } x.fillStyle = c1; x.fillRect(0, 0, w, 1); x.fillRect(0, 0, 1, h); }, 16, 16, [30, 70]);
  let M, groundMat;
  const sym = (x, z, w, d, h, o) => { addBox(x, z, w, d, h, o); addBox(-x, -z, w, d, h, o); };
  const tower = (x, z, dz, top, size, steps, m, sm) => { addBox(x, z, size, size, top, { mat: m || M.tower }); for (let i = 0; i < steps; i++) addBox(x, z + dz * (size / 2 + 0.5 + i), 3, 1, top - 1 - i, { mat: sm || M.step });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.4, 6), L(0x9aa4b0)); pole.position.set(x, top + 1.2, z); root.add(pole); const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), new THREE.MeshBasicMaterial({ color: 0x66f0ff })); cap.position.set(x, top + 2.4, z); root.add(cap); };
  const house = (cx, cz, wd, dp, h, stairDir, wm, rm) => {
    const t = 1, door = 3.4; wm = wm || M.wall; rm = rm || M.tower;
    [-1, 1].forEach(s => { const lw = (wd - door) / 2; addBox(cx - (door + lw) / 2, cz + s * (dp - t) / 2, lw, t, h, { mat: wm }); addBox(cx + (door + lw) / 2, cz + s * (dp - t) / 2, lw, t, h, { mat: wm });
      const Ln = dp - 2 * t, seg = (Ln - door) / 2, sx = cx + s * (wd - t) / 2; addBox(sx, cz - (door / 2 + seg / 2), t, seg, h, { mat: wm }); addBox(sx, cz + (door / 2 + seg / 2), t, seg, h, { mat: wm }); });
    addBox(cx, cz, wd, dp, 0.6, { y0: h, mat: rm });
    for (let i = 0; i < 4; i++) addBox(cx + stairDir * (wd / 2 + 0.5 + i), cz, 1, 3, h + 0.6 - 1 - i, { mat: M.step });
    addBox(cx - 2.5, cz - 1.5, 1.4, 1.4, 1.4, { mat: M.crate }); addBox(cx + 2.5, cz + 1.5, 1.4, 1.4, 1.4, { mat: M.crate });
  };
  const bound = (m, vis) => { const o = { mat: m }; addBox(31, 0, 2, 142, 7, o); addBox(-31, 0, 2, 142, 7, o); addBox(0, 71, 64, 2, 7, o); addBox(0, -71, 64, 2, 7, o); };
  const lamp = (x, z, h, c) => { B(0.2, h, 0.2, L(0x303640), x, h / 2, z); B(0.9, 0.18, 0.5, new THREE.MeshBasicMaterial({ color: c }), x, h, z); };

  if (id === 0) {          // ===================== FACTORY
    const concrete = wTex((x, w, h) => { x.fillStyle = '#3a3f47'; x.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { const v = 52 + Math.random() * 22 | 0; x.fillStyle = 'rgb(' + v + ',' + (v + 3) + ',' + (v + 8) + ')'; x.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); } x.fillStyle = '#23272d'; x.fillRect(0, 0, w, 1); x.fillRect(0, 0, 1, h); }, 16, 16, [30, 70]);
    groundMat = new THREE.MeshLambertMaterial({ map: concrete });
    M = { wall: L(0x4a5058), tower: L(0x2f353d), crate: L(0x6a5a44), brk: LE(0xc27a34, 0x2a1204), step: L(0x59606a), bound: L(0x1d2128) };
    WORLD.mats = M; bound(M.bound);
    sym(-7.5, 9, 5, 1, 2.4, { mat: M.brk, hp: 140 }); sym(-5, 19, 1.6, 1.6, 1.6, { mat: M.crate }); sym(-12, 4, 3, 3, 3.2, { mat: M.wall }); sym(-23, 30, 5, 5, 4.5, { mat: M.wall });
    sym(-11, 30, 7, 1, 2.4, { mat: M.brk, hp: 160 }); sym(-7, 37, 6, 1, 2.4, { mat: M.brk, hp: 160 }); sym(-18, 45, 6, 1, 2.2, { mat: M.wall }); sym(-14, 53, 12, 1, 2.4, { mat: M.wall }); sym(-26, 12, 3, 8, 2.4, { mat: M.brk, hp: 200 });
    tower(-18, 14, 1, 8, 6, 7); tower(18, 14, 1, 8, 6, 7); tower(18, -14, -1, 8, 6, 7); tower(-18, -14, -1, 8, 6, 7); tower(-12, 40, 1, 6, 3, 5); tower(12, 40, 1, 6, 3, 5); tower(12, -40, -1, 6, 3, 5); tower(-12, -40, -1, 6, 3, 5);
    sym(-26, 32, 5, 5, 26, { mat: M.wall }); sym(-27, 0, 5, 5, 26, { mat: M.wall }); sym(-10, 2, 3, 3, 22, { mat: M.wall }); sym(-24, -30, 4, 4, 18, { mat: M.wall });
    house(-17, -5, 12, 8, 3.6, 1); house(17, 5, 12, 8, 3.6, -1); house(-17, 47, 10, 8, 3.6, 1); house(17, -47, 10, 8, 3.6, -1);
    sym(0, 16, 2, 2, 3, { mat: M.wall }); sym(0, 26, 3, 3, 2.4, { mat: M.brk, hp: 150 }); sym(0, 44, 6, 1, 2.4, { mat: M.brk, hp: 150 }); sym(-4, 52, 2, 2, 3, { mat: M.wall });
    sym(-21, 40, 8, 1, 3.2, { mat: M.wall }); sym(-25, 36, 1, 8, 3.2, { mat: M.brk, hp: 180 }); sym(-20, -22, 1, 10, 3.2, { mat: M.wall }); sym(-9, 22, 1, 6, 2.6, { mat: M.wall }); sym(-8, 15, 4, 1, 2.2, { mat: M.brk, hp: 140 });
    sym(-27.5, 18, 3, 16, 0.8, { y0: 4.4, mat: M.step }); sym(-27.5, 48, 3, 12, 0.8, { y0: 4.4, mat: M.step }); addBox(0, 0, 17, 2.4, 0.8, { y0: 13, mat: M.step });
  } else if (id === 1) {   // ===================== CITY
    const asphalt = wTex((x, w, h) => { x.fillStyle = '#2b2e35'; x.fillRect(0, 0, w, h); for (let i = 0; i < 2600; i++) { const v = 34 + Math.random() * 24 | 0; x.fillStyle = 'rgb(' + v + ',' + v + ',' + (v + 4) + ')'; x.fillRect(Math.random() * w | 0, Math.random() * h | 0, 1, 1); }
      x.fillStyle = '#3d4048'; x.fillRect(0, 0, 14, h); x.fillRect(w - 14, 0, 14, h); x.fillStyle = '#d8c14a'; for (let y = 0; y < h; y += 14) { x.fillRect(w * 0.27 | 0, y, 2, 8); x.fillRect(w * 0.73 | 0, y, 2, 8); } x.fillStyle = '#c9ccd4'; for (let y = 4; y < h; y += 90) { for (let i = 0; i < 6; i++) x.fillRect(w * 0.5 - 18 + i * 7, y, 4, 12); } }, 120, 280);
    asphalt.repeat.set(1, 1); groundMat = new THREE.MeshLambertMaterial({ map: asphalt });
    M = { wall: L(0x59606c), tower: L(0x3a3f4a), crate: L(0x6a5a44), brk: LE(0xd0803a, 0x30160a), step: L(0x6d7480), bound: L(0x14161c), red: L(0xb03a3a), blue: L(0x3a6ab0), yel: L(0xd8b83a), white: L(0xd8dce4), shop: L(0x7a6a58) };
    WORLD.mats = M; bound(M.bound);
    const bld = (x, z, w, d, h, tint, lit) => sym(x, z, w, d, h, { mat: winMat(Math.max(1, Math.round(w / 3)), Math.max(1, Math.round(h / 8)), tint || '#39424f', lit || 0.35) });
    bld(-22, 11, 12, 14, 24, '#3b4452', 0.4); bld(-22, 48, 12, 14, 17, '#4a4252', 0.3); bld(-27, -2, 4, 6, 30, '#2f3846', 0.5);
    house(-22, 29, 11, 12, 4.4, 1, M.shop, M.tower); house(22, -29, 11, 12, 4.4, -1, M.shop, M.tower);
    // cars & street cover
    sym(-6, 14, 2.3, 4.6, 1.5, { mat: M.red }); sym(5, 21, 2.3, 4.6, 1.5, { mat: M.blue }); sym(-5, 33, 2.3, 4.6, 1.5, { mat: M.yel }); sym(7, 42, 3, 9, 2.8, { mat: M.white }); sym(-8, 52, 2.3, 4.6, 1.5, { mat: M.blue });
    sym(-9, 24, 6, 1, 2.4, { mat: M.brk, hp: 150 }); sym(9, 6, 6, 1, 2.4, { mat: M.brk, hp: 150 }); sym(3, 31, 1, 6, 2.4, { mat: M.brk, hp: 150 }); sym(-3, 48, 5, 1, 2.4, { mat: M.brk, hp: 150 });
    sym(-12, 4, 2.4, 2.4, 2, { mat: M.crate }); sym(12, 37, 2.4, 2.4, 2, { mat: M.crate }); sym(0, 14, 2, 2, 1.2, { mat: M.step });
    // pedestrian overpass over the cart: slab at y6.5 + pillars + stair
    addBox(0, 0, 28, 4, 1, { y0: 6.5, mat: M.step }); sym(-15, 0, 2, 4, 7.5, { mat: M.tower });
    for (let i = 0; i < 6; i++) addBox(-15, 4 + i, 2, 1, 6.5 - 1 - i + 1, { mat: M.step });
    for (let i = 0; i < 6; i++) addBox(15, -4 - i, 2, 1, 6.5 - 1 - i + 1, { mat: M.step });
    // billboards (tall anchor points) and low walls
    sym(-14, 40, 1, 10, 3, { mat: M.wall }); sym(-4, 60, 6, 1, 2.4, { mat: M.wall }); sym(-15, 24, 1.4, 1.4, 14, { mat: M.tower }); sym(14, 12, 1.4, 1.4, 16, { mat: M.tower });
    for (let z = -60; z <= 60; z += 15) { lamp(-27, z, 6, 0xffe9a8); lamp(27, z + 7, 6, 0xffe9a8); }
    // skyline backdrop (visual only)
    for (let i = 0; i < 22; i++) { const s = i % 2 ? 1 : -1, w = rnd(8, 18), h = rnd(25, 80), z = -80 + i * 7.5, x = s * (38 + rnd(0, 14)); B(w, h, rnd(8, 14), winMat(Math.round(w / 3), Math.round(h / 8), '#2a313d', 0.5), x, h / 2, z); }
  } else if (id === 2) {   // ===================== FOREST
    const grass = wTex((x, w, h) => { x.fillStyle = '#3f6a35'; x.fillRect(0, 0, w, h); for (let i = 0; i < 120; i++) { const g = 80 + Math.random() * 50 | 0; x.fillStyle = 'rgb(' + (g * 0.5 | 0) + ',' + g + ',' + (g * 0.4 | 0) + ')'; x.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); } for (let i = 0; i < 10; i++) { x.fillStyle = '#6b5a3a'; x.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 1); } }, 16, 16, [30, 70]);
    groundMat = new THREE.MeshLambertMaterial({ map: grass });
    M = { wall: L(0x7a7f86), tower: L(0x6a5a44), crate: L(0x7a6040), brk: LE(0x9a6a34, 0x1e1006), step: L(0x8a8f96), bound: L(0x1f3a24), bark: L(0x5a3e28), rock: L(0x80858c), leaf: L(0x2f7a3a), leaf2: L(0x2a6a45), wood: L(0x8a6a44) };
    WORLD.mats = M; bound(M.bound);
    const pine = (x, z, h, r, solid) => { addBox(x, z, 1.1, 1.1, h, { mat: M.bark }); for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(r * (1 - k * 0.25), h * 0.38, 6), k % 2 ? M.leaf2 : M.leaf); c.position.set(x, h * (0.45 + k * 0.22), z); root.add(c); } };
    const treeS = (x, z, h, r) => { pine(x, z, h, r); pine(-x, -z, h, r); };
    [[-8, 12, 12, 3.2], [-20, 6, 16, 3.6], [-13, 24, 11, 3], [-24, 22, 15, 3.6], [-6, 30, 10, 2.8], [-19, 36, 14, 3.4], [-26, 44, 12, 3.2], [-10, 46, 11, 3], [-5, 55, 10, 2.8], [-14, 16, 18, 3.8], [-27, 30, 17, 3.8], [-3, 20, 9, 2.6]].forEach(t => treeS(t[0], t[1], t[2], t[3]));
    // boulders / hills
    sym(-18, 28, 8, 8, 2, { mat: M.rock }); sym(-18, 28, 4.5, 4.5, 2, { y0: 2, mat: M.rock }); for (let i = 0; i < 3; i++) { addBox(-18 + 6 + i, 28, 1, 3, 1.6 - i * 0.5, { mat: M.rock }); addBox(18 - 6 - i, -28, 1, 3, 1.6 - i * 0.5, { mat: M.rock }); }
    sym(-9, 5, 3.4, 2.6, 2.2, { mat: M.rock }); sym(8, 38, 3.8, 3, 2.6, { mat: M.rock }); sym(2, 24, 2.6, 2.6, 1.7, { mat: M.rock });
    // logs / fallen trees (breakable)
    sym(-8, 17, 7, 1.1, 1.2, { mat: M.brk, hp: 140 }); sym(7, 31, 8, 1.2, 1.4, { mat: M.brk, hp: 150 }); sym(-12, 50, 6, 1.1, 1.4, { mat: M.brk, hp: 140 }); sym(-4, 38, 1.2, 7, 1.3, { mat: M.brk, hp: 140 });
    // cabin with rooftop stair
    house(-17, -6, 12, 9, 3.8, 1, M.wood, M.bark); house(17, 6, 12, 9, 3.8, -1, M.wood, M.bark);
    // tall old-growth trunks for grappling
    sym(-24, 2, 1.8, 1.8, 24, { mat: M.bark }); sym(-10, -2, 1.8, 1.8, 20, { mat: M.bark });
    for (let i = 0; i < 2; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(5, 8, 6), M.leaf); c.position.set(i ? 24 : -24, i ? 22 : 24, i ? -2 : 2); root.add(c); const c2 = new THREE.Mesh(new THREE.ConeGeometry(4.5, 7, 6), M.leaf2); c2.position.set(i ? 10 : -10, 19, i ? 2 : -2); root.add(c2); }
    // backdrop trees (visual)
    for (let i = 0; i < 46; i++) { const s = i % 2 ? 1 : -1, z = -78 + (i >> 1) * 6.8, x = s * (34 + rnd(0, 12)), h = rnd(10, 22); const c = new THREE.Mesh(new THREE.ConeGeometry(rnd(3, 5), h, 6), i % 3 ? M.leaf : M.leaf2); c.position.set(x, h / 2, z); root.add(c); }
    for (let z = -80; z <= 80; z += 22) { const m = new THREE.Mesh(new THREE.ConeGeometry(14, 30, 5), L(0x4a6a58)); m.position.set(-70, 15, z); root.add(m); const m2 = m.clone(); m2.position.x = 70; root.add(m2); }
  } else {                  // ===================== SPACE
    const floor = wTex((x, w, h) => { x.fillStyle = '#1a1d2e'; x.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(120,140,255,' + (Math.random() * 0.12) + ')'; x.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); } x.fillStyle = '#4fe3ff'; x.fillRect(0, 0, w, 1); x.fillRect(0, 0, 1, h); x.fillStyle = '#2b3150'; x.fillRect(8, 8, 1, 1); }, 16, 16, [15, 35]);
    groundMat = new THREE.MeshLambertMaterial({ map: floor, emissive: 0x0a0c1a });
    M = { wall: LE(0x3a4260, 0x0a0d1c), tower: LE(0x2a3050, 0x080a18), crate: LE(0x4a4f78, 0x10122a), brk: new THREE.MeshLambertMaterial({ color: 0x40d0ff, emissive: 0x0a5a78, transparent: true, opacity: 0.82 }), step: LE(0x5a628c, 0x10142a), bound: new THREE.MeshLambertMaterial({ color: 0x4fe3ff, emissive: 0x1a8aa8, transparent: true, opacity: 0.22 }), neon: new THREE.MeshBasicMaterial({ color: 0x4fe3ff }), neon2: new THREE.MeshBasicMaterial({ color: 0xff4fd8 }) };
    WORLD.mats = M; bound(M.bound);
    // star field + planet + nebula (visual)
    const sp = new Float32Array(1400 * 3); for (let i = 0; i < 1400; i++) { const r = 180 + Math.random() * 120, th = Math.random() * 6.283, ph = Math.acos(2 * Math.random() - 1); sp[i * 3] = r * Math.sin(ph) * Math.cos(th); sp[i * 3 + 1] = Math.abs(r * Math.cos(ph)) * 0.9 + 5; sp[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); root.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false })));
    const planet = new THREE.Mesh(new THREE.SphereGeometry(45, 14, 10), new THREE.MeshBasicMaterial({ color: 0x6a4ad8, fog: false })); planet.position.set(-130, 70, -170); root.add(planet); const ring = new THREE.Mesh(new THREE.RingGeometry(62, 80, 24), new THREE.MeshBasicMaterial({ color: 0xc8a8ff, side: THREE.DoubleSide, transparent: true, opacity: 0.5, fog: false })); ring.position.copy(planet.position); ring.rotation.x = 1.2; root.add(ring);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(14, 10, 8), new THREE.MeshBasicMaterial({ color: 0xd8dff0, fog: false })); moon.position.set(120, 55, 160); root.add(moon);
    for (let i = 0; i < 16; i++) { const a = new THREE.Mesh(new THREE.DodecahedronGeometry(rnd(2, 6), 0), L(0x4a4660)); const s = i % 2 ? 1 : -1; a.position.set(s * rnd(40, 90), rnd(-10, 40), rnd(-90, 90)); a.rotation.set(rnd(0, 3), rnd(0, 3), 0); root.add(a); }
    // cover with neon trims
    const neonBox = (x, z, w, d, h, o) => { sym(x, z, w, d, h, o); const nm = (x + z) > 0 ? M.neon : M.neon2; B(w + 0.05, 0.12, d + 0.05, nm, x, h * 0.7, z); B(w + 0.05, 0.12, d + 0.05, nm, -x, h * 0.7, -z); };
    neonBox(-8, 12, 3, 3, 2.4, { mat: M.wall }); neonBox(6, 20, 2, 2, 1.6, { mat: M.crate }); neonBox(-6, 32, 4, 1.2, 2.4, { mat: M.wall }); neonBox(8, 44, 3, 3, 2.2, { mat: M.crate }); neonBox(-12, 50, 6, 1, 2.2, { mat: M.wall });
    sym(-14, 24, 6, 1, 2.4, { mat: M.brk, hp: 150 }); sym(0, 28, 4, 1, 2.4, { mat: M.brk, hp: 150 }); sym(-4, 40, 1, 6, 2.4, { mat: M.brk, hp: 150 }); sym(12, 10, 5, 1, 2.4, { mat: M.brk, hp: 140 });
    // pylons / platforms (stairs) and tall spires with glowing cores
    tower(-18, 16, 1, 6, 7, 6, M.tower, M.step); tower(18, 16, 1, 6, 7, 6, M.tower, M.step); tower(18, -16, -1, 6, 7, 6, M.tower, M.step); tower(-18, -16, -1, 6, 7, 6, M.tower, M.step);
    sym(-25, 36, 4, 4, 28, { mat: M.tower }); sym(-26, 4, 4, 4, 30, { mat: M.tower }); sym(-9, 3, 3, 3, 21, { mat: M.tower }); sym(-14, 38, 3, 3, 16, { mat: M.tower });
    [[-25, 36, 28], [25, -36, 28], [-26, 4, 30], [26, -4, 30]].forEach(a => { B(0.5, 30, 0.5, M.neon, a[0], a[2] - 6, a[1]); });
    house(-18, -5, 12, 8, 3.6, 1, M.wall, M.tower); house(18, 5, 12, 8, 3.6, -1, M.wall, M.tower);
    addBox(0, 0, 18, 2.4, 0.8, { y0: 12, mat: M.step }); B(18, 0.14, 2.6, M.neon, 0, 12.8, 0);
    // hovering platforms (grapple / low-grav jumps)
    sym(-10, 30, 7, 7, 0.9, { y0: 7, mat: M.step }); sym(14, 40, 7, 7, 0.9, { y0: 9, mat: M.step });
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 140), groundMat); ground.rotation.x = -Math.PI / 2; root.add(ground);
  if (id === 3) { const gl = new THREE.Mesh(new THREE.PlaneGeometry(64, 144), new THREE.MeshBasicMaterial({ color: 0x4fe3ff, transparent: true, opacity: 0.08 })); gl.rotation.x = -Math.PI / 2; gl.position.y = -0.05; root.add(gl); }
  // team pads, rail, goals
  [[0x38b6ff, 60], [0xff8a2a, -60]].forEach(([c, z]) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(40, 16), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.16 })); p.rotation.x = -Math.PI / 2; p.position.set(0, 0.03, z); root.add(p); });
  const railM = L(id === 3 ? 0x4fe3ff : 0x20252b), sleep = L(id === 2 ? 0x5a4630 : 0x4a4036);
  [-1, 1].forEach(s => { const r = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 112), id === 3 ? new THREE.MeshBasicMaterial({ color: 0x4fe3ff }) : railM); r.position.set(s * 0.8, 0.07, 0); root.add(r); });
  for (let z = -54; z <= 54; z += 1.6) { const t = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.34), sleep); t.position.set(0, 0.04, z); root.add(t); }
  [[0x38b6ff, -WORLD.goal], [0xff8a2a, WORLD.goal]].forEach(([c, z]) => {
    const g = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.8, 32), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); g.rotation.x = -Math.PI / 2; g.position.set(0, 0.06, z); root.add(g);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 40, 16, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })); beam.position.set(0, 20, z); root.add(beam);
  });
}
