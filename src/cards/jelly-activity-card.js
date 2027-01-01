import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";
import { activityEditor } from "../utils/activity-editor.js";
import { activityEvent } from "../utils/activity-events.js";
import { activityHistory } from "../utils/activity-history.js";
import { activityFormat } from "../utils/activity-format.js";

const DEFAULT_DOMAINS = ["light", "switch", "lock", "cover", "climate", "fan", "automation", "scene"];
const DEFAULT_BUCKETS = [
  { title:"Last 10 minutes", seconds:600 },
  { title:"Last hour", seconds:3600 },
  { title:"Last 4 hours", seconds:14400 },
  { title:"Last 24 hours", seconds:86400 },
  { title:"Older", seconds:Infinity }
];
const esc = s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/"/g,"&quot;");

function selectedIds(hass, config) {
  const states = hass.states || {};
  const areas = new Set(config.areas || []);
  const domains = new Set(config.domains ?? DEFAULT_DOMAINS);
  const ids = new Set((config.entities || []).filter(id => Object.hasOwn(states,id)));
  if (areas.size || !config.entities?.length) {
    for (const id of Object.keys(states)) {
      if (!domains.has(id.split(".")[0])) continue;
      if (areas.size) {
        const entity = hass.entities?.[id];
        const area = entity?.area_id || hass.devices?.[entity?.device_id]?.area_id;
        if (!areas.has(area)) continue;
      }
      ids.add(id);
    }
  }
  return [...ids].sort();
}

function examples(hass, config, ids) {
  const specs = {
    light:["Reading lamp","mdi:lightbulb","turned on"],
    switch:["Desk outlet","mdi:power-socket","turned off"],
    lock:["Door","mdi:lock","locked"],
    cover:["Curtains","mdi:blinds","opened"],
    climate:["Thermostat","mdi:thermostat","temperature 22° › 23°"],
    fan:["Ceiling fan","mdi:fan","turned on"],
    automation:["Evening routine","mdi:robot","ran"],
    scene:["Movie night","mdi:palette","activated"]
  };
  const explicit = (config.entities || []).filter(id => ids.includes(id));
  const byDomain = new Map(ids.map(id => [id.split(".")[0],id]));
  const sample = [...new Set([...explicit,...(config.domains ?? DEFAULT_DOMAINS).map(d => byDomain.get(d)).filter(Boolean),...ids])];
  if (!sample.length && !config.areas?.length && !config.entities?.length)
    sample.push(...(config.domains ?? DEFAULT_DOMAINS));
  return sample.slice(0,4).map((id,i) => {
    const [label,icon,verb] = specs[id.split(".")[0]] || ["Device","mdi:history","changed state"];
    const name = hass.states?.[id]?.attributes?.friendly_name || (id.includes(".") ? id : label);
    return {ts:Date.now()-[32000,180000,960000,4200000][i],icon,iconState:"on",msg:{name,verb}};
  });
}

if (!customElements.get("jelly-activity-card")) customElements.define(
  "jelly-activity-card",
  class JellyActivityCard extends JellyCardBase {
    static minUnits = 4;
    static get cardTag() { return "jelly-activity-card"; }
    static get cardDomains() { return []; }
    static get editorSchema() { return activityEditor; }
    static getStubConfig() {
      return {type:"custom:jelly-activity-card", domains:[...DEFAULT_DOMAINS],
        max_items:200, max_hours:48, refresh_interval:"30"};
    }

    async setConfig(config) {
      this._stop();
      this.config = {max_items:200, max_hours:48, refresh_interval:"30", ...config};
      this._maxItems = Math.max(0,Math.floor(Number(this.config.max_items))) || Infinity;
      this._maxHoursMs = Math.min(168,Math.max(1,Number(this.config.max_hours)||48))*3600000;
      this._buckets = this._resolveBuckets(this.config.time_buckets);
      await this._ensureAssets();
      this._applyCardDimensions();
      this._syncActivity();
      this.render();
    }

    get hass() { return this._hass; }
    set hass(hass) {
      this._hass = hass;
      if (this._assetsLoaded) this._updateAvailability();
      this._syncActivity();
    }

    afterLoad() {
      this.$title = this.qs(".title");
      this.$list = this.qs(".activity-list");
      this.$status = this.qs(".status");
      this._syncActivity();
    }

    disconnectedCallback() {
      this._stop();
      super.disconnectedCallback();
    }

    _stop() {
      clearInterval(this._timer);
      clearTimeout(this._retry);
      this._session?.stop?.();
      this._session = null;
      this._events = [];
    }

    _syncActivity() {
      const hass = this.hass;
      if (!this.config || !this.$list || !this.isConnected || !hass || hass.connected === false) {
        if (this._session) this._stop();
        return;
      }
      const preview = this.isEditorPreview();
      const locale = JSON.stringify([hass.locale,hass.language,hass.config?.time_zone]);
      const changed = this._locale !== locale;
      if (changed) {
        this._locale = locale;
        this._format = activityFormat(hass);
      }
      const ids = selectedIds(hass,this.config);
      const key = JSON.stringify([hass.user?.id,preview,ids]);
      if (this._session?.key === key && this._session.connection === hass.connection) {
        if (changed) this.render();
        return;
      }
      this._stop();
      const session = this._session = {key,connection:hass.connection,preview,ids:new Set(ids)};
      if (preview) this._events = examples(hass,this.config,ids);
      else if (ids.length) {
        const interval = Number(this.config.refresh_interval);
        if (interval > 0) this._timer = setInterval(() => this.render(),interval*1000);
        this._load(session,hass,ids);
      }
      this.render();
    }

    async _load(session,hass,ids) {
      const current = () => session === this._session;
      session.loading = true;
      session.recorded = 0;
      // Subscribe first so an update during a history request cannot fall into a gap.
      try {
        const stop = await hass.connection.subscribeEvents(evt => {
          if (!current()) return;
          const {entity_id:id,old_state:before,new_state:after} = evt.data || {};
          if (!session.ids.has(id)) return;
          const ts = Date.parse(after?.last_updated || evt.time_fired);
          const row = activityEvent(id,before,after,Number.isFinite(ts) ? ts : Date.now());
          if (row) { this._merge([row]); this.render(); }
        },"state_changed");
        if (!current()) { stop?.(); return; }
        session.stop = stop;
      } catch {
        if (!current()) return;
        session.noLive = true;
      }
      const end = Date.now();
      try {
        await activityHistory(hass,ids,end-this._maxHoursMs,end,(changes,count) => {
          session.recorded += count;
          if (!current()) return;
          const rows = [];
          for (const {entityId,oldState,newState,ts} of changes) {
            const row = activityEvent(entityId,oldState,newState,ts);
            if (row) rows.push(row);
          }
          this._merge(rows);
        },current);
      } catch {
        if (!current()) return;
        session.noHistory = true;
      }
      if (!current()) return;
      session.loading = false;
      this.render();
      if (session.noLive) this._retry = setTimeout(() => {
        if (current()) { this._stop(); this._syncActivity(); }
      },60000);
    }

    _merge(rows) {
      const unique = new Map();
      for (const row of [...this._events,...rows]) {
        unique.set(row.entityId+"|"+row.ts+"|"+row.state,row);
      }
      this._events = [...unique.values()].sort((a,b) => b.ts-a.ts || a.entityId.localeCompare(b.entityId));
      this._trim();
    }

    _trim() {
      const cutoff = Date.now()-this._maxHoursMs;
      this._events = this._events.filter(row => row.ts >= cutoff).slice(0,this._maxItems);
    }

    _resolveBuckets(custom) {
      if (!Array.isArray(custom) || !custom.length) return DEFAULT_BUCKETS;
      const b = custom.map(x => ({ title: x?.title || "Other", seconds: x?.seconds ?? Infinity }))
        .sort((a, b) => a.seconds - b.seconds);
      if (b[b.length - 1].seconds !== Infinity) b.push({ title: "Older", seconds: Infinity });
      return b;
    }

    // ─── Render ─────────────────────────────────────────

    render() {
      if (!this.$title || !this.$list || !this._events || !this.config) return;
      this.$title.textContent = this.config?.name || this.config?.title || "Recent Activity";

      const now = Date.now();
      this._trim(); // prune stale before render

      const session = this._session || {};
      this.$status.textContent = session.preview ? "Sample events" :
        [session.loading && "Loading history…",session.noHistory && "History unavailable",
          !session.loading && !session.noHistory && session.ids?.size && !session.recorded && "No history returned",
          !session.loading && !session.noHistory && session.recorded > 0 && session.recorded < session.ids.size && "Partial history",
          session.noLive && "Live updates unavailable"].filter(Boolean).join(" · ");
      if (!this._events.length) {
        this.$list.textContent = !session.ids?.size ? "No matching entities" :
          session.loading ? "" : session.noHistory || !session.recorded ? "Check Recorder coverage for the selected entities." : "No recorded activity in this period";
        return;
      }

      const html = [];
      let curBucket = -1;

      for (const ev of this._events) {
        const agoS = (now - ev.ts) / 1000;

        // Bucket separator
        const bi = this._buckets.findIndex(b => agoS <= b.seconds);
        if (bi !== curBucket) {
          curBucket = bi;
          html.push(`<div class="time-separator"><span class="sep-label">${esc(this._buckets[bi]?.title || "Older")}</span><div class="sep-line"></div></div>`);
        }

        const m = ev.msg;
        const iconDs = ev.iconState ? ` data-state="${esc(ev.iconState)}"` : "";
        const ds = m.accent ? ` data-state="${esc(m.accent)}"` : "";

        // Build message HTML
        // - entity name: <strong> wrapped
        // - toggle on/off: "turned on/off" with .val accent=on
        // - attr diffs: "param from › to" with .param + .val accent=setting
        // - plain: "entity verb"
        let msgHtml;
        if (m.toggle) {
          msgHtml = `<strong class="entity-name">${esc(m.name)}</strong> turned <span class="val"${ds}>${esc(m.toggle)}</span>`;
        } else if (m.param && m.from !== undefined) {
          msgHtml = `<strong class="entity-name">${esc(m.name)}</strong> <span class="param"${ds}>${esc(m.param)}</span> <span class="val"${ds}>${esc(m.from)} › ${esc(m.to)}</span>`;
        } else {
          msgHtml = `<strong class="entity-name">${esc(m.name)}</strong> ${esc(m.verb)}`;
        }

        html.push(
          `<div class="activity-row"${iconDs}>` +
            `<div class="timeline-rail"></div>` +
            `<div class="activity-icon"><ha-icon icon="${esc(ev.icon)}"></ha-icon></div>` +
            `<div class="activity-body">` +
              `<span class="timestamp">${esc(this._format(ev.ts, now))}</span>` +
              `<span class="message">${msgHtml}</span>` +
            `</div>` +
          `</div>`
        );
      }

      this.$list.innerHTML = html.join("");

      // Rail caps
      const rows = this.$list.querySelectorAll(".activity-row");
      if (rows.length) {
        rows[0].classList.add("first-row");
        rows[rows.length - 1].classList.add("last-row");
      }
    }
  }
);

registerCard("jelly-activity-card", "Jelly Activity Card", "Scrollable timeline of recent smart home activity events");
