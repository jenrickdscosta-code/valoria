/* ================= VALORIA — multiplayer.js =================
   Online P2P multiplayer over WebRTC (PeerJS). A host creates a world and gets a
   room code; friends join with that code (needs internet for signaling).
   - Synced avatars: everyone sees the others walking around the shared world.
   - Shared / cooperative world: gems, quests and the day-night clock are
     host-authoritative — when anyone collects a gem or finishes a quest it
     happens for the whole group.
   - Group chat (press T in game).
   Exposes window.MP.
 */
(function () {
  "use strict";
  const THREE = window.THREE, V = window.VAL, VG = window.VG, CHR = window.CHR;
  const $ = id => document.getElementById(id);
  const rnd = n => Math.round(n * 100) / 100;

  let active = false, isHost = false, role = "none";
  let peer = null, conns = {}, conn = null, hostId = "", hostName = "";
  let myId = "", myName = "";
  let remotes = {}, players = {}, avatarMap = {};
  let sendTimer = 0, chatOpen = false;

  const NAMES = ["Aria", "Bram", "Cora", "Dex", "Elm", "Faye", "Gwen", "Hal", "Ivy", "Jor", "Kai", "Lux", "Mira", "Nyx", "Otto", "Pia", "Quin", "Rowan", "Sable", "Tess"];
  const pickName = () => NAMES[(Math.random() * NAMES.length) | 0] + " " + (((Math.random() * 80) | 0) + 10);

  function send(c, data) { if (c && c.open) { try { c.send(data); } catch (e) { } } }
  function relayToAll(data, excludeId) { for (const id in conns) { if (id === excludeId) continue; send(conns[id], data); } }
  function remoteCount() { return Object.keys(remotes).length; }

  /* ---------------- remote avatars ---------------- */
  function makeNameTag(text) {
    const c = document.createElement("canvas"); c.width = 256; c.height = 64;
    const g = c.getContext("2d");
    g.font = "28px Segoe UI, sans-serif"; g.textAlign = "center";
    g.fillStyle = "rgba(12,14,28,.7)"; g.fillRect(38, 8, 180, 48);
    g.fillStyle = "#8fd3ff"; g.fillText(text, 128, 39);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
    s.scale.set(3.4, 0.85, 1); s.position.y = 3.1; return s;
  }
  function buildRemoteModel(char) {
    let base;
    if (CHR && CHR.build) {
      base = CHR.build(char || "steve");
      if (!base) {
        // GLB not loaded yet — fall back to procedural box
        base = new THREE.Group();
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 0.5), new THREE.MeshStandardMaterial({ color: char === "alex" ? 0x4f9f43 : 0x3f7fd8, roughness: 0.85 }));
        m.position.y = 1.2; base.add(m);
      }
    } else {
      base = new THREE.Group();
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 0.5), new THREE.MeshStandardMaterial({ color: char === "alex" ? 0x4f9f43 : 0x3f7fd8, roughness: 0.85 }));
      m.position.y = 1.2; base.add(m);
    }
    return base.clone();
  }
  function ensureRemote(id, char, name) {
    let r = remotes[id];
    if (!r) {
      r = remotes[id] = { id, char: char || "steve", name: name || "", group: new THREE.Group(), target: { x: 0, z: -20, y: 0, heading: 0, moving: false }, lastSeen: performance.now() };
      r.model = buildRemoteModel(r.char); r.group.add(r.model);
      r.tag = makeNameTag(r.name || "Player"); r.group.add(r.tag);
      r.group.position.set(0, V.heightAt(0, -20), -20);
      if (V.scene) V.scene.add(r.group);
    } else {
      if (name && name !== r.name) { r.name = name; if (r.tag) { r.group.remove(r.tag); } r.tag = makeNameTag(name); r.group.add(r.tag); }
      if (char && char !== r.char) { r.char = char; r.group.remove(r.model); r.model = buildRemoteModel(char); r.group.add(r.model); }
    }
    return r;
  }
  function setTarget(id, d) { const r = remotes[id]; if (!r) return; r.target = { x: d.x, z: d.z, y: d.y, heading: d.heading || 0, moving: !!d.moving }; r.lastSeen = performance.now(); }
  function removeRemote(id) { const r = remotes[id]; if (r) { if (V.scene) V.scene.remove(r.group); delete remotes[id]; } delete players[id]; delete avatarMap[id]; }
  function lerpAng(a, b, t) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d * t; }
  const lerp = VG ? VG.onFrame(function (dt) {
    const now = performance.now();
    for (const id in remotes) {
      const r = remotes[id], t = r.target, k = Math.min(1, dt * 9);
      r.group.position.x += (t.x - r.group.position.x) * k;
      r.group.position.z += (t.z - r.group.position.z) * k;
      r.group.position.y += (t.y - r.group.position.y) * k;
      r.group.rotation.y = lerpAng(r.group.rotation.y, t.heading, Math.min(1, dt * 7));
      if (r.model) r.model.position.y = t.moving ? Math.abs(Math.sin(now / 170)) * 0.12 : 0;
      if (r.tag) { r.tag.visible = (now - r.lastSeen <= 8000); }
    }
    updateMpHud();
  }) : null;

  /* ---------------- host ---------------- */
  function host() {
    if (active) return;
    if (!window.Peer) { setStatus("PeerJS is not loaded — multiplayer unavailable."); return; }
    myName = pickName(); myId = "";
    try { peer = new window.Peer(); } catch (e) { setStatus("Could not start PeerJS."); return; }
    active = true; isHost = true; role = "host"; netError = "";
    // open the world straight away; the room code arrives when the matchmaking server answers
    VG.begin(null); updateMpHud();
    peer.on("open", id => {
      myId = id;
      const el = $("mp-code"); if (el) { el.textContent = "ROOM CODE  " + id + "   (share it — case-sensitive)"; el.style.display = ""; }
      $("mp-hud") && ($("mp-hud").style.display = "");
      setStatus("Hosting. Share this room code with friends.");
      netError = ""; startSends(); updateMpHud();
    });
    peer.on("connection", c => {
      c.on("open", () => {
        conns[c.peer] = c; players[c.peer] = { name: "Player", char: "steve" };
        send(c, { t: "hi", host: myId, hostName: myName });
        send(c, { t: "world", state: VG.serialize(), players: buildPlayersList() });
        relayToAll({ t: "joined", id: c.peer }, c.peer);
      });
      c.on("data", d => hostOnData(c.peer, d));
      c.on("close", () => { delete conns[c.peer]; removeRemote(c.peer); relayToAll({ t: "left", id: c.peer }, c.peer); });
    });
    peer.on("error", e => { netError = (e && e.type) || "error"; setStatus("Connection: " + netError); updateMpHud(); });
  }
  function hostOnData(id, d) {
    if (!d) return;
    switch (d.t) {
      case "hello": players[id] = { name: d.name || "Player", char: d.char || "steve" }; send(conns[id], { t: "world", state: VG.serialize(), players: buildPlayersList() }); break;
      case "avatar": {
        const av = { id, x: d.x, z: d.z, y: d.y, heading: d.heading, moving: d.moving, char: d.char };
        avatarMap[id] = av; if (d.name) players[id].name = d.name;
        ensureRemote(id, d.char, d.name); setTarget(id, av);
        relayToAll({ t: "avatar", id, x: d.x, z: d.z, y: d.y, heading: d.heading, moving: d.moving, char: d.char, name: players[id].name || "Player" }, id);
        break;
      }
      case "gem": VG.takeGem(d.i, true); relayToAll({ t: "gem", i: d.i }, id); break;
      case "edit": VG.applyEdit(d.e); relayToAll({ t: "edit", e: d.e }, id); break;
      case "talk": VG.completeTalk(true); relayToAll({ t: "talk" }, id); break;
      case "peak": VG.completePeak(true); relayToAll({ t: "peak" }, id); break;
      case "chat": {
        const from = (players[id] && players[id].name) || "Player";
        addMsg(from, d.msg); relayToAll({ t: "chat", from, msg: d.msg }, id); break;
      }
    }
  }
  function buildPlayersList() {
    const L = VG.getLocal();
    const list = [{ id: myId, name: myName, char: L.char, x: L.x, z: L.z, y: L.y, heading: L.heading }];
    for (const id in conns) { const p = players[id] || {}, av = avatarMap[id] || {}; list.push({ id, name: p.name || "Player", char: p.char || "steve", x: av.x, z: av.z, y: av.y, heading: av.heading }); }
    return list;
  }

  /* ---------------- client ---------------- */
  function join(code) {
    if (active) return;
    code = String(code || "").trim(); // PeerJS ids are case-sensitive — keep as-is
    if (!code) { setStatus("Enter a room code to join."); return; }
    if (!window.Peer) { setStatus("PeerJS is not loaded — multiplayer unavailable."); return; }
    myName = pickName();
    try { peer = new window.Peer(); } catch (e) { setStatus("Could not start PeerJS."); return; }
    active = true; isHost = false; role = "client";
    setStatus("Connecting to room…");
    peer.on("open", id => {
      myId = id;
      const mc = $("mp-code"); if (mc) { mc.textContent = "JOINED ROOM  " + code; mc.style.display = ""; }
      conn = peer.connect(code, { reliable: true });
      conn.on("open", () => {
        send(conn, { t: "hello", name: myName, char: VG.getLocal().char });
        $("mp-hud") && ($("mp-hud").style.display = "");
        startSends();
        try { VG.begin(null); } catch (e) { }
      });
      conn.on("data", d => clientOnData(d));
      conn.on("close", () => { setStatus("Disconnected from host."); });
    });
    peer.on("error", e => setStatus("Connection: " + (e && e.type ? e.type : "error")));
  }
  function clientOnData(d) {
    if (!d) return;
    switch (d.t) {
      case "hi": hostId = d.host; hostName = d.hostName || "Host"; break;
      case "world": if (VG.restoreWorldOnly) VG.restoreWorldOnly(d.state); if (d.players) d.players.forEach(p => { if (p.id !== hostId && p.id !== myId) { ensureRemote(p.id, p.char, p.name); setTarget(p.id, p); } }); ensureRemote(hostId, "", hostName); break;
      case "joined": ensureRemote(d.id, "", d.name); break;
      case "left": removeRemote(d.id); break;
      case "avatar":
        if (d.isHost) { hostId = d.id; if (d.time !== undefined && VG.setTime) VG.setTime(d.time); ensureRemote(d.id, d.char, hostName); setTarget(d.id, d); }
        else { ensureRemote(d.id, d.char, d.name); setTarget(d.id, d); }
        break;
      case "gem": VG.takeGem(d.i, true); break;
      case "edit": VG.applyEdit(d.e); break;
      case "talk": VG.completeTalk(true); break;
      case "peak": VG.completePeak(true); break;
      case "chat": addMsg(d.from, d.msg); break;
    }
  }

  /* ---------------- sends (avatar + time) ---------------- */
  function startSends() { stopSends(); sendTimer = setInterval(sendAvatar, 120); }
  function stopSends() { if (sendTimer) clearInterval(sendTimer); sendTimer = 0; }
  function sendAvatar() {
    if (!active) return;
    const L = VG.getLocal();
    const av = { t: "avatar", x: rnd(L.x), z: rnd(L.z), y: rnd(L.y), heading: rnd(L.heading), moving: L.moving, char: L.char, name: myName };
    if (isHost) { av.id = myId; av.isHost = true; av.time = VG.getTime(); relayToAll(av); }
    else send(conn, av);
  }

  /* ---------------- shared events + chat ---------------- */
  function action(evt) { if (!active || !evt) return; const w = { t: evt.t }; if (evt.i != null) w.i = evt.i; if (evt.e) w.e = evt.e; if (isHost) relayToAll(w); else send(conn, w); }
  function chat(msg) { if (!active) return; msg = String(msg || "").slice(0, 160).trim(); if (!msg) return; addMsg(myName, msg); const w = { t: "chat", msg }; if (isHost) relayToAll(w); else send(conn, w); }
  function addMsg(from, text) { const c = $("chat"); if (!c) return; const d = document.createElement("div"); d.className = "msg"; const b = document.createElement("b"); b.textContent = from + " · "; d.appendChild(b); d.appendChild(document.createTextNode(text)); c.appendChild(d); while (c.children.length > 30) c.removeChild(c.firstChild); c.scrollTop = c.scrollHeight; c.style.display = "block"; }
  function openChat() { if (!active) return; chatOpen = true; const inp = $("chat-input"); if (inp) { inp.style.display = "block"; inp.value = ""; inp.focus(); } try { document.exitPointerLock(); } catch (e) { } }
  function closeChat() { if (!chatOpen) return; chatOpen = false; const inp = $("chat-input"); if (inp) inp.style.display = "none"; }

  /* ---------------- HUD / status ---------------- */
  let netError = "";
  function setStatus(msg) { const s = $("mp-status"); if (s) s.textContent = msg; }
  function updateMpHud() {
    const el = $("mp-hud"); if (el) {
      if (active) {
        const n = remoteCount() + 1;
        el.textContent = "● " + n + " player" + (n > 1 ? "s" : "") + " · " + (isHost ? "HOST " + (myId || "…") : "JOINED");
        el.style.display = "";
      } else el.style.display = "none";
    }
    const room = $("pause-room");
    if (room) {
      room.style.display = active && isHost ? "" : "none";
      const text = myId || (netError ? "No room code, connection failed: " + netError : "Getting room code…");
      if ($("pause-code").textContent !== text) $("pause-code").textContent = text;
      $("copy-code").style.display = myId ? "" : "none";
    }
    const hint = $("chat-hint"); if (hint) hint.style.display = active ? "" : "none";
    const le = $("mp-leave"); if (le) le.style.display = active ? "block" : "none";
  }
  function leave() {
    stopSends();
    if (conn) { try { conn.close(); } catch (e) { } conn = null; }
    for (const id in conns) { try { conns[id].close(); } catch (e) { } } conns = {};
    if (peer) { try { peer.destroy(); } catch (e) { } peer = null; }
    for (const id in remotes) removeRemote(id);
    active = false; isHost = false; role = "none"; players = {}; avatarMap = {};
    const ch = $("chat"); if (ch) { ch.style.display = "none"; ch.innerHTML = ""; }
    const inp = $("chat-input"); if (inp) inp.style.display = "none";
    updateMpHud();
    if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) { } }
    const mc = $("mp-code"); if (mc) { mc.style.display = "none"; mc.textContent = ""; }
    const so = $("start-overlay"), po = $("pause-overlay");
    if (po) po.classList.add("hidden");
    if (so) so.classList.remove("hidden");
    setStatus("");
  }

  /* ---------------- input + wiring ---------------- */
  function wire() {
    addEventListener("keydown", e => {
      if (e.code === "KeyT" && active && !chatOpen) { e.preventDefault(); openChat(); }
      else if (e.code === "Escape" && chatOpen) { e.preventDefault(); closeChat(); }
    });
    const inp = $("chat-input");
    if (inp) {
      inp.addEventListener("keydown", e => {
        e.stopPropagation();
        if (e.key === "Enter") { const v = inp.value.trim(); if (v) { chat(v); inp.value = ""; } e.preventDefault(); }
        else if (e.key === "Escape") { closeChat(); }
      });
      inp.addEventListener("blur", () => { closeChat(); });
    }
    const stop = fn => e => { e.stopPropagation(); fn(); };
    if ($("mp-host")) $("mp-host").addEventListener("click", stop(host));
    if ($("mp-join")) $("mp-join").addEventListener("click", stop(() => join($("mp-code-input").value)));
    if ($("pause-room")) $("pause-room").addEventListener("click", e => e.stopPropagation()); // don't resume the game
    if ($("copy-code")) $("copy-code").addEventListener("click", () => {
      const done = ok => { $("copy-code").textContent = ok ? "Copied!" : "Select the code and copy it"; setTimeout(() => $("copy-code").textContent = "Copy room code", 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(myId).then(() => done(true), () => done(false)); else done(false);
    });
    if ($("mp-leave")) $("mp-leave").addEventListener("click", stop(leave));
    updateMpHud();
  }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", wire); else wire();

  window.MP = {
    get active() { return active; },
    get role() { return role; },
    get myId() { return myId; },
    get playerCount() { return remoteCount() + 1; },
    host, join, leave, action, chat,
    remoteInfo() { const o = {}; for (const id in remotes) { const r = remotes[id]; o[id] = { x: r.group.position.x, z: r.group.position.z, y: r.group.position.y, name: r.name, char: r.char }; } return o; },
  };
})();
