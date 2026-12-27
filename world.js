/* ================= VALORIA — world.js =================
   Procedural world: terrain, water, trees, rocks, village,
   castle, clouds, celestial bodies. Exposes window.VAL.
*/
(function () {
  "use strict";

  const WORLD = 640;            // terrain size (world units)
  const WATER_Y = -6;
  const TOWN_R = 48;            // flattened radius around the village
  const MOUNTAIN = { x: 150, z: 150 };   // Mount Everpeak
  const CASTLE = { x: -140, z: -120 };   // castle hill

  /* ---------- noise ---------- */
  function hash2(x, z) {
    const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
  function vnoise(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z);
    const xf = x - xi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
    return a + (b - a) * u + (c - a) * v + (d - a) * u * v;
  }
  const sstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

  let CASTLE_Y = 0;
  function baseHeightAt(x, z) {
    let h = 0;
    h += (vnoise(x * 0.008, z * 0.008) - 0.5) * 56;
    h += (vnoise(x * 0.03 + 7, z * 0.03 + 3) - 0.5) * 9;
    h += (vnoise(x * 0.12, z * 0.12) - 0.5) * 1.6;
    // mountain bump (Everpeak)
    const dm = Math.hypot(x - MOUNTAIN.x, z - MOUNTAIN.z);
    h += 78 * Math.exp(-(dm * dm) / (2 * 55 * 55));
    // castle plateau
    const dc = Math.hypot(x - CASTLE.x, z - CASTLE.z);
    h += 16 * Math.exp(-(dc * dc) / (2 * 34 * 34));
    // level courtyard under the castle
    const cf = sstep(22, 40, dc);
    h = h * cf + CASTLE_Y * (1 - cf);
    // flatten the village
    const dt = Math.hypot(x, z);
    h = h * sstep(36, 80, dt) + 1 * (1 - sstep(36, 80, dt));
    return h;
  }

  CASTLE_Y = Math.round((vnoise(CASTLE.x * 0.008, CASTLE.z * 0.008) - 0.5) * 56 + 16);

  /* ---------- solid boxes (used by physics.js) ----------
     centre x/z, half widths, yaw, bottom y0, top y1, optional ref (what was hit) */
  const solids = [];
  function addSolid(x, z, hw, hd, y0, y1, yaw, ref) {
    const o = { x, z, hw, hd, y0, y1, c: Math.cos(yaw || 0), s: Math.sin(yaw || 0), r: Math.hypot(hw, hd), ref: ref || null };
    solids.push(o); return o;
  }
  /* box given in a rotated parent's local coordinates */
  function addLocalSolid(g, lx, lz, w, d, y0, y1, ref) {
    const t = g.rotation.y, c = Math.cos(t), s = Math.sin(t);
    return addSolid(g.position.x + c * lx + s * lz, g.position.z - s * lx + c * lz,
      w / 2, d / 2, g.position.y + y0, g.position.y + y1, t, ref);
  }

  /* ---------- three setup ---------- */
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x87ceeb, 120, 560);

  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("game"), antialias: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 1200);
  addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  /* ---------- lights ---------- */
  const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x3a4a3a, 0.65);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xfff2d0, 1.1);
  scene.add(sunLight);

  const SUN_R = 460;
  const sunMesh = new THREE.Mesh(
    new THREE.SphereGeometry(18, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xffd76a, fog: false })
  );
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(12, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false })
  );
  scene.add(sunMesh, moonMesh);

  // stars
  const starGeo = new THREE.BufferGeometry();
  {
    const pts = new Float32Array(700 * 3);
    for (let i = 0; i < 700; i++) {
      const a = Math.random() * Math.PI * 2;
      const b = Math.random() * Math.PI * 0.5;
      const r = 900;
      pts[i * 3] = r * Math.cos(a) * Math.cos(b);
      pts[i * 3 + 1] = r * Math.sin(b) + 40;
      pts[i * 3 + 2] = r * Math.sin(a) * Math.cos(b);
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(pts, 3));
  }
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false });
  scene.add(new THREE.Points(starGeo, starMat));

  /* ---------- clouds ---------- */
  const clouds = new THREE.Group();
  {
    const cm = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, roughness: 1 });
    for (let i = 0; i < 14; i++) {
      const puff = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const s = new THREE.Mesh(new THREE.IcosahedronGeometry(4 + Math.random() * 4, 1), cm);
        s.position.set(j * 5 - 7, Math.random() * 2, Math.random() * 4 - 2);
        puff.add(s);
      }
      puff.position.set((Math.random() * 2 - 1) * 300, 75 + Math.random() * 30, (Math.random() * 2 - 1) * 300);
      clouds.add(puff);
    }
  }
  scene.add(clouds);

  /* ---------- day / night ---------- */
  const SKY = {
    day: new THREE.Color(0x87ceeb), dusk: new THREE.Color(0xf08a3e), night: new THREE.Color(0x0b1026),
  };
  let sunAngle = 0.4; // start mid-morning
  function updateSky(dt, dayLength) {
    sunAngle = (sunAngle + (dt / dayLength) * Math.PI * 2) % (Math.PI * 2);
    const sy = Math.sin(sunAngle), sx = Math.cos(sunAngle);
    sunMesh.position.set(sx * 460, sy * 460, -460 * 0.35);
    moonMesh.position.set(-sx * 460, -sy * 460, 460 * 0.35);
    sunLight.position.set(sx * 250, sy * 250 + 40, -90);
    sunLight.intensity = Math.max(0.08, sy * 1.15);
    hemi.intensity = 0.18 + Math.max(0, sy) * 0.55;

    const dayF = sstep(-0.12, 0.35, sy);
    const duskF = Math.max(0, 1 - Math.abs(sy - 0.05) * 6) * (0.55 + 0.45 * Math.sin(sunAngle * 3));
    const sky = SKY.night.clone().lerp(SKY.day, dayF);
    sky.lerp(SKY.dusk, duskF * 0.45 * (1 - dayF));
    scene.background = sky;
    scene.fog.color.copy(sky);
    starMat.opacity = (1 - dayF) * 0.9;
    clouds.children.forEach((p, i) => { p.position.x += dt * (0.6 + i * 0.05); if (p.position.x > 340) p.position.x = -340; });
    return { sy, dayF };
  }

  /* ---------- buildProps ---------- */
  function buildProps() {
    const VAL = window.VAL;
    const heightAt = (x, z) => (VAL && VAL.heightAt) ? VAL.heightAt(x, z) : baseHeightAt(x, z);
    const slopeAt = (x, z) => {
      const e = 1.5;
      return Math.hypot(
        heightAt(x + e, z) - heightAt(x - e, z),
        heightAt(x, z + e) - heightAt(x, z - e)
      ) / (2 * e);
    };
    function at(x, z, obj) { obj.position.set(x, heightAt(x, z), z); scene.add(obj); return obj; }
    const box = (w, h, d, color) => new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color, roughness: 0.9 })
    );
    const houses = [];
    /* hollow house: door is on local +z */
    function house(g, w, h, d, wall) {
      const T = 0.3, DW = 2, DH = 2.9, side = (w - DW) / 2;
      const part = (bw, bh, bd, color, x, y, z, solid) => {
        const m = box(bw, bh, bd, color); m.position.set(x, y, z); g.add(m);
        if (solid) addLocalSolid(g, x, z, bw, bd, y - bh / 2, y + bh / 2);
        return m;
      };
      part(w, 0.06, d, 0x8a6a42, 0, 0.03, 0);                              // floor
      part(w, h, T, wall, 0, h / 2, -d / 2 + T / 2, true);                  // back
      part(T, h, d, wall, -w / 2 + T / 2, h / 2, 0, true);                  // left
      part(T, h, d, wall, w / 2 - T / 2, h / 2, 0, true);                   // right
      part(side, h, T, wall, -(DW + side) / 2, h / 2, d / 2 - T / 2, true); // front left
      part(side, h, T, wall, (DW + side) / 2, h / 2, d / 2 - T / 2, true);  // front right
      part(DW, h - DH, T, wall, 0, DH + (h - DH) / 2, d / 2 - T / 2, true); // lintel
      part(w, 0.2, d, 0x6b4a2b, 0, h + 0.1, 0, true);                       // ceiling
      // furniture: bed, table, lamp
      part(1.3, 0.5, 2.4, 0x9e3b3b, -w / 2 + 1.05, 0.31, -d / 2 + 1.6, true);
      part(1.1, 0.25, 0.6, 0xeeeeee, -w / 2 + 1.05, 0.68, -d / 2 + 0.8);
      part(1.3, 0.12, 1.3, 0x5b3a24, w / 2 - 1.3, 0.9, -d / 2 + 1.3, true);
      part(0.18, 0.84, 0.18, 0x5b3a24, w / 2 - 1.3, 0.45, -d / 2 + 1.3);
      const lamp = part(0.3, 0.3, 0.3, 0xffd27f, 0, h - 0.2, 0);
      lamp.material.emissive.set(0xffc060);
      // open door swung outward
      part(0.12, DH - 0.1, DW - 0.1, 0x5b3a24, DW / 2 + 0.08, DH / 2, d / 2 + DW / 2, true);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.8, 2.8, 4),
        new THREE.MeshStandardMaterial({ color: 0xa84b2f, roughness: 0.9 }));
      roof.position.y = h + 1.55; roof.rotation.y = Math.PI / 4; g.add(roof);
      houses.push({ g, w, d, h });
    }

    /* ---------- village ---------- */
    const village = new THREE.Group(); scene.add(village);
    {
      const fountain = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 1, 24),
        new THREE.MeshStandardMaterial({ color: 0x9a9a8f, roughness: 0.8 }));
      base.position.y = 0.5; fountain.add(base);
      const pool = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 0.4, 24),
        new THREE.MeshStandardMaterial({ color: 0x3f8fca, transparent: true, opacity: 0.85 }));
      pool.position.y = 1.05; fountain.add(pool);
      const pillar = box(0.5, 2, 0.5, 0x9a9a8f); pillar.position.y = 2; fountain.add(pillar);
      fountain.position.set(0, 1, 0);
      village.add(fountain);
      addSolid(0, 0, 3.3, 3.3, 1, 2.3, 0); addSolid(0, 0, 3.3, 3.3, 1, 2.3, Math.PI / 4);
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.35;
      const r = 22 + (i % 3) * 5;
      const g = new THREE.Group();
      const hx = Math.cos(a) * r, hz = Math.sin(a) * r;
      g.position.set(hx, heightAt(hx, hz), hz);
      g.rotation.y = -a - Math.PI / 2;            // door faces the fountain
      house(g, 6.4 + (i % 3) * 0.6, 3.6, 6.4 + (i % 2) * 0.6, [0xb08d63, 0x8f7a55, 0xa58a5f][i % 3]);
      village.add(g);
    }
    VAL.houses = houses;

    /* ---------- castle ---------- */
    {
      const c = new THREE.Group();
      const y0 = heightAt(CASTLE.x, CASTLE.z);
      const stone = new THREE.MeshStandardMaterial({ color: 0x8b8fa3, roughness: 0.85 });
      const wallMat = new THREE.MeshStandardMaterial({ color: 0x7d8296, roughness: 0.85 });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const t = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, 12, 10), stone);
        t.position.set(Math.cos(a) * 14, 6, Math.sin(a) * 14); c.add(t);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(4.2, 5, 10),
          new THREE.MeshStandardMaterial({ color: 0x4a5a8a, roughness: 0.7 }));
        cap.position.set(Math.cos(a) * 14, 14, Math.sin(a) * 14); c.add(cap);
      }
      const keep = new THREE.Mesh(new THREE.BoxGeometry(12, 16, 12), stone);
      keep.position.y = 8; c.add(keep);
      const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(9.5, 7, 4),
        new THREE.MeshStandardMaterial({ color: 0x4a5a8a, roughness: 0.7 }));
      keepRoof.position.y = 19.5; keepRoof.rotation.y = Math.PI / 4; c.add(keepRoof);
      c.position.set(CASTLE.x, y0, CASTLE.z);
      c.rotation.y = 0.6;
      const wall = (x, z, w, d) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, 7, d), wallMat);
        m.position.set(x, 3.5, z); c.add(m);
        addLocalSolid(c, x, z, w, d, -1, 7);
      };
      wall(-13, 0, 2.4, 26); wall(13, 0, 2.4, 26); wall(0, -13, 26, 2.4);
      wall(-8, 13, 10, 2.4); wall(8, 13, 10, 2.4);          // 6 m gateway
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        addLocalSolid(c, Math.cos(a) * 14, Math.sin(a) * 14, 5.4, 5.4, -1, 12);
      }
      addLocalSolid(c, 0, 0, 12, 12, -1, 16);
      scene.add(c);
    }

    /* ---------- instanced trees & rocks ---------- */
    {
      let seed = 77123;
      const rand = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const treeSpots = [], rockSpots = [];
      let tries = 0;
      while (treeSpots.length < 460 && tries++ < 9000) {
        const x = (rand() * 2 - 1) * (WORLD / 2 - 12);
        const z = (rand() * 2 - 1) * (WORLD / 2 - 12);
        if (VAL.isWaterAt && VAL.isWaterAt(x, z)) continue;
        const h = heightAt(x, z), d = Math.hypot(x, z);
        if (h < 0.6 || h > 42 || d < TOWN_R + 6) continue;
        if (Math.hypot(x - CASTLE.x, z - CASTLE.z) < 30) continue;
        if (slopeAt(x, z) > 0.9) continue;
        treeSpots.push([x, z, 0.7 + rand() * 0.8]);
      }
      tries = 0;
      while (rockSpots.length < 140 && tries++ < 6000) {
        const x = (rand() * 2 - 1) * (WORLD / 2 - 12);
        const z = (rand() * 2 - 1) * (WORLD / 2 - 12);
        if (VAL.isWaterAt && VAL.isWaterAt(x, z)) continue;
        const h = heightAt(x, z);
        if (h < 0 || h > 60 || Math.hypot(x, z) < TOWN_R) continue;
        rockSpots.push([x, z, 0.5 + rand() * 1.6]);
      }

      const trunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 2.6, 6);
      const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 1 });
      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
      const folGeo = new THREE.ConeGeometry(2.1, 4.6, 7);
      const greens = [0x3f7a33, 0x4f8a3a, 0x6ea04a].map(g => new THREE.Color(g));
      const fols = new THREE.InstancedMesh(folGeo, new THREE.MeshStandardMaterial({ roughness: 1 }), treeSpots.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
      treeSpots.forEach(([x, z, s], i) => {
        const y = heightAt(x, z);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI);
        sc.set(s, s, s);
        m4.compose(pv.set(x, y + 1.3 * s, z), q, sc); trunks.setMatrixAt(i, m4);
        m4.compose(pv.set(x, y + 4.4 * s, z), q, sc); fols.setMatrixAt(i, m4);
        fols.setColorAt(i, greens[i % 3]);
      });
      scene.add(trunks, fols);

      /* expose tree trunk data for the crafting punch mechanic:
         - VAL.trees = InstancedMesh (trunks) so chopped trees can be hidden
         - VAL.treeData = [{ i, x, z, y, s, alive }] mirroring the instance order  */
      const treeData = treeSpots.map(([x, z, s], i) => ({ i, x, z, s, y: heightAt(x, z), alive: true }));
      VAL.trunks = trunks;
      VAL.fols = fols;
      VAL.treeData = treeData;

      const rockGeo = new THREE.DodecahedronGeometry(1, 0);
      const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: 0x8a8a92, roughness: 1, flatShading: true }), rockSpots.length);
      rockSpots.forEach(([x, z, s], i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6.28);
        m4.compose(pv.set(x, heightAt(x, z) + s * 0.4, z), q, sc.set(s, s * 0.7, s));
        rocks.setMatrixAt(i, m4);
      });
      scene.add(rocks);

      VAL.rocks = rocks;
      const saveM = (mesh, i) => { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); return m; };
      treeData.forEach(t => {
        t.kind = "tree"; t.mats = [saveM(trunks, t.i), saveM(fols, t.i)];
        t.solid = addSolid(t.x, t.z, 0.38 * t.s, 0.38 * t.s, t.y, t.y + 3 * t.s, 0, t);
      });
      VAL.rockData = rockSpots.map(([x, z, s], i) => {
        const r = { kind: "rock", i, x, z, s, y: heightAt(x, z), alive: true, mats: [saveM(rocks, i)] };
        r.solid = addSolid(x, z, 0.75 * s, 0.75 * s, r.y - 1, r.y + 1.05 * s, 0, r);
        return r;
      });
    }

    // expose village reference for world.VAL (already set below)
    window.VAL.village = village;
  }

  /* ---------- minimap base image (terrain colors, 1px = 2 units) ---------- */
  const MM = 320; // covers 640 units
  const mmCanvas = document.createElement("canvas");
  mmCanvas.width = mmCanvas.height = MM;
  {
    const ctx = mmCanvas.getContext("2d");
    const img = ctx.createImageData(MM, MM);
    for (let py = 0; py < MM; py++) {
      for (let px = 0; px < MM; px++) {
        const x = px * 2 - WORLD / 2, z = py * 2 - WORLD / 2;
        const h = baseHeightAt(x, z);
        let r, g, b;
        if (h < WATER_Y) { r = 46; g = 96; b = 158; }
        else if (h < 2) { r = 90; g = 140; b = 70; }
        else if (h < 30) { r = 70; g = 110; b = 58; }
        else if (h < 48) { r = 110; g = 108; b = 96; }
        else if (h < 62) { r = 120; g = 116; b = 110; }
        else { r = 205; g = 210; b = 218; }
        const i = (py * MM + px) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  window.VAL = {
    scene, camera, renderer, updateSky, heightAt: baseHeightAt, baseHeightAt, buildProps, WATER_Y, WORLD,
    solids, addSolid, addLocalSolid, houses: [],
    TOWN_R, MOUNTAIN, CASTLE, village: null, mmCanvas,
    sunMesh, moonMesh, starMat, clouds,
    NPC_POS: { x: 4, z: -8 }, PEAK_POS: { x: MOUNTAIN.x, z: MOUNTAIN.z },
    getSunAngle() { return sunAngle; },
    setSunAngle(a) { sunAngle = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); },
  };
})();
