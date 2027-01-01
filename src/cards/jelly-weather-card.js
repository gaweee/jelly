import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";
import { JELLY_WEATHER_ICONS } from "../generated/inline-assets.js";

/**
 * Weather Card — displays current conditions, temperature, and a
 * multi-day forecast strip with SVG candle range graphs.
 * Data comes exclusively from a HA weather.* entity.
 */

const FALLBACK_ICON = "cloudy";
const ICON_URI_CACHE = new Map();

/**
 * Conditions that don't have their own SVG file;
 * fall back to the closest match that does.
 */
const ICON_ALIAS = {
  "windy-variant": "windy",
};

/** Map HA condition string → SVG URL */
function getWeatherIconKey(condition) {
  if (typeof condition !== "string" || !condition) return FALLBACK_ICON;
  const file = ICON_ALIAS[condition] || condition;
  return Object.hasOwn(JELLY_WEATHER_ICONS, file) ? file : FALLBACK_ICON;
}

function getWeatherIconSvg(condition) {
  const key = getWeatherIconKey(condition);
  return JELLY_WEATHER_ICONS[key] || JELLY_WEATHER_ICONS[FALLBACK_ICON] || "";
}

function svgToDataUri(svg) {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function getWeatherIconUri(condition) {
  const key = getWeatherIconKey(condition);
  if (!ICON_URI_CACHE.has(key)) {
    ICON_URI_CACHE.set(key, svgToDataUri(getWeatherIconSvg(key)));
  }
  return ICON_URI_CACHE.get(key);
}

/** Humanize a HA weather condition string for display */
function humanizeCondition(condition) {
  const MAP = {
    "sunny":            "Sunny",
    "clear-night":      "Clear",
    "cloudy":           "Cloudy",
    "partlycloudy":     "Partly Cloudy",
    "rainy":            "Rainy",
    "pouring":          "Pouring",
    "snowy":            "Snowy",
    "snowy-rainy":      "Sleet",
    "fog":              "Foggy",
    "hail":             "Hail",
    "lightning":        "Thunderstorm",
    "lightning-rainy":  "Thunderstorm",
    "windy":            "Windy",
    "windy-variant":    "Windy",
    "exceptional":      "Exceptional",
  };
  if (typeof condition !== "string") return "Unknown";
  if (Object.hasOwn(MAP, condition)) return MAP[condition];
  return condition
    ? condition.charAt(0).toUpperCase() + condition.slice(1).replace(/-/g, " ")
    : "Unknown";
}

const numeric = v => {
  const n = typeof v==="number" || (typeof v==="string" && /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v.trim())) ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
function percent(value) {
  const n=numeric(value);
  return n!=null && n>=0 && n<=100 ? n : null;
}

// Date-only forecasts already name a local calendar day. Convert only instants.
function localDay(value, formatter) {
  if (typeof value!=="string") return null;
  const match=/^(\d{4}-\d{2}-\d{2})(?:T|$)/.exec(value);
  if (!match) return null;
  const date=new Date(value);
  const midnight=new Date(match[1]);
  if (!Number.isFinite(+date) || !Number.isFinite(+midnight) || midnight.toISOString().slice(0,10)!==match[1]) return null;
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? formatter.format(date) : match[1];
}

const CANDLE_HEIGHT = 60; // SVG viewport height for candle area
const CANDLE_WIDTH = 24;  // SVG viewport width per candle

if (!customElements.get("jelly-weather-card")) customElements.define(
  "jelly-weather-card",
  class JellyWeatherCard extends JellyCardBase {

    static minUnits = 2;

    /** @returns {string} Card HTML tag name */
    static get cardTag() {
      return "jelly-weather-card";
    }

    /** @returns {string[]} Preferred entity domains for this card */
    static get cardDomains() {
      return ["weather"];
    }

    /**
     * Returns schema for card editor.
     */
    static get editorSchema() {
      return (config={}) => ({
        schema:[
          {name:"entity",required:true,selector:{entity:{domain:["weather"]}}},
          {name:"name",selector:{text:{}}},
          {name:"show_humidity",selector:{boolean:{}}},
          {name:"show_feels_like",selector:{boolean:{}}},
          {name:"show_forecast",selector:{boolean:{}}},
          ...(config.show_forecast===false ? [] : [
            {name:"days",selector:{select:{mode:"dropdown",options:["3","5","7"].map(value=>({value,label:value+" days"}))}}},
            {name:"show_precip",selector:{boolean:{}}}
          ])
        ],
        labels:{entity:"Weather entity",name:"Location label (optional)",days:"Forecast length",
          show_forecast:"Show daily forecast",show_precip:"Show precipitation probability",
          show_humidity:"Show humidity",show_feels_like:"Show feels-like temperature"},
        toForm:cfg=>({days:"5",show_forecast:true,show_precip:true,...cfg})
      });
    }

    _getCardUnits() {
      return Math.max(this.config?.show_forecast===false ? 2 : 4,super._getCardUnits());
    }

    getLayoutOptions() {
      return {...super.getLayoutOptions(),grid_min_rows:this.config?.show_forecast===false ? 2 : 4};
    }

    static async getConfigElement() {
      return await JellyCardBase.getConfigElement.call(this);
    }

    static getStubConfig(hass) {
      return {
        type: "custom:jelly-weather-card",
        entity: "",
        days: "5",
        show_forecast: true,
        show_precip: true
      };
    }

    async setConfig(config) {
      this.config = { days: "5", show_forecast: true, show_precip: true, ...config };
      await this._ensureAssets();
      this._applyCardDimensions();
      this._syncForecast();
      this._updateAvailability();
      this.render();
    }

    afterLoad() {
      this.$card = this.qs(".card");
      this.$title = this.qs(".title");
      this.$status = this.qs(".status");
      this.$icon = this.qs(".icon");
      this.$value = this.qs(".value");
      this.$hilo = this.qs(".hilo");
      this.$forecast = this.qs(".forecast");

      clearInterval(this._midnight);
      if (this.isConnected) this._midnight=setInterval(()=>{
        if (this._calendar && this._calendar.format(Date.now())!==this._today) this.render();
      },60000);
      this._syncForecast();
    }

    _stopForecast() {
      const current = this._forecastSubscription;
      clearTimeout(this._retry);
      this._retry=null;
      this._delay=30000;
      this._forecastSubscription = null;
      this._forecastData = null;
      if (current) current.ready.then(stop => stop?.()).catch(() => {});
    }

    _syncForecast() {
      const entity = this.config?.entity;
      const connection = this.hass?.connection;
      if (!this.isConnected || !this.$card || !connection?.subscribeMessage ||
          this.hass.connected===false || !this.stateObj() || !entity?.startsWith("weather.") ||
          this.config.show_forecast === false || this.isEditorPreview()) {
        this._stopForecast();
        return;
      }
      const current = this._forecastSubscription;
      if (current?.entity === entity && current.connection === connection) return;
      this._stopForecast();
      const sub = this._forecastSubscription = { entity, connection };
      this._subscribe(sub);
    }

    _subscribe(sub) {
      const {entity,connection}=sub;
      // Deduplicate while HA is establishing the subscription. A late result
      // from a removed card must never replace a new entity's forecast.
      sub.ready = Promise.resolve().then(() => {
        if (sub !== this._forecastSubscription) return;
        return connection.subscribeMessage(msg => {
          if (sub !== this._forecastSubscription) return;
          this._delay=30000;
          this._forecastData = Array.isArray(msg?.forecast) ? msg.forecast : null;
          this.render();
        }, { type: "weather/subscribe_forecast", forecast_type: "daily", entity_id: entity });
      }).catch(() => {
        // Older HA versions expose the forecast as an attribute instead.
        if (sub !== this._forecastSubscription) return;
        this._forecastData=null;
        if (this.stateObj()?.attributes?.forecast?.length) return;
        this._retry=setTimeout(()=>{
          if (sub===this._forecastSubscription && this.isConnected) this._subscribe(sub);
        },this._delay);
        this._delay=Math.min(this._delay*2,300000);
        this.render();
      });
    }

    set hass(hass) {
      this._hass = hass;
      this._syncForecast();
      super.hass = hass;
    }

    get hass() { return super.hass; }

    _preferences() {
      const {locale={},config={},language}=this.hass;
      const lang=locale.language || language || undefined;
      const zone=config.time_zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
      const key=[lang,zone,locale.number_format].join("|");
      if (key===this._formatKey) return;
      this._formatKey=key;
      this._calendar=new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"});
      this._weekday=new Intl.DateTimeFormat(lang,{weekday:"short",timeZone:"UTC"});
      this._todayLabel=new Intl.RelativeTimeFormat(lang,{numeric:"auto"}).format(0,"day");
      const profile={comma_decimal:"en-US",decimal_comma:"de-DE",space_comma:"fr-FR",none:"en-US"};
      const numberLang=profile[locale.number_format] || (locale.number_format==="system" ? undefined : lang);
      this._number=new Intl.NumberFormat(numberLang,{maximumFractionDigits:0,useGrouping:false});
      this._percent=new Intl.NumberFormat(numberLang,{style:"percent",maximumFractionDigits:0});
    }

    _temperature(value) {
      const n=numeric(value);
      if (n==null) return null;
      if (this._source==="°F" && this._unit==="°C") return (n-32)*5/9;
      if (this._source==="°C" && this._unit==="°F") return n*9/5+32;
      return n;
    }

    render() {
      if (!this.config || !this.$card) return;
      const entity=this.stateObj();
      const compact=this.config.show_forecast===false;
      this.$card.toggleAttribute("data-compact",compact);
      const extra=this.qs(".extra"), note=this.qs(".note");
      extra.textContent=note.textContent="";
      const attrs=entity?.attributes || {};
      this.$status.textContent=this.config.name || attrs.friendly_name?.replace(/^weather\.\s*/i,"").replace(/\bforecast\b\s*/i,"").trim() || "";
      if (!entity || !this.config.entity?.startsWith("weather.") || ["unknown","unavailable"].includes(entity.state)) {
        this.$title.textContent=!this.config.entity ? "Select a weather entity" :
          entity?.state==="unknown" ? "Waiting for weather" : "Weather unavailable";
        this.$value.textContent=this.$hilo.textContent="";
        this.$icon.replaceChildren();
        this._currentIconKey=null;
        this.$forecast.replaceChildren();
        this._stripKey=null;
        return;
      }
      this._preferences();
      this._today=this._calendar.format(Date.now());
      const preferred=this.hass.config?.unit_system?.temperature;
      this._source=attrs.temperature_unit || preferred || "°";
      this._unit=["°C","°F"].includes(this._source) && ["°C","°F"].includes(preferred) ? preferred : this._source;
      this.$title.textContent=this.hass.formatEntityState?.(entity) || humanizeCondition(entity.state);
      this.$title.title=this.$title.textContent;
      this._loadMainIcon(entity.state);
      const temp=this._temperature(attrs.temperature);
      this.$value.textContent=temp==null ? "—" : this._number.format(temp)+this._unit;
      const details=[];
      const feels=this._temperature(attrs.apparent_temperature), humidity=percent(attrs.humidity);
      const label=(key,fallback)=>this.hass.localize?.("component.weather.entity_component._.state_attributes."+key+".name") || fallback;
      if (this.config.show_feels_like && feels!=null)
        details.push(label("apparent_temperature","Feels like")+" "+this._number.format(feels)+this._unit);
      if (this.config.show_humidity && humidity!=null)
        details.push(label("humidity","Humidity")+" "+this._percent.format(humidity/100));
      extra.textContent=details.join(" · ");
      const rows=compact ? [] : this._getForecast(attrs);
      const today=rows.find(row=>row.day===this._today);
      this.$hilo.textContent=today ? [today.high,today.low].map((v,i)=>v==null ? "" :
        (i?"↓":"↑")+this._number.format(v)+"°").filter(Boolean).join("  ") : "";
      if (!compact && !rows.length && !this.isEditorPreview()) note.textContent="Daily forecast unavailable";
      const key=JSON.stringify([rows,this._formatKey,this._today,this.config.show_precip]);
      if (this._stripKey===key) return;
      this._stripKey=key;
      this.$forecast.replaceChildren(...rows.map(row=>this._column(row,rows)));
    }

    _getForecast(attrs) {
      const raw=this._forecastData ?? attrs.forecast;
      if (!Array.isArray(raw)) return [];
      const days=new Map();
      for (const item of raw) {
        const day=localDay(item?.datetime,this._calendar);
        if (!day || day<this._today || days.has(day)) continue;
        const high=this._temperature(item.temperature ?? item.temperature_high);
        const low=this._temperature(item.templow ?? item.temperature_low);
        const inverted=high!=null && low!=null && high<low;
        days.set(day,{day,condition:item.condition,high:inverted?null:high,low:inverted?null:low,
          precip:percent(item.precipitation_probability ?? item.precip_probability)});
      }
      const count=Number(this.config.days);
      return [...days.values()].sort((a,b)=>a.day.localeCompare(b.day)).slice(0,[3,5,7].includes(count)?count:5);
    }

    _column(row,rows) {
      const {day,condition,high,low,precip}=row;
      const col=document.createElement("div");
      col.className="forecast-day";
      const today=day===this._today;
      col.toggleAttribute("data-today",today);
      col.innerHTML=`<div class="forecast-day-label"></div><img class="forecast-day-icon">
        <div class="forecast-candle-wrap"></div>
        <div class="forecast-temp-labels"><span class="forecast-high"></span><span class="forecast-low"></span></div>`;
      const dayLabel=col.querySelector(".forecast-day-label");
      dayLabel.textContent=today ? this._todayLabel : this._weekday.format(new Date(day));
      dayLabel.title=dayLabel.textContent;
      const icon=col.querySelector("img");
      icon.alt=humanizeCondition(condition);
      if (Object.hasOwn(JELLY_WEATHER_ICONS,condition) || Object.hasOwn(ICON_ALIAS,condition)) icon.src=getWeatherIconUri(condition);
      else icon.style.visibility="hidden";
      if (high!=null && low!=null) {
        const values=rows.flatMap(r=>[r.high,r.low]).filter(Number.isFinite);
        const max=Math.max(...values), min=Math.min(...values);
        const y=n=>max===min ? CANDLE_HEIGHT/2 : 4+(max-n)/(max-min)*(CANDLE_HEIGHT-8);
        const top=y(high), bottom=y(low);
        col.querySelector(".forecast-candle-wrap").innerHTML=`
          <svg class="forecast-candle-svg" viewBox="0 0 ${CANDLE_WIDTH} ${CANDLE_HEIGHT}" preserveAspectRatio="none" aria-hidden="true">
            <rect class="candle-body" x="8" y="${top}" width="8" height="${Math.max(4,bottom-top)}"/>
          </svg>`;
      }
      const degrees=v=>v==null ? "—" : this._number.format(v)+"°";
      col.querySelector(".forecast-high").textContent=degrees(high);
      col.querySelector(".forecast-low").textContent=degrees(low);
      if (this.config.show_precip!==false) {
        const rain=document.createElement("div");
        rain.className="forecast-precip";
        rain.textContent=precip==null ? "—" : this._percent.format(precip/100);
        col.append(rain);
      }
      return col;
    }

    /**
     * Fetch SVG text and inject it inline into the main icon container
     * so SMIL animations play inside shadow DOM.
     */
    _loadMainIcon(condition) {
      const key = getWeatherIconKey(condition);
      if (!this.$icon || this._currentIconKey === key) return;
      this._currentIconKey = key;
      this.$icon.innerHTML = getWeatherIconSvg(key);
    }

    // ── Cleanup ───────────────────────────────────────────────

    disconnectedCallback() {
      clearInterval(this._midnight);
      this._stopForecast();
      super.disconnectedCallback();
    }
  }
);

registerCard("jelly-weather-card", "Jelly Weather Card", "Weather forecast with condition icons and candle-style temperature range chart");
