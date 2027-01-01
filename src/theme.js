import { JELLY_FONT_DATA_URL, JELLY_THEME_CSS } from "./generated/inline-assets.js";

(function loadJellyTheme() {
  // Inject @font-face inline so HACS single-file installs do not require external assets.
  const fontId = "jelly-font";
  if (!document.getElementById(fontId) && JELLY_FONT_DATA_URL) {
    const fontStyle = document.createElement("style");
    fontStyle.id = fontId;
    fontStyle.textContent = `
      @font-face {
        font-family: "Inter";
        src: url("${JELLY_FONT_DATA_URL}") format("woff2-variations");
        font-weight: 100 900;
        font-style: normal;
        font-display: swap;
      }
    `;
    document.head.appendChild(fontStyle);
  }

  // Inject theme CSS inline (includes typography.css content).
  const themeId = "jelly-theme";
  if (!document.getElementById(themeId)) {
    const themeStyle = document.createElement("style");
    themeStyle.id = themeId;
    themeStyle.textContent = JELLY_THEME_CSS;
    document.head.appendChild(themeStyle);
  }
})();
