(() => {
  const CDN_BASE = "https://cdn.jsdelivr.net/gh/CraftyRobott/RBC27_plus@deefa567f02d35aeb998ff1cd2477f83e59ad440";
  // GitHub raw avoids stale jsDelivr caching of the frequently edited config.
  const CONFIG_URL = "https://raw.githubusercontent.com/CraftyRobott/RBC27_plus/main/mods.json";

  async function loadMods() {
    try {
      const response = await fetch(CONFIG_URL, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load mod configuration: HTTP " + response.status);
      const config = await response.json();

      const enabledMods = Array.isArray(config.enabled) ? config.enabled : [];
      for (const modPath of enabledMods) {
        if (
          typeof modPath !== "string" ||
          !modPath ||
          modPath.startsWith("/") ||
          modPath.split("/").includes("..")
        ) {
          console.warn("[RBC27+] Skipping invalid mod path:", modPath);
          continue;
        }

        const script = document.createElement("script");
        script.src = CDN_BASE + "/" + modPath;
        script.async = false;
        script.onerror = () => console.error("[RBC27+] Failed to load mod:", modPath);
        document.head.appendChild(script);
      }

      console.info("[RBC27+] Mod loader ready. Enabled mods:", enabledMods.length, enabledMods);
    } catch (error) {
      console.error("[RBC27+] Mod loader error:", error);
    }
  }

  loadMods();
})();
