/* RBC27+ Fight Songs
 * Plays the scoring player's team fight song after a score.
 * Audio files: assets/fight-songs/<team UID>.(mp3|ogg|wav)
 */
(() => {
  "use strict";
  if (window.RBC27FightSongs) return;

  const SECTION = "fight-songs";
  const ROOT = new URL("/__rbc27-live/assets/fight-songs/", location.origin).href;
  const EXTENSIONS = ["mp3", "ogg", "wav"];
  const POLL_MS = 100;
  const DEFAULT_VOLUME = 80;
  const FADE_DURATION_MS = 900;
  // The field's midfield logo is centered at x=1300, y=270 in the game's room.
  // A 480x270 view is a 2x zoom over the normal 960x540 camera view.
  const CELEBRATION_CAMERA = { x: 1300, y: 270, width: 480, height: 270 };

  function readStoredSetting(id, fallback) {
    try {
      const raw = localStorage.getItem("rbc27plus:setting:" + SECTION + ":" + id);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  let enabled = Boolean(readStoredSetting("enabled", true));
  let volume = Math.max(0, Math.min(100, number(readStoredSetting("volume", DEFAULT_VOLUME), DEFAULT_VOLUME)));
  let matchupKey = "";
  let previousScores = null;
  let currentAudio = null;
  let unlocked = false;
  let lastPlayed = null;
  let lastStatus = "Waiting for a live game";
  let celebrationPending = false;
  let celebrationToken = 0;
  let cameraLocked = false;
  let cameraSetViewPosOriginal = null;
  let cameraSetViewSizeOriginal = null;
  let cameraPatchInstalled = false;
  let fadeTimer = null;
  const audioCache = new Map();

  function number(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function firstInstance(handle) {
    if (handle == null || handle === -4) return null;
    try {
      const found = window.GetWithArray(handle);
      if (Array.isArray(found)) return found.find(x => x && typeof x === "object") || null;
      if (found && typeof found === "object") {
        return Object.values(found).find(x => x && typeof x === "object") || null;
      }
    } catch (_) {}
    return null;
  }

  function controller() {
    try {
      if (typeof window.YYASSET_REF !== "function") return null;
      return firstInstance(window.YYASSET_REF(0x00000069));
    } catch (_) {
      return null;
    }
  }

  function mapValue(map, key) {
    try {
      if (typeof window.ds_map_find_value === "function") {
        const value = window.ds_map_find_value(map, key);
        if (value !== undefined && value !== null) return value;
      }
      if (map instanceof Map) return map.get(key);
      if (map && Object.prototype.hasOwnProperty.call(map, key)) return map[key];
    } catch (_) {}
    return undefined;
  }

  function teamUid(team) {
    const uid = number(mapValue(team, "uid"), NaN);
    return Number.isInteger(uid) && uid >= 0 ? uid : null;
  }

  function unlockAudio() {
    if (unlocked) return;
    unlocked = true;
    // A short muted play initiated by a real user gesture unlocks HTML audio
    // for later scoring events on browsers with autoplay restrictions.
    try {
      const a = new Audio();
      a.muted = true;
      a.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
      const p = a.play();
      if (p && typeof p.then === "function") p.then(() => { a.pause(); a.removeAttribute("src"); }).catch(() => {});
      else { a.pause(); a.removeAttribute("src"); }
    } catch (_) {}
  }

  function onPointerDown(event) {
    unlockAudio();
    if (celebrationPending) {
      dismissCelebration();
      // The dismissal tap should not also trigger a game action underneath it.
      if (event && typeof event.stopPropagation === "function") event.stopPropagation();
      if (event && typeof event.preventDefault === "function") event.preventDefault();
    }
  }

  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("keydown", unlockAudio);

  function getAudio(uid) {
    if (audioCache.has(uid)) return audioCache.get(uid);
    const entry = { audio: null, missing: false, loading: false, extension: null };
    audioCache.set(uid, entry);
    return entry;
  }

  function playForTeam(uid, token) {
    if (!enabled || uid == null) return;
    const entry = getAudio(uid);
    if (entry.missing || entry.loading) return;
    if (entry.audio) {
      playAudio(entry.audio, uid, token);
      return;
    }
    entry.loading = true;
    let index = 0;
    function tryNext() {
      if (index >= EXTENSIONS.length) {
        entry.loading = false;
        entry.missing = true;
        lastStatus = "No fight song file for team UID " + uid;
        return;
      }
      const extension = EXTENSIONS[index++];
      const audio = new Audio();
      audio.preload = "auto";
      audio.volume = Math.max(0, Math.min(1, volume / 100));
      audio.oncanplaythrough = () => {
        audio.oncanplaythrough = audio.onerror = null;
        entry.loading = false;
        entry.audio = audio;
        entry.extension = extension;
        playAudio(audio, uid, token);
      };
      audio.onerror = () => {
        audio.oncanplaythrough = audio.onerror = null;
        tryNext();
      };
      audio.src = ROOT + uid + "." + extension;
      audio.load();
    }
    tryNext();
  }

  function playAudio(audio, uid, token) {
    if (!enabled || !celebrationPending || token !== celebrationToken) return;
    try {
      clearFade();
      if (currentAudio && currentAudio !== audio) {
        currentAudio.pause();
        currentAudio.currentTime = 0;
      }
      audio.pause();
      audio.currentTime = 0;
      audio.volume = Math.max(0, Math.min(1, volume / 100));
      currentAudio = audio;
      const result = audio.play();
      if (result && typeof result.catch === "function") {
        result.catch(error => {
          lastStatus = "Playback blocked or unavailable for UID " + uid;
          console.warn("[RBC27+ Fight Songs] Playback failed:", error);
        });
      }
      lastPlayed = { uid, at: Date.now() };
      lastStatus = "Playing fight song for team UID " + uid;
    } catch (error) {
      lastStatus = "Could not play fight song for UID " + uid;
      console.warn("[RBC27+ Fight Songs] Playback error:", error);
    }
  }

  function clearFade() {
    if (fadeTimer !== null) {
      window.clearInterval(fadeTimer);
      fadeTimer = null;
    }
  }

  function fadeOutAudio() {
    const audio = currentAudio;
    if (!audio) return;
    clearFade();
    const startVolume = Math.max(0, Math.min(1, Number(audio.volume) || 0));
    const startedAt = Date.now();
    fadeTimer = window.setInterval(() => {
      if (currentAudio !== audio) {
        clearFade();
        return;
      }
      const progress = Math.min(1, (Date.now() - startedAt) / FADE_DURATION_MS);
      audio.volume = startVolume * (1 - progress);
      if (progress >= 1) {
        clearFade();
        audio.pause();
        audio.currentTime = 0;
        if (currentAudio === audio) currentAudio = null;
        lastStatus = "Fight song faded out";
      }
    }, 25);
  }

  function installCameraPatch() {
    if (cameraPatchInstalled) return true;
    const setPos = window.camera_set_view_pos;
    const setSize = window.camera_set_view_size;
    if (typeof setPos !== "function" || typeof setSize !== "function") return false;
    cameraSetViewPosOriginal = setPos;
    cameraSetViewSizeOriginal = setSize;
    window.camera_set_view_pos = function(cameraId, x, y) {
      if (cameraLocked) {
        return cameraSetViewPosOriginal.call(this, cameraId,
          CELEBRATION_CAMERA.x - CELEBRATION_CAMERA.width / 2,
          CELEBRATION_CAMERA.y - CELEBRATION_CAMERA.height / 2);
      }
      return cameraSetViewPosOriginal.apply(this, arguments);
    };
    window.camera_set_view_size = function(cameraId, width, height) {
      if (cameraLocked) {
        return cameraSetViewSizeOriginal.call(this, cameraId,
          CELEBRATION_CAMERA.width, CELEBRATION_CAMERA.height);
      }
      return cameraSetViewSizeOriginal.apply(this, arguments);
    };
    cameraPatchInstalled = true;
    return true;
  }

  function lockCameraOnMidfield() {
    if (!installCameraPatch()) {
      lastStatus = "Fight song playing; waiting for game camera controls";
      return;
    }
    cameraLocked = true;
  }

  function unlockCamera() {
    cameraLocked = false;
  }

  function dismissCelebration() {
    if (!celebrationPending) return;
    celebrationPending = false;
    unlockCamera();
    fadeOutAudio();
    lastStatus = currentAudio ? "Fading out fight song" : "Celebration dismissed";
  }

  function stop() {
    celebrationPending = false;
    unlockCamera();
    clearFade();
    if (currentAudio) {
      currentAudio.pause();
      currentAudio.currentTime = 0;
      currentAudio = null;
    }
  }

  function poll() {
    const c = controller();
    const teams = c && c.gmlteam;
    const scores = c && c.gmlteam_score;
    if (!c || !Array.isArray(teams) || teams.length < 2 ||
        !Array.isArray(scores) || scores.length < 2) {
      matchupKey = "";
      previousScores = null;
      return;
    }

    const uids = [teamUid(teams[0]), teamUid(teams[1])];
    if (uids.some(uid => uid == null)) return;
    const key = String(c.id ?? "") + ":" + uids.join("@");
    const currentScores = [number(scores[0], 0), number(scores[1], 0)];

    if (key !== matchupKey || !previousScores) {
      matchupKey = key;
      previousScores = currentScores;
      lastStatus = "Monitoring " + uids.join(" vs ");
      return;
    }

    const humanTeam = number(c.gmlhuman_team, -1);
    for (let side = 0; side < 2; side++) {
      if (currentScores[side] > previousScores[side]) {
        celebrationToken += 1;
        celebrationPending = true;

        // Team index 0 is the home team. Only a human-controlled home score
        // triggers the midfield-logo camera celebration.
        if (side === humanTeam) {
          playForTeam(uids[side], celebrationToken);
          if (humanTeam === 0) lockCameraOnMidfield();
          else unlockCamera();
        } else {
          // An opponent score should not keep a previous celebration camera
          // locked, but the next tap still dismisses/fades any playing song.
          unlockCamera();
        }
      }
    }
    previousScores = currentScores;
  }

  function registerSettings() {
    const ui = window.RBC27SettingsUI;
    if (!ui || typeof ui.registerSection !== "function") return;
    ui.registerSection({
      id: SECTION,
      title: "Fight Songs",
      description: "Play your school's fight song whenever your team adds points. Add audio as assets/fight-songs/<UID>.mp3, .ogg, or .wav."
    });
    ui.registerSetting(SECTION, {
      id: "enabled",
      type: "checkbox",
      label: "Enable fight songs",
      value: true,
      onChange(value) {
        enabled = Boolean(value);
        if (!enabled) stop();
      }
    });
    ui.registerSetting(SECTION, {
      id: "volume",
      type: "range",
      label: "Volume",
      description: "Fight song playback volume.",
      min: 0,
      max: 100,
      step: 5,
      value: DEFAULT_VOLUME,
      onChange(value) {
        volume = number(value, DEFAULT_VOLUME);
        if (currentAudio) currentAudio.volume = volume / 100;
      }
    });
  }

  const settingsTimer = window.setInterval(() => {
    const ui = window.RBC27SettingsUI;
    if (ui && !window.__RBC27FightSongsSettingsRegistered) {
      window.__RBC27FightSongsSettingsRegistered = true;
      registerSettings();
    }
  }, 500);

  const pollTimer = window.setInterval(() => {
    installCameraPatch();
    poll();
  }, POLL_MS);

  window.RBC27FightSongs = {
    inspect() {
      return {
        enabled,
        volume,
        matchupKey,
        previousScores: previousScores && previousScores.slice(),
        lastPlayed,
        lastStatus,
        celebrationPending,
        cameraLocked,
        cameraPatchInstalled,
        audioVolume: currentAudio ? currentAudio.volume : null,
        cachedTeams: [...audioCache.entries()].map(([uid, entry]) => ({
          uid, missing: entry.missing, loaded: !!entry.audio, extension: entry.extension
        }))
      };
    },
    stop,
    dismiss: dismissCelebration,
    destroy() {
      window.clearInterval(pollTimer);
      window.clearInterval(settingsTimer);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", unlockAudio);
      stop();
      if (cameraPatchInstalled) {
        if (window.camera_set_view_pos !== cameraSetViewPosOriginal &&
            window.camera_set_view_pos) {
          window.camera_set_view_pos = cameraSetViewPosOriginal;
        }
        if (window.camera_set_view_size !== cameraSetViewSizeOriginal &&
            window.camera_set_view_size) {
          window.camera_set_view_size = cameraSetViewSizeOriginal;
        }
      }
      delete window.RBC27FightSongs;
    }
  };

  console.info("[RBC27+ Fight Songs] Loaded. File pattern: assets/fight-songs/<UID>.(mp3|ogg|wav)");
})();
