'use strict';
/* NPC bots. Simulated by the room leader only; their state rides in the leader's presence (bots:[...]) and every client renders them like remote players.
   Bot shots are 'bf' events; hits on bots from clients are 'h' events to the leader; deaths are 'bd' events. */
const BOTS = [], BNAMES = ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT', 'GOLF', 'HOTEL', 'INDIA', 'JULIET'];
let botSeq = 0, botEnsureT = 0;
const isBotId = id => typeof id === 'string' && id[0] === '#';
const r2 = v => Math.round(v * 100) / 100, r1 = v => Math.round(v * 10) / 10;

function botSpawnPos(b) { b.x = rnd(-13, 13); b.z = b.tm === 0 ? rnd(58, 64) : -rnd(58, 64); b.y = 0; b.vx = b.vy = b.vz = 0; b.yaw = b.tm === 0 ? 0 : Math.PI; b.hp = CLS[b.cl].hp; b.al = 1; b.ammo = CLS[b.cl].w.mag; b.reloadT = 0; b.fireT = 0; b.inv = 2; b.tgt = null; b.stuckT = 0; b.cloak = 0; b.zip = null; b.zipCd = rnd(1, 3); }
function botAdd(tm) {
  const cl = [0, 1, 1, 2][Math.floor(Math.random() * 4)], id = '#' + (++botSeq), b = { id, n: 'BOT-' + BNAMES[(botSeq - 1) % BNAMES.length], tm, cl, pitch: 0, onGround: true, respT: 0, burst: 0, burstT: rnd(0, 0.5), strafe: Math.random() < 0.5 ? 1 : -1, strafeT: rnd(0.5, 1.5), tgtT: 0, react: 0, lastX: 0, lastZ: 0, chkT: 0, avoid: 0, avoidAng: 0, ang: rnd(0, Math.PI * 2), tgtV: 0 };
  botSpawnPos(b); BOTS.push(b); return b;
}
function botsReset() { for (const b of BOTS) botSpawnPos(b); }
function botHumans() { const h = [0, 0]; if (started) h[me.team]++; for (const id in R) if (!isBotId(id)) h[R[id].tm]++; return h; }
function botsEnsure() {
  const h = botHumans(), bf = GS.bf === undefined ? 3 : GS.bf;
  for (let t = 0; t < 2; t++) { const want = Math.max(0, bf - h[t]); let have = BOTS.filter(b => b.tm === t);
    while (have.length < want) { botAdd(t); have = BOTS.filter(b => b.tm === t); }
    while (have.length > want) { const b = have.pop(); BOTS.splice(BOTS.indexOf(b), 1); } }
}
function botEye(b) { return b.y + 1.55; }
function botTargets(b) {
  const out = []; if (me.alive && me.team !== b.tm && !(me.cloak > 0)) out.push({ id: NET.me, x: me.x, y: me.y, z: me.z, human: 1, vx: me.vx, vz: me.vz });
  for (const id in R) { const r = R[id]; if (isBotId(id) || !r.al || r.tm === b.tm || r.cloakOn) continue; out.push({ id, x: r.x, y: r.y, z: r.z, human: 1, vx: r.vx, vz: r.vz }); }
  for (const o of BOTS) if (o.al && o.tm !== b.tm && o.cloak <= 0) out.push({ id: o.id, x: o.x, y: o.y, z: o.z, bot: o, vx: o.vx, vz: o.vz });
  return out;
}
function botPickTarget(b) {
  let best = null, bd = 56; const ex = b.x, ey = botEye(b), ez = b.z;
  for (const t of botTargets(b)) { const dx = t.x - ex, dy = t.y + 1.2 - ey, dz = t.z - ez, d = Math.hypot(dx, dy, dz); if (d > bd) continue; const w = rayWorld(ex, ey, ez, dx / d, dy / d, dz / d, d); if (w.box && w.t < d - 0.6) continue; if (w.t < d - 0.6 && !w.box) continue; bd = d; best = t; }
  if (best !== (b.tgt && b.tgt.id) && (!b.tgt || b.tgt.id !== (best && best.id))) b.react = 0.25 + Math.random() * 0.25;
  b.tgt = best;
}
function damageBot(id, dmg, head, killer) {
  const b = BOTS.find(x => x.id === id); if (!b || !b.al || b.inv > 0) return; b.hp -= dmg;
  if (b.hp <= 0) { b.hp = 0; b.al = 0; b.respT = GS.ph === 'play' ? 5 : 2; emit('bd', b.id, killer); botDeathFx(b.id, killer); }
}
function botDeathFx(botId, killer) {
  const r = R[botId], nm = r ? r.n : botId; if (killer === NET.me) { me.k++; me.killT = 0.5; sfx('kill'); me.hp = Math.min(CLS[me.cls].hp, me.hp + 25); me.ammo = Math.min(CLS[me.cls].w.mag, me.ammo + Math.ceil(CLS[me.cls].w.mag * 0.25)); }
  victimFx(botId, killer, nm, r);
  const kr = killer === NET.me ? { n: me.name } : R[killer]; feed((kr ? kr.n : '???') + ' ▶ ' + nm, killer === NET.me ? '#ffd23a' : '#ddd');
}
function botShotFx(botId, cls, ox, oy, oz, tx, ty, tz, tgtId, dmg) {
  const r = R[botId], col = r ? TEAM[r.tm].c : 0xffffff; tracer(ox, oy, oz, tx, ty, tz, col); addPart(ox, oy, oz, 0xffd070, 0.5, 0.06, 3);
  const d = Math.hypot(ox - me.x, oz - me.z); if (d < 60) sfx(['smg', 'ar', 'lmg'][cls] || 'smg', Math.max(0.1, 1 - d / 60) * 0.6);
  if (dmg > 0 && tgtId === NET.me) takeDamage(dmg, botId); else if (dmg === 0 && Math.hypot(tx - me.x, tz - me.z) < 3 && me.alive) { shake = Math.max(shake, 0.12); }
  if (dmg === 0) spark(tx, ty, tz, 0xcfd6e0, 2);
}
function botFire(b, t) {
  const w = CLS[b.cl].w, ox = b.x, oy = botEye(b) - 0.15, oz = b.z, tx = t.x, ty = t.y + 1.25, tz = t.z, dist = Math.hypot(tx - ox, tz - oz);
  b.ammo--; b.fireT = 1 / (w.rate * 0.55);
  const moving = Math.hypot(t.vx || 0, t.vz || 0) > 3, p = clamp(0.82 - dist / 75, 0.12, 0.7) * (moving ? 0.7 : 1) * (t.human ? 0.9 : 1);
  const hit = Math.random() < p, dmg = hit ? Math.round(w.dmg * 0.8) : 0, ex = hit ? tx + rnd(-0.15, 0.15) : tx + rnd(-1.4, 1.4), ey = hit ? ty + rnd(-0.4, 0.3) : ty + rnd(-1.4, 1.0), ez = hit ? tz + rnd(-0.15, 0.15) : tz + rnd(-1.4, 1.4);
  emit('bf', b.id, b.cl, r2(ox), r2(oy), r2(oz), r2(ex), r2(ey), r2(ez), t.id, dmg); botShotFx(b.id, b.cl, ox, oy, oz, ex, ey, ez, t.id, dmg);
  if (hit && t.bot) damageBot(t.id, dmg, 0, b.id);
  if (b.ammo <= 0) b.reloadT = w.rl;
}
function botGrapple(b, hx, hz) {
  const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l; const ox = b.x, oy = botEye(b), oz = b.z;
  for (const p of [0.8, 0.6, 1.0, 0.45]) { const dx = hx * Math.cos(p), dy = Math.sin(p), dz = hz * Math.cos(p), h = rayWorld(ox, oy, oz, dx, dy, dz, 55);
    if (h.box && h.t > 8 && oy + dy * h.t > b.y + 6) { const ax = ox + dx * h.t, ay = oy + dy * h.t, az = oz + dz * h.t, d = Math.hypot(ax - b.x, ay - b.y - 1, az - b.z) || 1;
      b.zip = { x: ax, y: ay, z: az, len: Math.max(5, d * 0.72), box: h.box }; b.zipT = rnd(1.8, 2.8); b.onGround = false; b.vx += (ax - b.x) / d * 9; b.vy += (ay - b.y - 1) / d * 11 + 4; b.vz += (az - b.z) / d * 9; return true; } }
  return false;
}
function botRope(b, dt) {
  const g = b.zip, dx = b.x - g.x, dy = b.y + 1 - g.y, dz = b.z - g.z, d = Math.hypot(dx, dy, dz) || 1, nx = dx / d, ny = dy / d, nz = dz / d;
  if (d > g.len) { const vn = b.vx * nx + b.vy * ny + b.vz * nz; if (vn > 0) { b.vx -= nx * vn; b.vy -= ny * vn; b.vz -= nz * vn; } b.x = g.x + nx * g.len; b.y = Math.max(0, g.y + ny * g.len - 1); b.z = g.z + nz * g.len; }
}
function botMove(b, wx, wz, dt, spd) {
  // steer around walls with whisker rays; jump low obstacles
  const l = Math.hypot(wx, wz); if (l > 0.01) { wx /= l; wz /= l; } else { wx = wz = 0; }
  if (wx || wz) {
    const ang0 = Math.atan2(wx, wz), oy = b.y + 0.9; let pick = null;
    for (const da of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) { const a = ang0 + da, dx = Math.sin(a), dz = Math.cos(a), h = rayWorld(b.x, oy, b.z, dx, 0, dz, 2.6); if (!h.box || h.t > 2.4) { pick = a; break; } }
    if (b.avoid > 0) { b.avoid -= dt; pick = b.avoidAng; }
    if (pick === null) pick = ang0 + Math.PI * 0.8; wx = Math.sin(pick); wz = Math.cos(pick);
    const lo = rayWorld(b.x, b.y + 0.4, b.z, wx, 0, wz, 1.3); if (lo.box && b.onGround) { const hh = lo.box.y1 - b.y; if (hh > STEP && hh < 2.3) b.vy = 8.8; }
  }
  const a = b.onGround ? 60 : 14; if (b.zip) { b.vx += wx * 10 * dt; b.vz += wz * 10 * dt; } else { b.vx += clamp(wx * spd - b.vx, -a * dt, a * dt); b.vz += clamp(wz * spd - b.vz, -a * dt, a * dt); } b.vy -= WORLD.grav * dt; moveBody(b, 1.8, dt); if (b.zip) botRope(b, dt);
}
function botsTick(dt) {
  if (netLeader() !== NET.me) { if (BOTS.length) BOTS.length = 0; return; }
  botEnsureT -= dt; if (botEnsureT <= 0 && GS.ph !== 'end') { botEnsureT = 1; botsEnsure(); }
  if (GS.ph !== 'play') return;
  const cartZ = GS.cz;
  BOTS.forEach((b, i) => {
    if (!b.al) { b.respT -= dt; if (b.respT <= 0) botSpawnPos(b); return; }
    b.inv = Math.max(0, b.inv - dt); b.fireT -= dt; b.react -= dt; b.tgtT -= dt; b.strafeT -= dt; b.burstT -= dt; b.chkT += dt;
    if (b.reloadT > 0) { b.reloadT -= dt; if (b.reloadT <= 0) b.ammo = CLS[b.cl].w.mag; }
    if (b.tgtT <= 0) { b.tgtT = 0.3; botPickTarget(b); }
    b.zipCd -= dt; if (b.zip) { b.zipT -= dt; if (b.zipT <= 0 || !b.zip.box.alive) { b.zip = null; b.zipCd = rnd(2.5, 5); } }
    const c = CLS[b.cl], spd = 6.2 * c.spd; let wx = 0, wz = 0;
    const cx = Math.cos(b.ang + i * 1.3) * 3.4, cz = cartZ + Math.sin(b.ang + i * 1.3) * 3.4, toCx = cx - b.x, toCz = cz - b.z, dCart = Math.hypot(toCx, toCz);
    if (!b.zip && b.zipCd <= 0 && b.onGround) { b.zipCd = rnd(2, 4.5); if (dCart > 16 && Math.random() < 0.75) botGrapple(b, toCx, toCz); else if (b.tgt && Math.random() < 0.25) { const ddx = b.tgt.x - b.x, ddz = b.tgt.z - b.z; botGrapple(b, -ddz * b.strafe, ddx * b.strafe); } }
    if (b.tgt) {
      const t = b.tgt, dx = t.x - b.x, dz = t.z - b.z, d = Math.hypot(dx, dz) || 1, want = Math.atan2(-dx, -dz), want_p = Math.atan2(t.y + 1.2 - botEye(b), d);
      const dy = wrapPi(want - b.yaw), turn = 7 * dt; b.yaw += clamp(dy, -turn, turn); b.pitch += clamp(want_p - b.pitch, -turn, turn);
      if (b.strafeT <= 0) { b.strafeT = rnd(0.6, 1.6); b.strafe = Math.random() < 0.5 ? 1 : -1; }
      const fx = dx / d, fz = dz / d; wx = -fz * b.strafe * 0.8; wz = fx * b.strafe * 0.8;
      if (d > 24) { wx += fx * 0.9; wz += fz * 0.9; } else if (d < 9) { wx -= fx * 0.9; wz -= fz * 0.9; }
      if (dCart > 16) { wx += toCx / dCart * 1.2; wz += toCz / dCart * 1.2; }
      if (b.burstT <= 0) { b.burst = !b.burst; b.burstT = b.burst ? rnd(0.5, 1.2) : rnd(0.3, 0.8); }
      if (b.burst && b.reloadT <= 0 && b.react <= 0 && b.fireT <= 0 && b.ammo > 0 && Math.abs(dy) < 0.15) botFire(b, t);
      if (b.ammo <= 0 && b.reloadT <= 0) b.reloadT = c.w.rl;
      botMove(b, wx, wz, dt, spd * 0.85);
    } else {
      wx = toCx; wz = toCz; if (dCart < 2.5) { wx = wz = 0; b.ang += dt * 0.4; }
      const want = Math.atan2(-toCx, -toCz); if (dCart > 1) b.yaw += clamp(wrapPi(want - b.yaw), -5 * dt, 5 * dt); b.pitch *= 0.9;
      // lone bots near the enemy side of the cart look around
      botMove(b, wx, wz, dt, spd);
    }
    if (b.chkT > 0.6) { if ((wx || wz) && Math.hypot(b.x - b.lastX, b.z - b.lastZ) < 0.45 && b.onGround) { b.avoid = 0.9; b.avoidAng = Math.atan2(wx, wz) + (Math.random() < 0.5 ? 1 : -1) * rnd(1.2, 2.2); b.vy = 8.8; } b.lastX = b.x; b.lastZ = b.z; b.chkT = 0; }
  });
}
function botsPack() { return BOTS.map(b => [b.id, b.tm, b.cl, r2(b.x), r2(b.y), r2(b.z), r2(b.yaw), r2(b.pitch), b.hp | 0, b.al, r1(b.vx), r1(b.vz), b.n, b.zip ? [r1(b.zip.x), r1(b.zip.y), r1(b.zip.z)] : 0]); }
function botPresence(a) { return { tm: a[1], cl: a[2], n: a[12], p: [a[3], a[4], a[5]], yw: a[6], pt: a[7], hp: a[8], al: a[9], vx: a[10], vz: a[11], cx: 0, sl: 0, zp: a[13] ? 1 : 0, gp: a[13] || 0, k: 0, d: 0 }; }
