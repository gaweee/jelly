import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";

/**
 * Clock Card — time, date, day of week, and optional subtitle.
 * No entity required — purely client-side clock.
 * Follows generic card sizing contract: HA grid owns height.
 */

if (!customElements.get("jelly-clock-card")) customElements.define(
  "jelly-clock-card",
  class JellyClockCard extends JellyCardBase {

    static minUnits = 1;

    static get cardTag() {
      return "jelly-clock-card";
    }

    static get cardDomains() {
      return null;
    }

    static get editorSchema() {
      return {
        schema: [
          { name: "show_time", selector: { boolean: {} } },
          { name: "time_format", selector: { select: { mode: "dropdown", options: [
            { value: "24", label: "24-hour" }, { value: "12", label: "12-hour" },
            { value: "locale", label: "Local convention" },
          ] } } },
          { name: "time_zone", selector: { text: {} } },
          { name: "subtitle", selector: { text: {} } },
          { name: "invert", selector: { boolean: {} } },
          {
            name: "text_entity",
            selector: { entity: { domain: ["input_text", "sensor", "text"] } }
          }
        ],
        labels: {
          show_time: "Show Time",
          time_format: "Time format",
          time_zone: "Time zone (e.g. Europe/Paris, blank uses this device)",
          subtitle: "Subtitle or fallback text",
          invert: "Invert Colors",
          text_entity: "Subtitle entity (optional)"
        }
      };
    }

    static async getConfigElement() {
      return await JellyCardBase.getConfigElement.call(this);
    }

    static getStubConfig() {
      return { type: "custom:jelly-clock-card", show_time: true, time_format: "24" };
    }

    getLayoutOptions() {
      return {
        grid_columns: 4,
        grid_min_columns: 2,
        grid_rows: 3,
        grid_min_rows: 1,
      };
    }

    /** Override: entity is NOT required for this card. */
    async setConfig(config) {
      this.config = { show_time: true, ...config };
      await this._ensureAssets();
      this.render?.();
    }

    /** No-op: HA grid rows are the sole height authority. */
    _applyCardDimensions() {}

    afterLoad() {
      this.$card = this.qs(".card");
      this.$time = this.qs(".time");
      this.$date = this.qs(".date");
      this.$day = this.qs(".day");
      this.$subtitle = this.qs(".subtitle");
      if (this.isConnected) this._startClock();
    }

    _startClock() {
      if (this._clockInterval) return;
      this._clockInterval = setInterval(() => this.render?.(), 1000);
    }

    render() {
      if (!this.$card) return;

      // Invert utility class
      this.$card.classList.toggle("invert", !!this.config?.invert);

      const now = new Date();

      const config = this.config || {};
      const locale = this._hass?.locale?.language || this._hass?.language || "en-GB";
      const zone = config.time_zone?.trim() || undefined;
      const key = JSON.stringify([locale, zone, config.time_format]);
      if (key !== this._formatKey) {
        const build = (language, timeZone) => {
          const format = options => new Intl.DateTimeFormat(language, { timeZone, ...options });
          const hourCycle = config.time_format === "12" ? "h12" : config.time_format === "locale" ? undefined : "h23";
          return {
            time: format({ hour: "2-digit", minute: "2-digit", hourCycle }),
            date: format({ day: "numeric", month: "short" }),
            day: format({ weekday: "long" }),
          };
        };
        try {
          this._formats = build(locale, zone);
          this._invalidZone = false;
        } catch {
          this._formats = build("en-GB", undefined);
          this._invalidZone = true;
        }
        this._formatKey = key;
      }
      this.$time.textContent = this._formats.time.format(now);
      this.$time.classList.toggle("hidden", config.show_time === false);
      this.$date.textContent = this._formats.date.format(now);
      this.$day.textContent = this._formats.day.format(now);
      const text = this._hass?.states?.[config.text_entity]?.state;
      this.$subtitle.textContent = this._invalidZone ? "Check time zone or language"
        : text && !["unknown", "unavailable"].includes(text) ? text : config.subtitle || "";
    }

    disconnectedCallback() {
      if (this._clockInterval) {
        clearInterval(this._clockInterval);
        this._clockInterval = null;
      }
      super.disconnectedCallback();
    }
  }
);

registerCard("jelly-clock-card", "Jelly Clock Card", "1\u00d71 tile showing current time, date, and day of week");
