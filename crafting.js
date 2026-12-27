/* ================= VALORIA — crafting.js =================
   Items, shaped recipes, hotbar + 27-slot inventory, and the inventory screen
   (2x2 grid from E, 3x3 grid from a placed crafting table). window.CRAFTING */
(function () {
  "use strict";

  /* ---------- icons: texture files, or drawn on a canvas ---------- */
  function draw(fn) {
    const c = document.createElement("canvas"); c.width = c.height = 16;
    fn(c.getContext("2d")); return c.toDataURL();
  }
  const px = (g, color, list) => { g.fillStyle = color; list.forEach(([x, y, w, h]) => g.fillRect(x, y, w || 1, h || 1)); };
  const handle = g => { for (let i = 0; i < 10; i++) px(g, "#8a5a2a", [[2 + i, 13 - i, 2, 2]]); };
  function tool(type, head) {
    return draw(g => {
      handle(g);
      if (type === "pickaxe") px(g, head, [[4, 1, 7, 2], [10, 2, 3, 2], [12, 3, 2, 3], [13, 5, 2, 7]]);
      if (type === "axe") px(g, head, [[8, 1, 4, 3], [9, 3, 5, 4], [12, 6, 3, 3]]);
      if (type === "shovel") px(g, head, [[10, 1, 4, 2], [9, 3, 6, 3], [11, 6, 2, 2]]);
      if (type === "sword") { for (let i = 0; i < 9; i++) px(g, head, [[5 + i, 9 - i, 3, 2]]); px(g, "#4a3018", [[3, 8, 2, 2], [5, 10, 2, 2], [7, 12, 2, 2]]); }
    });
  }
  const cobble = draw(g => {
    px(g, "#6d7175", [[0, 0, 16, 16]]);
    px(g, "#9a9ea3", [[1, 1, 5, 4], [8, 2, 6, 3], [2, 7, 4, 4], [8, 7, 5, 5], [1, 13, 6, 2], [10, 13, 5, 2]]);
  });

  const DEFS = [
    ["wood", "Log", "textures/wood.png"],
    ["plank", "Planks", "textures/plank.png"],
    ["stick", "Stick", draw(handle)],
    ["crafting_table", "Crafting Table", "textures/crafting_table.png"],
    ["cobblestone", "Cobblestone", cobble],
    ["stone", "Stone", "textures/stone.png"],
  ];
  for (const [mat, label, color] of [["wooden", "Wooden", "#b98b4e"], ["stone", "Stone", "#9a9ea3"]])
    for (const type of ["pickaxe", "axe", "shovel", "sword"])
      DEFS.push([mat + "_" + type, label + " " + type[0].toUpperCase() + type.slice(1), tool(type, color), 1]);
  const ITEMS = DEFS.map(([id, name, icon, stack]) => ({ id, name, icon, stackSize: stack || 64 }));
  const ITEM = {}; ITEMS.forEach(it => ITEM[it.id] = it);
  const BLOCKS = ["wood", "plank", "crafting_table", "cobblestone", "stone"];

  /* ---------- recipes (same shapes as Minecraft) ---------- */
  const RECIPES = [];
  const add = (out, count, shape, key) => RECIPES.push({ out, count, shape, key });
  add("plank", 4, ["L"], { L: "wood" });
  add("stick", 4, ["P", "P"], { P: "plank" });
  add("crafting_table", 1, ["PP", "PP"], { P: "plank" });
  for (const [mat, src] of [["wooden", "plank"], ["stone", "cobblestone"]]) {
    const k = { M: src, S: "stick" };
    add(mat + "_pickaxe", 1, ["MMM", " S ", " S "], k);
    add(mat + "_axe", 1, ["MM", "MS", " S"], k);
    add(mat + "_shovel", 1, ["M", "S", "S"], k);
    add(mat + "_sword", 1, ["M", "M", "S"], k);
  }

  /* ---------- state ---------- */
  const empty = () => ({ itemId: null, count: 0 });
  const slots = n => Array.from({ length: n }, empty);
  const hotbar = slots(9), inventory = slots(27), grid = slots(9), cursor = empty();
  let selected = 0, size = 2, isOpen = false, version = 0;
  const changed = () => { version++; if (isOpen) render(); };

  const clear = s => { s.itemId = null; s.count = 0; };
  const set = (s, id, n) => { if (n > 0) { s.itemId = id; s.count = n; } else clear(s); };

  /* returns how many did NOT fit */
  function addItem(id, n) {
    const all = hotbar.concat(inventory), max = ITEM[id].stackSize;
    for (const pass of [s => s.itemId === id, s => !s.itemId])
      for (const s of all) {
        if (n <= 0 || !pass(s)) continue;
        const take = Math.min(n, max - (s.itemId ? s.count : 0));
        if (take > 0) { set(s, id, (s.itemId ? s.count : 0) + take); n -= take; }
      }
    changed(); return n;
  }
  const countOf = id => hotbar.concat(inventory).reduce((t, s) => t + (s.itemId === id ? s.count : 0), 0);
  function useSelected() { const s = hotbar[selected]; if (s.itemId) { set(s, s.itemId, s.count - 1); changed(); } }

  /* ---------- recipe matching ---------- */
  function match() {
    const filled = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (grid[y * 3 + x].itemId) filled.push([x, y]);
    if (!filled.length) return null;
    const x0 = Math.min(...filled.map(f => f[0])), y0 = Math.min(...filled.map(f => f[1]));
    const w = Math.max(...filled.map(f => f[0])) - x0 + 1, h = Math.max(...filled.map(f => f[1])) - y0 + 1;
    return RECIPES.find(r => {
      if (r.shape.length !== h || r.shape[0].length !== w) return false;
      return [false, true].some(mirror => r.shape.every((row, y) => {
        for (let x = 0; x < w; x++) {
          const ch = row[mirror ? w - 1 - x : x];
          if (grid[(y0 + y) * 3 + x0 + x].itemId !== (ch === " " ? null : r.key[ch])) return false;
        }
        return true;
      }));
    }) || null;
  }
  const consume = () => grid.forEach(s => { if (s.itemId) set(s, s.itemId, s.count - 1); });
  function takeResult(all) {
    let r = match(); if (!r) return;
    if (all) {                      // shift-click: craft as many as possible straight to inventory
      const id = r.out;
      while (r && r.out === id && roomFor(id) >= r.count) { consume(); addItem(id, r.count); r = match(); }
    } else {
      if (cursor.itemId && (cursor.itemId !== r.out || cursor.count + r.count > ITEM[r.out].stackSize)) return;
      set(cursor, r.out, (cursor.itemId ? cursor.count : 0) + r.count); consume();
    }
    changed();
  }
  const roomFor = id => hotbar.concat(inventory).reduce((t, s) => t + (!s.itemId ? ITEM[id].stackSize : s.itemId === id ? ITEM[id].stackSize - s.count : 0), 0);

  /* ---------- clicking slots ---------- */
  function clickSlot(s, right) {
    if (!cursor.itemId) {
      if (!s.itemId) return;
      const n = right ? Math.ceil(s.count / 2) : s.count;
      set(cursor, s.itemId, n); set(s, s.itemId, s.count - n);
    } else if (!s.itemId || s.itemId === cursor.itemId) {
      const have = s.itemId ? s.count : 0, id = cursor.itemId;
      const n = Math.min(right ? 1 : cursor.count, ITEM[id].stackSize - have);
      set(s, id, have + n); set(cursor, id, cursor.count - n);
    } else {
      const id = s.itemId, n = s.count;
      set(s, cursor.itemId, cursor.count); set(cursor, id, n);
    }
    changed();
  }

  /* ---------- screen ---------- */
  const $ = id => document.getElementById(id);
  const icon = s => s.itemId ? `<i style="background-image:url('${ITEM[s.itemId].icon}')"></i>` + (s.count > 1 ? `<b>${s.count}</b>` : "") : "";
  const cell = (s, kind, i) => `<div class="slot" data-kind="${kind}" data-i="${i}" title="${s.itemId ? ITEM[s.itemId].name : ""}">${icon(s)}</div>`;
  const where = { inv: inventory, hot: hotbar, grid };

  function render() {
    const el = $("inventory-overlay"); if (!el) return;
    let g = "";
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) g += cell(grid[y * 3 + x], "grid", y * 3 + x);
    const r = match();
    const book = RECIPES.filter(q => q.shape.length <= size && q.shape[0].length <= size).map(q => {
      let pat = "";
      q.shape.forEach(row => { for (const ch of row) pat += `<div class="mini">${ch === " " ? "" : icon({ itemId: q.key[ch], count: 1 })}</div>`; });
      return `<div class="recipe"><div class="pat" style="grid-template-columns:repeat(${q.shape[0].length},18px)">${pat}</div>
        <span>→ ${q.count > 1 ? q.count + "× " : ""}${ITEM[q.out].name}</span></div>`;
    }).join("");
    el.innerHTML = `<div class="panel">
      <div class="header"><span>${size === 3 ? "Crafting Table" : "Inventory"}</span><button id="close-inventory">Close</button></div>
      <div class="craft-row"><div class="grid" style="grid-template-columns:repeat(${size},40px)">${g}</div><span class="arrow">➜</span>
        ${cell(r ? { itemId: r.out, count: r.count } : empty(), "out", 0)}</div>
      <div class="grid nine">${inventory.map((s, i) => cell(s, "inv", i)).join("")}</div>
      <div class="grid nine hot">${hotbar.map((s, i) => cell(s, "hot", i)).join("")}</div>
      <div class="help">Left-click: pick up / place stack · Right-click: split / place one · Shift-click result: craft all</div>
    </div><div class="panel book"><div class="header"><span>Recipes</span></div>${book}</div>
    <div id="cursor-item">${icon(cursor)}</div>`;
    moveCursor();
  }
  let mouse = [0, 0];
  function moveCursor() { const c = $("cursor-item"); if (c) { c.style.left = mouse[0] - 20 + "px"; c.style.top = mouse[1] - 20 + "px"; } }
  addEventListener("mousemove", e => { mouse = [e.clientX, e.clientY]; if (isOpen) moveCursor(); });

  function wire() {
    const el = $("inventory-overlay"); if (!el) return;
    el.addEventListener("contextmenu", e => e.preventDefault());
    el.addEventListener("mousedown", e => {
      e.preventDefault(); e.stopPropagation();
      if (e.target.id === "close-inventory") { if (window.VG) VG.closeInventory(); return; }
      const s = e.target.closest(".slot"); if (!s) return;
      if (s.dataset.kind === "out") takeResult(e.shiftKey);
      else clickSlot(where[s.dataset.kind][+s.dataset.i], e.button === 2);
    });
  }
  wire();

  function open(gridSize) { size = gridSize; isOpen = true; render(); $("inventory-overlay").style.display = "flex"; }
  function close() {
    isOpen = false;
    for (const s of grid.concat(cursor)) if (s.itemId) { const left = addItem(s.itemId, s.count); set(s, s.itemId, left); }
    $("inventory-overlay").style.display = "none"; version++;
  }

  const copy = list => list.map(s => ({ itemId: s.itemId, count: s.count }));
  const load = (list, data) => list.forEach((s, i) => {
    const d = data && data[i];
    if (d && ITEM[d.itemId]) set(s, d.itemId, d.count); else clear(s);
  });

  window.CRAFTING = {
    ITEMS, ITEM, RECIPES, BLOCKS, hotbar, inventorySlots: inventory, craftGrid: grid,
    addItem, countOf, useSelected, match, takeResult, clickSlot, open, close, icon,
    get selectedSlot() { return selected; },
    get version() { return version; },
    get gridSize() { return size; },
    held() { return hotbar[selected].itemId; },
    setSelectedSlot(n) { selected = ((n % 9) + 9) % 9; version++; },
    serialize() {
      // items still in the grid or on the cursor are folded back in so a save never loses them
      const h = copy(hotbar), inv = copy(inventory);
      for (const s of grid.concat(cursor)) {
        if (!s.itemId) continue;
        const to = h.concat(inv).find(t => !t.itemId);
        if (to) { to.itemId = s.itemId; to.count = s.count; }
      }
      return { version: 2, selectedSlot: selected, hotbar: h, inventory: inv };
    },
    restore(st) {
      load(hotbar, st && st.hotbar); load(inventory, st && st.inventory);
      grid.concat(cursor).forEach(clear);
      selected = st && st.selectedSlot >= 0 && st.selectedSlot < 9 ? st.selectedSlot : 0;
      changed();
    },
  };
})();
