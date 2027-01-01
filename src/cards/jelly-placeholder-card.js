import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";

/**
 * Placeholder Card — themed stand-in for a widget whose entity or card
 * is not ready yet. Sized by the view's grid_options so the grid holds.
 *
 * Renders: "PLACEHOLDER: <widget> — <missing>"
 *
 * Config:
 *   widget  — what the real card will be (e.g. "P2S printer")
 *   missing — what is missing (e.g. "no Bambu Lab integration")
 *   icon    — optional mdi icon shown above the text
 *   rows    — default grid rows hint (default 2)
 */
if (!customElements.get("jelly-placeholder-card")) customElements.define(
  "jelly-placeholder-card",
  class JellyPlaceholderCard extends JellyCardBase {

    static minUnits = 1;

    static get cardTag() { return "jelly-placeholder-card"; }

    static get cardDomains() { return []; }

    static get editorSchema() {
      return {
        schema: [
          { name: "widget", selector: { text: {} } },
          { name: "missing", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } },
          { name: "rows", selector: { number: { min: 1, max: 12, step: 1, mode: "box" } } },
        ],
        labels: {
          widget: "Widget (what this will become)",
          missing: "Missing entity or feature",
          icon: "Icon (optional)",
          rows: "Default height (grid rows)",
        },
      };
    }

    static async getConfigElement() {
      return await JellyCardBase.getConfigElement.call(this);
    }

    static getStubConfig() {
      return { type: "custom:jelly-placeholder-card", widget: "Widget", missing: "entity not set up" };
    }

    /** No entity required */
    async setConfig(config) {
      if (!config) throw new Error("Jelly: config is required");
      this.config = config;
      await this._ensureAssets();
      this.render?.();
    }

    _applyCardDimensions() {}

    getLayoutOptions() {
      const rows = Number(this.config?.rows) || 2;
      return { grid_columns: 4, grid_min_columns: 2, grid_rows: rows, grid_min_rows: 1 };
    }

    getCardSize() { return Number(this.config?.rows) || 2; }

    afterLoad() {
      this.$card = this.qs(".card");
      this.$icon = this.qs(".ph-icon");
      this.$text = this.qs(".ph-text");
    }

    render() {
      if (!this.config || !this.$card) return;
      const widget = this.config.widget || "Widget";
      const missing = this.config.missing || "not configured";
      this.$text.textContent = `PLACEHOLDER: ${widget} — ${missing}`;
      this.$card.setAttribute("title", this.$text.textContent);
      if (this.config.icon) {
        this.$icon.setAttribute("icon", this.config.icon);
        this.$icon.style.display = "";
      } else {
        this.$icon.style.display = "none";
      }
    }
  }
);

registerCard("jelly-placeholder-card", "Jelly Placeholder Card", "Themed placeholder for a widget whose entity or card is not ready yet");
