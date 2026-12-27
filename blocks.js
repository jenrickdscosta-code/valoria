/* ================= VALORIA — blocks.js =================
   Placing and breaking: player blocks (1 m), trees and rocks. window.EDITS */
(function () {
  "use strict";
  const V = window.VAL, T = window.THREE, C = window.CRAFTING;
  const placed = new Map(), gone = { tree: new Set(), rock: new Set() };
  const geo = new T.BoxGeometry(1, 1, 1);
  const zero = new T.Matrix4().makeScale(0, 0, 0);

  const LOOK = { wood: ["textures/wood.png", 0x8a6a42], plank: ["textures/plank.png", 0xbb9a6e], stone: ["textures/stone.png", 0x8a9096], cobblestone: [null, 0x74787d], crafting_table: ["textures/crafting_table.png", 0x9a6a3a] };
  const mats = {};
  function material(id) {
    if (mats[id]) return mats[id];
    const m = mats[id] = new T.MeshStandardMaterial({ color: LOOK[id][1], roughness: 1 });
    const url = LOOK[id][0] || C.ITEM[id].icon;
    new T.TextureLoader().load(url, tex => { tex.magFilter = T.NearestFilter; m.map = tex; m.color.set(0xffffff); m.needsUpdate = true; });
    return m;
  }

  const key = (x, y, z) => x + "," + y + "," + z;
  /* x,y,z are the integer corner of the cell */
  function place(x, y, z, id) {
    const k = key(x, y, z);
    if (placed.has(k) || !LOOK[id]) return false;
    const mesh = new T.Mesh(geo, material(id));
    mesh.position.set(x + 0.5, y + 0.5, z + 0.5); V.scene.add(mesh);
    const b = { kind: "block", id, x, y, z, k, mesh };
    b.solid = V.addSolid(x + 0.5, z + 0.5, 0.5, 0.5, y, y + 1, 0, b);
    placed.set(k, b); return true;
  }
  const dropSolid = o => { const i = V.solids.indexOf(o); if (i >= 0) V.solids.splice(i, 1); };
  function removeBlock(k) {
    const b = placed.get(k); if (!b) return;
    V.scene.remove(b.mesh); dropSolid(b.solid); placed.delete(k);
  }
  function setNatural(kind, i, alive) {
    const list = kind === "tree" ? V.treeData : V.rockData, t = list && list[i];
    if (!t || t.alive === alive) return;
    t.alive = alive; t.hits = 0;
    const meshes = kind === "tree" ? [V.trunks, V.fols] : [V.rocks];
    meshes.forEach((m, n) => { m.setMatrixAt(i, alive ? t.mats[n] : zero); m.instanceMatrix.needsUpdate = true; });
    if (alive) { V.solids.push(t.solid); gone[kind].delete(i); }
    else { dropSolid(t.solid); gone[kind].add(i); }
  }

  /* one edit = what gets saved and sent to other players */
  function apply(e) {
    if (!e) return;
    if (e.a === "place" && [e.x, e.y, e.z].every(Number.isInteger)) place(e.x, e.y, e.z, e.id);
    if (e.a === "break" && e.k === "block") removeBlock(key(e.x, e.y, e.z));
    if (e.a === "break" && (e.k === "tree" || e.k === "rock")) setNatural(e.k, e.i, false);
  }

  /* ---------- breaking ---------- */
  const HP = { tree: 6, rock: 9, wood: 3, plank: 3, crafting_table: 3, cobblestone: 8, stone: 8 };
  /* returns { done, progress, drop, count, edit, note } */
  function hit(t, held) {
    const type = t.kind === "block" ? t.id : t.kind;
    const stony = type === "rock" || type === "stone" || type === "cobblestone";
    const [mat, tool] = (held || "").split("_");
    const right = tool === (stony ? "pickaxe" : "axe");
    t.hits = (t.hits || 0) + (right ? (mat === "stone" ? 4 : 3) : 1);
    if (t.hits < HP[type]) return { done: false, progress: t.hits / HP[type] };
    let drop = t.kind === "tree" ? "wood" : t.kind === "rock" ? "cobblestone" : t.id === "stone" ? "cobblestone" : t.id;
    let count = t.kind === "tree" ? Math.round(2 + 2 * t.s) : t.kind === "rock" ? Math.max(2, Math.round(3 * t.s)) : 1;
    let note = "";
    if (stony && tool !== "pickaxe") { count = 0; note = "You need a pickaxe to collect stone."; }
    const edit = t.kind === "block" ? { a: "break", k: "block", x: t.x, y: t.y, z: t.z } : { a: "break", k: t.kind, i: t.i };
    apply(edit);
    return { done: true, progress: 1, drop, count, edit, note };
  }

  window.EDITS = {
    placed, apply, hit,
    serialize() { return { blocks: [...placed.values()].map(b => [b.x, b.y, b.z, b.id]), trees: [...gone.tree], rocks: [...gone.rock] }; },
    restore(st) {
      [...placed.keys()].forEach(removeBlock);
      for (const kind of ["tree", "rock"]) [...gone[kind]].forEach(i => setNatural(kind, i, true));
      if (!st) return;
      (st.blocks || []).forEach(b => place(b[0], b[1], b[2], b[3]));
      (st.trees || []).forEach(i => setNatural("tree", i, false));
      (st.rocks || []).forEach(i => setNatural("rock", i, false));
    },
  };
})();
