// RBC27+ scorebug scaling controls.
// Global scale affects every broadcast; per-network adjustments multiply that
// global value so the master slider always remains effective.
(() => {
  "use strict";

  if (window.RBC27ScorebugScale) return;

  const SECTION_ID = "scorebug-scale";
  const NETWORKS = ["cw", "abc", "espn", "fox", "cbs", "nbc"];
  const LABELS = {
    cw: "CW",
    abc: "ABC",
    espn: "ESPN",
    fox: "FOX",
    cbs: "CBS",
    nbc: "NBC"
  };
  const GLOBAL_KEY = "rbc27plus:setting:" + SECTION_ID + ":global";
  const NETWORK_KEY = network => "rbc27plus:setting:" + SECTION_ID + ":" + network;
  const DEFAULT_GLOBAL = 100;
  const DEFAULT_NETWORK = 100;
  let registered = false;
  let lastSignature = "";

  function readNumber(key, fallback, min, max) {
    try {
      const value = Number(JSON.parse(localStorage.getItem(key)));
      return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function globalScale() {
    return readNumber(GLOBAL_KEY, DEFAULT_GLOBAL, 50, 250);
  }

  function networkScale(network) {
    return readNumber(NETWORK_KEY(network), DEFAULT_NETWORK, 75, 125);
  }

  function apply() {
    const canvas = document.querySelector("canvas#rbc-scorebug");
    if (!canvas) return false;

    const global = globalScale();
    const network = String(window.RBCScorebug?.inspect?.().selectedRenderer || "").toLowerCase();
    const adjustment = NETWORKS.includes(network) ? networkScale(network) : DEFAULT_NETWORK;
    const effective = global * adjustment / 100;
    const signature = [global, network, adjustment, effective].join(":");

    if (signature !== lastSignature || canvas.style.transformOrigin !== "center bottom") {
      canvas.style.transformOrigin = "center bottom";
      canvas.style.transform = "scale(" + (effective / 100).toFixed(3) + ")";
      lastSignature = signature;
    }
    return true;
  }

  // Older copies of this mod may have registered the master slider at 150%.
  // Keep the rendered control aligned with the current 250% limit, including
  // after the settings panel is re-rendered from its existing registration.
  function syncGlobalSliderLimit() {
    const rows = document.querySelectorAll(".rbc27-setting-row");
    for (const row of rows) {
      if (!/^All scorebugs\\b/.test(row.innerText || "")) continue;
      const slider = row.querySelector('input[type="range"]');
      if (slider && slider.max !== "250") slider.max = "250";
      const valueText = row.querySelector(".rbc27-setting-value");
      if (slider && valueText && valueText.textContent !== slider.value) {
        valueText.textContent = slider.value;
      }
    }
  }

  function registerSettings() {
    const settings = window.RBC27SettingsUI;
    if (!settings || registered) return;

    settings.registerSection({
      id: SECTION_ID,
      title: "Scorebug Size",
      description: "Adjust every broadcast together, or fine-tune individual networks. Individual values multiply the global scale."
    });

    settings.registerSetting(SECTION_ID, {
      id: "global",
      type: "range",
      label: "All scorebugs",
      description: "Master scale applied to CW, ABC, ESPN, FOX, CBS, and NBC.",
      min: 50,
      max: 250,
      step: 5,
      value: DEFAULT_GLOBAL,
      onChange: apply
    });

    NETWORKS.forEach(network => {
      settings.registerSetting(SECTION_ID, {
        id: network,
        type: "range",
        label: LABELS[network] + " adjustment",
        description: "100% uses the master scale; lower or higher values change only " + LABELS[network] + ".",
        min: 75,
        max: 125,
        step: 5,
        value: DEFAULT_NETWORK,
        onChange: apply
      });
    });

    registered = true;
    apply();
  }

  window.RBC27ScorebugScale = {
    apply,
    get global() { return globalScale(); },
    get effective() {
      const network = String(window.RBCScorebug?.inspect?.().selectedRenderer || "").toLowerCase();
      return globalScale() * (NETWORKS.includes(network) ? networkScale(network) : 100) / 100;
    }
  };

  registerSettings();
  window.setInterval(() => {
    registerSettings();
    syncGlobalSliderLimit();
    apply();
  }, 250);

  console.info("[RBC27+] Scorebug scaling controls loaded.");
})();