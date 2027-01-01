import { registerCard } from "../register.js";
import "./jelly-curtain-editor.js";
import JellyCardBase from "../jelly-base.js";

// Jelly presents percent closed. Home Assistant uses percent open.
// Explicit modes take priority. Older cards retain their layer ordering.
const ROLE_ALIASES = { outer: "day", day: "day", inner: "night", night: "night" };
/** Resolve a layer's role: explicit role first, then legacy name alias. */
function resolveRole(layer) {
  const role = String(layer?.role ?? "").trim().toLowerCase();
  if (role === "day" || role === "night") return role;
  return ROLE_ALIASES[String(layer?.name ?? "").trim().toLowerCase()] || null;
}

// cover supported_features bits
const SF_OPEN = 1;
const SF_CLOSE = 2;
const SF_SET_POSITION = 4;
const SF_STOP = 8;
const SF_SET_TILT_POSITION = 128;

/**
 * Inline SVG icon for a cover set + closure level.
 * mdi has open/closed curtains and shades but no "partial" variant,
 * so all six are drawn here to keep the three states consistent.
 * @param {"curtain"|"blind"|"venetian"} set
 * @param {"open"|"partial"|"closed"} level
 * @returns {string}
 */
export function coverIconSvg(set, level) {
  const attrs = `viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;

  if (set === "blind" || set === "venetian") {
    const h = { open: 2, partial: 8, closed: 15 }[level];
    const bottom = 5 + h;
    let slats = "";
    for (let y = 8; set === "venetian" && y < bottom - 1; y += 3) {
      slats += `<line x1="5" y1="${y}" x2="19" y2="${y}" stroke-width="1" opacity="0.6"/>`;
    }
    return `<svg ${attrs}>
      <rect x="2" y="2" width="20" height="3" rx="1.5"/>
      <path d="M3.5 5 V${bottom} M20.5 5 V${bottom}"/>
      ${slats}
      <line x1="3" y1="${bottom}" x2="21" y2="${bottom}" stroke-width="2.2"/>
      <circle cx="12" cy="${bottom + 2}" r="0.9" fill="currentColor" stroke="none"/>
    </svg>`;
  }

  // Curtain — two side drapes hanging from a rod
  const w = { open: 3.2, partial: 6, closed: 9.4 }[level];
  const lx = 2 + w;           // left drape inner edge
  const rx = 22 - w;          // right drape inner edge
  const folds = (x0, x1) => {
    if (x1 - x0 < 5) return "";
    const mid = (x0 + x1) / 2;
    return `<line x1="${mid}" y1="6" x2="${mid}" y2="20" stroke-width="1" opacity="0.6"/>`;
  };
  return `<svg ${attrs}>
    <line x1="1.5" y1="3" x2="22.5" y2="3" stroke-width="2"/>
    <path d="M2.5 4.5 H${lx} V21 H2.5 Z"/>
    <path d="M${rx} 4.5 H21.5 V21 H${rx} Z"/>
    ${folds(2.5, lx)}${folds(rx, 21.5)}
  </svg>`;
}

if (!customElements.get("jelly-curtain-card")) customElements.define(
  "jelly-curtain-card",
  class JellyCurtainCard extends JellyCardBase {

    static minUnits = 2;

    static get cardTag() { return "jelly-curtain-card"; }

    static get cardDomains() { return ["cover"]; }

    /* ── Editor: managed layers list ── */

    static async getConfigElement() {
      return document.createElement("jelly-curtain-editor");
    }

    static getStubConfig() {
      return {type:"custom:jelly-curtain-card",mode:"single",icon_set:"auto"};
    }

    async setConfig(config) {
      if (!config) throw Error("Missing cover configuration");
      this.config = {...config};
      const layered = config.mode === "layered" || (!config.mode && config.layers?.length);
      const rows = layered ? config.layers || [] : [{entity:config.entity}];
      const seen = new Set();
      this._rows = [];
      for (const raw of rows) {
        const row = typeof raw === "string" ? {entity:raw} : raw;
        if (!/^cover\.[a-z0-9_]+$/.test(row?.entity) || seen.has(row.entity)) continue;
        seen.add(row.entity);
        this._rows.push({...row,role:resolveRole(row)});
      }
      this._samples = new Map();
      if (!this._rows.length && this.isEditorPreview()) {
        const examples=layered ? ["Day","Night"] : ["Curtain"];
        for (const [i,name] of examples.entries()) {
          const entity="sample."+i;
          this._rows.push({entity,name});
          this._samples.set(entity,{entity_id:entity,state:"open",attributes:{
            current_position:i?20:70,current_tilt_position:50,
            supported_features:15 | (config.icon_set==="venetian" || config.slat_control ? SF_SET_TILT_POSITION:0)
          }});
        }
      }
      const initial = this._rows[Number(config.default_layer)] || this._rows[0];
      this._selection = new Set(initial ? [initial.entity] : []);
      this._motion = new Map();
      this._drag = null;
      this._dirty = true;
      await this._ensureAssets();
      this.render();
    }

    _applyCardDimensions() {}
    getLayoutOptions() {
      return {grid_columns:4,grid_min_columns:2,grid_rows:2,grid_min_rows:2};
    }
    getCardSize() { return 2; }

    afterLoad() {
      this._dirty = true;
      for (const key of ["card","title","status","layers","presets","height","tilt","sliders"]) {
        this["$"+key] = this.qs("."+key);
      }
      this.$icon = this.qs(".cover-icon");
      this.$stop = this.qs(".stop-all");
      this.$stop.onclick = () => this._stop();
      this.$position = this.qs(".position-slider");
      this.$angle = this.qs(".tilt-slider");
      for (const input of [this.$position,this.$angle]) {
        input.oninput = () => {
          this._drag = input;
          this._showValue(input);
        };
        input.onpointercancel = input.onblur = () => {
          this._drag = null;
          this.render();
        };
        input.onchange = () => {
          const value = input.valueAsNumber;
          this._drag = null;
          this._move(value,input === this.$angle);
          this.render();
        };
      }
    }

    disconnectedCallback() {
      clearTimeout(this._expiry);
      this._motion?.clear();
      super.disconnectedCallback();
    }

    _state(id) {
      if (this._samples.has(id)) return this.isEditorPreview()?this._samples.get(id):null;
      return this.stateObj(id);
    }

    _available(s) {
      return s && !["unavailable","unknown"].includes(s.state) &&
        !["gate","garage","door"].includes(s.attributes.device_class);
    }

    _moving(id) {
      const s = this._state(id);
      if (!this._available(s)) return false;
      const intent = this._motion.get(id);
      if (intent && (Date.now() >= intent.until ||
           (s!==intent.previous && (s.attributes.current_position===intent.position ||
             ["opening","closing"].includes(s.state) || (intent.position===0 && s.state==="closed"))))) {
        this._motion.delete(id);
      }
      return this._motion.has(id) || ["opening","closing"].includes(s.state);
    }

    _stoppable() {
      return this._rows.map(r=>r.entity).filter(id=>this._moving(id) &&
        (this._state(id).attributes.supported_features & SF_STOP));
    }

    _stop() {
      const ids = this._stoppable();
      if (!ids.length || this.isEditorPreview() || !this.isConnected || this._samples.size) return;
      this._send("stop_cover",ids,{});
    }

    _groups(value,tilt=false) {
      const groups = new Map();
      if (!Number.isInteger(value) || value<0 || value>100) return groups;
      for (const id of this._selection) {
        const s = this._state(id);
        if (!this._available(s)) return new Map();
        const a = s.attributes;
        const flags = a.supported_features || 0;
        let action;
        if (tilt) {
          if (!(flags & SF_SET_TILT_POSITION) || this._moving(id) ||
              a.current_position===100 || !Number.isFinite(a.current_tilt_position) ||
              this.config.slat_control===false) return new Map();
          action="set_cover_tilt_position";
        } else if (value===0 && flags & SF_OPEN) action="open_cover";
        else if (value===100 && flags & SF_CLOSE) action="close_cover";
        else if (flags & SF_SET_POSITION) action="set_cover_position";
        else return new Map();
        if (!groups.has(action)) groups.set(action,[]);
        groups.get(action).push(id);
      }
      return groups;
    }

    _send(service,ids,extra) {
      const entity_id = ids.length===1 ? ids[0] : ids;
      const context=this._motion;
      const intents=new Map();
      if (service!=="stop_cover" && service!=="set_cover_tilt_position") {
        const position = extra.position ?? (service==="open_cover"?100:0);
        for (const id of ids) {
          const previous=this._state(id);
          if (previous.attributes.current_position===position && !this._moving(id)) continue;
          const intent={previous,position,until:Date.now()+30000};
          context.set(id,intent);
          intents.set(id,intent);
        }
        clearTimeout(this._expiry);
        this._expiry=setTimeout(()=>this.render(),30050);
      }
      Promise.resolve(this.callService("cover",service,{entity_id,...extra})).then(()=>{
        if (context!==this._motion || !this.isConnected) return;
        if (service==="stop_cover") for (const id of ids) context.delete(id);
        this.render();
      }).catch(()=>{
        if (context!==this._motion || !this.isConnected) return;
        for (const [id,intent] of intents) if (context.get(id)===intent) context.delete(id);
        this.render();
        this.$status.textContent="Command failed";
      });
    }

    _move(value,tilt=false) {
      if (this.isEditorPreview()) {
        if (this._samples.size && this._groups(value,tilt).size) {
          for (const id of this._selection) {
            const attrs=this._samples.get(id).attributes;
            if (tilt) attrs.current_tilt_position=value;
            else attrs.current_position=100-value;
          }
          this.render();
        }
        return;
      }
      if (this.hass?.connected===false || !this.isConnected || this._samples.size) return;
      for (const [service,ids] of this._groups(value,tilt)) {
        const extra = tilt ? {tilt_position:value} : service==="set_cover_position" ? {position:100-value} : {};
        this._send(service,ids,extra);
      }
      this.render();
    }

    _buildControls() {
      this._dirty=false;
      const multi=this._rows.length>1;
      this.$card.toggleAttribute("data-multi",multi);
      this.$layers.replaceChildren();
      const chip=(label,id)=>{
        const b=document.createElement("button");
        b.type="button";
        b.className="layer-chip";
        b.textContent=label;
        if (id) b.dataset.entity=id;
        else b.dataset.all="true";
        b.onclick=()=>{
          this._selection=new Set(id ? [id] : this._rows.map(r=>r.entity));
          this._drag=null;
          this.render();
        };
        this.$layers.append(b);
      };
      if (multi) {
        this._rows.forEach((row,i)=>chip(row.name || (row.role==="day"?"Day":row.role==="night"?"Night":"Layer "+(i+1)),row.entity));
        chip(this._rows.length===2?"Both":"All","");
      }
      const raw=Array.isArray(this.config.presets)?this.config.presets:[50];
      const middle=[...new Set(raw.map(Number).filter(n=>Number.isInteger(n)&&n>0&&n<100))].slice(0,3).sort((a,b)=>a-b);
      this.$presets.replaceChildren();
      for (const target of [0,...middle,100]) {
        const button=document.createElement("button");
        button.type="button";
        button.dataset.closed=String(target);
        button.className="preset"+(multi?" lbtn":"");
        if (target===0 || target===100) {
          button.dataset.act=target===0?"open":"close";
          button.classList.add("ctl-"+button.dataset.act);
        }
        button.textContent=target===0?"Open":target===100?"Closed":target===50?"Half":target+"%";
        button.title=target+"% closed";
        button.onclick=()=>this._move(target);
        this.$presets.append(button);
      }
    }

    _showValue(input) {
      input.dataset.mixed="false";
      input.style.setProperty("--level",input.value+"%");
      const text=input===this.$angle ? "Tilt "+input.value+"%" : input.value+"% closed";
      input.setAttribute("aria-valuetext",text);
      this.$status.textContent=text;
    }

    render() {
      if (!this.$card || !this.config || !this.hass || !this._rows) return;
      if (this._dirty) this._buildControls();
      const selected=[...this._selection];
      const states=selected.map(id=>this._state(id));
      const sample=this.isEditorPreview() && this._samples.size>0;
      const available=states.length>0 && states.every(s=>this._available(s));
      const moving=selected.some(id=>this._moving(id));
      const stop=this._stoppable();
      this.$stop.hidden=!stop.length;
      this.$stop.title="Stop moving covers on this card";
      this.$stop.textContent=stop.length>1?"Stop all":"Stop";
      this.$card.toggleAttribute("data-stopping",!!stop.length);
      for (const chip of this.$layers.children) {
        const active=selected.length>1 ? !chip.dataset.entity : selected.includes(chip.dataset.entity);
        chip.dataset.active=String(active);
        chip.setAttribute("aria-pressed",String(active));
      }
      const position=s=>{
        const pos=s.attributes.current_position;
        if (Number.isFinite(pos) && pos>=0 && pos<=100) return Math.round(100-pos);
        return s.state==="closed"?100:s.state==="open"?0:null;
      };
      const allSame=values=>values.length && values.every(x=>x===values[0]) ? values[0] : null;
      const values=available?states.map(position):[];
      const closed=allSame(values);
      const tiltSupport=available && this.config.slat_control!==false &&
        states.every(s=>s.attributes.supported_features & SF_SET_TILT_POSITION);
      const attrs=states[0]?.attributes || {};
      const type=this.config.icon_set || "auto";
      const venetian=type==="venetian" || (type==="auto" && (tiltSupport || sample && this.config.slat_control));
      const blind=venetian || type==="blind" || (type==="auto" && ["blind","shade","shutter"].includes(attrs.device_class));
      const level=closed===0?"open":closed===100?"closed":"partial";
      const key=String(blind)+String(venetian)+level;
      if (key!==this._iconKey) {
        this._iconKey=key;
        this.$icon.innerHTML=coverIconSvg(venetian?"venetian":blind?"blind":"curtain",level);
      }
      this.$card.dataset.state=closed>0?"on":"off";
      this.$title.textContent=this.config.name || (this._rows.length>1?"Curtains":attrs.friendly_name) ||
        (venetian?"Venetian blind":blind?"Roller blind":"Curtain");
      const tilt=tiltSupport?allSame(states.map(s=>s.attributes.current_tilt_position)):null;
      const showTilt=tiltSupport || (sample && venetian);
      this.$tilt.hidden=!showTilt;
      this.$angle.disabled=!showTilt || !this._groups(50,true).size;
      this.$height.hidden=!sample && !this._groups(50).size;
      this.$position.disabled=this.$height.hidden;
      this.$sliders.hidden=this.$height.hidden && !showTilt;
      const description=closed===100?"Closed":closed===0?"Open":closed+"% closed";
      const missing=selected.filter(id=>!this._available(this._state(id)));
      const missingRow=this._rows.find(row=>row.entity===missing[0]);
      const missingName=missingRow?.name || (missingRow?.role==="day"?"Day":missingRow?.role==="night"?"Night":"");
      const problem=missing.length===1 && missingName ? missingName+" offline" : "Unavailable";
      this.$status.textContent=sample?"Sample · "+(closed===null?"Mixed":description):
        !states.length?"Choose a cover":!available?problem:
        moving?"Moving":values.includes(null)?"Position unknown":closed==null?values.map(v=>v+"%").join(" / ")+" closed":
        description+(showTilt && !this.$angle.disabled && Number.isFinite(tilt)?" · Tilt "+tilt+"%":"");
      for (const [input,value] of [[this.$position,closed],[this.$angle,tilt]]) {
        if (this._drag===input) { this._showValue(input); continue; }
        input.dataset.mixed=String(!Number.isFinite(value));
        input.value=Number.isFinite(value)?value:50;
        input.style.setProperty("--level",input.value+"%");
        input.setAttribute("aria-valuetext",Number.isFinite(value)?value+"%":"No common position");
      }
      for (const b of this.$presets.children) {
        const target=Number(b.dataset.closed);
        b.disabled=!sample && !this._groups(target).size;
        b.dataset.active=String(!moving && closed!=null && closed===target);
      }
    }
  }
);
registerCard("jelly-curtain-card","Jelly Curtain Card","Curtains, roller and Venetian blinds with adjustable positions and selectable layers.");
