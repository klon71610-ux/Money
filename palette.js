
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

  const root = document.documentElement;

  function readPalette() {
    try {
      const saved = JSON.parse(localStorage.getItem(PALETTE_KEY) || "{}");
      return Object.fromEntries(
        Object.keys(DEFAULTS).map(key => [
          key,
          /^#[0-9a-f]{6}$/i.test(saved[key] || "")
            ? saved[key]
            : DEFAULTS[key]
        ])
      );
    } catch {
      return { ...DEFAULTS };
    }
  }

  function applyPalette() {
    const palette = readPalette();

    Object.entries({
      bg: "--bg",
      surface: "--surface",
      accent: "--accent",
      text: "--text"
    }).forEach(([key, variable]) => {
      root.style.setProperty(variable, palette[key]);
    });

    document.querySelectorAll("[data-palette-input]").forEach(input => {
      const key = input.dataset.paletteInput;
      if (palette[key]) input.value = palette[key];
    });
  }

  function clearPalette() {
    Object.keys(DEFAULTS).forEach(key => {
      root.style.removeProperty({
        bg: "--bg",
        surface: "--surface",
        accent: "--accent",
        text: "--text"
      }[key]);
    });
  }

  function applyTheme(theme) {
    if (!["pink", "military"].includes(theme)) return;

    root.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);

    if (theme === "pink") {
      applyPalette();
    } else {
      clearPalette();
    }

    document.querySelectorAll("[data-theme-choice]").forEach(button => {
      const active = button.dataset.themeChoice === theme;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.content = theme === "pink" ? "#713d5b" : "#202923";
    }

    document.dispatchEvent(new CustomEvent("offline-savings-theme-changed", {
      detail: { theme }
    }));
  }

  document.querySelectorAll("[data-theme-choice]").forEach(button => {
    button.addEventListener("click", () => {
      applyTheme(button.dataset.themeChoice);
    });
  });

  document.querySelectorAll("[data-palette-input]").forEach(input => {
    input.addEventListener("input", () => {
      const key = input.dataset.paletteInput;
      if (!Object.hasOwn(DEFAULTS, key)) return;

      const palette = readPalette();
      palette[key] = input.value;

      localStorage.setItem(PALETTE_KEY, JSON.stringify(palette));
      applyPalette();
    });
  });

  document.getElementById("paletteReset")?.addEventListener("click", () => {
    localStorage.removeItem(PALETTE_KEY);
    applyPalette();
  });

  const menu = document.getElementById("paletteMenu");
  const toggle = document.getElementById("paletteMenuToggle");

  toggle?.addEventListener("click", () => {
    const opened = menu?.classList.toggle("open") ?? false;
    toggle.setAttribute("aria-expanded", String(opened));
  });

  document.addEventListener("click", event => {
    if (!menu || !toggle) return;

    if (!menu.contains(event.target) && !toggle.contains(event.target)) {
      menu.classList.remove("open");
      toggle.setAttribute("aria-expanded", "false");
    }
  });

  const initialTheme = localStorage.getItem(THEME_KEY);
  applyTheme(initialTheme === "pink" ? "pink" : "military");
})();
