(() => {
  const RAW_BASE = "https://raw.githubusercontent.com/CraftyRobott/RBC27_plus/main";
  const CONFIG_URL = RAW_BASE + "/mods.json";

  async function loadMods() {
    try {
      const response = await fetch(CONFIG_URL, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load mod configuration: HTTP " + response.status);
      const config = await response.json();

      const enabledMods = Array.isArray(config.enabled) ? config.enabled : [];
      for (const modPath of enabledMods) {
        if (typeof modPath !== "string" || modPath.split("/").includes("..")) continue;

        const normalizedPath = modPath.replace(/^\/+/, "");
        const script = document.createElement("script");
        script.src = RAW_BASE + "/" + normalizedPath;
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
