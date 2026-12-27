/* ================= VALORIA — save.js =================
   Save system:
   - Auto-saves to localStorage every few seconds while playing.
   - "Continue" restores the auto-save on the start screen.
   - Export / import a portable .json save file (works offline, no account).
   Exposes window.SAVES.
 */
(function () {
  "use strict";
  const KEY = "valoria.save";
  const VG = window.VG;
  const $ = id => document.getElementById(id);

  let autoTimer = 0;

  function readAuto() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }
  function writeAuto(state) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { } refresh(); }
  const snapshot = () => VG.serialize();

  function startAutosave() { stopAutosave(); autoTimer = setInterval(() => { if (VG && VG.serialize) writeAuto(snapshot()); }, 8000); }
  function stopAutosave() { if (autoTimer) clearInterval(autoTimer); autoTimer = 0; }

  /* ---------- file export / import ---------- */
  function exportFile() {
    const blob = new Blob([JSON.stringify(snapshot(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "valoria-save.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    flashNote("Save downloaded.");
  }
  function importFile(file, startAfter) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let s; try { s = JSON.parse(reader.result); } catch (e) { s = null; }
      if (!s || s.version !== 1) { flashNote("Could not read that save file."); return; }
      VG.restoreFull(s);
      if (startAfter !== false) VG.begin(s);
      else flashNote("Loaded save " + (s.char === "alex" ? "(Alex)" : "(Steve)"));
      startAutosave();
    };
    reader.onerror = () => flashNote("Could not read that file.");
    reader.readAsText(file);
  }

  /* ---------- start / continue ---------- */
  function beginNew() {
    try { localStorage.removeItem(KEY); } catch (e) { }
    stopAutosave();
    VG.begin(null);
    startAutosave();
  }
  function beginContinue() {
    const s = readAuto();
    stopAutosave();
    if (s) VG.begin(s); else VG.begin(null);
    startAutosave();
  }
  function beginDefault() { (readAuto() ? beginContinue : beginNew)(); }

  /* ---------- UI ---------- */
  let noteT = 0;
  function flashNote(msg) {
    const n = $("save-note"); if (!n) return;
    n.textContent = msg; n.style.display = "block";
    clearTimeout(noteT); noteT = setTimeout(() => n.style.display = "none", 2600);
  }
  function dayLabel(t) { if (typeof t !== "number") return ""; const sy = Math.sin(t); return sy > 0.25 ? "Day" : sy > -0.15 ? "Dusk" : "Night"; }
  function refresh() {
    const auto = readAuto();
    const cont = $("save-continue");
    if (cont) {
      cont.style.display = auto ? "block" : "none";
      if (auto) cont.textContent = "CONTINUE · " + (auto.char === "alex" ? "Alex" : "Steve") + " · " + auto.gemCount + " gems · " + dayLabel(auto.time);
    }
  }

  function wire() {
    const stop = fn => e => { e.stopPropagation(); fn(); };
    if ($("save-continue")) $("save-continue").addEventListener("click", stop(beginContinue));
    if ($("save-new")) $("save-new").addEventListener("click", stop(() => {
      if (!readAuto() || confirm("Create a new world? This replaces your auto-saved one.")) beginNew();
    }));
    if ($("save-export")) $("save-export").addEventListener("click", stop(exportFile));
    if ($("save-import")) $("save-import").addEventListener("click", stop(() => $("save-file-start").click()));
    if ($("save-import-2")) $("save-import-2").addEventListener("click", stop(() => $("save-file-pause").click()));
    if ($("save-delete")) $("save-delete").addEventListener("click", stop(() => { try { localStorage.removeItem(KEY); } catch (e) { } refresh(); flashNote("Auto-save deleted."); }));
    const onPick = startAfter => e => { const f = e.target.files[0]; if (f) importFile(f, startAfter); e.target.value = ""; };
    if ($("save-file-start")) $("save-file-start").addEventListener("change", onPick(true));
    if ($("save-file-pause")) $("save-file-pause").addEventListener("change", onPick(false));
    addEventListener("beforeunload", () => { if (VG && VG.serialize && document.getElementById("start-overlay") && document.getElementById("start-overlay").classList.contains("hidden")) writeAuto(snapshot()); });
    refresh();
  }
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", wire); else wire();

  window.SAVES = {
    hasAuto: () => !!readAuto(),
    load: () => readAuto(),
    beginNew, beginContinue, beginDefault,
    exportFile, importFile,
    saveNow: () => writeAuto(snapshot()),
    startAutosave, stopAutosave,
    refresh,
  };
})();
