import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";

function zoneOptions(current) {
  const names = new Set(["UTC", ...(Intl.supportedValuesOf?.("timeZone") || [])]);
  if (current && !["home","device"].includes(current)) names.add(current);
  return [
    {value:"home",label:"Home Assistant home time zone"},
    {value:"device",label:"This device"},
    ...Array.from(names, value => ({value,label:value.replaceAll("_"," ")}))
  ];
}

function clockFormats(language, timeZone, mode, profile) {
  const dateLanguage = profile.date_format === "system" ? undefined : language;
  const time = new Intl.DateTimeFormat(mode === "system" ? undefined : language, {
    timeZone, hour:mode === "24" ? "2-digit" : "numeric", minute:"2-digit",
    hourCycle: ({"12":"h12","24":"h23"})[mode]
  });
  const day = new Intl.DateTimeFormat(language, {timeZone, weekday:"long"});
  const short = new Intl.DateTimeFormat(dateLanguage, {timeZone, day:"numeric", month:"short"});
  const order = profile.date_format;
  const custom = order === "custom" && profile.date_format_custom;
  const numeric = new Intl.DateTimeFormat(dateLanguage, {timeZone, year:"numeric",month:"2-digit",day:"2-digit"});
  const date = now => {
    if (!custom && !["DMY","MDY","YMD"].includes(order)) return short.format(now);
    const parts = Object.fromEntries(short.formatToParts(now).map(p => [p.type,p.value]));
    if (!custom) return order === "DMY" ? parts.day+" "+parts.month : parts.month+" "+parts.day;
    const n = Object.fromEntries(numeric.formatToParts(now).map(p => [p.type,p.value]));
    const fields = {YYYY:n.year, YY:n.year.slice(-2), MMM:parts.month, MM:n.month,
      M:n.month.replace(/^0/,""), DD:n.day, D:parts.day};
    return custom.replace(/YYYY|YY|MMM|MM|M|DD|D/g, token => fields[token]);
  };
  return {time,day,date};
}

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
      return config => ({
        toForm: cfg => ({show_time:true,...cfg,time_format:cfg.time_format || "profile",time_zone:cfg.time_zone || "home"}),
        schema: [
          { name: "show_time", selector: { boolean: {} } },
          { name: "time_format", selector: { select: { mode: "dropdown", options: [
            { value: "profile", label: "Home Assistant profile" },
            { value: "24", label: "24-hour" }, { value: "12", label: "12-hour" },
            { value: "locale", label: "Local convention" },
          ] } } },
          { name: "time_zone", selector: { select: {mode:"dropdown",options:zoneOptions(config.time_zone)} } },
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
          time_zone: "Time zone",
          subtitle: "Subtitle or fallback text",
          invert: "Invert Colors",
          text_entity: "Subtitle entity (optional)"
        }
      });
    }

    static async getConfigElement() {
      return await JellyCardBase.getConfigElement.call(this);
    }

    static getStubConfig() {
      return { type: "custom:jelly-clock-card", show_time: true, time_format: "profile", time_zone: "home" };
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
      if (this._clockTimer || !this.isConnected) return;
      this._clockTimer = setTimeout(() => {
        this._clockTimer = null;
        this.render();
        this._startClock();
      }, 60000 - Date.now() % 60000);
    }

    render() {
      if (!this.$card || !this.config) return;
      const config = this.config;
      const profile = this._hass?.locale || {};
      const language = profile.language || this._hass?.language || undefined;
      const zone = config.time_zone?.trim();
      const timeZone = zone === "device" ? undefined :
        !zone || zone === "home" ? this._hass?.config?.time_zone : zone;
      const mode = config.time_format && config.time_format !== "profile"
        ? config.time_format : profile.time_format;
      const key = JSON.stringify([language, timeZone, mode, profile.date_format, profile.date_format_custom]);
      const changed = key !== this._formatKey;
      if (changed) {
        try {
          this._formats = clockFormats(language, timeZone, mode, profile);
          this._invalidZone = false;
        } catch {
          this._formats = null;
          this._invalidZone = true;
        }
        this._formatKey = key;
      }
      this.$card.classList.toggle("invert", !!config.invert);
      this.$time.classList.toggle("hidden", config.show_time === false);
      const minute = Math.floor(Date.now() / 60000);
      if (changed || minute !== this._minute) {
        const now = new Date(minute * 60000);
        const time = this._formats?.time.format(now) || "";
        if (this.$time.textContent !== time) {
          this.$time.textContent = time;
          if (!changed && config.show_time !== false && this.isConnected && !document.hidden &&
              !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            this.$time.animate([{opacity:0.62},{opacity:1}], {duration:180,easing:"ease-out"});
          }
        }
        this.$date.textContent = this._formats?.date(now) || "—";
        this.$day.textContent = this._formats?.day.format(now) || "Check time zone";
        this._minute = minute;
      }
      const text = this._hass?.states?.[config.text_entity]?.state;
      const subtitle = this._invalidZone ? "Check time zone or language"
        : text && !["unknown", "unavailable"].includes(text) ? text : config.subtitle || "";
      if (this.$subtitle.textContent !== subtitle) this.$subtitle.textContent = subtitle;
    }

    disconnectedCallback() {
      clearTimeout(this._clockTimer);
      this._clockTimer = null;
      super.disconnectedCallback();
    }
  }
);

registerCard("jelly-clock-card", "Jelly Clock Card", "Date, weekday, optional time and a live subtitle");
