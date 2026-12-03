// Choose the RBC27 broadcast scorebug, or let the game select automatically.
// Requires the game's RBCScorebug overlay script and the RBC27+ settings panel.
(() => {
  "use strict";

  const SECTION_ID = "scorebug";
  const SETTING_ID = "network";
  const STORAGE_KEY = "rbc27plus:setting:" + SECTION_ID + ":" + SETTING_ID;
  const OPTIONS = ["auto", "abc", "fox", "cbs", "nbc", "espn", "cw"];
  const LABELS = {
    auto: "Automatic",
    abc: "ABC",
    fox: "FOX",
    cbs: "CBS",
    nbc: "NBC",
    espn: "ESPN",
    cw: "CW"
  };

  let registered = false;
  let lastApplied = null;

  function readSelection() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      const value = stored === null ? "auto" : JSON.parse(stored);
      return OPTIONS.includes(value) ? value : "auto";
    } catch (_) {
      return "auto";
    }
  }

  function applySelection(value) {
    const selection = OPTIONS.includes(value) ? value : "auto";
    const api = window.RBCScorebug;
    if (!api) return false;

    // Compare against the renderer's live state, not just our own last write.
    // The game can recreate/reset its scorebug state between screens or games.
    const liveForce = String(api.forced || "").toLowerCase();
    if ((selection === "auto" && !liveForce) || liveForce === selection) {
      lastApplied = selection;
      return true;
    }

    let result;
    if (selection === "auto") {
      if (typeof api.clearForce === "function") result = api.clearForce();
      else if (typeof api.force === "function") result = api.force("");
      else return false;
    } else {
      if (typeof api.force !== "function") return false;
      result = api.force(selection);
    }

    const confirmed = String(api.forced || "").toLowerCase();
    const success = selection === "auto" ? !confirmed : confirmed === selection;
    if (!success) {
      console.warn("[RBC27+] Scorebug override was not retained:", {
        requested: selection,
        live: confirmed,
        result
      });
      return false;
    }

    lastApplied = selection;
    console.info("[RBC27+] Scorebug network applied:", LABELS[selection]);
    return true;
  }

  function install() {
    const settings = window.RBC27SettingsUI;
    const scorebug = window.RBCScorebug;
    if (!settings || !scorebug) return;

    if (!registered) {
      settings.registerSection({
        id: SECTION_ID,
        title: "Broadcast Scorebug",
        description: "Choose a specific network style or let RBC27 select one for each matchup."
      });
      settings.registerSetting(SECTION_ID, {
        id: SETTING_ID,
        type: "select",
        label: "Broadcast network",
        description: "Manual selections override matchup rules, including SEC and D2 defaults.",
        value: "auto",
        options: OPTIONS.map(value => ({ value, label: LABELS[value] })),
        onChange: applySelection
      });
      registered = true;
    }

    const selection = readSelection();
    const liveForce = String(scorebug.forced || "").toLowerCase();
    const liveMatches = selection === "auto" ? !liveForce : liveForce === selection;
    // Reconcile against the actual scorebug state every poll. Do not trust
    // lastApplied alone: the game may reset its internal override later.
    if (!liveMatches || lastApplied !== selection) applySelection(selection);
  }

  install();
  window.setInterval(install, 500);
  console.info("[RBC27+] Broadcast scorebug selector loaded.");
})();
