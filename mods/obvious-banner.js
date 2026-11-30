// RBC27+ obvious visual test mod.
// Adds a large, unmistakable banner without changing game logic.
(() => {
  const install = () => {
    if (document.getElementById("rbc27-plus-test-banner")) return;

    const banner = document.createElement("div");
    banner.id = "rbc27-plus-test-banner";
    banner.textContent = "RBC27+ MOD IS WORKING!";
    Object.assign(banner.style, {
      position: "fixed",
      top: "12px",
      left: "50%",
      transform: "translateX(-50%)",
      zIndex: "2147483647",
      padding: "14px 24px",
      background: "#ffeb00",
      color: "#111",
      border: "4px solid #111",
      borderRadius: "10px",
      boxShadow: "0 4px 18px rgba(0,0,0,.55)",
      font: "900 24px/1.2 Arial, sans-serif",
      textAlign: "center",
      letterSpacing: "1px",
      cursor: "pointer"
    });
    banner.title = "Click to dismiss";
    banner.addEventListener("click", () => banner.remove());
    document.body.appendChild(banner);

    console.info("[RBC27+] Obvious visual test mod loaded. Click the yellow banner to dismiss it.");
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", install, { once: true });
  } else {
    install();
  }
})();
