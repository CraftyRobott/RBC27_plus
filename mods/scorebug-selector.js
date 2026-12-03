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

    if (selection === "auto") {
      if (typeof api.clearForce === "function") api.clearForce();
      else if (typeof api.force === "function") api.force("");
      else return false;
    } else {
      if (typeof api.force !== "function") return false;
      api.force(selection);
    }
    lastApplied = selection;
    console.info("[RBC27+] Scorebug network:", LABELS[selection]);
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
    if (selection !== lastApplied) applySelection(selection);
  }

  install();
  window.setInterval(install, 500);
  console.info("[RBC27+] Broadcast scorebug selector loaded.");
})();
