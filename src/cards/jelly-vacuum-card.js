import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";

const imageId = image => typeof image==="string" ? image : image?.media_content_id;
const FEATURES = { start:8192, pause:4, return_to_base:16 };
const LABELS = {cleaning:"Running",docked:"Docked",paused:"Paused",returning:"Returning home",idle:"Idle",error:"Error",unavailable:"Unavailable",unknown:"Unknown"};

class JellyVacuumCard extends JellyCardBase {
  static get cardTag() { return "jelly-vacuum-card"; }
  static get cardDomains() { return ["vacuum"]; }
  static get editorSchema() {
    return () => ({schema:[
      {name:"entity",required:true,selector:{entity:{domain:"vacuum"}}},
      {name:"name",selector:{text:{}}},
      {name:"image",selector:{media:{accept:["image/*"],image_upload:true,hide_content_type:true}}},
      {name:"battery_entity",selector:{entity:{domain:"sensor",device_class:"battery"}}}
    ],labels:{entity:"Vacuum",name:"Display name",image:"Device image (optional)",battery_entity:"Battery sensor (optional)"},
      toForm:cfg=>({...cfg,image:typeof cfg.image==="string" ? {media_content_id:cfg.image} : cfg.image}),
      fromForm:(cfg,data)=>{
        const next={...cfg,...data,image:imageId(data.image)};
        for (const key of ["entity","name","image","battery_entity","card_units"])
          if (next[key]==null || next[key]==="") delete next[key];
        return next;
      }
    });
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
  }

  disconnectedCallback() {
    this.clearNotice();
    this.imageKey=this.imageRequest=null;
    super.disconnectedCallback();
  }

  clearNotice() {
    clearTimeout(this.noticeTimer);
    this.failure=null;
  }

  async showImage(selected,picture) {
    const key=JSON.stringify([selected,picture]);
    if (this.imageKey===key) return;
    this.imageKey=key;
    const request=this.imageRequest={};
    const old=this.qs(".photo img"), icon=this.qs(".photo ha-icon");
    old.hidden=true;
    old.removeAttribute("src");
    icon.hidden=false;
    for (const source of new Set([selected,picture])) {
      if (typeof source!=="string" || !source.trim()) continue;
      try {
        const url=source.startsWith("media-source://")
          ? (await this.hass.callWS({type:"media_source/resolve_media",media_content_id:source})).url : source;
        if (request!==this.imageRequest) return;
        if (!url) continue;
        const img=new Image();
        img.alt="";
        img.draggable=false;
        img.referrerPolicy="no-referrer";
        img.src=url;
        await img.decode();
        if (request!==this.imageRequest) return;
        old.replaceWith(img);
        icon.hidden=true;
        return;
      } catch {
        if (request!==this.imageRequest) return;
      }
    }
  }

  async send(service) {
    if (this.pending || !this.allowed(service)) return;
    this.pending=true;
    this.clearNotice();
    const origin={entity:this.config.entity,state:this.stateObj()?.state};
    this.render();
    try { await this.callService("vacuum",service,{entity_id:this.config.entity}); }
    catch {
      if (this.isConnected) {
        this.failure=origin;
        this.noticeTimer=setTimeout(()=>{this.clearNotice();this.render();},5000);
      }
    }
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
    const attrs=s?.attributes || {};
    if (this.failure && (this.failure.entity!==this.config.entity || this.failure.state!==state ||
        this.hass.connected===false)) this.clearNotice();
    const charging=state==="docked" && (attrs.charging===true || attrs.battery_charging===true);
    const fault=state==="error" && [attrs.error_message,attrs.error,attrs.fault].find(
      v=>typeof v==="string" && v.trim() && !/^(unknown|unavailable|none|error|0)$/i.test(v.trim()));
    const label=!s ? "Vacuum missing" : LABELS[state] || state;
    const detail=fault ? fault.trim() : this.failure ? "Command failed" : charging ? "Charging" : "";
    const status=this.qs(".status");
    status.textContent=detail ? label+" · "+detail : label;
    status.title=status.textContent;
    status.toggleAttribute("data-alert",state==="error" || !!this.failure);
    this.qs(".title").title=this.qs(".title").textContent;
    this.showImage(imageId(this.config.image),attrs.entity_picture);

    const sensor=this.config.battery_entity ? this.stateObj(this.config.battery_entity) : null;
    const reading=this.config.battery_entity ? sensor?.state : attrs.battery_level;
    const unit=sensor?.attributes?.unit_of_measurement;
    const level=typeof reading==="number" || (typeof reading==="string" && reading.trim()) ? Number(reading) : NaN;
    const valid=(!unit || unit==="%") && Number.isFinite(level) && level>=0 && level<=100;
    const battery=this.qs(".battery");
    battery.hidden=!this.config.battery_entity && attrs.battery_level==null;
    battery.toggleAttribute("data-missing",!valid);
    const percent=valid ? Math.round(level)+"%" : "—";
    this.qs(".battery span").textContent=percent;
    battery.setAttribute("aria-label",valid ? "Battery "+percent : "Battery unavailable");
    battery.title=battery.getAttribute("aria-label");
    this.qs(".battery ha-icon").setAttribute("icon",!valid ? "mdi:battery-unknown" :
      charging ? "mdi:battery-charging" : level<10 ? "mdi:battery-outline" :
      level>=100 ? "mdi:battery" : "mdi:battery-"+Math.floor(level/10)*10);
    this.qs(".run span").textContent=action;
    this.qs(".run ha-icon").setAttribute("icon",active ? "mdi:pause" : "mdi:play");
    this.qs(".run").disabled=Boolean(this.pending)||!this.allowed(active?"pause":"start");
    this.qs(".home").disabled=Boolean(this.pending)||!this.allowed("return_to_base");
  }
}
if (!customElements.get("jelly-vacuum-card")) customElements.define("jelly-vacuum-card",JellyVacuumCard);

registerCard("jelly-vacuum-card", "Jelly Vacuum Card", "Robot vacuum with Run/Pause, Go home, status and optional battery sensor.");
