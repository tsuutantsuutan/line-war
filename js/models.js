'use strict';
/* Original low-poly operators + first-person weapons for the three classes. */
const MODELS = (() => {
  const mats = {};
  const mat = (c, e) => { const k = c + '_' + (e || 0); return mats[k] || (mats[k] = new THREE.MeshLambertMaterial({ color: c, emissive: e || 0, flatShading: true })); };
  const bx = (par, w, h, d, m, x, y, z, rx, ry, rz) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); if (rx || ry || rz) b.rotation.set(rx || 0, ry || 0, rz || 0); par.add(b); return b; };

  // ---- third-person operator (feet at y=0, ~1.85m, faces +z)
  function char(team, cls) {
    const tc = team === 0 ? 0x38b6ff : 0xff8a2a, suit = mat(0x23282f), armor = mat(team === 0 ? 0x2c5f86 : 0x8a4a1c), glow = mat(tc, tc), skin = mat(0xc9a58a), dark = mat(0x111419);
    const g = new THREE.Group(), s = cls === 0 ? 0.92 : cls === 2 ? 1.16 : 1.0, inner = new THREE.Group(); g.add(inner); inner.scale.set(s, 1, s);
    const legL = new THREE.Group(), legR = new THREE.Group(); legL.position.set(-0.14, 0.9, 0); legR.position.set(0.14, 0.9, 0); inner.add(legL, legR);
    [legL, legR].forEach(l => { bx(l, 0.18, 0.9, 0.2, suit, 0, -0.45, 0); bx(l, 0.2, 0.1, 0.28, dark, 0, -0.86, 0.04); bx(l, 0.2, 0.3, 0.22, armor, 0, -0.3, 0.01); });
    bx(inner, 0.5, 0.5, 0.28, suit, 0, 1.15, 0); bx(inner, 0.52, 0.3, 0.3, armor, 0, 1.28, 0.01); bx(inner, 0.4, 0.06, 0.02, glow, 0, 1.1, 0.15);
    const head = new THREE.Group(); head.position.set(0, 1.62, 0); inner.add(head);
    bx(head, 0.26, 0.26, 0.26, cls === 2 ? armor : suit, 0, 0, 0); bx(head, 0.2, 0.07, 0.02, glow, 0, 0.02, 0.135);
    if (cls === 0) { bx(head, 0.28, 0.05, 0.28, dark, 0, 0.14, 0); }
    const armL = new THREE.Group(), armR = new THREE.Group(); armL.position.set(-0.33, 1.38, 0); armR.position.set(0.33, 1.38, 0); inner.add(armL, armR);
    [armL, armR].forEach(a => { bx(a, 0.14, 0.5, 0.16, suit, 0, -0.25, 0); bx(a, 0.16, 0.18, 0.18, armor, 0, -0.06, 0); });
    armR.rotation.x = -1.2; armL.rotation.x = -1.1; armL.rotation.y = 0.35;
    const gun = new THREE.Group(); gun.position.set(0.22, 1.18, 0.38); inner.add(gun);
    if (cls === 0) { bx(gun, 0.08, 0.1, 0.46, dark, 0, 0, 0); bx(gun, 0.06, 0.2, 0.08, dark, 0, -0.14, 0.04); }
    else if (cls === 1) { bx(gun, 0.08, 0.12, 0.74, dark, 0, 0, 0.1); bx(gun, 0.05, 0.08, 0.14, glow, 0, 0.09, 0.0); bx(gun, 0.08, 0.14, 0.2, armor, 0, 0, -0.34); }
    else { bx(gun, 0.14, 0.16, 0.7, dark, 0, 0, 0.1); bx(gun, 0.22, 0.22, 0.2, armor, 0, -0.17, 0.0); bx(gun, 0.1, 0.1, 0.3, dark, 0, 0, 0.55); }
    if (cls === 1) { bx(inner, 0.12, 0.12, 0.12, glow, -0.27, 1.5, 0); bx(inner, 0.12, 0.12, 0.12, glow, 0.27, 1.5, 0); }
    if (cls === 2) { bx(inner, 0.7, 0.55, 0.24, armor, 0, 1.2, -0.24); bx(inner, 0.2, 0.2, 0.18, armor, -0.4, 1.5, 0); bx(inner, 0.2, 0.2, 0.18, armor, 0.4, 1.5, 0); bx(inner, 0.5, 0.18, 0.04, dark, 0, 1.2, 0.17); }
    if (cls === 0) { bx(inner, 0.3, 0.4, 0.14, dark, 0, 1.2, -0.2); bx(inner, 0.04, 0.5, 0.04, glow, 0, 1.55, -0.2); }
    g.userData = { legL, legR, armL, armR, head, inner };
    g.traverse(o => { if (o.material) o.userData.keep = o.material; });
    return g;
  }
  function setCloak(g, level) {   // level: 0 visible, 1 ally-visible ghost, 2 enemy-invisible
    const op = level === 0 ? 1 : level === 1 ? 0.28 : 0.04;
    g.traverse(o => { if (o.isMesh && o.material) { if (!o.userData.own) { o.material = o.material.clone(); o.userData.own = true; } o.material.transparent = level > 0; o.material.opacity = op; o.material.depthWrite = level === 0; } });
  }

  // ---- first-person viewmodels (own scene/camera, drawn on top). Detailed per-class weapons with animated mag / bolt.
  const cy = (par, r1, r2, len, m, x, y, z, seg) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, len, 6), m); c.rotation.x = Math.PI / 2; c.position.set(x, y, z); par.add(c); return c; };
  const frame = (par, w, h, d, t, m, x, y, z) => { bx(par, w, t, d, m, x, y + h / 2 - t / 2, z); bx(par, w, t, d, m, x, y - h / 2 + t / 2, z); bx(par, t, h, d, m, x - w / 2 + t / 2, y, z); bx(par, t, h, d, m, x + w / 2 - t / 2, y, z); };
  function viewmodel(cls, team) {
    const g = new THREE.Group(), tc = team === 0 ? 0x38b6ff : 0xff8a2a, dark = mat(0x1d2230), mid = mat(0x3d4a60), steel = mat(0x8794a8), acc = mat(tc, tc), brass = mat(0xc9a13a, 0x201400), glove = mat(0x2c323d), sleeve = mat(team === 0 ? 0x24506e : 0x74401a);
    const lensM = new THREE.MeshBasicMaterial({ color: 0x66bbff, transparent: true, opacity: 0.22, depthWrite: false });
    const body = new THREE.Group(); g.add(body), mag = new THREE.Group(), bolt = new THREE.Group(), lh = new THREE.Group(), rh = new THREE.Group(); var mag, bolt, lh, rh; body.add(mag, bolt, lh, rh);
    const dotM = new THREE.MeshBasicMaterial({ color: 0xff2a2a }), dot = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.0035, 0.0035), dotM); body.add(dot); dot.visible = false;
    let sightY = 0.09, flashZ = -0.7, hgZ = -0.3;
    if (cls === 0) {            // VIPER: compact SMG (Vector/MP7 style): short upper, long stick mag, suppressor, red dot, folded stock
      sightY = 0.085; flashZ = -0.62; hgZ = -0.2;
      bx(body, 0.055, 0.075, 0.3, dark, 0, -0.01, 0.0); bx(body, 0.05, 0.05, 0.3, mid, 0, 0.04, 0.0); bx(body, 0.06, 0.05, 0.2, mid, 0, 0.0, -0.22);
      cy(body, 0.022, 0.022, 0.24, dark, 0, 0.0, -0.44, 12); cy(body, 0.024, 0.024, 0.02, steel, 0, 0.0, -0.33, 12); cy(body, 0.012, 0.012, 0.03, steel, 0, 0.0, -0.57, 8);
      bx(body, 0.012, 0.012, 0.2, acc, 0.028, 0.04, -0.01); bx(body, 0.04, 0.11, 0.045, dark, 0, -0.1, 0.12, 0.35); bx(body, 0.03, 0.015, 0.06, dark, 0, -0.06, 0.07);
      bx(body, 0.06, 0.04, 0.05, dark, 0, -0.06, -0.12); bx(body, 0.035, 0.1, 0.035, dark, 0, -0.1, -0.2);       // vertical foregrip
      bx(body, 0.03, 0.04, 0.2, dark, 0, 0.0, 0.22); bx(body, 0.05, 0.1, 0.03, mid, 0, -0.01, 0.33);           // stock
      bx(mag, 0.04, 0.2, 0.05, dark, 0, -0.16, -0.01); bx(mag, 0.042, 0.015, 0.052, steel, 0, -0.26, -0.01); bx(mag, 0.01, 0.12, 0.052, acc, 0.021, -0.17, -0.01);
      frame(body, 0.04, 0.04, 0.05, 0.006, dark, 0, sightY, -0.05); bx(body, 0.03, 0.01, 0.06, dark, 0, 0.075, -0.05); bx(body, 0.034, 0.034, 0.002, lensM, 0, sightY, -0.075); dot.position.set(0, sightY, -0.06);
      bx(bolt, 0.012, 0.025, 0.06, steel, 0.03, 0.03, -0.0);
    } else if (cls === 1) {     // RANGER: AR (M4/SCAR style): rail handguard, optic, curved STANAG mag, charging handle, stock
      sightY = 0.095; flashZ = -0.76; hgZ = -0.34;
      bx(body, 0.06, 0.07, 0.28, dark, 0, -0.025, 0.04); bx(body, 0.058, 0.06, 0.36, mid, 0, 0.035, -0.0);
      cy(body, 0.036, 0.036, 0.34, mid, 0, 0.02, -0.33, 10);
      bx(body, 0.032, 0.012, 0.34, dark, 0, 0.064, -0.34); bx(body, 0.012, 0.03, 0.34, dark, 0.04, 0.02, -0.34); bx(body, 0.012, 0.03, 0.34, dark, -0.04, 0.02, -0.34);
      cy(body, 0.011, 0.011, 0.14, dark, 0, 0.02, -0.58, 8); cy(body, 0.02, 0.016, 0.07, steel, 0, 0.02, -0.68, 8); bx(body, 0.008, 0.045, 0.008, dark, 0, 0.075, -0.5);
      bx(body, 0.034, 0.014, 0.08, dark, 0, 0.075, 0.1);                                                    // rear sight base
      bx(body, 0.012, 0.012, 0.22, acc, 0.032, 0.03, 0.0); bx(body, 0.04, 0.11, 0.05, dark, 0, -0.1, 0.16, 0.32); bx(body, 0.04, 0.012, 0.07, dark, 0, -0.065, 0.1);
      cy(body, 0.02, 0.02, 0.2, dark, 0, 0.0, 0.3, 8); bx(body, 0.05, 0.1, 0.15, mid, 0, -0.02, 0.46); bx(body, 0.052, 0.02, 0.152, dark, 0, -0.065, 0.46);
      bx(mag, 0.042, 0.15, 0.07, dark, 0, -0.12, -0.04, 0.1); bx(mag, 0.044, 0.02, 0.072, steel, 0, -0.205, -0.057, 0.1); bx(mag, 0.012, 0.1, 0.072, acc, 0.022, -0.12, -0.045, 0.1);
      bx(body, 0.012, 0.02, 0.05, dark, 0, 0.07, 0.16);                                                      // charging handle
      frame(body, 0.05, 0.05, 0.13, 0.008, dark, 0, sightY, -0.02); bx(body, 0.044, 0.044, 0.002, lensM, 0, sightY, 0.045); bx(body, 0.044, 0.044, 0.002, lensM, 0, sightY, -0.085); bx(body, 0.034, 0.012, 0.1, dark, 0, 0.123, -0.02); dot.position.set(0, sightY, -0.03);
      bx(bolt, 0.012, 0.025, 0.07, steel, 0.031, 0.04, -0.02);
    } else {                    // BULWARK: LMG (M249 style): long receiver, feed cover, heat shroud, box mag + belt, bipod, carry handle
      sightY = 0.08; flashZ = -0.88; hgZ = -0.4;
      bx(body, 0.075, 0.09, 0.44, dark, 0, 0, 0.0); bx(body, 0.08, 0.03, 0.22, mid, 0, 0.06, -0.02); bx(body, 0.04, 0.015, 0.1, steel, 0, 0.078, -0.02);
      cy(body, 0.035, 0.035, 0.34, mid, 0, 0.015, -0.4, 12);
      cy(body, 0.014, 0.014, 0.22, dark, 0, 0.015, -0.7, 8); cy(body, 0.024, 0.024, 0.05, steel, 0, 0.015, -0.82, 8); bx(body, 0.008, 0.05, 0.008, dark, 0, 0.065, -0.74);
      bx(body, 0.02, 0.012, 0.24, dark, 0, 0.1, -0.3); bx(body, 0.012, 0.05, 0.012, dark, 0.014, 0.075, -0.19); bx(body, 0.012, 0.05, 0.012, dark, -0.014, 0.075, -0.19); // carry handle posts
      bx(body, 0.01, 0.01, 0.2, steel, 0.03, -0.045, -0.5, 0, 0, 0.5); bx(body, 0.01, 0.01, 0.2, steel, -0.03, -0.045, -0.5, 0, 0, -0.5); // folded bipod
      bx(body, 0.012, 0.012, 0.3, acc, 0.042, 0.0, -0.05); bx(body, 0.045, 0.12, 0.05, dark, 0, -0.1, 0.14, 0.3); bx(body, 0.05, 0.14, 0.04, mid, 0, -0.03, -0.3);
      bx(body, 0.055, 0.11, 0.26, mid, 0, -0.03, 0.4); bx(body, 0.056, 0.025, 0.2, dark, 0, -0.09, 0.42);
      bx(mag, 0.11, 0.12, 0.15, mid, -0.075, -0.1, 0.0); bx(mag, 0.112, 0.012, 0.152, dark, -0.075, -0.16, 0.0); bx(mag, 0.01, 0.07, 0.1, acc, -0.132, -0.1, 0.0);
      for (let i = 0; i < 5; i++) bx(mag, 0.03, 0.016, 0.012, brass, -0.02 - i * 0.014, -0.045 + i * 0.012, -0.03 + (i % 2) * 0.012);
      bx(body, 0.03, 0.02, 0.04, dark, 0, 0.065, 0.2); dot.position.set(0, sightY + 0.0, -0.74);
      bx(bolt, 0.012, 0.03, 0.08, steel, 0.039, 0.0, -0.05);
    }
    // gloved hands + sleeves (right on grip, left on handguard / mag)
    bx(rh, 0.06, 0.07, 0.07, glove, 0, -0.12, cls === 1 ? 0.165 : cls === 2 ? 0.14 : 0.12); bx(rh, 0.058, 0.02, 0.06, glove, 0, -0.07, 0.1); bx(rh, 0.02, 0.05, 0.05, glove, -0.035, -0.09, 0.1);
    bx(rh, 0.095, 0.1, 0.55, sleeve, 0.03, -0.17, 0.46, 0.32, 0, 0); bx(rh, 0.1, 0.03, 0.12, acc, 0.03, -0.16, 0.26, 0.32, 0, 0);
    bx(lh, 0.075, 0.05, 0.1, glove, 0, -0.045, hgZ); bx(lh, 0.07, 0.016, 0.09, glove, 0, 0.02, hgZ); bx(lh, 0.018, 0.05, 0.07, glove, -0.04, -0.01, hgZ); bx(lh, 0.018, 0.04, 0.07, glove, 0.04, -0.01, hgZ);
    bx(lh, 0.1, 0.1, 0.6, sleeve, -0.1, -0.14, hgZ + 0.35, 0.14, 0.32, 0); bx(lh, 0.1, 0.03, 0.12, acc, -0.08, -0.12, hgZ + 0.2, 0.14, 0.32, 0);
    lh.userData.hz = hgZ;
    const flash = new THREE.Group(), fm = new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(cls === 2 ? 0.34 : cls === 0 ? 0.18 : 0.26, cls === 2 ? 0.34 : 0.24), fm); p.rotation.z = i * 0.8; flash.add(p); }
    const core = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); flash.add(core);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.4), fm); fl.rotation.y = Math.PI / 2; flash.add(fl);
    flash.position.set(0, cls === 2 ? 0.015 : 0.02, flashZ); flash.visible = false; body.add(flash);
    g.userData = { body, flash, mag, bolt, lh, rh, dot, sightY, flashZ };
    return g;
  }
  return { char, setCloak, viewmodel };
})();
