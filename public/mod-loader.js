(() => {
  "use strict";

  // All frequently changed project code is served same-origin by the Worker.
  // This avoids immutable jsDelivr commit URLs and browser/CDN stale-code issues.
  // Resolve against the Worker origin, not the game's upstream <base> URL.
  const LIVE_BASE = new URL("/__rbc27-live/", location.origin).href;

  async function loadMods() {
    try {
      const response = await fetch(LIVE_BASE + "mods.json", {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" }
      });
      if (!response.ok) throw new Error("Could not load mod configuration: HTTP " + response.status);
      const config = await response.json();
      const enabledMods = Array.isArray(config.enabled) ? config.enabled : [];

      for (const modPath of enabledMods) {
        if (typeof modPath !== "string" || !modPath ||
            modPath.startsWith("/") || modPath.split("/").includes("..") ||
            !/^mods\/[A-Za-z0-9._/-]+$/.test(modPath)) {
          console.warn("[RBC27+] Skipping invalid mod path:", modPath);
          continue;
        }
        const script = document.createElement("script");
        // Script elements can outlive the no-store config fetch in browser caches.
        // A per-load query string guarantees the current enabled mod source is fetched.
        script.src = LIVE_BASE + modPath + "?rbc27=" + Date.now();
        script.async = false;
        script.onerror = () => console.error("[RBC27+] Failed to load mod:", modPath);
        document.head.appendChild(script);
      }
      console.info("[RBC27+] Live mod loader ready. Enabled mods:", enabledMods.length, enabledMods);
    } catch (error) {
      console.error("[RBC27+] Mod loader error:", error);
    }
  }

  loadMods();
})();
