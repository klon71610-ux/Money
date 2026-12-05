
(() => {
  "use strict";

  const THEME_KEY = "offline_savings_theme_v1";
  const PALETTE_KEY = "offline_savings_custom_palette_v1";

  const DEFAULTS = {
    bg: "#f0e3e9",
    surface: "#ead9e2",
    accent: "#b76d91",
    text: "#493541"
  };

  const CSS_VARIABLES = {
    bg: "--bg",
    surface: "--surface",
    accent: "--accent",
    text: "--text"
  };

  const ALLOWED_THEMES = ["pink", "military"];
  const root = document.documentElement;

  function getSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return ALLOWED_THEMES.includes(saved) ? saved : "military";
    } catch {
      return "military";
    }
  }

  function readPalette() {
    try {
      const saved = JSON.parse(
        localStorage.getItem(PALETTE_KEY) || "{}"
      );

      return Object.fromEntries(
        Object.keys(DEFAULTS).map(key => [
          key,
          typeof saved[key] === "string" &&
          /^#[0-9a-f]{6}$/i.test(saved[key])
            ? saved[key]
            : DEFAULTS[key]
        ])
      );
    } catch {
      return { ...DEFAULTS };
    }
  }

  function updateThemeButtons(theme) {
    document.querySelectorAll("[data-theme-choice]").forEach(button => {
      const active = button.dataset.themeChoice === theme;

      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function updatePaletteInputs(palette) {
    document.querySelectorAll("[data-palette-input]").forEach(input => {
      const key = input.dataset.paletteInput;

      if (Object.prototype.hasOwnProperty.call(palette, key)) {
        input.value = palette[key];
      }
    });
  }

  function applyPalette() {
    const palette = readPalette();

    Object.entries(CSS_VARIABLES).forEach(([key, variable]) => {
      root.style.setProperty(variable, palette[key]);
    });

    updatePaletteInputs(palette);
  }

  function clearCustomPalette() {
    Object.values(CSS_VARIABLES).forEach(variable => {
      root.style.removeProperty(variable);
    });
  }

  function updateThemeMeta(theme) {
    const meta = document.querySelector(
      'meta[name="theme-color"]'
    );

    if (!meta) return;

    meta.content = theme === "pink"
      ? "#713d5b"
      : "#202923";
  }

  function applyTheme(theme, save = true) {
    if (!ALLOWED_THEMES.includes(theme)) return;

    root.dataset.theme = theme;

    if (save) {
      try {
        localStorage.setItem(THEME_KEY, theme);
      } catch (error) {
        console.warn("Не вдалося зберегти тему:", error);
      }
    }

    if (theme === "pink") {
      applyPalette();
    } else {
      clearCustomPalette();
    }

    updateThemeButtons(theme);
    updateThemeMeta(theme);

    document.dispatchEvent(
      new CustomEvent("offline-savings-theme-changed", {
        detail: { theme }
      })
    );
  }

  function savePaletteValue(key, value) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULTS, key)) {
      return;
    }

    if (!/^#[0-9a-f]{6}$/i.test(value)) {
      return;
    }

    const palette = readPalette();
    palette[key] = value;

    try {
      localStorage.setItem(
        PALETTE_KEY,
        JSON.stringify(palette)
      );
    } catch (error) {
      console.warn("Не вдалося зберегти кольори:", error);
    }

    if (getSavedTheme() === "pink") {
      applyPalette();
    } else {
      updatePaletteInputs(palette);
    }
  }

  function resetPalette() {
    try {
      localStorage.removeItem(PALETTE_KEY);
    } catch (error) {
      console.warn("Не вдалося скинути кольори:", error);
    }

    if (getSavedTheme() === "pink") {
      applyPalette();
    } else {
      updatePaletteInputs({ ...DEFAULTS });
    }

    document.dispatchEvent(
      new CustomEvent("offline-savings-palette-changed")
    );
  }

  function initializeThemeButtons() {
    document.querySelectorAll("[data-theme-choice]").forEach(button => {
      button.addEventListener("click", () => {
        applyTheme(button.dataset.themeChoice);
      });
    });
  }

  function initializePaletteInputs() {
    document.querySelectorAll("[data-palette-input]").forEach(input => {
      input.addEventListener("input", () => {
        savePaletteValue(
          input.dataset.paletteInput,
          input.value
        );
      });
    });
  }

  function initializeResetButton() {
    document
      .getElementById("paletteReset")
      ?.addEventListener("click", resetPalette);
  }

  function initializeStorageSync() {
    window.addEventListener("storage", event => {
      if (event.key === THEME_KEY) {
        applyTheme(getSavedTheme(), false);
      }

      if (event.key === PALETTE_KEY) {
        if (getSavedTheme() === "pink") {
          applyPalette();
        }
      }
    });
  }

  function initialize() {
    initializeThemeButtons();
    initializePaletteInputs();
    initializeResetButton();
    initializeStorageSync();

    applyTheme(getSavedTheme(), false);
  }

  initialize();
})();

