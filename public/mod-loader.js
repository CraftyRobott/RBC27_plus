(() => {
  const CDN_BASE = "https://cdn.jsdelivr.net/gh/CraftyRobott/RBC27_plus@main";
  const CONFIG_URL = CDN_BASE + "/mods.json";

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

      console.info("[RBC27+] Mod loader ready. Enabled mods:", enabledMods.length);
    } catch (error) {
      console.error("[RBC27+] Mod loader error:", error);
    }
  }

  loadMods();
})();
