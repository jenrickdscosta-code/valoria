/* ================= VALORIA — game.js =================
   Player, movement, gems, quests, NPC, minimap, main loop.
*/
(function () {
  "use strict";
  const V = window.VAL;
  const scene = V.scene, camera = V.camera, renderer = V.renderer;

  /* ---------- input ---------- */
  const keys = {};
  let yaw = Math.PI, pitch = 0.15, locked = false, started = false;
  let firstPerson = true;
  addEventListener("keydown", e => {
    if (e.target && e.target.tagName === "INPUT") return;
    keys[e.code] = true;
    if (e.repeat) return;
    if (e.code === "KeyE" && started) {
      if (invOpen) closeInventory();
      else if (locked) useKey();
    }
    if (e.code === "Escape" && invOpen) closeInventory();
    if (e.code === "KeyC") switchHero();
    if (e.code === "KeyV" && locked) firstPerson = !firstPerson;
  });
  addEventListener("keyup", e => keys[e.code] = false);
  const releaseInput = () => { for (const k in keys) keys[k] = false; mining = false; };
  addEventListener("blur", releaseInput);
  document.addEventListener("pointerlockchange", () => {
    locked = document.pointerLockElement === renderer.domElement;
    if (!locked) releaseInput();
    // the inventory and chat release the mouse on purpose: don't cover them with the pause screen
    setTimeout(() => {
      const chat = document.getElementById("chat-input").style.display === "block";
      document.getElementById("pause-overlay").classList.toggle("hidden", locked || !started || invOpen || chat);
    }, 0);
  });
  addEventListener("mousemove", e => {
    if (!locked) return;
    yaw -= e.movementX * 0.0022;
    pitch = Math.min(1.45, Math.max(-1.45, pitch + e.movementY * 0.0022));
  });

  const startOv = document.getElementById("start-overlay");
  const pauseOv = document.getElementById("pause-overlay");
  function enter(save) {
    if (save) restoreFull(save);
    if (!started) { setHero(); started = true; startOv.classList.add("hidden"); audioCtx(); if (window.CHR) CHR.stopPreviews(); }
    renderer.domElement.requestPointerLock();
  }
  function setHero() {
    if (!window.CHR) return;
    const old = hero;
    hero = CHR.build(CHR.current);
    hero.position.copy(old.position); hero.rotation.copy(old.rotation);
    scene.remove(old); scene.add(hero);
  }
  function switchHero() {
    if (!locked || !window.CHR) return;
    CHR.select(CHR.other(CHR.current));
    setHero();
  }
  pauseOv.addEventListener("click", enter);
  // if the browser refused to capture the mouse (e.g. after hosting or joining), a click on the world retries
  renderer.domElement.addEventListener("click", () => { if (started && !locked && !invOpen) enter(); });

  /* ---------- audio ---------- */
  let actx;
  function audioCtx() { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); }
  function chime(freq) {
    if (!actx) return;
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(0.18, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.5);
    o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.5);
  }

  /* ---------- hero ---------- */
  function buildPerson(tunic, skin) {
    const g = new THREE.Group();
    const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.9, 0.45), mat(tunic));
    torso.position.y = 1.15; g.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 10), mat(skin));
    head.position.y = 1.95; g.add(head);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.55, 8), mat(tunic));
    hood.position.y = 2.3; g.add(hood);
    const mkLimb = (x, y, z) => {
      const p = new THREE.Group(); p.position.set(x, y, z);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.85, 0.24), mat(tunic));
      m.position.y = -0.42; p.add(m); g.add(p); return p;
    };
    const arms = [mkLimb(-0.55, 1.5, 0), mkLimb(0.55, 1.5, 0)];
    const legs = [mkLimb(-0.24, 0.75, 0), mkLimb(0.24, 0.75, 0)];
    g.userData = { arms, legs };
    return g;
  }
  let hero = window.CHR ? CHR.build(CHR.current) : buildPerson(0x3a5fa8, 0xe8c39e);
  hero.position.set(0, V.heightAt(0, -20), -20);
  scene.add(hero);
  const player = { x: 0, z: -20, y: 0, vy: 0, onGround: true };
  let heroMoving = false;         // whether the local hero is currently walking (for remote avatar sync)
  const frameHooks = [];          // extra per-frame callbacks (multiplayer interpolation, etc.)

  /* ---------- first-person hand (crafting) ---------- */
  const handGroup = new THREE.Group();
  {
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xe8c39e, roughness: 0.85 });
    const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x3f7fd8, roughness: 0.85 });
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.34), skinMat);
    handGroup.add(palm);
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.13), skinMat);
      f.position.set(-0.09 + i * 0.06, 0.24, 0.08); handGroup.add(f);
    }
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 0.1), skinMat);
    thumb.position.set(0.18, 0.08, 0.05); thumb.rotation.z = -0.5; handGroup.add(thumb);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.36), sleeveMat);
    sleeve.position.set(0, -0.3, -0.02); handGroup.add(sleeve);
    handGroup.position.set(0.55, -0.42, -1.05); // lower-right of first-person view
    handGroup.rotation.set(0.3, -0.4, 0.1);
    handGroup.scale.setScalar(0.55);
    camera.add(handGroup);
    scene.add(camera);
  }
  let punchAnim = 0; // 0..1 punch animation progress; >0 means animating
  let handVisibleLast = false;

  /* ---------- aiming, breaking, placing ---------- */
  const REACH = 5.5;
  const eye = () => new THREE.Vector3(player.x, player.y + 1.75, player.z);
  const lookDir = () => new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const aim = () => PHYS.raycast(eye(), lookDir(), REACH);
  let mining = false, nextHit = 0;

  function doPunch() {
    const now = performance.now();
    if (now < nextHit) return;
    nextHit = now + 280;
    punchAnim = 1;
    const a = aim(), t = a && a.solid && a.solid.ref;
    if (!t) return;
    const r = EDITS.hit(t, CRAFTING.held());
    chime(r.done ? 420 : 220);
    crack(r.progress);
    if (!r.done) return;
    if (r.count) {
      const left = CRAFTING.addItem(r.drop, r.count);
      flash(left ? "Inventory full!" : "+" + (r.count) + " " + CRAFTING.ITEM[r.drop].name);
    } else if (r.note) flash(r.note);
    mpAction({ t: "edit", e: r.edit });
  }

  function canPlaceAt(x, y, z) {
    const cx = x + 0.5, cz = z + 0.5;
    if (y < V.heightAt(cx, cz) - 0.01) return false;
    if (V.solids.some(o => o.y0 < y + 0.95 && o.y1 > y + 0.05 && PHYS.overlaps(o, cx, cz, 0.45))) return false;
    const inCell = (px, py, pz) => Math.abs(px - cx) < 0.85 && Math.abs(pz - cz) < 0.85 && y < py + PHYS.TALL && y + 1 > py + 0.05;
    if (inCell(player.x, player.y, player.z)) return false;
    return !npcs.some(n => inCell(n.m.position.x, n.m.position.y, n.m.position.z));
  }
  function useItem() {
    const a = aim(); if (!a) return;
    const t = a.solid && a.solid.ref;
    if (t && t.id === "crafting_table" && !keys.ShiftLeft) { openInventory(3); return; }
    const id = CRAFTING.held();
    if (!id || CRAFTING.BLOCKS.indexOf(id) < 0 || !a.prev) return;
    const x = Math.floor(a.prev.x), y = Math.floor(a.prev.y), z = Math.floor(a.prev.z);
    if (!canPlaceAt(x, y, z)) return;
    const edit = { a: "place", x, y, z, id };
    EDITS.apply(edit); CRAFTING.useSelected(); chime(260); punchAnim = 1;
    mpAction({ t: "edit", e: edit });
  }
  addEventListener("mousedown", e => {
    if (!started || !locked) return;
    if (e.button === 0) { mining = true; doPunch(); }
    if (e.button === 2) useItem();
  });
  addEventListener("mouseup", e => { if (e.button === 0) mining = false; });
  addEventListener("contextmenu", e => { if (started) e.preventDefault(); });
  addEventListener("wheel", e => { if (locked) CRAFTING.setSelectedSlot(CRAFTING.selectedSlot + Math.sign(e.deltaY)); }, { passive: true });

  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02)),
    new THREE.LineBasicMaterial({ color: 0x111111 }));
  outline.visible = false; scene.add(outline);
  function crack(p) {
    const el = document.getElementById("crack");
    el.style.display = p < 1 ? "block" : "none";
    el.firstElementChild.style.width = p * 100 + "%";
    clearTimeout(el._t); el._t = setTimeout(() => el.style.display = "none", 900);
  }
  function flash(text) {
    const el = document.getElementById("toast");
    el.textContent = text; el.style.opacity = 1;
    clearTimeout(el._t); el._t = setTimeout(() => el.style.opacity = 0, 1800);
  }

  /* ---------- NPC: Elder Willow + wandering villagers ---------- */
  const willow = buildPerson(0x5a4a8a, 0xe8c39e);
  willow.position.set(V.NPC_POS.x, 1, V.NPC_POS.z);
  scene.add(willow);
  function makeNameTag(text) {
    const cnv = document.createElement("canvas"); cnv.width = 256; cnv.height = 64;
    const c = cnv.getContext("2d");
    c.font = "28px Segoe UI, sans-serif"; c.textAlign = "center";
    c.fillStyle = "rgba(12,14,28,.7)"; c.fillRect(38, 8, 180, 48);
    c.fillStyle = "#ffd76a"; c.fillText(text, 128, 39);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: new THREE.CanvasTexture(cnv), depthTest: false, transparent: true
    }));
    s.scale.set(3.4, 0.85, 1); s.position.y = 3.1; return s;
  }
  willow.add(makeNameTag("Elder Willow"));
  const npcs = [{ name: "Elder Willow", m: willow, lines: ["The sun-gems glow brighter with you near, traveller."] }];
  const villagers = [];
  [
    ["Rosa", 0x8a5a3a, ["Fresh bread tomorrow! Come by the fountain.", "My door is always open. Truly, I never close it."]],
    ["Tobin", 0x6a7a4a, ["Punch a tree for logs, then press E to make planks.", "A crafting table takes four planks."]],
    ["Hazel", 0x7a4a6a, ["You'll want a pickaxe before you go breaking rocks.", "Lovely weather in Valoria, isn't it?"]],
  ].forEach(([name, color, lines], i) => {
    const v = buildPerson(color, 0xe8c39e);
    const a = i * 2.2;
    v.position.set(Math.cos(a) * 14, 1, Math.sin(a) * 14);
    v.add(makeNameTag(name));
    scene.add(v);
    const n = { name, m: v, lines, said: 0, tx: 0, tz: 0, wait: Math.random() * 2, stop: 0 };
    villagers.push(n); npcs.push(n);
  });
  npcs[0].said = 0;
  /* the NPC in front of the player and close enough to talk to */
  function facingNpc() {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let best = null, bd = 4.5;
    for (const n of npcs) {
      const dx = n.m.position.x - player.x, dz = n.m.position.z - player.z, d = Math.hypot(dx, dz);
      if (d < bd && (d < 1.2 || (dx * fx + dz * fz) / d > 0.6)) { best = n; bd = d; }
    }
    return best;
  }
  function say(name, text) {
    const d = document.getElementById("dialog");
    document.getElementById("dialog-name").textContent = name;
    document.getElementById("dialog-text").textContent = text;
    d.style.display = "block";
    clearTimeout(d._t); d._t = setTimeout(() => d.style.display = "none", 4200);
  }
  function talkTo(n) {
    if (n.m === willow && !quests.talk.done) { completeTalk(false); return; }
    say(n.name, n.lines[n.said++ % n.lines.length]);
    n.stop = 4;
    if (n.m !== willow) n.m.rotation.y = Math.atan2(player.x - n.m.position.x, player.z - n.m.position.z);
  }
  function useKey() {
    const n = facingNpc();
    if (n) return talkTo(n);
    const a = aim(), t = a && a.solid && a.solid.ref;
    openInventory(t && t.id === "crafting_table" ? 3 : 2);
  }

  /* ---------- gems ---------- */
  const gems = [];
  {
    // deterministic (seeded) scatter so every multiplayer client places the same gems
    let seed = 20260244;
    const rand = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const geo = new THREE.OctahedronGeometry(0.55);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffc84a, emissive: 0xaa7a10, roughness: 0.2, metalness: 0.6 });
    let placed = 0, tries = 0;
    while (placed < 30 && tries++ < 4000) {
      const x = (rand() * 2 - 1) * 290, z = (rand() * 2 - 1) * 290;
      const h = V.heightAt(x, z);
      if (h < 0.2 || h > 58 || Math.hypot(x, z) < V.TOWN_R + 8) continue;
      if (Math.hypot(x - V.MOUNTAIN.x, z - V.MOUNTAIN.z) < 45) continue;
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, h + 1.1, z);
      m.userData.baseY = h + 1.1;
      scene.add(m);
      gems.push(m); placed++;
    }
  }
  let gemCount = 0;

  /* ---------- quests ---------- */
  const quests = {
    gems: { need: 10, done: false },
    talk: { done: false },
    peak: { done: false },
  };
  function nextObjective() {
    if (!quests.gems.done) return gems.find(g => g.visible) || null;
    if (!quests.talk.done) return willow;
    if (!quests.peak.done) return { position: new THREE.Vector3(V.PEAK_POS.x, V.heightAt(V.PEAK_POS.x, V.PEAK_POS.z) + 1, V.PEAK_POS.z) };
    return null;
  }
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.1, 46, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x5aff8a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })
  );
  scene.add(beacon);

  function updateQuestHUD() {
    document.getElementById("q1").classList.toggle("done", quests.gems.done);
    document.getElementById("q2").classList.toggle("done", quests.talk.done);
    document.getElementById("q3").classList.toggle("done", quests.peak.done);
    document.querySelector("#q1 .count").textContent = gemCount + "/10";
  }
  function showQuestFlash(text) {
    const d = document.getElementById("dialog");
    document.getElementById("dialog-name").textContent = "Quest";
    document.getElementById("dialog-text").textContent = text;
    d.style.display = "block";
    clearTimeout(d._t);
    d._t = setTimeout(() => d.style.display = "none", 3200);
  }

  /* ---------- shared world events (local + remote, used by save & multiplayer) ---------- */
  function mpAction(evt) { if (window.MP && MP.active) MP.action(evt); }

  function takeGem(i, remote) {
    if (i < 0 || i >= gems.length) return;
    const g = gems[i];
    if (!g.visible) return;
    g.visible = false;
    gemCount++;
    chime(880 + (gemCount % 5) * 110);
    document.getElementById("gem-count").textContent = gemCount;
    if (gemCount >= 10 && !quests.gems.done) {
      quests.gems.done = true;
      showQuestFlash("10 sun-gems gathered! Now seek Elder Willow in the village.");
    }
    updateQuestHUD();
    if (!remote) mpAction({ t: "gem", i });
  }

  function completeTalk(remote) {
    if (quests.talk.done) return;
    quests.talk.done = true;
    chime(740);
    const dbox = document.getElementById("dialog");
    document.getElementById("dialog-name").textContent = "Elder Willow";
    document.getElementById("dialog-text").innerHTML =
      "Brave soul, the sun-gems guard our land. I have felt their light fade…<br>Seek the summit of <b>Mount Everpeak</b> — the beacon will guide you there.";
    dbox.style.display = "block";
    clearTimeout(dbox._t);
    dbox._t = setTimeout(() => dbox.style.display = "none", 5200);
    updateQuestHUD();
    if (!remote) mpAction({ t: "talk" });
  }

  function completePeak(remote) {
    if (quests.peak.done || winShown) return;
    quests.peak.done = true; winShown = true;
    chime(880); setTimeout(() => chime(1100), 160); setTimeout(() => chime(1400), 320);
    document.getElementById("win-stats").textContent =
      `${gemCount} sun-gems gathered · All quests complete in Valoria`;
    updateQuestHUD();
    winOv.classList.remove("hidden");
    setTimeout(() => winOv.classList.add("hidden"), 6000);
    if (!remote) mpAction({ t: "peak" });
  }

  function interact(force) {
    if (!locked && !force) return;
    const d = Math.hypot(player.x - V.NPC_POS.x, player.z - V.NPC_POS.z);
    if (!quests.talk.done && d < 5.5) completeTalk(false);
  }

  /* ---------- inventory + hotbar ---------- */
  let invOpen = false;
  function openInventory(size) {
    if (!started || invOpen) return;
    invOpen = true; releaseInput();
    CRAFTING.open(size);
    document.getElementById("pause-overlay").classList.add("hidden");
    document.exitPointerLock();
  }
  function closeInventory() {
    if (!invOpen) return;
    invOpen = false; CRAFTING.close();
    renderer.domElement.requestPointerLock();
  }
  function toggleInventory() { invOpen ? closeInventory() : openInventory(2); }

  let hotbarVersion = -1;
  function renderHotbar() {
    const C = window.CRAFTING;
    if (C.version === hotbarVersion) return;
    hotbarVersion = C.version;
    const el = document.getElementById("hotbar").children;
    for (let i = 0; i < 9; i++) {
      el[i].classList.toggle("selected", i === C.selectedSlot);
      el[i].classList.toggle("empty", !C.hotbar[i].itemId);
      el[i].innerHTML = C.icon(C.hotbar[i]);
    }
    const id = C.held(), label = document.getElementById("held-name");
    label.textContent = id ? C.ITEM[id].name : "";
  }
  document.getElementById("hotbar").addEventListener("click", e => {
    const s = e.target.closest(".hotbar-slot");
    if (s) CRAFTING.setSelectedSlot(+s.dataset.index);
  });
  addEventListener("keydown", e => {
    const m = /^Digit([1-9])$/.exec(e.code);
    if (m && !invOpen && e.target.tagName !== "INPUT") CRAFTING.setSelectedSlot(m[1] - 1);
  });

  /* ---------- save / world restore (used by save.js & multiplayer.js) ---------- */
  function restoreWorldOnly(state) {
    if (!state) return;
    if (Array.isArray(state.gemsTaken)) state.gemsTaken.forEach(i => { const g = gems[i]; if (g && g.visible) g.visible = false; });
    gemCount = gems.reduce((n, g) => n + (g.visible ? 0 : 1), 0);
    document.getElementById("gem-count").textContent = gemCount;
    quests.gems.done = !!state.gemsDone || gemCount >= 10;
    if (state.talk) quests.talk.done = true;
    if (state.peak) { quests.peak.done = true; winShown = true; }
    if (typeof state.time === "number") V.setSunAngle(state.time);
    EDITS.restore(state.world);
    updateQuestHUD();
  }
  function restoreFull(save) {
    if (!save) return;
    if (window.CHR && save.char && CHR.keys.indexOf(save.char) >= 0 && save.char !== CHR.current) {
      CHR.select(save.char);
      const old = hero;
      hero = CHR.build(save.char);
      hero.position.copy(old.position); hero.rotation.copy(old.rotation);
      scene.remove(old); scene.add(hero);
    }
    if (save.pos) {
      player.x = save.pos.x; player.z = save.pos.z;
      player.y = Number.isFinite(save.pos.y) ? Math.max(save.pos.y, V.heightAt(player.x, player.z)) : V.heightAt(player.x, player.z);
      player.vy = 0; player.onGround = true;
      hero.position.set(player.x, player.y, player.z);
    }
    restoreWorldOnly(save);
    // inventory belongs to the player, so it is not taken from a multiplayer host
    if (save.crafting) CRAFTING.restore(save.crafting);
    PHYS.unstick(player);
    hero.position.set(player.x, player.y, player.z);
  }

  /* ---------- win ---------- */
  const winOv = document.getElementById("win-overlay");
  let winShown = false;
  function checkWin() {
    if (Math.hypot(player.x - V.PEAK_POS.x, player.z - V.PEAK_POS.z) < 14) completePeak(false);
  }

  /* ---------- minimap ---------- */
  const mmc = document.getElementById("minimap"), mmx = mmc.getContext("2d");
  function drawMinimap() {
    const S = 200, scale = S / 480; // show 480 world units, 2.4 units per px
    mmx.clearRect(0, 0, S, S);
    // mmCanvas: 320px for 640 units, center (0,0) at px 160
    const srcX = (player.x + 320) * 0.5 - 120, srcY = (player.z + 320) * 0.5 - 120;
    mmx.drawImage(V.mmCanvas, srcX, srcY, 240, 240, 0, 0, S, S);
    const dot = (wx, wz, color, r) => {
      const px = S / 2 + (wx - player.x) * scale, py = S / 2 + (wz - player.z) * scale;
      if (px < -4 || px > S + 4 || py < -4 || py > S + 4) return;
      mmx.fillStyle = color; mmx.beginPath(); mmx.arc(px, py, r, 0, 7); mmx.fill();
    };
    dot(V.MOUNTAIN.x, V.MOUNTAIN.z, "rgba(255,255,255,.9)", 7);
    dot(V.CASTLE.x, V.CASTLE.z, "rgba(140,150,200,.9)", 6);
    dot(0, 0, "rgba(255,215,106,.8)", 5);
    gems.forEach(g => { if (g.visible) dot(g.position.x, g.position.z, "rgba(255,200,74,.95)", 2.5); });
    npcs.forEach(n => dot(n.m.position.x, n.m.position.z, "rgba(120,180,255,.95)", 3));
    const obj = nextObjective();
    if (obj && !winShown) {
      const p = obj.position ? obj.position : obj;
      dot(p.x, p.z, "rgba(90,255,138,1)", 4);
      mmx.strokeStyle = "rgba(90,255,138,.7)";
      mmx.beginPath();
      mmx.moveTo(S / 2, S / 2);
      const ox = S / 2 + (p.x - player.x) * scale, oy = S / 2 + (p.z - player.z) * scale;
      mmx.moveTo(ox, oy); mmx.arc(ox, oy, 7, 0, 7); mmx.stroke();
    }
    // player arrow
    mmx.save();
    mmx.translate(S / 2, S / 2); mmx.rotate(-yaw);
    mmx.fillStyle = "#fff"; mmx.beginPath();
    mmx.moveTo(0, -6); mmx.lineTo(4, 5); mmx.lineTo(-4, 5); mmx.fill();
    mmx.restore();
  }

  /* ---------- clock HUD ---------- */
  function updateClock(sy) {
    const dayF = sy > 0.25 ? "☀" : sy > -0.15 ? "🌇" : "🌙";
    document.getElementById("clock").textContent = dayF;
    document.getElementById("clock-label").textContent =
      sy > 0.25 ? "Day" : sy > -0.15 ? "Dusk" : "Night";
  }

  /* ---------- main loop ---------- */
  let last = performance.now(), elapsed = 0;
  const DAY_LEN = 240; // seconds per full day
  const hint = document.getElementById("hint");

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now; elapsed += dt;
    const sky = V.updateSky(dt, DAY_LEN);
    updateClock(sky.sy);
    heroMoving = false;

    renderHotbar();

    if (started && locked) {
      /* --- movement --- */
      const speed = (keys.ShiftLeft || keys.ShiftRight) ? 17 : 8;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const rx = -fz, rz = fx; // strafe right = forward x up (was inverted: A/D moved sideways)
      let mx = 0, mz = 0;
      if (keys.KeyW) { mx += fx; mz += fz; }
      if (keys.KeyS) { mx -= fx; mz -= fz; }
      if (keys.KeyD) { mx += rx; mz += rz; }
      if (keys.KeyA) { mx -= rx; mz -= rz; }
      const ml = Math.hypot(mx, mz);
      PHYS.unstick(player);
      if (ml > 0) {
        mx /= ml; mz /= ml;
        PHYS.move(player, mx * speed * dt, mz * speed * dt);
        player.x = Math.max(-305, Math.min(305, player.x));
        player.z = Math.max(-305, Math.min(305, player.z));
        hero.rotation.y = Math.atan2(mx, mz);
      }
      const groundY = PHYS.groundAt(player.x, player.z, player.y);
      if (keys.Space && player.onGround) { player.vy = 8.5; player.onGround = false; }
      player.vy -= 24 * dt;
      if (player.vy > 0 && player.y + player.vy * dt + PHYS.TALL - 0.35 > PHYS.ceilingAt(player.x, player.z, player.y)) player.vy = 0;
      player.y += player.vy * dt;
      if (player.y <= groundY + 0.001) {
        const dy = groundY - player.y;
        // small steps: ease up instead of hard-snapping
        if ((player.onGround || Math.abs(player.vy) < 3) && Math.abs(dy) <= 1.25) {
          player.y += dy * Math.min(1, dt * 14);
          player.vy = 0;
          player.onGround = Math.abs(groundY - player.y) < 0.05;
        } else {
          player.y = groundY; player.vy = 0; player.onGround = true;
        }
      } else if (player.y - groundY > 0.1) player.onGround = false;
      hero.position.set(player.x, player.y, player.z);

      // walk cycle
      const moving = ml > 0;
      heroMoving = moving;
      if (hero.userData.mixer) {
        hero.userData.mixer.timeScale = moving ? (speed === 17 ? 1.4 : 1) : 0;
        hero.userData.mixer.update(dt);
      } else if (hero.userData.legs) {
        const amp = moving ? (speed === 17 ? 0.85 : 0.55) : 0;
        hero.userData.legs[0].rotation.x = Math.sin(elapsed * 9) * amp;
        hero.userData.legs[1].rotation.x = -Math.sin(elapsed * 9) * amp;
        hero.userData.arms[0].rotation.x = -Math.sin(elapsed * 9) * amp * 0.8;
        hero.userData.arms[1].rotation.x = Math.sin(elapsed * 9) * amp * 0.8;
        if (!moving) hero.userData.legs.forEach(l => l.rotation.x *= 0.85);
      }

      // camera: first person, or a chase camera that stops at walls
      hero.visible = !firstPerson;
      const e = eye(), d = lookDir();
      if (firstPerson) camera.position.copy(e);
      else {
        const back = PHYS.raycast(e, d.clone().negate(), 8);
        camera.position.copy(e).addScaledVector(d, -(back ? Math.max(0.3, back.t - 0.3) : 8));
      }
      camera.lookAt(e.clone().addScaledVector(d, 20));

      if (mining) doPunch();
      const a = aim(), t = a && a.solid && a.solid.ref;
      outline.visible = !!(t && t.kind === "block");
      if (outline.visible) outline.position.copy(t.mesh.position);

      /* --- gems --- */
      {
        gems.forEach((g, i) => {
          if (!g.visible) return;
          g.rotation.y += dt * 2.4;
          g.position.y = g.userData.baseY + Math.sin(elapsed * 2 + i) * 0.25;
          if (Math.hypot(g.position.x - player.x, g.position.z - player.z) < 2.6) {
            takeGem(i, false);
          }
        });
      }

      /* --- villagers wander (and walk around things) --- */
      villagers.forEach(v => {
        const p = v.m.position;
        v.stop -= dt; if (v.stop > 0) return;
        v.wait -= dt;
        if (v.wait <= 0) {
          const a = Math.random() * 6.28, r = 6 + Math.random() * 12;
          v.tx = Math.cos(a) * r; v.tz = Math.sin(a) * r; v.wait = 2 + Math.random() * 3;
        }
        const dx = v.tx - p.x, dz = v.tz - p.z;
        const dl = Math.hypot(dx, dz);
        if (dl > 0.5) {
          const body = { x: p.x, y: p.y, z: p.z };
          PHYS.move(body, dx / dl * 1.6 * dt, dz / dl * 1.6 * dt);
          if (Math.hypot(body.x - p.x, body.z - p.z) < 0.4 * dt) v.wait = 0;
          p.set(body.x, PHYS.groundAt(body.x, body.z, p.y), body.z);
          v.m.rotation.y = Math.atan2(dx, dz);
        }
      });

      /* --- beacon --- */
      const obj = nextObjective();
      if (obj) {
        const p = obj.position; // gems, willow and the peak target all have .position
        const by = V.heightAt(p.x, p.z);
        beacon.position.set(p.x, by + 23, p.z);
        beacon.rotation.y += dt * 1.5;
        beacon.visible = true;
      } else beacon.visible = false;

      checkWin();

      // interact prompt
      const n = facingNpc();
      hint.textContent = n ? "Press E to talk to " + n.name
        : t && t.id === "crafting_table" ? "Right-click or E to use the crafting table"
        : "WASD move · Space jump · Hold left-click break · Right-click place · E inventory · V camera";
      if (n || t) hint.style.opacity = "1"; else if (elapsed > 30) hint.style.opacity = "0";
    }

    /* --- first-person hand punch animation --- */
    if (punchAnim > 0) {
      punchAnim = Math.max(0, punchAnim - dt * 4);
      const swing = Math.sin((1 - punchAnim) * Math.PI); // 0->1->0
      handGroup.rotation.x = 0.3 - swing * 1.1;
      handGroup.position.z = -1.05 - swing * 0.35;
    } else {
      handGroup.rotation.x = 0.3;
      handGroup.position.z = -1.05;
    }
    // hide the hand while overlays are up (not locked)
    const showHand = started && locked && firstPerson;
    document.getElementById("crosshair").style.display = started && locked ? "block" : "none";
    if (showHand !== handVisibleLast) { handGroup.visible = showHand; handVisibleLast = showHand; }

    willow.rotation.y = Math.atan2(player.x - V.NPC_POS.x, player.z - V.NPC_POS.z);
    willow.position.y = 1 + Math.sin(elapsed * 1.6) * 0.05;

    for (let i = 0; i < frameHooks.length; i++) { try { frameHooks[i](dt); } catch (e) { console.warn("valoria: frame hook", e); } }
    drawMinimap();
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  /* ---------- public game-state API (used by save.js & multiplayer.js) ---------- */
  window.VG = {
    onFrame(fn) { frameHooks.push(fn); return () => { const i = frameHooks.indexOf(fn); if (i >= 0) frameHooks.splice(i, 1); }; },
    serialize() {
      const gemsTaken = [];
      gems.forEach((g, i) => { if (!g.visible) gemsTaken.push(i); });
      return {
        version: 1,
        char: (window.CHR ? CHR.current : "steve"),
        pos: { x: player.x, z: player.z, y: player.y },
        time: V.getSunAngle(),
        world: EDITS.serialize(),
        gemsTaken,
        gemsDone: quests.gems.done,
        gemCount: gemCount,
        talk: quests.talk.done,
        peak: quests.peak.done,
        crafting: (window.CRAFTING && CRAFTING.serialize) ? CRAFTING.serialize() : undefined,
        savedAt: Date.now(),
      };
    },
    restoreFull,
    restoreWorldOnly,
    takeGem(i, remote) { takeGem(i, remote); },
    completeTalk(remote) { completeTalk(remote); },
    completePeak(remote) { completePeak(remote); },
    setTime(a) { V.setSunAngle(a); },
    getTime() { return V.getSunAngle(); },
    getLocal() {
      return { x: player.x, z: player.z, y: player.y, heading: hero.rotation.y, char: (window.CHR ? CHR.current : "steve"), moving: heroMoving };
    },
    begin(save) { enter(save); },   // start / continue the game (pointer-lock)
    quests() { return { gems: quests.gems.done, talk: quests.talk.done, peak: quests.peak.done, gemCount }; },
    toggleInventory,
    closeInventory,
    applyEdit(e) { EDITS.apply(e); },
  };

  /* ---------- test / debug hooks (used by the automated smoke test) ---------- */
  window.__VAL_TEST = {
    get player() { return { x: player.x, z: player.z, y: player.y }; },
    teleport(x, z) { player.x = x; player.z = z; player.y = V.heightAt(x, z); },
    collectAllGems() {
      gems.forEach(g => { if (g.visible) { g.visible = false; gemCount++; } });
      if (gemCount >= 10) quests.gems.done = true;
      document.getElementById("gem-count").textContent = gemCount;
      updateQuestHUD();
    },
    talkToNPC() { interact(true); },
    quests() { checkWin(); return { gems: quests.gems.done, talk: quests.talk.done, peak: quests.peak.done, gemCount }; },
    fastForward(sec) { V.updateSky(sec, DAY_LEN); },
    key(code, down = true) { keys[code] = down; },               // headless movement test (no real key events needed)
    setLocked(v) { locked = !!v; },                              // headless: bypass pointer-lock requirement
    setYaw(v) { yaw = v; },                                      // headless: set heading for deterministic movement tests
    getYaw() { return yaw; },
    getInvOpen() { return invOpen; },
    setPitch(v) { pitch = v; }, punch() { nextHit = 0; doPunch(); }, useItem, useKey, openInventory, closeInventory,
    toggleInventory,
  };
})();