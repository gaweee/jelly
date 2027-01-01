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
function timestamp(t) {
  return typeof t === "number" ? (t < 1e11 ? t * 1000 : t) : Date.parse(t);
}

// Treat the HA calendar as a wall clock. A fixed 24-hour offset fails across DST.
function previousLocalDay(now, formatter) {
  const local = t => {
    const parts = Object.fromEntries(formatter.formatToParts(t).map(p => [p.type,Number(p.value)]));
    return Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute);
  };
  const target = local(now) - 86400000;
  let candidate = now - 86400000;
  for (let i=0;i<3;i++) {
    const delta = target - local(candidate);
    if (!delta) return candidate;
    candidate += delta;
  }
  return null;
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
        {name:"compare_yesterday",selector:{boolean:{}}},
        {name:"name",selector:{text:{}}}
      ],
      labels:{
        entity:"Live solar power (W or kW)",
        generation_entity:"Energy generated since midnight",
        consumption_entity:"Household use since midnight (optional)",
        compare_yesterday:"Compare with yesterday at the same time",
        name:"Display name"
      }
    };
  }
  _applyCardDimensions() {}
  getGridOptions() { return {columns:6,rows:3,min_columns:4,min_rows:2}; }
  getCardSize() { return 3; }

  afterLoad() {
    clearInterval(this.timer);
    if (this.isConnected) this.timer = setInterval(()=>this.render(),60000);
    this._chartKey = null;
  }

  disconnectedCallback() {
    clearInterval(this.timer);
    this.historyKey = this.lastQuery = this.priorQuery = null;
    this.requestNumber = null;
    super.disconnectedCallback();
  }

  preferences() {
    const locale = this.hass.locale || {};
    const zone = this.hass.config?.time_zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const key = [zone,locale.language,locale.number_format,locale.time_format].join("|");
    if (key === this.formatKey) return;
    this.formatKey = key;
    this.zone = zone;
    const language = locale.language || undefined;
    const numeric = {comma_decimal:"en-US",decimal_comma:"de-DE",space_comma:"fr-FR",none:"en-US",
      system:undefined};
    const lang = Object.hasOwn(numeric,locale.number_format) ? numeric[locale.number_format] : language;
    this.numbers = [0,1,2].map(d=>new Intl.NumberFormat(lang,{minimumFractionDigits:d,
      maximumFractionDigits:d,useGrouping:locale.number_format!=="none"}));
    const opts = {timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"};
    this.calendar = new Intl.DateTimeFormat("en-GB",{...opts,year:"numeric",month:"2-digit",day:"2-digit"});
    this.dayFormat = new Intl.DateTimeFormat(language,{timeZone:zone,day:"numeric",month:"short",year:"numeric"});
    this.hourFormat = new Intl.DateTimeFormat("en-GB",{timeZone:zone,hour:"2-digit",hourCycle:"h23"});
    opts.hourCycle = {"12":"h12","24":"h23"}[locale.time_format];
    const timeLang = locale.time_format==="system" ? undefined : language;
    this.clock = new Intl.DateTimeFormat(timeLang,opts);
    const axis = new Intl.DateTimeFormat(timeLang,{...opts,timeZone:"UTC"});
    this.labels = [0,12,24].map(h=>axis.format(h*3600000));
    this._chartKey = null;
  }

  powerText(kw) {
    return kw < 1 ? this.numbers[0].format(kw*1000)+" W" : this.numbers[2].format(kw)+" kW";
  }

  // Keep only the latest state at the comparison cutoff. For an outage, walk
  // backwards through unavailable states to find the last measured power.
  lookup(slot,id,end,prior) {
    if (!end || !this.canQuery()) { this[slot]=null; return; }
    const key = [id,this.zone,this.dayFormat.format(end),Math.floor(end/300000)].join("|");
    if (this[slot]?.key === key) return;
    const query = this[slot] = {key,end,pending:true};
    this.hass.callWS({type:"history/history_during_period",entity_ids:[id],
      start_time:new Date(end-(prior?1800000:86400000)).toISOString(),end_time:new Date(end).toISOString(),
      minimal_response:false,no_attributes:false}).then(result=>{
      if (this[slot]!==query) return;
      for (const row of [...(result[id]||[])].reverse()) {
        const when = timestamp(row.lu ?? row.lc ?? row.last_updated ?? row.last_changed);
        if (!Number.isFinite(when) || when>end) continue;
        if (prior && this.dayFormat.format(when)!==this.dayFormat.format(end)) break;
        const value = read({state:row.s ?? row.state,attributes:row.a ?? row.attributes},
          prior ? ENERGY_UNITS : POWER_UNITS);
        if (value!=null) {
          query.value = value;
          if (!prior) this.lastPower = {id,kw:value,when};
          break;
        }
        if (prior) break;
      }
    }).catch(()=>{}).finally(()=>{
      query.pending=false;
      if (this[slot]===query) this.render();
    });
  }

  canQuery() {
    return this.isConnected && !this.isEditorPreview() && this.hass.connected!==false && this.hass.callWS;
  }

  render() {
    if (!this.hass || !this._assetsLoaded) return;
    this.preferences();
    const now = Date.now(), id = this.config.entity;
    const power = this.stateObj();
    const gen = this.hass.states[this.config.generation_entity];
    const kw = read(power,POWER_UNITS), generated = read(gen,ENERGY_UNITS);
    const energy = n=>this.numbers[1].format(n)+" kWh";
    this.qs(".title").textContent = this.config.name || power?.attributes?.friendly_name || "Solar";
    this.qs(".card").toggleAttribute("data-producing",kw>0 && this.hass.connected!==false);
    this.qs(".card").toggleAttribute("data-offline",kw==null);
    const issue = !power ? "Sensor missing" : power.state==="unavailable" ? "Offline" :
      power.state==="unknown" ? "Awaiting data" : "Invalid reading";
    const night = kw===0 && this.hass.states["sun.sun"]?.state==="below_horizon";
    this.qs(".now").textContent = kw==null ? issue : night ? "Night · 0 W" : this.powerText(kw)+" now";
    this.qs(".generated").textContent = generated==null ? "—" : energy(generated);
    this.qs(".caption").textContent = generated==null ? "Daily total unavailable" : "generated today";

    if (this.powerId!==id) {
      this.powerId=id;
      this.lastPower=this.lastQuery=this.trend=null;
    }
    if (kw!=null) {
      this.lastQuery=null;
      this.lastPower={id,kw,when:timestamp(power.last_updated ?? power.last_changed)};
    } else if (!this.lastPower && id) this.lookup("lastQuery",id,now,false);
    const last = this.qs(".last");
    last.hidden = kw!=null || !this.lastPower;
    if (!last.hidden) {
      const {kw,when}=this.lastPower;
      const date = this.dayFormat.format(now)===this.dayFormat.format(when || now) ? "" : this.dayFormat.format(when)+" ";
      last.textContent="Last reading · "+this.powerText(kw)+(Number.isFinite(when)?" at "+date+this.clock.format(when):"");
    }
    const usage = this.qs(".comparison");
    usage.hidden = !this.config.consumption_entity;
    const used = read(this.hass.states[this.config.consumption_entity],ENERGY_UNITS);
    usage.textContent = used==null ? "Home use unavailable" : "Home used "+energy(used);
    const yesterday = this.qs(".yesterday");
    yesterday.hidden = !this.config.compare_yesterday || !this.config.generation_entity;
    if (yesterday.hidden) this.priorQuery=null;
    else {
      this.lookup("priorQuery",this.config.generation_entity,previousLocalDay(now,this.calendar),true);
      const q = this.priorQuery;
      yesterday.textContent = q?.pending ? "Loading yesterday…" : q?.value==null ? "Yesterday unavailable" :
        "Yesterday by "+this.clock.format(q.end)+" · "+energy(q.value);
    }
    this.renderChart(power,now);
  }

  // Recorder supplies hourly mean power for ordinary HA measurement sensors.
  hourlyPower(sensor) {
    if (Array.isArray(sensor?.attributes.hourly_power)) return sensor.attributes.hourly_power;
    if (!this.canQuery() || !sensor) return null;
    const now = Date.now(), zone=this.zone;
    const day = this.dayFormat.format(now);
    const unit = sensor.attributes.unit_of_measurement;
    const id = this.config.entity;
    const key = [id, unit, zone, day].join("|");
    if (this.historyKey === key && now < this.refreshAfter) return this.hourly;
    this.historyKey = key;
    this.refreshAfter = now + 300000;
    this.historyStatus = "Loading hourly trend…";
    this.hourly = this.lastHistoryKey === key ? this.hourly : null;
    const request = this.requestNumber = Symbol();
    this.hass.callWS({
      type:"recorder/statistics_during_period", statistic_ids:[id], period:"hour", types:["mean"],
      units:{power:unit}, start_time:new Date(now - 26 * 3600000).toISOString(), end_time:new Date(now).toISOString()
    }).then(result => {
      if (request !== this.requestNumber || id !== this.config.entity || this.zone!==zone) return;
      const hours = Array(24).fill(null);
      for (const row of result[id] || []) {
        const t = typeof row.start === "number" && row.start < 1e11 ? row.start * 1000 : new Date(row.start).getTime();
        if (Number.isFinite(t) && t<=now && this.dayFormat.format(t) === day && Number.isFinite(row.mean))
          hours[Number(this.hourFormat.format(t))] = row.mean;
      }
      this.historyStatus = "Collecting hourly readings";
      this.hourly = hours;
      this.lastHistoryKey = key;
      this.render();
    }).catch(() => {
      if (request !== this.requestNumber || id !== this.config.entity || this.zone!==zone) return;
      this.historyStatus = "Hourly history unavailable";
      this.hourly = null;
      this.render();
    });
    return this.hourly;
  }

  renderChart(power,now=Date.now()) {
    this.preferences();
    const chart = this.qs(".chart"), bars = this.qs(".bars");
    const factor = POWER_UNITS[String(power?.attributes?.unit_of_measurement ?? "").trim().toLowerCase()];
    const hourly = typeof factor==="number" ? this.hourlyPower(power) : null;
    let values = Array.isArray(hourly) && hourly.length === 24 && typeof factor==="number"
      ? hourly.map(v => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v * factor : null)
      : null;
    const day = this.dayFormat.format(now);
    if (values?.some(v=>v!=null)) this.trend={values,day,zone:this.zone};
    else if (read(power,POWER_UNITS)==null && this.trend?.day===day && this.trend.zone===this.zone)
      values=this.trend.values;
    const max = values ? Math.max(...values.map(v => v ?? 0)) : 0;
    const note = this.qs(".history-status");
    if (!values || !values.some(v => v != null)) {
      note.hidden = false;
      note.textContent = !factor || !power ? "Trend unavailable" : !this.hass.callWS && !Array.isArray(hourly) ? "Hourly history unavailable" : this.historyStatus || "Collecting hourly readings";
      bars.replaceChildren();
      chart.hidden = true;
      this._chartKey = null;
      return;
    }
    note.hidden = true;
    const hour = read(power,POWER_UNITS)>0 && this.hass.connected!==false ? Number(this.hourFormat.format(now)) : -1;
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
      el.toggleAttribute("data-yield", v>0);
      el.toggleAttribute("data-current", i===hour && v>0);
      el.style.height = v == null ? "0" : (max > 0 ? v / max * 100 : 0) + "%";
    });
    chart.querySelectorAll(".axis span").forEach((el,i)=>el.textContent=this.labels[i]);
    chart.setAttribute("aria-label", "Hourly average solar power, peak " + this.powerText(max));
  }
}
if (!customElements.get("jelly-solar-card")) customElements.define("jelly-solar-card",JellySolarCard);

registerCard("jelly-solar-card", "Jelly Solar Card", "Read-only solar generation now, daily generated/used energy and optional hourly generation columns.");
