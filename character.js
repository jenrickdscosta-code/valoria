/* ================= VALORIA — character.js =================
   Character selection + model building.
   - Procedural "low-poly but nicer" Steve & Alex (hair, faces, hands, boots)
   - Auto-drops in user-provided Sketchfab GLB files: models/steve.glb, models/alex.glb
   - Selection previews on the start screen (two tiny turntable renderers)
   Exposes window.CHR.
*/
(function () {
  "use strict";
  const THREE = window.THREE;
  const VAL = window.VAL;

  const KEYS = ["steve", "alex"];
  const GLB_FACING = Math.PI; // assume GLB fronts face -Z; flip here if the model faces +Z

  const PRESETS = {
    steve: {
      name: "Steve",
      desc: "The wanderer. Blue tunic, sturdy boots — built for the long climb to Everpeak.",
      hair: 0x4a3018, skin: 0xe8c39e, shirt: 0x3f7fd8, shirtDark: 0x2f5fa8,
      pants: 0x2b4a8f, shoes: 0x7a7a85, eye: 0x2b2f4a, mouth: 0x7a4a3a
    },
    alex: {
      name: "Alex",
      desc: "The scout. Light on her feet, quick eyes — the meadows show no secret to her.",
      hair: 0xd9a520, skin: 0xf0cba4, shirt: 0x4f9f43, shirtDark: 0x3c7f34,
      pants: 0xc06a28, shoes: 0xf0eee8, eye: 0x3a2f1a, mouth: 0x8a4a3a
    }
  };

  /* ---------- procedural character ---------- */
  function faceTexture(p) {
    const c = document.createElement("canvas"); c.width = 64; c.height = 64;
    const g = c.getContext("2d");
    g.clearRect(0, 0, 64, 64);
    // eyes
    g.fillStyle = "#ffffff";
    g.fillRect(14, 24, 12, 10); g.fillRect(38, 24, 12, 10);
    g.fillStyle = p.eye;
    g.fillRect(20, 27, 6, 7); g.fillRect(42, 27, 6, 7);
    // brows
    g.fillStyle = p.hair;
    g.fillRect(13, 19, 14, 3); g.fillRect(37, 19, 14, 3);
    // nose
    g.fillStyle = "rgba(0,0,0,0.08)";
    g.fillRect(30, 36, 4, 6);
    // mouth
    g.fillStyle = p.mouth;
    g.fillRect(24, 48, 16, 3);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function buildProcedural(key) {
    const p = PRESETS[key];
    const g = new THREE.Group();
    const M = col => new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 });
    const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);

    // torso
    const torso = box(0.92, 0.92, 0.52, M(p.shirt)); torso.position.y = 1.42; g.add(torso);
    const belt = box(0.94, 0.14, 0.54, M(p.shirtDark)); belt.position.y = 0.95; g.add(belt);

    // head
    const head = box(0.62, 0.6, 0.6, M(p.skin)); head.position.y = 2.32; g.add(head);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.52),
      new THREE.MeshStandardMaterial({ map: faceTexture(p), transparent: true, roughness: 0.7 }));
    face.position.set(0, 2.3, 0.305); g.add(face);

    // hair
    const hair = M(p.hair);
    const top = box(0.68, 0.2, 0.68, hair); top.position.y = 2.7; g.add(top);
    const back = box(0.68, key === "alex" ? 0.55 : 0.34, 0.18, hair);
    back.position.set(0, key === "alex" ? 2.35 : 2.45, -0.3); g.add(back);
    const fringe = box(0.68, 0.14, 0.12, hair); fringe.position.set(0, 2.6, 0.3); g.add(fringe);
    if (key === "alex") { // bob: side flaps
      const sl = box(0.12, 0.5, 0.4, hair); sl.position.set(-0.38, 2.25, 0); g.add(sl);
      const sr = box(0.12, 0.5, 0.4, hair); sr.position.set(0.38, 2.25, 0); g.add(sr);
    }

    // limbs (pivots for the walk cycle)
    const mkArm = x => {
      const pivot = new THREE.Group(); pivot.position.set(x, 1.78, 0);
      const sleeve = box(0.26, 0.5, 0.3, M(p.shirt)); sleeve.position.y = -0.25; pivot.add(sleeve);
      const hand = box(0.22, 0.34, 0.24, M(p.skin)); hand.position.y = -0.62; pivot.add(hand);
      g.add(pivot); return pivot;
    };
    const mkLeg = x => {
      const pivot = new THREE.Group(); pivot.position.set(x, 0.92, 0);
      const leg = box(0.3, 0.66, 0.34, M(p.pants)); leg.position.y = -0.33; pivot.add(leg);
      const boot = box(0.32, 0.22, 0.44, M(p.shoes)); boot.position.set(0, -0.82, 0.05); pivot.add(boot);
      g.add(pivot); return pivot;
    };
    const arms = [mkArm(-0.58), mkArm(0.58)];
    const legs = [mkLeg(-0.23), mkLeg(0.23)];

    g.userData = { walk: true, arms, legs };
    return g;
  }

  /* ---------- GLB loading (user-supplied models) ---------- */
  const glbState = { steve: null, alex: null }; // 'pending' | group | 'failed'
  let gltfLoader = null;
  function getGLTFLoader() {
    if (!gltfLoader && THREE.GLTFLoader) {
      gltfLoader = new THREE.GLTFLoader();
      if (THREE.DRACOLoader) gltfLoader.setDRACOLoader(new THREE.DRACOLoader().setDecoderPath("draco/"));
    }
    return gltfLoader;
  }
  function normalizeGLB(gltf) {
    const root = gltf.scene;
    if (gltf.animations.length) {
      const names = gltf.animations.map(a => a.name.toLowerCase());
      let i = names.indexOf("walk") >= 0 ? names.indexOf("walk")
        : names.indexOf("idle") >= 0 ? names.indexOf("idle") : 0;
      const mixer = new THREE.AnimationMixer(root);
      const action = mixer.clipAction(gltf.animations[i]);
      action.play();
      root.userData.mixer = mixer;
    }
    const wrap = new THREE.Group();
    wrap.add(root);
    wrap.scale.setScalar(1);
    wrap.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(wrap);
    const size = bb.getSize(new THREE.Vector3());
    const s = 2.1 / Math.max(size.y, 0.001);
    wrap.scale.setScalar(s);
    wrap.updateMatrixWorld(true);
    const bb2 = new THREE.Box3().setFromObject(wrap);
    const c = bb2.getCenter(new THREE.Vector3());
    root.position.set(-c.x / s, -bb2.min.y / s, -c.z / s);
    root.rotation.y = GLB_FACING;
    wrap.userData = { walk: !root.userData.mixer }; // limb-swing only if no animation
    return wrap;
  }
  async function loadGLB(key) {
    const loader = getGLTFLoader();
    if (!loader) return;
    glbState[key] = "pending";
    try {
      const res = await fetch("models/" + key + ".glb");
      if (!res.ok) throw new Error("HTTP " + res.status);
      const buf = await res.arrayBuffer();
      await new Promise((ok, err) => loader.parse(buf, ok, err)).then(gltf => {
        glbState[key] = normalizeGLB(gltf);
        refreshPreview(key);
      }, err => { throw err; });
      console.log("Loaded GLB character:", key);
    } catch (e) {
      glbState[key] = "failed";
      console.warn("Valoria: GLB model for '" + key + "' not usable (" + e.message + "). Using built-in model.");
    }
  }

  /* ---------- CHR API ---------- */
  let saved = (localStorage.getItem("valoria.char") || "steve");
  window.CHR = {
    keys: KEYS,
    get current() { return saved; },
    build(key) {
      const glb = glbState[key];
      return glb && typeof glb === "object" ? glb : buildProcedural(key);
    },
    hasGLB(key) { return !!glbState[key]; },
    select(key) {
      if (KEYS.indexOf(key) < 0) return;
      saved = key;
      localStorage.setItem("valoria.char", key);
      document.querySelectorAll(".char-card").forEach(c =>
        c.classList.toggle("selected", c.dataset.char === key));
    },
    other(key) { return key === "steve" ? "alex" : "steve"; },
    stopPreviews() { if (previewRAF) cancelAnimationFrame(previewRAF); previewRAF = 0; previews.forEach(pv => pv.renderer.dispose()); previews = []; },
  };

  /* ---------- start-screen previews ---------- */
  let previews = [];
  let previewRAF = 0;
  function refreshPreview(key) {
    const pv = previews.find(p => p.key === key);
    if (!pv) return;
    pv.modelGroup.clear();
    pv.modelGroup.add(CHR.build(key));
  }
  function initPreviews() {
    const cards = document.querySelectorAll(".char-card");
    if (!cards.length || !THREE.WebGLRenderer) return;
    CHR.select(CHR.current); // sync highlight with saved choice
    cards.forEach(card => {
      const key = card.dataset.char;
      const canvas = card.querySelector("canvas");
      const rect = canvas.getBoundingClientRect();
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      renderer.setSize(rect.width || 180, rect.height || 220, false);
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xcfe5ff, 0x556b4a, 0.9));
      const dl = new THREE.DirectionalLight(0xfff2d0, 0.9); dl.position.set(2, 4, 3); scene.add(dl);
      const cam = new THREE.PerspectiveCamera(32, (rect.width || 180) / (rect.height || 220), 0.1, 20);
      cam.position.set(0, 1.5, 5.2); cam.lookAt(0, 1.25, 0);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.2, 0.1, 24),
        new THREE.MeshStandardMaterial({ color: 0x4a6b3a, roughness: 1 }));
      disc.position.y = -0.05; scene.add(disc);
      const modelGroup = new THREE.Group();
      modelGroup.add(CHR.build(key));
      scene.add(modelGroup);
      previews.push({ key, renderer, scene, cam, modelGroup });
      card.addEventListener("click", e => { e.stopPropagation(); CHR.select(key); });
    });
    let lastT = performance.now();
    function loop(now) {
      if (!previewRAF) return;
      const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
      previews.forEach(pv => {
        pv.modelGroup.rotation.y += dt * 0.5;
        pv.renderer.render(pv.scene, pv.cam);
      });
      previewRAF = requestAnimationFrame(loop);
    }
    previewRAF = requestAnimationFrame(loop);
  }

  if (document.readyState === "loading")
    addEventListener("DOMContentLoaded", () => { initPreviews(); loadGLB("steve"); loadGLB("alex"); });
  else { initPreviews(); loadGLB("steve"); loadGLB("alex"); }
})();
