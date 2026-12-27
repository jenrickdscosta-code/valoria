/* ================= VALORIA — voxels.js =================
   Minecraft-style voxel terrain: 160x160 columns of 4m blocks, merged into
   two indexed BufferGeometries:
     land  — 3 material groups [0=top grass, 1=side grass strip, 2=dirt]
     water — single group, translucent static top at WATER_Y (sides to -12)
   Loaded AFTER world.js; uses VAL.scene, VAL.WATER_Y, VAL.baseHeightAt.
   Rebinds VAL.heightAt (quantized voxel tops), then runs VAL.buildProps()
   so trees/rocks/village/castle sit on the NEW voxel surface.
   Exposes window.VOXELS = { SIZE, HALF, COUNT, top, isWater, isWaterAt,
                             heightAt, group }.
*/
(function () {
  "use strict";
  const THREE = window.THREE;
  const VAL = window.VAL;
  if (!THREE || !VAL || !VAL.scene || typeof VAL.baseHeightAt !== "function") {
    console.warn("[valoria] voxels: VAL.baseHeightAt missing — voxel terrain skipped.");
    return;
  }

  const SIZE = 4;   // block width (m)
  const HALF = 320; // world half-size (m)
  const COUNT = 160;// columns per axis
  const WATER_Y = VAL.WATER_Y !== undefined ? VAL.WATER_Y : -6;
  const BOTTOM_Y = -12;
  const STRIP = 4;  // side-texture strip height (m) = one texture tile
  const C = (i) => i * SIZE - (HALF - 2); // column center coord

  /* ---------- column tops + water classification ---------- */
  const top = new Float32Array(COUNT * COUNT); // row-major iz*COUNT+ix
  const isWater = (ix, iz) =>
    VAL.baseHeightAt(C(ix), C(iz)) < WATER_Y + 0.5;

  let landCount = 0, waterCount = 0;
  const landIdx = new Int32Array(COUNT * COUNT);
  const waterIdx = new Int32Array(COUNT * COUNT);
  for (let iz = 0; iz < COUNT; iz++) for (let ix = 0; ix < COUNT; ix++) {
    const i = iz * COUNT + ix;
    if (isWater(ix, iz)) { top[i] = WATER_Y; waterIdx[waterCount++] = i; }
    else { top[i] = Math.round(VAL.baseHeightAt(C(ix), C(iz))); landIdx[landCount++] = i; }
  }

  /* ---------- quantized height lookups ---------- */
  const clampI = v => v < 0 ? 0 : v > COUNT - 1 ? COUNT - 1 : v;
  const cellOf = (c) => clampI((Math.max(-HALF, Math.min(HALF - 0.01, c)) + HALF) / SIZE | 0);
  const heightAt = (x, z) => top[cellOf(z) * COUNT + cellOf(x)];
  const isWaterAt = (x, z) => isWater(cellOf(x), cellOf(z));

  /* ---------- texture preprocessing: trim gray border -> 256x256 nearest ---------- */
  function isBorderPx(r, g, b) {
    return (Math.max(r, g, b) - Math.min(r, g, b) <= 15) && r > 90 && r < 180;
  }
  function loadVoxelTexture(url) {
    return fetch(url).then(r => {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.blob();
    }).then(blob => {
      const u = URL.createObjectURL(blob);
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => { URL.revokeObjectURL(u); reject(new Error("image decode failed for " + url)); };
        img.src = u;
      });
    }).then(img => {
      const w = img.width, h = img.height;
      const c0 = document.createElement("canvas"); c0.width = w; c0.height = h;
      const g0 = c0.getContext("2d", { willReadFrequently: true });
      g0.drawImage(img, 0, 0);
      URL.revokeObjectURL(img.src);
      const d = g0.getImageData(0, 0, w, h).data;
      const isB = (x, y) => { const o = (y * w + x) * 4; return isBorderPx(d[o], d[o + 1], d[o + 2]); };
      const rowB = y => { let n = 0; for (let x = 0; x < w; x++) if (isB(x, y)) n++; return n; };
      const colB = x => { let n = 0; for (let y = 0; y < h; y++) if (isB(x, y)) n++; return n; };
      // trim the gray frame on each edge independently (the user textures only
      // carry it on some edges, so one side must not gate the opposite one)
      let t = 0, b = 0, l = 0, r = 0;
      while (t < h / 2 && rowB(t) / w >= 0.9) t++;
      while (b < h / 2 && rowB(h - 1 - b) / w >= 0.9) b++;
      while (l < w / 2 && colB(l) / h >= 0.9) l++;
      while (r < w / 2 && colB(w - 1 - r) / h >= 0.9) r++;
      const c1 = document.createElement("canvas"); c1.width = c1.height = 256;
      const g1 = c1.getContext("2d");
      g1.imageSmoothingEnabled = false;
      g1.drawImage(c0, l, t, w - l - r, h - t - b, 0, 0, 256, 256);
      const tex = new THREE.CanvasTexture(c1);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestMipmapLinearFilter;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.encoding = THREE.sRGBEncoding;
      console.log("[valoria] voxels: " + url, w + "x" + h + " -> inner " + (w - l - r) + "x" + (h - t - b));
      return tex;
    });
  }
  const TEX_URLS = {
    top: "textures/texuser-1.png",  // grass top
    side: "textures/texuser-2.png", // grass side (green fringe on top rows)
    dirt: "textures/texuser-0.png"  // dirt
  };
  const FALLBACK = { top: 0x5d8f43, side: 0x8a6a43, dirt: 0x7a5a3a };
  const makeMat = (tex, fallback) => new THREE.MeshStandardMaterial(
    tex ? { map: tex, roughness: 1, metalness: 0 } : { color: fallback, roughness: 1, metalness: 0 });

  // Build synchronously with flat fallback colors so the mesh, the heightAt
  // rebind and buildProps() all happen before game.js / extras.js load.
  // The textures are swapped onto the materials as soon as they arrive.
  const landMats = build();
  Promise.all([loadVoxelTexture(TEX_URLS.top), loadVoxelTexture(TEX_URLS.side), loadVoxelTexture(TEX_URLS.dirt)])
    .then(t => {
      for (let i = 0; i < 3; i++) {
        if (!t[i]) continue;
        landMats[i].map = t[i];
        landMats[i].color.set(0xffffff);
        landMats[i].needsUpdate = true;
      }
      console.log("[valoria] voxels: grass textures applied");
    })
    .catch(err => {
      console.warn("[valoria] voxels: texture pre-processing failed (" + err.message + ") — keeping plain fallback colors.");
    });

  /* Quad: corners a..d = TL,BL,BR,TR (CCW from outside for each face),
     2 tris (0,1,2),(0,2,3). Entry = [x,y,z, nx,ny,nz, u,v]. */
  function build() {
    /* ---------- land columns: top 4 verts + exposed wall quads (grass strip + dirt) + bottom 4
       and 60 indices max (10 quads x 6). Walls are only emitted where the neighbour
       column is lower, so flat/hidden interior faces cost nothing. ---------- */
    const LV = landCount * 40;
    const lPos = new Float32Array(LV * 3), lNrm = new Float32Array(LV * 3), lUv = new Float32Array(LV * 2);
    // Indices are bucketed per material so the whole terrain is just 3 draw
    // calls (index ranges: top | side | dirt) instead of one group per column.
    const topIdx = new Uint32Array(landCount * 6);
    const sideIdx = new Uint32Array(landCount * 24);
    const dirtIdx = new Uint32Array(landCount * 30);
    let ti = 0, si = 0, di = 0;
    let lp = 0;
    const lv = (e) => {
      lPos[lp * 3] = e[0]; lPos[lp * 3 + 1] = e[1]; lPos[lp * 3 + 2] = e[2];
      lNrm[lp * 3] = e[3]; lNrm[lp * 3 + 1] = e[4]; lNrm[lp * 3 + 2] = e[5];
      lUv[lp * 2] = e[6]; lUv[lp * 2 + 1] = e[7];
      lp++;
    };
    let bucket = topIdx, bptr = 0;
    const lquad = (a, b, c, d) => {
      const i0 = lp;
      lv(a); lv(b); lv(c); lv(d);
      bucket[bptr++] = i0; bucket[bptr++] = i0 + 1; bucket[bptr++] = i0 + 2;
      bucket[bptr++] = i0; bucket[bptr++] = i0 + 2; bucket[bptr++] = i0 + 3;
    };
    const landGeo = new THREE.BufferGeometry();
    const nTop = (ix, iz) =>
      (ix < 0 || iz < 0 || ix >= COUNT || iz >= COUNT) ? BOTTOM_Y : top[iz * COUNT + ix];

    for (let n = 0; n < landCount; n++) {
      const ci = landIdx[n];
      const ix = ci % COUNT, iz = (ci / COUNT) | 0;
      const x0 = ix * SIZE - HALF, x1 = x0 + SIZE, z0 = iz * SIZE - HALF, z1 = z0 + SIZE;
      const topY = top[ci];
      // -- bucket 0: top face --
      bucket = topIdx; bptr = ti;
      lquad([x0, topY, z0, 0, 1, 0, 0, 0], [x0, topY, z1, 0, 1, 0, 0, 1],
        [x1, topY, z1, 0, 1, 0, 1, 1], [x1, topY, z0, 0, 1, 0, 1, 0]);
      ti = bptr;
      // -- walls, top -> bottom: grass strip (v 1..0 of the side texture) then dirt --
      // Only the part above the neighbour's top is exposed; anything below it is
      // buried inside the neighbouring block (still rendered for the outside world
      // border, where nTop returns BOTTOM_Y).
      const lwall = (ax, az, bx, bz, nx, nz, ua, ub, hNbr) => {
        if (hNbr >= topY) return;
        const yb = Math.max(hNbr, BOTTOM_Y);
        const ys = Math.max(yb, topY - STRIP); // strip bottom (or wall bottom if shorter)
        if (ys < topY) {
          bucket = sideIdx; bptr = si;
          const vs = 1 - (topY - ys) / STRIP;
          lquad([ax, topY, az, nx, 0, nz, ua, 1], [ax, ys, az, nx, 0, nz, ua, vs],
            [bx, ys, bz, nx, 0, nz, ub, vs], [bx, topY, bz, nx, 0, nz, ub, 1]);
          si = bptr;
        }
        if (ys > yb) {
          bucket = dirtIdx; bptr = di;
          const vd = (ys - yb) / STRIP;
          lquad([ax, ys, az, nx, 0, nz, ua, vd], [ax, yb, az, nx, 0, nz, ua, 0],
            [bx, yb, bz, nx, 0, nz, ub, 0], [bx, ys, bz, nx, 0, nz, ub, vd]);
          di = bptr;
        }
      };
      lwall(x1, z1, x1, z0, 1, 0, 1, 0, nTop(ix + 1, iz));   // east
      lwall(x0, z0, x0, z1, -1, 0, 0, 1, nTop(ix - 1, iz));  // west
      lwall(x0, z1, x1, z1, 0, 1, 0, 1, nTop(ix, iz + 1));   // south
      lwall(x1, z0, x0, z0, 0, -1, 1, 0, nTop(ix, iz - 1));  // north
      // bottom face (facing down; never seen, kept per spec)
      bucket = dirtIdx; bptr = di;
      lquad([x0, BOTTOM_Y, z0, 0, -1, 0, 0, 0], [x1, BOTTOM_Y, z0, 0, -1, 0, 1, 0],
        [x1, BOTTOM_Y, z1, 0, -1, 0, 1, 1], [x0, BOTTOM_Y, z1, 0, -1, 0, 0, 1]);
      di = bptr;
    }

    // one index buffer: [all top][all side][all dirt] -> 3 groups, 3 draw calls
    const lIdx = new Uint32Array(ti + si + di);
    lIdx.set(topIdx.subarray(0, ti), 0);
    lIdx.set(sideIdx.subarray(0, si), ti);
    lIdx.set(dirtIdx.subarray(0, di), ti + si);
    landGeo.addGroup(0, ti, 0);
    landGeo.addGroup(ti, si, 1);
    landGeo.addGroup(ti + si, di, 2);

    landGeo.setAttribute("position", new THREE.BufferAttribute(lPos, 3));
    landGeo.setAttribute("normal", new THREE.BufferAttribute(lNrm, 3));
    landGeo.setAttribute("uv", new THREE.BufferAttribute(lUv, 2));
    landGeo.setIndex(new THREE.BufferAttribute(lIdx, 1));

    const landMats = [makeMat(null, FALLBACK.top), makeMat(null, FALLBACK.side), makeMat(null, FALLBACK.dirt)];
    const landMesh = new THREE.Mesh(landGeo, landMats);
    landMesh.name = "voxel-land";

    /* ---------- water columns (top face + border sides, one group) ---------- */
    const WV = waterCount * 20, WI = waterCount * 30;
    const wPos = new Float32Array(WV * 3), wNrm = new Float32Array(WV * 3), wUv = new Float32Array(WV * 2);
    const wIdx = new Uint32Array(WI);
    let wp = 0, wi = 0;
    const wv = (e) => {
      wPos[wp * 3] = e[0]; wPos[wp * 3 + 1] = e[1]; wPos[wp * 3 + 2] = e[2];
      wNrm[wp * 3] = e[3]; wNrm[wp * 3 + 1] = e[4]; wNrm[wp * 3 + 2] = e[5];
      wUv[wp * 2] = e[6]; wUv[wp * 2 + 1] = e[7];
      wp++;
    };
    const wquad = (a, b, c, d) => {
      const i0 = wp;
      wv(a); wv(b); wv(c); wv(d);
      wIdx[wi++] = i0; wIdx[wi++] = i0 + 1; wIdx[wi++] = i0 + 2;
      wIdx[wi++] = i0; wIdx[wi++] = i0 + 2; wIdx[wi++] = i0 + 3;
    };
    for (let n = 0; n < waterCount; n++) {
      const ci = waterIdx[n];
      const ix = ci % COUNT, iz = (ci / COUNT) | 0;
      const x0 = ix * SIZE - HALF, x1 = x0 + SIZE, z0 = iz * SIZE - HALF, z1 = z0 + SIZE;
      // top face
      wquad([x0, WATER_Y, z0, 0, 1, 0, 0, 0], [x0, WATER_Y, z1, 0, 1, 0, 0, 1],
        [x1, WATER_Y, z1, 0, 1, 0, 1, 1], [x1, WATER_Y, z0, 0, 1, 0, 1, 0]);
      // sides: only along the world border — against land blocks or other water
      // columns they are buried and never visible, so they are skipped.
      if (ix === COUNT - 1) wquad([x1, WATER_Y, z1, 1, 0, 0, 1, 1], [x1, BOTTOM_Y, z1, 1, 0, 0, 1, 0],
        [x1, BOTTOM_Y, z0, 1, 0, 0, 0, 0], [x1, WATER_Y, z0, 1, 0, 0, 0, 1]);
      if (ix === 0) wquad([x0, WATER_Y, z0, -1, 0, 0, 0, 1], [x0, BOTTOM_Y, z0, -1, 0, 0, 0, 0],
        [x0, BOTTOM_Y, z1, -1, 0, 0, 1, 0], [x0, WATER_Y, z1, -1, 0, 0, 1, 1]);
      if (iz === COUNT - 1) wquad([x0, WATER_Y, z1, 0, 0, 1, 0, 1], [x0, BOTTOM_Y, z1, 0, 0, 1, 0, 0],
        [x1, BOTTOM_Y, z1, 0, 0, 1, 1, 0], [x1, WATER_Y, z1, 0, 0, 1, 1, 1]);
      if (iz === 0) wquad([x1, WATER_Y, z0, 0, 0, -1, 1, 1], [x1, BOTTOM_Y, z0, 0, 0, -1, 1, 0],
        [x0, BOTTOM_Y, z0, 0, 0, -1, 0, 0], [x0, WATER_Y, z0, 0, 0, -1, 0, 1]);
    }
    const waterGeo = new THREE.BufferGeometry();
    waterGeo.setAttribute("position", new THREE.BufferAttribute(wPos, 3));
    waterGeo.setAttribute("normal", new THREE.BufferAttribute(wNrm, 3));
    waterGeo.setAttribute("uv", new THREE.BufferAttribute(wUv, 2));
    waterGeo.setIndex(new THREE.BufferAttribute(wIdx.subarray(0, wi), 1));
    waterGeo.addGroup(0, wi, 0);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x2e6fae, transparent: true, opacity: 0.8,
      roughness: 0.3, metalness: 0, side: THREE.DoubleSide
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.name = "voxel-water";

    /* ---------- expose + rebind ---------- */
    const group = new THREE.Group();
    group.name = "voxel-terrain";
    group.add(landMesh, waterMesh);

    window.VOXELS = {
      SIZE: 4, HALF: 320, COUNT: 160,
      top,
      isWater, isWaterAt, heightAt,
      group
    };

    const vertCount = lp + wp; // only top faces + exposed walls (LV/WV are upper bounds)
    console.log("[valoria] voxel terrain:", landCount, "land columns,", waterCount,
      "water columns,", lp, "land verts,", wp, "water verts,", vertCount, "vertices total");

    VAL.scene.add(VOXELS.group);
    VAL.heightAt = VOXELS.heightAt;      // rebind: everything later (game.js, extras.js, buildProps) now queries voxel tops
    VAL.isWaterAt = VOXELS.isWaterAt;    // optional helper for extras.js bridge probe (it falls back without it)
    if (VAL.buildProps) VAL.buildProps();
    return landMats; // textures get swapped onto these in the Promise.all above
  }
})();
