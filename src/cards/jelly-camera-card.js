import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";
import JellyCameraDialog from "./jelly-camera-dialog.js";
import { cameraSample } from "../utils/camera-sample.js";

const positions = ["center","top","bottom","left","right","left top","right top","left bottom","right bottom"];
const defaults = { refresh_interval:"10", fit:"cover", position:"center", show_name:true, show_timestamp:true, tap_action:"live" };
const cameraIds = cfg => [...new Set([cfg.entity,...(Array.isArray(cfg.cameras) ? cfg.cameras : [])])]
  .filter(id => typeof id === "string" && /^camera\.[a-z0-9_]+$/.test(id));
const dropdown = opts => ({select:{mode:"dropdown",options:Object.entries(opts).map(([value,label])=>({value,label}))}});
const unavailable = entity => !entity || ["unknown","unavailable","off"].includes(entity.state);

function editor(cfg) {
  const schema = [], labels = {};
  const field = (name,label,selector) => { schema.push({name,selector}); labels[name]=label; };
  field("entity","Default camera",{entity:{domain:"camera"}});
  field("name","Default camera name (optional)",{text:{}});
  field("cameras","Additional cameras",{entity:{domain:"camera",multiple:true}});
  const extras = cameraIds(cfg).filter(id=>id!==cfg.entity);
  const key = id => "alias_"+id.slice(7);
  for (const id of extras) field(key(id),"Name for "+id.slice(7).replaceAll("_"," ")+" (optional)",{text:{}});
  field("refresh_interval","Snapshot refresh",dropdown({0:"Manual",5:"5 seconds",10:"10 seconds",15:"15 seconds",30:"30 seconds",60:"1 minute"}));
  field("tap_action","Tap the picture",dropdown({live:"Open live view", "more-info":"Open camera details",none:"Do nothing"}));
  field("fit","Framing",dropdown({cover:"Fill and crop",contain:"Fit entire image"}));
  field("position","Image position",dropdown(Object.fromEntries(positions.map(p=>[p,p[0].toUpperCase()+p.slice(1)]))));
  field("show_name","Show camera name",{boolean:{}});
  field("show_timestamp","Show last update",{boolean:{}});
  return {schema,labels,
    toForm(config) {
      const data={...defaults,...config};
      for (const id of extras) data[key(id)]=config.names?.[id] || "";
      return data;
    },
    fromForm(config,data) {
      const next={...config};
      for (const name of ["entity","cameras","name",...Object.keys(defaults)]) {
        if (data[name]==null || data[name]==="") delete next[name];
        else next[name]=data[name];
      }
      const names={};
      for (const id of cameraIds(next)) {
        if (id===next.entity) continue;
        const name=data[key(id)]?.trim();
        if (name) names[id]=name;
      }
      if (Object.keys(names).length) next.names=names;
      else delete next.names;
      return next;
    }
  };
}

if (!customElements.get("jelly-camera-card")) customElements.define(
  "jelly-camera-card", class JellyCameraCard extends JellyCardBase {
    static minUnits = 2;
    static get cardTag() { return "jelly-camera-card"; }
    static get cardDomains() { return ["camera"]; }
    static get editorSchema() { return editor; }
    static get requiresEntity() { return true; }
    static getStubConfig(hass) { return {...super.getStubConfig(hass),...defaults}; }
    _applyCardDimensions() {}

    async setConfig(config) {
      this._dialog?.remove();
      this._selected=config.entity;
      this._clearFrame();
      await super.setConfig({...defaults,...config});
    }

    afterLoad() {
      for (const name of ["card","view","refresh","identity","status","timestamp","sample"]) this[name]=this.qs("."+name);
      this.picture=this.qs(".camera-image");
      this.label=this.qs(".rec-label");
      this.dot=this.qs(".rec-dot");
      this.select=this.qs(".camera-select");
      this.select.onchange=()=>this._choose(this.select.value);
      this.refresh.onclick=()=>{ if (this._active()) this._load(); };
      this.view.onclick=()=>this._open();
      this._visible=typeof IntersectionObserver==="undefined";
      this._visibility=()=>{
        if (document.hidden) this._dialog?.remove();
        this.render();
      };
      document.addEventListener("visibilitychange",this._visibility);
      if (typeof IntersectionObserver!=="undefined") {
        this._observer=new IntersectionObserver(entries=>{
          this._visible=entries.at(-1).isIntersecting;
          this.render();
        });
        this._observer.observe(this);
      }
    }

    _choose(id) {
      if (id===this._selected || !cameraIds(this.config).includes(id)) return;
      this._clearFrame();
      this._selected=id;
      this.render();
    }

    _active() {
      return this.isConnected && this._visible && !document.hidden && !this._dialog &&
        !this.isEditorPreview() && this.hass?.connected!==false && !!this.config.entity &&
        !unavailable(this.stateObj(this._selected));
    }

    render() {
      if (!this.card || !this.config || !this.hass || !this.isConnected) return;
      const ids=cameraIds(this.config);
      if (!ids.includes(this._selected)) this._selected=ids[0];
      const id=this._selected;
      if (this._user!==this.hass.user?.id) {
        this._user=this.hass.user?.id;
        this._clearFrame();
        this._dialog?.remove();
      }
      const entity=this.stateObj(id);
      const preview=this.isEditorPreview();
      this._cameras=ids.map(id=>({id,name:(id===this.config.entity ? this.config.name : this.config.names?.[id]) ||
        this.stateObj(id)?.attributes.friendly_name || id}));
      const signature=JSON.stringify(this._cameras);
      if (signature!==this._signature) {
        this._signature=signature;
        this.select.replaceChildren(...this._cameras.map(c=>new Option(c.name,c.id)));
      }
      this.select.value=id || "";
      this.select.classList.toggle("compact",!this.config.show_name);
      this.select.title=this.select.selectedOptions[0]?.text || "Choose camera";

      this.select.hidden=ids.length<2;
      const title=this._cameras.find(c=>c.id===id)?.name || "Camera";
      this.label.textContent=title;
      this.label.hidden=!this.select.hidden || !this.config.show_name;
      this.dot.hidden=preview || entity?.state!=="recording";
      this.identity.hidden=this.label.hidden && this.select.hidden && this.dot.hidden;
      this.sample.hidden=!preview;
      this.refresh.hidden=preview || unavailable(entity);
      this.view.hidden=this.config.tap_action==="none";
      this.view.disabled=preview || this.config.tap_action==="none" || !id ||
        (unavailable(entity) && this.config.tap_action!=="more-info");
      this.view.setAttribute("aria-label",(this.config.tap_action==="more-info"?"Details for ":"Live view of ")+title);
      this._style(this.picture);
      if (preview) {
        this._cancel();
        if (this._sampleIndex!==ids.indexOf(id)) {
          this._sampleIndex=ids.indexOf(id);
          this.picture.src=cameraSample(Math.max(0,this._sampleIndex));
        }
        this.picture.hidden=false;
        this.status.textContent="";
        this._updated ||= Date.now();
        this._stamp();
        return;
      }
      if (this._sampleIndex!==undefined) this._clearFrame();
      this._dialog?.updateHass(this.hass);
      if (unavailable(entity) || !this.config.entity || this.hass.connected===false) {
        this._clearFrame();
        this.card.dataset.state="unavailable";
        this.status.textContent=entity?.state==="off"?"Camera off":"Camera unavailable";
        return;
      }
      if (!this._active()) { this._cancel(); return; }
      const manual=Number(this.config.refresh_interval)===0;
      const key=[this.hass.user?.id,id,manual?"manual":entity.attributes.access_token,this.config.refresh_interval].join("|");
      if (this._key!==key) {
        this._key=key;
        this._load();
      }
      this._stamp();
    }

    _style(img) {
      img.style.objectFit=this.config.fit==="contain"?"contain":"cover";
      img.style.objectPosition=positions.includes(this.config.position)?this.config.position:"center";
    }

    _stamp() {
      const stale=this.card.dataset.state==="stale";
      if (!this._updated || (!this.config.show_timestamp && !stale)) { this.timestamp.textContent=""; return; }
      const locale=this.hass.locale || {};
      const lang=locale.time_format==="system"?undefined:locale.language || this.hass.language;
      const timeZone=locale.time_zone==="local"?undefined:this.hass.config?.time_zone;
      const key=JSON.stringify([lang,timeZone,locale.time_format]);
      if (this._clockKey!==key) {
        this._clockKey=key;
        this._clock=new Intl.DateTimeFormat(lang,{timeZone,hour:"numeric",minute:"2-digit",second:"2-digit",
        hourCycle:({"12":"h12","24":"h23"})[locale.time_format]});
      }
      this.timestamp.textContent="Last updated "+this._clock.format(this._updated);
      if (stale) {
        const seconds=Math.max(0,Math.floor((Date.now()-this._updated)/1000));
        this.timestamp.textContent+=" · "+(seconds<60?seconds+"s":Math.floor(seconds/60)+"m")+" ago";
      }
    }

    _cancel() {
      clearTimeout(this._timer);
      clearTimeout(this._timeout);
      clearInterval(this._age);
      this._key=null;
      if (this._pending) {
        this._pending.onload=this._pending.onerror=null;
        this._pending.removeAttribute("src");
        this._pending=null;
      }
    }

    _clearFrame() {
      this._cancel();
      this._sampleIndex=undefined;
      this._updated=null;
      if (this.picture) {
        this.picture.hidden=true;
        this.picture.removeAttribute("src");
        this.timestamp.textContent=this.status.textContent="";
        this.card.dataset.state="idle";
      }
    }

    _load() {
      if (!this._active() || this._pending) return;
      clearTimeout(this._timer);
      const id=this._selected;
      const token=this.stateObj(id).attributes.access_token;
      const img=this._pending=new Image();
      img.alt="";
      img.className="camera-image";
      this._style(img);
      if (!this._updated) this.status.textContent="Loading snapshot…";
      const finish=ok=>{
        if (this._pending!==img) return;
        this._pending=null;
        clearTimeout(this._timeout);
        clearInterval(this._age);
        img.onload=img.onerror=null;
        if (!ok) img.removeAttribute("src");
        if (!this._active() || id!==this._selected) return;
        if (ok) {
          this.picture.replaceWith(img);
          this.picture=img;
          this._updated=Date.now();
          this.card.dataset.state="ready";
          this.status.textContent="";
        } else {
          this.card.dataset.state=this._updated?"stale":"error";
          this.status.textContent=this._updated?"Stale image · Refresh failed":"Snapshot unavailable";
          if (this._updated) this._age=setInterval(()=>this._stamp(),1000);
        }
        this._stamp();
        const seconds=Number(this.config.refresh_interval);
        if (seconds>0) this._timer=setTimeout(()=>this._load(),Math.max(5,seconds)*1000);
      };
      img.onload=()=>finish(true);
      img.onerror=()=>finish(false);
      this._timeout=setTimeout(()=>finish(false),15000);
      const query=new URLSearchParams({t:String(Date.now())});
      if (token) query.set("token",token);
      img.src="/api/camera_proxy/"+id+"?"+query;
    }

    _open() {
      if (!this._active() && this.config.tap_action!=="more-info") return;
      if (this.isEditorPreview() || this.view.disabled) return;
      if (this.config.tap_action==="more-info") {
        this.dispatchEvent(new CustomEvent("hass-more-info",{detail:{entityId:this._selected},bubbles:true,composed:true}));
      } else if (this.config.tap_action==="live") {
        this._cancel();
        this._dialog=JellyCameraDialog.open({hass:this.hass,entityId:this._selected,title:this.label.textContent,
          cameras:this._cameras,onSelect:id=>this._choose(id),onClose:()=>{this._dialog=null;this.render();}});
      }
    }

    disconnectedCallback() {
      this._observer?.disconnect();
      document.removeEventListener("visibilitychange",this._visibility);
      this._dialog?.remove();
      this._clearFrame();
      super.disconnectedCallback();
    }
  }
);
registerCard("jelly-camera-card","Jelly Camera Card","Switch between camera snapshots and open the selected live view.");
