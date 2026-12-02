// RBC27+ Dynamic Crowd Atmosphere
// Crowd assets: SFXMint stadium crowd collection, CC0 1.0.
// Ambient playback is gesture-gated for iOS Safari compatibility.
// Event bridge: window.RBC27CrowdAtmosphere.trigger("cheer"|"gasp"|"groan"|"tense").
(() => {
  "use strict";
  if (window.RBC27CrowdAtmosphere) return;

  const SECTION = "crowd-atmosphere";
  const ROOM_OPTIONS = 18;
  const SOUND = {
    ambience: "https://sfxmint.com/dl/stadium-crowd-03.wav",
    cheer: "https://sfxmint.com/dl/stadium-crowd-02.mp3",
    gasp: "https://sfxmint.com/dl/stadium-crowd-06.mp3",
    groan: "https://sfxmint.com/dl/stadium-crowd-07.mp3",
    tense: "https://sfxmint.com/dl/stadium-crowd-09.mp3"
  };

  const state = {
    enabled: true,
    volume: 55,
    intensity: 75,
    unlocked: false,
    ambient: null,
    reaction: null,
    lastReactionAt: 0,
    roomId: -1,
    started: false
  };

  const clamp = (n, min, max) => Math.max(min, Math.min(max, Number(n) || 0));

  function makeAudio(url, loop) {
    const audio = new Audio(url);
    audio.preload = "auto";
    audio.loop = Boolean(loop);
    audio.playsInline = true;
    return audio;
  }

  function volumeFor(audio, multiplier) {
    audio.volume = clamp((state.volume / 100) * multiplier, 0, 1);
  }

  function inOptionsRoom() {
    try {
      return window._t3 && Number(window._t3._681) === ROOM_OPTIONS;
    } catch (_) {
      return false;
    }
  }

  function hasGameCanvas() {
    return Array.from(document.querySelectorAll("canvas")).some(c => {
      const r = c.getBoundingClientRect();
      return r.width > 120 && r.height > 120;
    });
  }

  function shouldPlayAmbient() {
    return state.enabled && state.unlocked && !document.hidden &&
      hasGameCanvas() && !inOptionsRoom();
  }

  async function startAmbient() {
    if (!state.ambient) state.ambient = makeAudio(SOUND.ambience, true);
    volumeFor(state.ambient, 0.22);
    if (!shouldPlayAmbient()) {
      stopAmbient();
      return;
    }
    try {
      if (state.ambient.paused) await state.ambient.play();
      state.started = true;
    } catch (error) {
      console.info("[RBC27+ Crowd] Ambient playback waiting for a user gesture.", error);
    }
  }

  function stopAmbient() {
    if (state.ambient && !state.ambient.paused) state.ambient.pause();
    state.started = false;
  }

  function setEnabled(value) {
    state.enabled = Boolean(value);
    if (!state.enabled) {
      stopAmbient();
      if (state.reaction) state.reaction.pause();
    } else {
      startAmbient();
    }
  }

  function setVolume(value) {
    state.volume = clamp(value, 0, 100);
    if (state.ambient) volumeFor(state.ambient, 0.22);
  }

  function setIntensity(value) {
    state.intensity = clamp(value, 0, 100);
  }

  function trigger(kind, options) {
    if (!state.enabled || !state.unlocked || !SOUND[kind] || kind === "ambience") return false;
    const now = Date.now();
    if (now - state.lastReactionAt < 650) return false;
    state.lastReactionAt = now;
    const audio = makeAudio(SOUND[kind], false);
    const eventScale = options && Number.isFinite(options.volume) ? clamp(options.volume, 0, 1) : 1;
    volumeFor(audio, (state.intensity / 100) * eventScale);
    if (state.reaction) {
      state.reaction.pause();
      state.reaction.currentTime = 0;
    }
    state.reaction = audio;
    audio.play().catch(error => console.warn("[RBC27+ Crowd] Reaction playback failed:", error));
    return true;
  }

  function unlock() {
    if (state.unlocked) return;
    state.unlocked = true;
    startAmbient();
  }

  function tick() {
    const room = window._t3 ? Number(window._t3._681) : -1;
    if (room !== state.roomId) {
      state.roomId = room;
      if (inOptionsRoom()) stopAmbient();
      else startAmbient();
    } else if (state.started && !shouldPlayAmbient()) {
      stopAmbient();
    } else if (!state.started && shouldPlayAmbient()) {
      startAmbient();
    }
  }

  document.addEventListener("pointerdown", unlock, { passive: true });
  document.addEventListener("touchstart", unlock, { passive: true });
  document.addEventListener("keydown", unlock);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopAmbient();
    else startAmbient();
  });
  window.addEventListener("pagehide", stopAmbient);
  window.setInterval(tick, 900);

  window.RBC27CrowdAtmosphere = {
    trigger,
    start: () => { unlock(); startAmbient(); },
    stop: stopAmbient,
    setEnabled,
    setVolume,
    setIntensity,
    getState: () => ({
      enabled: state.enabled,
      volume: state.volume,
      intensity: state.intensity,
      unlocked: state.unlocked,
      ambientPlaying: Boolean(state.ambient && !state.ambient.paused)
    })
  };

  function registerSettings() {
    const ui = window.RBC27SettingsUI;
    if (!ui || typeof ui.registerSection !== "function") return false;
    ui.registerSection({
      id: SECTION,
      title: "Dynamic Crowd Atmosphere",
      description: "Stadium ambience and crowd reactions. Audio begins after your first tap or key press."
    });
    ui.registerSetting(SECTION, {
      id: "enabled", type: "checkbox", label: "Enable crowd audio",
      description: "Turn the stadium ambience and reactions on or off.",
      value: true, onChange: setEnabled
    });
    ui.registerSetting(SECTION, {
      id: "volume", type: "range", label: "Crowd volume",
      description: "Overall crowd audio level.",
      value: 55, min: 0, max: 100, step: 1, onChange: setVolume
    });
    ui.registerSetting(SECTION, {
      id: "intensity", type: "range", label: "Reaction intensity",
      description: "How strongly event reactions come through.",
      value: 75, min: 0, max: 100, step: 1, onChange: setIntensity
    });
    ui.registerSetting(SECTION, {
      id: "test-cheer", type: "button", label: "Preview crowd cheer",
      buttonLabel: "Play cheer", onClick: () => { unlock(); trigger("cheer"); }
    });
    ui.registerSetting(SECTION, {
      id: "test-gasp", type: "button", label: "Preview crowd gasp",
      buttonLabel: "Play gasp", onClick: () => { unlock(); trigger("gasp"); }
    });
    ui.registerSetting(SECTION, {
      id: "test-groan", type: "button", label: "Preview crowd groan",
      buttonLabel: "Play groan", onClick: () => { unlock(); trigger("groan"); }
    });
    ui.registerSetting(SECTION, {
      id: "test-tense", type: "button", label: "Preview tense crowd",
      buttonLabel: "Play tense", onClick: () => { unlock(); trigger("tense"); }
    });
    // Restore persisted settings from the shared settings overlay.
    try {
      const read = id => {
        const raw = localStorage.getItem("rbc27plus:setting:" + SECTION + ":" + id);
        return raw === null ? null : JSON.parse(raw);
      };
      const savedEnabled = read("enabled");
      const savedVolume = read("volume");
      const savedIntensity = read("intensity");
      if (savedEnabled !== null) state.enabled = Boolean(savedEnabled);
      if (savedVolume !== null) state.volume = clamp(savedVolume, 0, 100);
      if (savedIntensity !== null) state.intensity = clamp(savedIntensity, 0, 100);
    } catch (_) {}
    return true;
  }

  const registerTimer = window.setInterval(() => {
    if (registerSettings()) window.clearInterval(registerTimer);
  }, 500);

  console.info("[RBC27+ Crowd] Dynamic Crowd Atmosphere loaded.");
})();