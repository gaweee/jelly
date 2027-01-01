import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";

const FEATURES = { start:8192, pause:4, return_to_base:16 };
const LABELS = {cleaning:"Running",docked:"Docked",paused:"Paused",returning:"Returning home",idle:"Idle",error:"Error",unavailable:"Unavailable",unknown:"Unknown"};

class JellyVacuumCard extends JellyCardBase {
  static get cardTag() { return "jelly-vacuum-card"; }
  static get cardDomains() { return ["vacuum"]; }
  static get editorSchema() {
    return {schema:[
      {name:"entity",required:true,selector:{entity:{domain:"vacuum"}}},
      {name:"name",selector:{text:{}}},
      {name:"image",selector:{text:{}}},
      {name:"battery_entity",selector:{entity:{domain:"sensor",device_class:"battery"}}}
    ],labels:{name:"Display name",image:"Image URL",battery_entity:"Battery sensor (optional)"}};
  }
  static getStubConfig(hass) {
    return {type:"custom:jelly-vacuum-card",entity:Object.keys(hass?.states || {}).find(id=>id.startsWith("vacuum.")) || ""};
  }
  _applyCardDimensions() {}
  getGridOptions() { return {columns:6,rows:3,min_columns:4,min_rows:3}; }
  getCardSize() { return 3; }

  afterLoad() {
    const run=()=>this.send(this.stateObj()?.state==="cleaning" ? "pause" : "start");
    this.qs(".run").onclick=run;
    this.qs(".home").onclick=()=>this.send("return_to_base");
    this.qs("img").onerror=()=>{
      this.qs("img").hidden=true;
      this.qs(".photo ha-icon").hidden=false;
    };
  }

  async send(service) {
    if (this.pending || !this.allowed(service)) return;
    this.pending=true;
    this.failure="";
    this.render();
    try { await this.callService("vacuum",service,{entity_id:this.config.entity}); }
    catch { this.failure="Command failed"; }
    finally { this.pending=false; this.render(); }
  }

  allowed(service) {
    const s=this.stateObj();
    if (!s || ["unknown","unavailable","error"].includes(s.state)) return false;
    if (service==="return_to_base" && ["returning","docked"].includes(s.state)) return false;
    return Boolean(s.attributes.supported_features & FEATURES[service]);
  }

  render() {
    if (!this.hass || !this._assetsLoaded) return;
    const s=this.stateObj(), state=s?.state || "unavailable";
    const active=state==="cleaning", action=active ? "Pause" : "Run";
    this.qs(".card").dataset.state=active ? "on" : "off";
    this.qs(".title").textContent=this.config.name || s?.attributes.friendly_name || "Robo vacuum";
    this.qs(".status").textContent=this.failure || LABELS[state] || state;
    const image=this.config.image || s?.attributes.entity_picture || "";
    if (image!==this.imageUrl) {
      this.imageUrl=image;
      const img=this.qs("img");
      img.hidden=!image;
      this.qs(".photo ha-icon").hidden=Boolean(image);
      if (image) img.src=image;
      else img.removeAttribute("src");
    }
    const reading=this.config.battery_entity ? this.stateObj(this.config.battery_entity)?.state : s?.attributes.battery_level;
    const level=Number(reading);
    const valid=reading!=null && String(reading).trim()!=="" && Number.isFinite(level) && level>=0 && level<=100;
    this.qs(".battery").hidden=!valid;
    this.qs(".battery span").textContent=valid ? Math.round(level)+"%" : "";
    this.qs(".battery").setAttribute("aria-label", "Battery "+this.qs(".battery span").textContent);
    this.qs(".run span").textContent=action;
    this.qs(".run ha-icon").setAttribute("icon",active ? "mdi:pause" : "mdi:play");
    this.qs(".run").disabled=Boolean(this.pending)||!this.allowed(active?"pause":"start");
    this.qs(".home").disabled=Boolean(this.pending)||!this.allowed("return_to_base");
  }
}
if (!customElements.get("jelly-vacuum-card")) customElements.define("jelly-vacuum-card",JellyVacuumCard);

registerCard("jelly-vacuum-card", "Jelly Vacuum Card", "Robot vacuum with Run/Pause, Go home, status and optional battery sensor.");
