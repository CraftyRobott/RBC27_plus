(() => {
  "use strict";

  // All frequently changed project code is served same-origin by the Worker.
  // This avoids immutable jsDelivr commit URLs and browser/CDN stale-code issues.
  const LIVE_BASE = "/__rbc27-live/";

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
            !/^mods\\/[A-Za-z0-9._/-]+$/.test(modPath)) {
          console.warn("[RBC27+] Skipping invalid mod path:", modPath);
          continue;
        }
        const script = document.createElement("script");
        script.src = LIVE_BASE + modPath;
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
