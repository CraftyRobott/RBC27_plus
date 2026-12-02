// RBC27+ Dynamic Crowd Atmosphere
// Uses only Retro Bowl's original ambient crowd loop and reaction sounds.
(() => {
  "use strict";
  if (window.RBC27GameAudioImpact) return;

  const SECTION = "game-audio-impact";
  const AMBIENT_ID = 0x02000014;
  const state = {
    enabled: true,
    intensity: 70,
    installed: false,
    lastEventAt: 0,
    lastGain: 0.24,
    lastCarrier: null,
    lastBallX: null,
    playYards: 0,
    lastDynamicUpdate: 0,
    eventLevel: 0.24,
    eventUntil: 0,
    desiredAmbientGain: 0.24,
    ambientAssetRef: null,
    ambientInstanceId: null,
    hooks: {}
  };
  let decayTimer = 0;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
  const getApi = () => ({
    asset: window.YYASSET_REF,
    gain: window.audio_sound_gain,
    play: window.audio_play_sound
  });

  function currentAmbientTarget() {
    return state.enabled ? clamp(state.desiredAmbientGain, 0.12, 0.8) : 0.2;
  }

  function ambientGain(level, fadeMs) {
    const api = getApi();
    if (typeof api.asset !== "function" || typeof api.gain !== "function") return;
    state.desiredAmbientGain = clamp(level, 0.12, 0.8);
    try {
      const sound = state.ambientInstanceId != null
        ? state.ambientInstanceId : api.asset(AMBIENT_ID);
      api.gain(sound, currentAmbientTarget(), fadeMs || 0);
      state.lastGain = currentAmbientTarget();
    } catch (_) {}
  }

  function installAudioInterceptors() {
    const api = getApi();
    if (typeof api.asset !== "function") return false;
    try { state.ambientAssetRef = api.asset(AMBIENT_ID); } catch (_) {}
    let installed = false;

    if (typeof window.audio_play_sound === "function" &&
        !window.audio_play_sound.__rbc27CrowdWrapped) {
      const originalPlay = window.audio_play_sound;
      const wrappedPlay = function (soundAsset) {
        const result = originalPlay.apply(this, arguments);
        try {
          if (soundAsset === state.ambientAssetRef) {
            state.ambientInstanceId = result;
            originalGain(result, currentAmbientTarget(), 0);
          }
        } catch (_) {}
        return result;
      };
      wrappedPlay.__rbc27CrowdWrapped = true;
      window.audio_play_sound = wrappedPlay;
      installed = true;
    }

    if (typeof window.audio_sound_gain === "function" &&
        !window.audio_sound_gain.__rbc27CrowdWrapped) {
      originalGain = window.audio_sound_gain;
      const wrappedGain = function (soundId, volume, duration) {
        if (soundId === state.ambientAssetRef || soundId === state.ambientInstanceId) {
          volume = currentAmbientTarget();
          state.lastGain = volume;
        }
        return originalGain.call(this, soundId, volume, duration);
      };
      wrappedGain.__rbc27CrowdWrapped = true;
      window.audio_sound_gain = wrappedGain;
      installed = true;
    }
    state.hooks.audio = installed;
    return installed;
  }
  let originalGain = null;

  function swell(level, duration) {
    if (!state.enabled) return;
    const scale = state.intensity / 100;
    const target = 0.24 + (level - 0.24) * scale;
    ambientGain(target, 180);
    state.lastEventAt = Date.now();
    state.eventLevel = Math.max(state.eventLevel, target);
    state.eventUntil = state.lastEventAt + (duration || 1800);
    if (decayTimer) window.clearTimeout(decayTimer);
    decayTimer = window.setTimeout(() => {
      if (state.enabled) ambientGain(0.24, 1400);
    }, duration || 1800);
  }

  function wrap(name, callback) {
    const original = window[name];
    if (typeof original !== "function" || original.__rbc27CrowdWrapped) return false;
    const wrapped = function () {
      const result = original.apply(this, arguments);
      try { callback.apply(this, arguments); } catch (error) {
        console.debug("[RBC27+ Crowd] Event handling skipped:", name, error);
      }
      return result;
    };
    wrapped.__rbc27CrowdWrapped = true;
    wrapped.__rbc27CrowdOriginal = original;
    window[name] = wrapped;
    return true;
  }

  function trackLivePlay(ball) {
    if (!state.enabled || !ball || !ball.gmlholder) {
      if (state.lastCarrier !== null) {
        state.lastCarrier = null;
        state.lastBallX = null;
        state.playYards = 0;
        ambientGain(0.24, 1100);
      }
      return;
    }

    const carrier = ball.gmlholder;
    const x = Number(ball.x);
    if (!Number.isFinite(x)) return;
    if (state.lastCarrier !== carrier || state.lastBallX === null) {
      state.lastCarrier = carrier;
      state.lastBallX = x;
      state.playYards = 0;
      return;
    }

    const delta = Math.abs(x - state.lastBallX);
    state.lastBallX = x;
    // Game field coordinates use approximately 20 pixels per yard.
    if (delta > 0 && delta < 180) state.playYards += delta / 20;

    const now = Date.now();
    if (now - state.lastDynamicUpdate < 180) return;
    state.lastDynamicUpdate = now;

    const yards = state.playYards;
    let target = 0.24;
    if (yards >= 2) target = 0.30;
    if (yards >= 5) target = 0.36;
    if (yards >= 10) target = 0.44;
    if (yards >= 18) target = 0.53;
    if (yards >= 28) target = 0.64;
    target = 0.24 + (target - 0.24) * (state.intensity / 100);
    if (now < state.eventUntil) target = Math.max(target, state.eventLevel);
    else state.eventLevel = 0.24;
    ambientGain(target, 260);
  }

  function yardGain(inst, other) {
    try {
      if (!inst || typeof window.yyInst !== "function" ||
          typeof window.YYASSET_REF !== "function") return 0;
      const drive = window.yyInst(inst, other, window.YYASSET_REF(0x00000069));
      if (!drive) return 0;
      const deadX = clamp(inst.gmlxdead, 300, 2300);
      return Math.abs(Number(drive.gmlx_scrim) - deadX) / 20;
    } catch (_) { return 0; }
  }

  function install() {
    if (state.installed) return true;
    const required = [
      "s_sound_audience_idle",
      "s_sound_audience_catch",
      "s_sound_audience_inc",
      "s_sound_audience_fg",
      "s_sound_audience_dis",
      "s_update_yard_gain"
    ];
    const available = required.filter(n =>
      typeof window["gml_Script_" + n] === "function"
    );
    if (available.length < 4) return false;
    installAudioInterceptors();

    // The game's own ambience is already started by its controller.
    state.hooks.ambientIdle = wrap("gml_Script_s_sound_audience_idle", function () {
      // Native code resets this loop to 0.2. The audio_sound_gain interceptor
      // substitutes our current target so the game cannot flatten the swell.
      window.setTimeout(() => ambientGain(state.desiredAmbientGain, 900), 0);
    });

    wrap("gml_Script_s_sound_audience_catch", function () {
      // A completed catch gets a modest lift; the game's native catch sound remains intact.
      swell(0.38, 1700);
    });
    wrap("gml_Script_s_sound_audience_inc", function () {
      // Small crowd movement for routine action, not a constant roar.
      swell(0.30, 1100);
    });
    wrap("gml_Script_s_sound_audience_fg", function () {
      // Touchdown / major positive reaction.
      swell(0.68, 3000);
    });
    wrap("gml_Script_s_sound_audience_dis", function () {
      // Negative crowd reaction / turnover-type moments.
      swell(0.48, 2200);
    });
    // Track the live ball every frame. As the carrier gains ground, the
    // existing stadium ambience rises gradually instead of waiting for a score.
    state.hooks.ballStep = wrap("gml_Object_obj_ball_Step_0", function (inst) {
      trackLivePlay(inst);
    });

    wrap("gml_Script_s_update_yard_gain", function (inst, other) {
      const yards = yardGain(inst, other);
      if (yards >= 8) {
        // Big gain / breakaway: scale the swell with the actual play distance.
        const target = yards >= 30 ? 0.62 : yards >= 20 ? 0.52 : 0.42;
        swell(target, yards >= 25 ? 2600 : 1900);
      }
    });

    state.installed = true;
    ambientGain(0.24, 900);
    console.info("[RBC27+ Crowd] Dynamic native crowd atmosphere installed.");
    return true;
  }

  function setEnabled(value) {
    state.enabled = Boolean(value);
    if (state.enabled) ambientGain(0.24, 900);
    else ambientGain(0.2, 900);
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
      title: "Dynamic Crowd Atmosphere",
      description: "Makes the original stadium crowd swell on catches, big gains and major moments. No added audio files."
    });
    ui.registerSetting(SECTION, {
      id: "enabled", type: "checkbox", label: "Enable dynamic crowd",
      description: "Adjust the game's original crowd ambience during live play.",
      value: true, onChange: setEnabled
    });
    ui.registerSetting(SECTION, {
      id: "intensity", type: "range", label: "Crowd intensity",
      description: "Controls how strongly the crowd swells above its normal ambience.",
      value: 70, min: 0, max: 100, step: 1, onChange: setIntensity
    });
    try {
      const read = id => {
        const raw = localStorage.getItem("rbc27plus:setting:" + SECTION + ":" + id);
        return raw === null ? null : JSON.parse(raw);
      };
      const enabled = read("enabled"), intensity = read("intensity");
      if (enabled !== null) state.enabled = Boolean(enabled);
      if (intensity !== null) state.intensity = clamp(intensity, 0, 100);
    } catch (_) {}
    return true;
  }

  const hookTimer = window.setInterval(() => {
    if (install()) window.clearInterval(hookTimer);
  }, 250);
  const settingsTimer = window.setInterval(() => {
    if (registerSettings()) window.clearInterval(settingsTimer);
  }, 500);

  window.RBC27GameAudioImpact = {
    setEnabled, setIntensity,
    getState: () => ({
      enabled: state.enabled, intensity: state.intensity,
      installed: state.installed, lastGain: state.lastGain,
      livePlayYards: state.playYards, hooks: Object.assign({}, state.hooks)
    })
  };
  console.info("[RBC27+ Crowd] Mod loaded; waiting for game audio functions.");
})();
