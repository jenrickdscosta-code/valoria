/* ================= VALORIA — physics.js =================
   Collision against VAL.solids (houses, trees, rocks, castle, placed blocks)
   plus the voxel terrain. Exposes window.PHYS.                              */
(function () {
  "use strict";
  const V = window.VAL;
  const R = 0.4, TALL = 2.2, STEP = 0.55;

  function overlaps(o, x, z, r) {
    const dx = x - o.x, dz = z - o.z;
    if (Math.abs(dx) > o.r + r || Math.abs(dz) > o.r + r) return false;
    const lx = o.c * dx - o.s * dz, lz = o.s * dx + o.c * dz;
    const ex = lx - Math.max(-o.hw, Math.min(o.hw, lx)), ez = lz - Math.max(-o.hd, Math.min(o.hd, lz));
    return ex * ex + ez * ez < r * r;
  }
  /* is a body with feet at y blocked here? */
  function blocked(x, z, y, r, tall) {
    r = r || R; tall = tall || TALL;
    return V.solids.some(o => o.y1 > y + STEP && o.y0 < y + tall && overlaps(o, x, z, r));
  }
  /* highest surface that can be stood on from height y */
  function groundAt(x, z, y) {
    let h = V.heightAt(x, z);
    for (const o of V.solids) if (o.y1 > h && o.y1 <= y + STEP && overlaps(o, x, z, R * 0.8)) h = o.y1;
    return h;
  }
  /* lowest underside above the head */
  function ceilingAt(x, z, y) {
    let c = Infinity;
    for (const o of V.solids) if (o.y0 >= y + TALL - 0.35 && o.y0 < c && overlaps(o, x, z, R)) c = o.y0;
    return c;
  }
  /* walk (dx, dz) in small steps, sliding along walls; mutates p = {x,y,z} */
  function move(p, dx, dz) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.15));
    for (let i = 0; i < n; i++) {
      if (!blocked(p.x + dx / n, p.z, p.y)) p.x += dx / n;
      if (!blocked(p.x, p.z + dz / n, p.y)) p.z += dz / n;
    }
  }
  /* if a save or teleport left the body inside something, lift it on top */
  function unstick(p) {
    for (let i = 0; i < 80 && blocked(p.x, p.z, p.y); i++) p.y += 0.5;
  }
  /* first solid thing along a ray. dir must be normalised */
  function raycast(from, dir, reach) {
    const near = V.solids.filter(o => Math.hypot(o.x - from.x, o.z - from.z) < reach + o.r);
    let prev = null;
    for (let t = 0; t <= reach; t += 0.04) {
      const x = from.x + dir.x * t, y = from.y + dir.y * t, z = from.z + dir.z * t;
      const o = near.find(o => y >= o.y0 && y <= o.y1 && overlaps(o, x, z, 0.02));
      if (o || y <= V.heightAt(x, z)) return { t, point: { x, y, z }, prev, solid: o || null };
      prev = { x, y, z };
    }
    return null;
  }
  window.PHYS = { R, TALL, STEP, overlaps, blocked, groundAt, ceilingAt, move, unstick, raycast };
})();
