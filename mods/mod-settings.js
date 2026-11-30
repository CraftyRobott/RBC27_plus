// RBC27+ shared mod settings overlay.
// The button is visible only in GameMaker room 18 (rm_options).
(() => {
  "use strict";

  if (window.RBC27SettingsUI) return;

  const OPTIONS_ROOM_ID = 18;
  const ROOT_ID = "rbc27-plus-settings-root";
  const BUTTON_ID = "rbc27-plus-settings-button";
  const PANEL_ID = "rbc27-plus-settings-panel";
  const sections = new Map();
  let root, button, backdrop, panel, contentNode, titleNode;
  let isOpen = false;
  let lastVisible = false;
  let lastRect = "";

  const safeReadRoom = () => {
    try {
      return typeof window._t3 !== "undefined" && window._t3
        ? Number(window._t3._681)
        : -1;
    } catch (_) {
      return -1;
    }
  };

  const getStoredValue = (sectionId, setting) => {
    const key = "rbc27plus:setting:" + sectionId + ":" + setting.id;
    try {
      const stored = localStorage.getItem(key);
      return stored === null ? setting.value : JSON.parse(stored);
    } catch (_) {
      return setting.value;
    }
  };

  const storeValue = (sectionId, setting, value) => {
    try {
      localStorage.setItem(
        "rbc27plus:setting:" + sectionId + ":" + setting.id,
        JSON.stringify(value)
      );
    } catch (error) {
      console.warn("[RBC27+] Could not persist setting:", setting.id, error);
    }
  };

  function ensureSection(sectionId) {
    if (!sections.has(sectionId)) {
      sections.set(sectionId, { id: sectionId, title: sectionId, description: "", settings: new Map() });
    }
    return sections.get(sectionId);
  }

  function registerSection(section) {
    if (!section || typeof section.id !== "string" || !section.id.trim()) {
      throw new TypeError("[RBC27+] registerSection requires an id.");
    }
    const current = ensureSection(section.id);
    current.title = section.title || section.id;
    current.description = section.description || "";
    if (isOpen) renderSettings();
  }

  function registerSetting(sectionId, setting) {
    if (typeof sectionId !== "string" || !sectionId.trim() ||
        !setting || typeof setting.id !== "string" || !setting.id.trim()) {
      throw new TypeError("[RBC27+] registerSetting requires sectionId and setting.id.");
    }
    const section = ensureSection(sectionId);
    const normalized = {
      type: "checkbox",
      label: setting.id,
      value: false,
      ...setting
    };
    section.settings.set(normalized.id, normalized);
    if (isOpen) renderSettings();
    return () => {
      section.settings.delete(normalized.id);
      if (isOpen) renderSettings();
    };
  }

  function unregisterSection(sectionId) {
    sections.delete(sectionId);
    if (isOpen) renderSettings();
  }

  function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function updateSetting(sectionId, setting, value) {
    storeValue(sectionId, setting, value);
    if (typeof setting.onChange === "function") {
      try {
        setting.onChange(value);
      } catch (error) {
        console.error("[RBC27+] Setting callback failed:", setting.id, error);
      }
    }
  }

  function renderControl(sectionId, setting) {
    const row = makeElement("div", "rbc27-setting-row");
    const copy = makeElement("div", "rbc27-setting-copy");
    copy.appendChild(makeElement("div", "rbc27-setting-label", setting.label || setting.id));
    if (setting.description) {
      copy.appendChild(makeElement("div", "rbc27-setting-description", setting.description));
    }
    row.appendChild(copy);

    const value = getStoredValue(sectionId, setting);
    let control;

    if (setting.type === "checkbox") {
      control = document.createElement("input");
      control.type = "checkbox";
      control.checked = Boolean(value);
      control.addEventListener("change", () => updateSetting(sectionId, setting, control.checked));
    } else if (setting.type === "select") {
      control = document.createElement("select");
      (Array.isArray(setting.options) ? setting.options : []).forEach(option => {
        const item = document.createElement("option");
        if (typeof option === "string") {
          item.value = option;
          item.textContent = option;
        } else {
          item.value = String(option.value);
          item.textContent = String(option.label ?? option.value);
        }
        control.appendChild(item);
      });
      control.value = String(value ?? "");
      control.addEventListener("change", () => updateSetting(sectionId, setting, control.value));
    } else if (setting.type === "range") {
      control = document.createElement("input");
      control.type = "range";
      control.min = String(setting.min ?? 0);
      control.max = String(setting.max ?? 100);
      control.step = String(setting.step ?? 1);
      control.value = String(value ?? setting.min ?? 0);
      const valueText = makeElement("span", "rbc27-setting-value", control.value);
      control.addEventListener("input", () => {
        valueText.textContent = control.value;
        updateSetting(sectionId, setting, Number(control.value));
      });
      row.appendChild(valueText);
    } else if (setting.type === "number" || setting.type === "text") {
      control = document.createElement("input");
      control.type = setting.type;
      if (setting.min !== undefined) control.min = String(setting.min);
      if (setting.max !== undefined) control.max = String(setting.max);
      if (setting.step !== undefined) control.step = String(setting.step);
      control.value = value == null ? "" : String(value);
      control.addEventListener("change", () => {
        const next = setting.type === "number" ? Number(control.value) : control.value;
        updateSetting(sectionId, setting, next);
      });
    } else if (setting.type === "button") {
      control = makeElement("button", "rbc27-setting-action", setting.buttonLabel || setting.label || "Run");
      control.type = "button";
      control.addEventListener("click", () => {
        if (typeof setting.onClick === "function") setting.onClick();
      });
    } else {
      copy.appendChild(makeElement("div", "rbc27-setting-description", "Unsupported setting type: " + setting.type));
      return row;
    }

    control.classList.add("rbc27-setting-control");
    control.addEventListener("pointerdown", event => event.stopPropagation());
    row.appendChild(control);
    return row;
  }

  function renderSettings() {
    if (!contentNode) return;
    contentNode.replaceChildren();

    if (sections.size === 0) {
      contentNode.appendChild(makeElement(
        "div",
        "rbc27-settings-empty",
        "No mod settings have been registered yet. Mods that support RBC27+ settings will appear here."
      ));
      return;
    }

    for (const section of sections.values()) {
      const sectionNode = makeElement("section", "rbc27-settings-section");
      sectionNode.appendChild(makeElement("h3", "rbc27-settings-section-title", section.title));
      if (section.description) {
        sectionNode.appendChild(makeElement("p", "rbc27-settings-section-description", section.description));
      }
      if (section.settings.size === 0) {
        sectionNode.appendChild(makeElement("p", "rbc27-settings-section-description", "No settings in this section."));
      }
      for (const setting of section.settings.values()) {
        sectionNode.appendChild(renderControl(section.id, setting));
      }
      contentNode.appendChild(sectionNode);
    }
  }

  function closePanel() {
    isOpen = false;
    if (backdrop) backdrop.hidden = true;
    if (button) button.setAttribute("aria-expanded", "false");
  }

  function openPanel() {
    if (safeReadRoom() !== OPTIONS_ROOM_ID || !backdrop) return;
    renderSettings();
    isOpen = true;
    backdrop.hidden = false;
    button.setAttribute("aria-expanded", "true");
  }

  function installStyles() {
    const style = document.createElement("style");
    style.textContent = `
      #${ROOT_ID} {
        position: fixed; z-index: 2147483000; pointer-events: none;
        display: none; overflow: visible; font-family: Arial, sans-serif;
      }
      #${BUTTON_ID} {
        position: absolute; right: 2.5%; bottom: 3.5%; pointer-events: auto;
        border: 1px solid rgba(255,255,255,.75); border-radius: 6px;
        padding: 8px 12px; background: #17243a; color: #fff;
        box-shadow: 0 2px 8px rgba(0,0,0,.4); font: 700 12px/1.1 Arial,sans-serif;
        letter-spacing: .35px; cursor: pointer; white-space: nowrap;
      }
      #${BUTTON_ID}:active { transform: translateY(1px); }
      #${PANEL_ID} {
        position: absolute; inset: 0; pointer-events: auto;
        display: flex; align-items: center; justify-content: center;
        padding: 12px; box-sizing: border-box;
        background: rgba(0,0,0,.58);
      }
      #${PANEL_ID}[hidden] { display: none; }
      .rbc27-settings-card {
        width: min(430px, 100%); max-height: 100%; display: flex; flex-direction: column;
        background: #111827; color: #f8fafc; border: 1px solid #536176;
        border-radius: 10px; box-shadow: 0 12px 36px rgba(0,0,0,.55);
        overflow: hidden; pointer-events: auto;
      }
      .rbc27-settings-header {
        display: flex; align-items: center; justify-content: space-between;
        gap: 12px; padding: 12px 14px; background: #1d2b42;
        border-bottom: 1px solid #3a4a61;
      }
      .rbc27-settings-heading { margin: 0; font-size: 16px; font-weight: 800; }
      .rbc27-settings-close {
        border: 0; border-radius: 5px; padding: 5px 9px; color: #fff;
        background: #34445d; font-size: 18px; cursor: pointer;
      }
      .rbc27-settings-content { overflow: auto; padding: 12px 14px; }
      .rbc27-settings-empty { color: #cbd5e1; font-size: 13px; line-height: 1.5; }
      .rbc27-settings-section + .rbc27-settings-section {
        margin-top: 16px; padding-top: 14px; border-top: 1px solid #34445d;
      }
      .rbc27-settings-section-title { margin: 0 0 5px; font-size: 14px; }
      .rbc27-settings-section-description { margin: 4px 0 10px; color: #aebbd0; font-size: 12px; }
      .rbc27-setting-row {
        display: flex; align-items: center; justify-content: space-between;
        gap: 12px; padding: 9px 0; border-top: 1px solid rgba(148,163,184,.16);
      }
      .rbc27-setting-copy { min-width: 0; }
      .rbc27-setting-label { font-size: 13px; font-weight: 600; }
      .rbc27-setting-description { margin-top: 3px; color: #aebbd0; font-size: 11px; line-height: 1.35; }
      .rbc27-setting-control { max-width: 48%; accent-color: #60a5fa; }
      input.rbc27-setting-control, select.rbc27-setting-control {
        box-sizing: border-box; min-width: 76px; padding: 5px 7px;
        border: 1px solid #64748b; border-radius: 5px; background: #263449; color: #fff;
      }
      input[type="checkbox"].rbc27-setting-control { min-width: 20px; width: 20px; height: 20px; }
      .rbc27-setting-value { color: #cbd5e1; font-size: 12px; min-width: 28px; text-align: right; }
      .rbc27-setting-action { border: 1px solid #64748b; border-radius: 5px; padding: 7px 10px; background: #263449; color: #fff; cursor: pointer; }
      @media (max-width: 420px) {
        #${BUTTON_ID} { padding: 7px 9px; font-size: 11px; }
        .rbc27-settings-heading { font-size: 14px; }
      }
    `;
    document.head.appendChild(style);
  }

  function findCanvas() {
    const canvases = Array.from(document.querySelectorAll("canvas"));
    return canvases.find(canvas => {
      const rect = canvas.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }) || null;
  }

  function updatePosition() {
    if (!root) return false;
    const canvas = findCanvas();
    if (!canvas) {
      root.style.display = "none";
      lastRect = "";
      return false;
    }
    const rect = canvas.getBoundingClientRect();
    const signature = [rect.left, rect.top, rect.width, rect.height].join(",");
    if (signature !== lastRect) {
      root.style.left = rect.left + "px";
      root.style.top = rect.top + "px";
      root.style.width = rect.width + "px";
      root.style.height = rect.height + "px";
      lastRect = signature;
    }
    return true;
  }

  function tick() {
    const inOptions = safeReadRoom() === OPTIONS_ROOM_ID;
    const hasCanvas = updatePosition();
    const visible = inOptions && hasCanvas;
    if (visible !== lastVisible) {
      root.style.display = visible ? "block" : "none";
      lastVisible = visible;
    }
    if (!inOptions && isOpen) closePanel();
  }

  function install() {
    if (document.getElementById(ROOT_ID)) return;
    installStyles();

    root = makeElement("div");
    root.id = ROOT_ID;

    button = makeElement("button", "", "RBC27+ MODS");
    button.id = BUTTON_ID;
    button.type = "button";
    button.setAttribute("aria-controls", PANEL_ID);
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", event => {
      event.preventDefault();
      event.stopPropagation();
      if (isOpen) closePanel();
      else openPanel();
    });
    root.appendChild(button);

    backdrop = makeElement("div");
    backdrop.id = PANEL_ID;
    backdrop.hidden = true;
    backdrop.addEventListener("click", event => {
      if (event.target === backdrop) closePanel();
    });

    panel = makeElement("div", "rbc27-settings-card");
    const header = makeElement("div", "rbc27-settings-header");
    titleNode = makeElement("h2", "rbc27-settings-heading", "RBC27+ Mod Settings");
    const close = makeElement("button", "rbc27-settings-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close settings");
    close.addEventListener("click", closePanel);
    header.append(titleNode, close);
    contentNode = makeElement("div", "rbc27-settings-content");
    panel.append(header, contentNode);
    backdrop.appendChild(panel);
    root.appendChild(backdrop);
    document.body.appendChild(root);

    window.addEventListener("resize", updatePosition, { passive: true });
    window.addEventListener("scroll", updatePosition, { passive: true });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && isOpen) closePanel();
    });

    window.setInterval(tick, 200);
    tick();
    console.info("[RBC27+] Shared mod settings UI ready. It is available in rm_options only.");
  }

  window.RBC27SettingsUI = {
    registerSection,
    registerSetting,
    unregisterSection,
    open: openPanel,
    close: closePanel,
    refresh: renderSettings,
    get currentRoomId() { return safeReadRoom(); }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", install, { once: true });
  } else {
    install();
  }
})();
