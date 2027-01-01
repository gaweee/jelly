import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";

const POWER_UNITS = {w:0.001,kw:1,mw:1000};      // -> kW
const ENERGY_UNITS = {wh:0.001,kwh:1,mwh:1000};  // -> kWh

/** Numeric value converted to kW/kWh, or null when unavailable/unknown/unsupported. Never guesses. */
function read(stateObj, units) {
  if (!stateObj) return null;
  const raw = stateObj.state;
  if (typeof raw !== "string" || !raw.trim() || raw === "unknown" || raw === "unavailable") return null;
  const n = Number(raw);
  const factor = units[String(stateObj.attributes?.unit_of_measurement ?? "").trim().toLowerCase()];
  return Number.isFinite(n) && n >= 0 && typeof factor === "number" ? n * factor : null;
}
function fmt(value, digits) {
  return value.toLocaleString(undefined, {minimumFractionDigits:digits, maximumFractionDigits:digits});
}

class JellySolarCard extends JellyCardBase {
  static get cardTag() { return "jelly-solar-card"; }
  static get cardDomains() { return ["sensor"]; }
  static getStubConfig(hass) {
    const states = Object.values(hass?.states || {});
    const solarPower = states.filter(s => s.attributes.device_class === "power" &&
      /solar|photovoltaic|\bpv\b/i.test((s.entity_id+" "+(s.attributes.friendly_name || "")).replaceAll("_"," ")));
    const entity = solarPower.length === 1 ? solarPower[0].entity_id : "";
    return {type:"custom:jelly-solar-card",entity,...this.dailyTally(hass,entity)};
  }
  static dailyTally(hass, entity) {
    const device = hass?.entities?.[entity]?.device_id;
    if (!device) return {};
    const matches = Object.values(hass.states).filter(s => {
      const label = (s.entity_id+" "+(s.attributes.friendly_name || "")).replaceAll("_"," ");
      return hass.entities[s.entity_id]?.device_id === device && s.attributes.device_class === "energy" &&
        /today|daily/i.test(label) && /generat|yield|production|solar|\bpv\b/i.test(label) &&
        !/consum|import|export|lifetime|battery|grid/i.test(label);
    });
    return matches.length === 1 ? {generation_entity:matches[0].entity_id} : {};
  }
  static async getConfigElement() {
    const editor = await super.getConfigElement();
    let previous;
    const setConfig = editor.setConfig.bind(editor);
    editor.setConfig = config => { previous = config; setConfig(config); };
    editor.addEventListener("config-changed",event => {
      const config = event.detail.config;
      if (config.entity !== previous?.entity && !config.generation_entity) {
        Object.assign(config,this.dailyTally(editor._hass,config.entity));
      }
      previous = config;
    });
    return editor;
  }
  static get editorSchema() {
    return {
      schema:[
        {name:"entity",required:true,selector:{entity:{domain:"sensor",device_class:"power"}}},
        {name:"generation_entity",required:true,selector:{entity:{domain:"sensor",device_class:"energy"}}},
        {name:"consumption_entity",selector:{entity:{domain:"sensor",device_class:"energy"}}},
        {name:"name",selector:{text:{}}}
      ],
      labels:{
        entity:"Solar power for current reading and history (W/kW)",
        generation_entity:"Generated energy since midnight (daily tally)",
        consumption_entity:"Household energy since midnight (optional comparison)",
        name:"Display name"
      }
    };
  }
  _applyCardDimensions() {}
  getGridOptions() { return {columns:6,rows:3,min_columns:4,min_rows:2}; }
  getCardSize() { return 3; }

  render() {
    if (!this.hass || !this._assetsLoaded) return;
    const power = this.stateObj();
    const gen = this.config.generation_entity ? this.hass.states[this.config.generation_entity] : null;
    const use = this.config.consumption_entity ? this.hass.states[this.config.consumption_entity] : null;
    const kw = read(power, POWER_UNITS), generated = read(gen, ENERGY_UNITS), used = read(use, ENERGY_UNITS);

    this.qs(".title").textContent = this.config.name || power?.attributes?.friendly_name || "Solar";
    this.qs(".card").toggleAttribute("data-producing", kw != null && kw > 0);
    const unavailable = state => !state ? "Sensor missing" : state.state === "unavailable" ? "Sensor unavailable" :
      state.state === "unknown" ? "Awaiting reading" : "Invalid reading";
    this.qs(".now-value").textContent = kw == null ? unavailable(power) : kw < 1 ? fmt(kw * 1000, 0) : fmt(kw, 2);
    this.qs(".now-unit").textContent = kw == null ? "" : kw < 1 ? "W" : "kW";
    this.qs(".now-label").hidden = kw == null;
    this.qs(".generated").textContent = generated == null ? unavailable(gen) : fmt(generated, 1) + " kWh";
    this.qs(".used").textContent = used == null ? unavailable(use) : fmt(used, 1) + " kWh";

    // Generated as a share of household use. Can exceed 100%; not a self-consumption claim.
    const pct = generated != null && used != null && used > 0 ? generated / used * 100 : null;
    this.qs(".comparison").hidden = !this.config.consumption_entity;
    this.qs(".percent").textContent = pct == null ? "—" : fmt(pct, 0) + "%";

    this.renderChart(power);
  }

  // Recorder supplies hourly mean power for ordinary HA measurement sensors.
  hourlyPower(sensor) {
    if (Array.isArray(sensor?.attributes.hourly_power)) return sensor.attributes.hourly_power;
    if (this.isEditorPreview() || !this.hass?.callWS || !sensor) return null;
    const now = Date.now();
    const zone = this.hass.config?.time_zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (this.zone !== zone) {
      this.zone = zone;
      this.dayFormat = new Intl.DateTimeFormat("en-CA", {timeZone:zone, year:"numeric", month:"2-digit", day:"2-digit"});
      this.hourFormat = new Intl.DateTimeFormat("en-GB", {timeZone:zone, hour:"2-digit", hourCycle:"h23"});
    }
    const day = this.dayFormat.format(now);
    const unit = sensor.attributes.unit_of_measurement;
    const id = this.config.entity;
    const key = [id, unit, zone, day].join("|");
    if (this.historyKey === key && now < this.refreshAfter) return this.hourly;
    this.historyKey = key;
    this.refreshAfter = now + 300000;
    this.historyStatus = "Loading hourly trend…";
    this.hourly = this.lastHistoryKey === key ? this.hourly : null;
    const request = this.requestNumber = (this.requestNumber || 0) + 1;
    this.hass.callWS({
      type:"recorder/statistics_during_period", statistic_ids:[id], period:"hour", types:["mean"],
      units:{power:unit}, start_time:new Date(now - 26 * 3600000).toISOString(), end_time:new Date(now).toISOString()
    }).then(result => {
      if (request !== this.requestNumber || id !== this.config.entity) return;
      const hours = Array(24).fill(null);
      for (const row of result[id] || []) {
        const t = typeof row.start === "number" && row.start < 1e11 ? row.start * 1000 : new Date(row.start).getTime();
        if (Number.isFinite(t) && this.dayFormat.format(t) === day && Number.isFinite(row.mean))
          hours[Number(this.hourFormat.format(t))] = row.mean;
      }
      this.historyStatus = "Collecting hourly readings";
      this.hourly = hours;
      this.lastHistoryKey = key;
      this.render();
    }).catch(() => {
      if (request !== this.requestNumber || id !== this.config.entity) return;
      this.historyStatus = "Hourly history unavailable";
      this.hourly = null;
      this.render();
    });
    return this.hourly;
  }

  renderChart(power) {
    const chart = this.qs(".chart"), bars = this.qs(".bars");
    const factor = POWER_UNITS[String(power?.attributes?.unit_of_measurement ?? "").trim().toLowerCase()];
    const hourly = factor ? this.hourlyPower(power) : null;
    const values = Array.isArray(hourly) && hourly.length === 24 && factor != null
      ? hourly.map(v => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v * factor : null)
      : null;
    const max = values ? Math.max(...values.map(v => v ?? 0)) : 0;
    const note = this.qs(".history-status");
    if (!values || !values.some(v => v != null)) {
      note.hidden = false;
      note.textContent = !factor || !power ? "Trend unavailable" : !this.hass.callWS && !Array.isArray(hourly) ? "Hourly history unavailable" : this.historyStatus || "Collecting hourly readings";
      chart.hidden = true;
      this._chartKey = null;
      return;
    }
    note.hidden = true;
    const hour = values.findLastIndex(v => v != null);
    const key = values.join(",") + "|" + hour;
    chart.hidden = false;
    if (key === this._chartKey) return;
    this._chartKey = key;
    if (bars.children.length !== 24) {
      bars.replaceChildren(...Array.from({length:24},()=>document.createElement("i")));
      for (const el of bars.children) el.className = "bar";
    }
    values.forEach((v,i) => {
      const el = bars.children[i];
      el.toggleAttribute("data-empty", v == null);
      el.toggleAttribute("data-current", i === hour);
      el.style.height = v == null ? "0" : (max > 0 ? v / max * 100 : 0) + "%";
    });
    chart.setAttribute("aria-label", "Hourly solar generation, peak " + fmt(max, 2) + " kW");
  }
}
if (!customElements.get("jelly-solar-card")) customElements.define("jelly-solar-card",JellySolarCard);

registerCard("jelly-solar-card", "Jelly Solar Card", "Read-only solar generation now, daily generated/used energy and optional hourly generation columns.");
