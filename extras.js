/* ============ VALORIA extras.js ============
   Decorative additions: wooden bridge over the lake, 3 campfires,
   5 lantern posts, 24 butterflies, a ruined watchtower.
   Uses only VAL (scene / heightAt / WATER_Y / sunMesh), global THREE
   (r128), and its own requestAnimationFrame loop. */
(() => {
  "use strict";
  const V = window.VAL, T = window.THREE;
  if (!V || !T || !V.scene || !V.heightAt) return;
  // Normalize height lookup to the runtime (rebound) voxel height function.
  const H = (x, z) => V.heightAt(x, z);
  const isWater = (x, z) => (V.isWaterAt ? V.isWaterAt(x, z) : (V.heightAt(x, z) <= (V.WATER_Y !== undefined ? V.WATER_Y : -6)));
  const WATER = V.WATER_Y !== undefined ? V.WATER_Y : -6;
  const M = (c, extra) => Object.assign({ color: c, roughness: 0.9, metalness: 0 }, extra || {});
  const std = c => new T.MeshStandardMaterial(c);
  const wood = std(M(0x8a6a42)), woodD = std(M(0x5d4630)), stone = std(M(0x8f8a80, { roughness: 0.95 }));
  const B = (w, h, d, m) => new T.Mesh(new T.BoxGeometry(w, h, d), m);
  const P = (m, x, y, z, ry) => { m.position.set(x, y, z); if (ry !== undefined) m.rotation.y = ry; return m; };

  /* ---------- bridge: x=64, z -1..24 ---------- */
  {
    const X = 64, Z1 = -1, Z2 = 24, L = Z2 - Z1;
    // Re-probe water span along x=64 in 0.25 steps.
    let zStart = null, zEnd = null;
    for (let z = -1; z <= 24.001; z += 0.25) {
      if (isWater(X, z)) { if (zStart === null) zStart = z; zEnd = z; }
    }
    const shoreA = zStart === null ? H(X, Z1) : H(X, zStart - 0.25);
    const shoreB = zEnd === null ? H(X, Z2) : H(X, zEnd + 0.25);
    // Keep deck at WATER+0.6 only if shore tops are ~ -5/-6 (quantized); otherwise raise to shore.
    const shoreCloseToWater = (Math.abs(shoreA + 6) <= 1.5 || Math.abs(shoreA + 5) <= 1.5) &&
                              (Math.abs(shoreB + 6) <= 1.5 || Math.abs(shoreB + 5) <= 1.5);
    const D = shoreCloseToWater ? (WATER + 0.6) : Math.max(WATER + 0.6, shoreA, shoreB);
    console.log(
      "[valoria/extras] bridge line used: x=64, z " + Z1 + " -> " + Z2 +
      " (water z " + (zStart === null ? "none" : zStart) + ".." + (zEnd === null ? "none" : zEnd) +
      "; shore h " + shoreA.toFixed(2) + "/" + shoreB.toFixed(2) +
      "; deck top y " + D + ")."
    );
    const g = new T.Group();
    g.add(P(B(3.2, 0.35, L + 0.5, wood), 0, D - 0.175, 0));                       // plank deck
    g.add(P(B(0.15, 0.9, L + 0.5, woodD), -1.5, D + 0.45, 0));                   // side rails
    g.add(P(B(0.15, 0.9, L + 0.5, woodD), 1.5, D + 0.45, 0));
    for (let z = -L / 2; z <= L / 2; z += 5) {                                    // rail posts
      g.add(P(B(0.16, 0.9, 0.16, woodD), -1.5, D + 0.45, z));
      g.add(P(B(0.16, 0.9, 0.16, woodD), 1.5, D + 0.45, z));
    }
    for (const z of [-9.5, -3.5, 2.5, 8.5]) g.add(P(B(0.55, 1.6, 0.55, woodD), 0, WATER - 0.7, z)); // pilings
    g.add(P(B(4.5, 0.8, 2.5, stone), 0, D - 0.4, -L / 2 - 0.75));                // shore abutments
    g.add(P(B(4.5, 0.8, 2.5, stone), 0, D - 0.4, L / 2 + 0.75));
    g.position.set(X, 0, (Z1 + Z2) / 2);
    // steps from each bank up to the deck
    for (const [end, dir] of [[Z1 - 0.25, -1], [Z2 + 0.25, 1]]) {
      for (let k = 1; k <= 24; k++) {
        const z = end + dir * (k * 0.6 - 0.3), top = D - k * 0.4, ground = H(X, z);
        if (top <= ground) break;
        V.scene.add(P(B(3.2, top - ground, 0.6, wood), X, (top + ground) / 2, z));
        V.addSolid(X, z, 1.6, 0.3, ground, top);
      }
    }
    V.addSolid(X, (Z1 + Z2) / 2, 1.6, L / 2 + 0.25, D - 0.35, D);
    for (const sx of [-1.5, 1.5]) V.addSolid(X + sx, (Z1 + Z2) / 2, 0.1, L / 2 + 0.25, D, D + 1.7);
    V.scene.add(g);
  }

  /* ---------- 3 campfires ---------- */
  const fireSpots = [[-9.4, -8.9], [12.5, -3.7], [9.4, 8.9]];
  const fireLights = [], flameMeshes = [];
  const flameMat = std(M(0x3a2008, { emissive: 0xff8830, emissiveIntensity: 0.5 }));
  for (const [fx, fz] of fireSpots) {
    const g = new T.Group(); g.position.set(fx, H(fx, fz), fz);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + 0.4;
      g.add(P(B(1.1, 0.16, 0.16, woodD), Math.cos(a) * 0.4, 0.1, Math.sin(a) * 0.4, -a));
    }
    g.add(P(B(0.18, 0.18, 0.18, stone), -0.55, 0.09, 0.45));
    g.add(P(B(0.18, 0.18, 0.18, stone), 0.5, 0.09, -0.45));
    const f = new T.Mesh(new T.ConeGeometry(0.34, 0.9, 8), flameMat);
    f.position.y = 0.6; g.add(f); flameMeshes.push(f);
    const L = new T.PointLight(0xff9944, 0, 18); L.position.y = 1.1; g.add(L); fireLights.push(L);
    V.scene.add(g);
    V.addSolid(fx, fz, 0.6, 0.6, H(fx, fz), H(fx, fz) + 1, 0);
  }

  /* ---------- 5 lantern posts ---------- */
  const lampSpots = [[-9.7, -15.1], [15.1, -9.7], [-15.1, 9.7], [19.9, -2.2], [15.6, 12.5]];
  const lampLights = [];
  const glowMat = std(M(0x6b4e22, { emissive: 0xffd27f, emissiveIntensity: 0.15 }));
  for (const [px, pz] of lampSpots) {
    const g = new T.Group(); g.position.set(px, H(px, pz), pz);
    g.add(P(B(0.16, 3, 0.16, woodD), 0, 1.5, 0));
    g.add(P(B(0.5, 0.7, 0.5, glowMat), 0, 3.1, 0));
    const L = new T.PointLight(0xffd27f, 0, 12); L.position.y = 3.2; g.add(L); lampLights.push(L);
    V.addSolid(px, pz, 0.15, 0.15, H(px, pz), H(px, pz) + 3.4, 0);
    V.scene.add(g);
  }

  /* ---------- 24 butterflies ---------- */
  const N = 24, bColors = [0x8fd3e8, 0xf2c14e, 0xc583d8];
  const bState = [];
  for (let i = 0; i < N; i++) {
    const a = i * 2.39996, r = 10 + (i % 5) * 5;
    bState.push({ ax: Math.cos(a) * r, az: Math.sin(a) * r, ph: i * 1.7, sp: 0.25 + (i % 5) * 0.05 });
  }
  const wings = new T.BufferGeometry();
  wings.setAttribute("position", new T.BufferAttribute(new Float32Array([
    0, 0, 0.2, -0.6, 0, 0.15, -0.45, 0, -0.3,   0, 0, 0.2, 0.6, 0, 0.15, 0.45, 0, -0.3
  ]), 3));
  const bMesh = new T.InstancedMesh(wings, std(M(0xffffff, { side: T.DoubleSide })), N);
  bMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  {
    const c = new T.Color();
    for (let i = 0; i < N; i++) bMesh.setColorAt(i, c.setHex(bColors[i % 3]));
    if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true;
  }
  V.scene.add(bMesh);

  /* ---------- ruined watchtower on Mount Everpeak SW face ---------- */
  {
    // Re-find local-max plateau over x,z in [100..140] step 2.
    let bestH = -Infinity, bestX = 124, bestZ = 124;
    for (let x = 100; x <= 140; x += 2) {
      for (let z = 100; z <= 140; z += 2) {
        const h = H(x, z);
        if (h > bestH) { bestH = h; bestX = x; bestZ = z; }
      }
    }
    // Plateau: average all grid cells within 1.0 of the max height.
    let sx = 0, sz = 0, cnt = 0;
    for (let x = 100; x <= 140; x += 2) {
      for (let z = 100; z <= 140; z += 2) {
        if (H(x, z) >= bestH - 1.0) { sx += x; sz += z; cnt++; }
      }
    }
    const TX = cnt ? sx / cnt : bestX;
    const TZ = cnt ? sz / cnt : bestZ;
    const TY = H(TX, TZ);
    console.log("[valoria/extras] watchtower plateau at (" + TX.toFixed(2) + ", " + TZ.toFixed(2) + ") height " + TY.toFixed(2));
    const g = new T.Group();
    g.position.set(TX, TY, TZ);
    g.add(P(B(3.6, 0.9, 3.6, stone), 0, 0.45, 0));
    V.addSolid(TX, TZ, 1.8, 1.8, TY - 2, TY + 0.9, 0);
    V.addSolid(TX - 1.2, TZ - 1.2, 0.55, 0.55, TY, TY + 4.2, 0);
    V.addSolid(TX + 1.2, TZ - 1.2, 0.55, 0.55, TY, TY + 2.4, 0);
    g.add(P(B(1.1, 4.2, 1.1, stone), -1.2, 2.1, -1.2));
    const c2 = P(B(1.1, 2.4, 1.1, stone), 1.2, 1.2, -1.2); c2.rotation.z = 0.14; g.add(c2);
    g.add(P(B(2.4, 0.8, 0.5, stone), 0, 3.2, -1.35));
    g.add(P(B(0.5, 1.5, 2.2, stone), -1.35, 0.75, 0.4));
    for (const [rx, rz, s] of [[0.4, 1.6, 0.55], [0.9, 1.85, 0.4], [0.1, 1.9, 0.35], [1.5, 1.3, 0.45]])
      g.add(P(B(s, s, s, stone), rx, s / 2, rz));
    const b1 = P(B(5, 0.3, 0.3, woodD), -0.5, 3.0, -0.9); b1.rotation.z = 0.42; g.add(b1);
    const b2 = P(B(4.6, 0.3, 0.3, woodD), 1.7, 0.75, 1.7); b2.rotation.set(0.3, 0.6, 0); g.add(b2);
    V.scene.add(g);
  }

  /* ---------- own animation loop ---------- */
  const dummy = new T.Object3D();
  let night = 0;
  const tick = () => {
    const t = performance.now() * 0.001;
    const target = V.sunMesh && V.sunMesh.position.y < 0 ? 1 : 0;
    night += (target - night) * 0.04;
    for (let i = 0; i < fireLights.length; i++) {
      const f = 0.78 + 0.14 * Math.sin(t * 6.3 + i * 2.1) + 0.08 * Math.sin(t * 15.7 + i * 4.7);
      fireLights[i].intensity = night * 1.6 * f;
      flameMeshes[i].scale.set(1, 0.9 + 0.2 * f, 1);
    }
    for (let i = 0; i < lampLights.length; i++)
      lampLights[i].intensity = night * 1.05 * (0.96 + 0.04 * Math.sin(t * 2.2 + i * 3.1));
    glowMat.emissiveIntensity = 0.15 + night * 1.9;
    flameMat.emissiveIntensity = 0.5 + night * 1.3;
    for (let i = 0; i < N; i++) {
      const b = bState[i];
      const s1 = Math.sin(t * b.sp + b.ph), s2 = Math.sin(2 * t * b.sp + b.ph);
      const c1 = Math.cos(t * b.sp + b.ph), c2 = Math.cos(2 * t * b.sp + b.ph);
      let x = b.ax + 6 * s1, z = b.az + 6 * s2 * s1;
      if (isWater(x, z)) { x = b.ax; z = b.az; }
      const y = Math.max(H(x, z), WATER) + 1.4 + 0.5 * Math.sin(t * 1.3 + b.ph * 2);
      const heading = Math.atan2(6 * b.sp * c1, 6 * b.sp * (2 * c2 * s1 + s2 * c1));
      const flap = 0.3 + 0.7 * Math.abs(Math.sin(t * 4.5 + b.ph));
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, heading, 0);
      dummy.scale.set(flap, 1, 1);
      dummy.updateMatrix();
      bMesh.setMatrixAt(i, dummy.matrix);
    }
    bMesh.instanceMatrix.needsUpdate = true;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();