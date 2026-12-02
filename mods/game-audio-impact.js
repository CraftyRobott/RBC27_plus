// RBC27+ Game Audio Impact
// Enhances Retro Bowl's own crowd reactions for major moments.
// No external audio files, custom Audio objects, or replacement sound assets.
(() => {
  "use strict";

  if (window.RBC27GameAudioImpact) return;

  const SECTION = "game-audio-impact";
  const state = {
    enabled: true,
    intensity: 65,
    activeEvent: null,
    lastEchoAt: 0,
    installed: false
  };

  const clamp = (value, min, max) =>
    Math.max(min, Math.min(max, Number(value) || 0));

  function enhanceExistingReaction(sound, priority, loop, nativePlay, context) {
    const event = state.activeEvent;
    if (!state.enabled || !event || loop || !sound) return;

    let expectedSound;
    try {
      if (typeof window.YYASSET_REF !== "function") return;
      expectedSound = window.YYASSET_REF(
        event === "positive" ? 0x02000002 : 0x02000001
      );
    } catch (_) {
      return;
    }

    if (sound !== expectedSound) return;

    const now = Date.now();
    if (now - state.lastEchoAt < 900) return;
    state.lastEchoAt = now;

    // Add a quiet second layer of the exact same built-in reaction.
    // This thickens the moment without introducing or replacing any audio.
    const layerGain = (state.intensity / 100) *
      (event === "positive" ? 0.38 : 0.24);
    const layerPitch = event === "positive" ? 0.94 : 0.97;

    window.setTimeout(() => {
      if (!state.enabled || state.intensity <= 0 || document.hidden) return;
      try {
        const layeredVoice = nativePlay.call(context, sound, priority, false);
        if (typeof window.audio_sound_gain === "function") {
          window.audio_sound_gain(layeredVoice, layerGain, 0);
        }
        if (typeof window.audio_sound_pitch === "function") {
          window.audio_sound_pitch(layeredVoice, layerPitch);
        }
      } catch (error) {
        console.debug("[RBC27+ Audio Impact] Could not layer built-in reaction:", error);
      }
    }, 85);
  }

  function wrapEventFunction(name, event) {
    const original = window[name];
    if (typeof original !== "function" || original.__rbc27ImpactWrapped) return false;

    const wrapped = function () {
      const previous = state.activeEvent;
      state.activeEvent = event;
      try {
        return original.apply(this, arguments);
      } finally {
        state.activeEvent = previous;
      }
    };
    wrapped.__rbc27ImpactWrapped = true;
    wrapped.__rbc27ImpactOriginal = original;
    window[name] = wrapped;
    return true;
  }

  function installHooks() {
    if (state.installed) return true;

    const play = window.audio_play_sound;
    const gain = window.audio_sound_gain;
    if (typeof play !== "function" || typeof gain !== "function" ||
        typeof window.YYASSET_REF !== "function") return false;

    const positiveHook = typeof window.gml_Script_s_sound_audience_fg === "function";
    const negativeHook = typeof window.gml_Script_s_sound_audience_dis === "function";
    if (!positiveHook || !negativeHook) return false;

    const wrappedPlay = function (sound, priority, loop) {
      const voice = play.apply(this, arguments);
      enhanceExistingReaction(sound, priority, loop, play, this);
      return voice;
    };
    wrappedPlay.__rbc27ImpactWrapped = true;
    wrappedPlay.__rbc27ImpactOriginal = play;
    window.audio_play_sound = wrappedPlay;

    const positiveInstalled = wrapEventFunction(
      "gml_Script_s_sound_audience_fg", "positive"
    );
    const negativeInstalled = wrapEventFunction(
      "gml_Script_s_sound_audience_dis", "negative"
    );

    if (!positiveInstalled || !negativeInstalled) {
      window.audio_play_sound = play;
      return false;
    }

    state.installed = true;
    console.info("[RBC27+ Audio Impact] Built-in crowd reaction layering enabled.");
    return true;
  }

  function setEnabled(value) {
    state.enabled = Boolean(value);
  }

  function setIntensity(value) {
    state.intensity = clamp(value, 0, 100);
  }

  function registerSettings() {
    const ui = window.RBC27SettingsUI;
    if (!ui || typeof ui.registerSection !== "function" ||
        typeof ui.registerSetting !== "function") return false;

    ui.registerSection({
      id: SECTION,
      title: "Game Audio Impact",
      description: "Adds subtle weight to major crowd moments using Retro Bowl's original sound effects. Normal gameplay audio is unchanged."
    });

    ui.registerSetting(SECTION, {
      id: "enabled",
      type: "checkbox",
      label: "Enhance big-moment reactions",
      description: "Layer a quieter copy of the game's own crowd reaction on major moments.",
      value: true,
      onChange: setEnabled
    });

    ui.registerSetting(SECTION, {
      id: "intensity",
      type: "range",
      label: "Impact intensity",
      description: "Controls how strongly the extra built-in crowd layer comes through.",
      value: 65,
      min: 0,
      max: 100,
      step: 1,
      onChange: setIntensity
    });

    try {
      const read = id => {
        const raw = localStorage.getItem(
          "rbc27plus:setting:" + SECTION + ":" + id
        );
        return raw === null ? null : JSON.parse(raw);
      };
      const savedEnabled = read("enabled");
      const savedIntensity = read("intensity");
      if (savedEnabled !== null) state.enabled = Boolean(savedEnabled);
      if (savedIntensity !== null) state.intensity = clamp(savedIntensity, 0, 100);
    } catch (_) {}

    return true;
  }

  const hookTimer = window.setInterval(() => {
    if (installHooks()) window.clearInterval(hookTimer);
  }, 250);

  const settingsTimer = window.setInterval(() => {
    if (registerSettings()) window.clearInterval(settingsTimer);
  }, 500);

  window.RBC27GameAudioImpact = {
    setEnabled,
    setIntensity,
    getState: () => ({
      enabled: state.enabled,
      intensity: state.intensity,
      installed: state.installed
    })
  };

  console.info("[RBC27+ Audio Impact] Mod loaded; waiting for game audio hooks.");
})();
