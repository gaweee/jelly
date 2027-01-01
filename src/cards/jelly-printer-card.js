import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";

const statuses = {idle:"Idle", running:"Printing", printing:"Printing", pause:"Paused", paused:"Paused",
  finish:"Finished", finished:"Finished", failed:"Failed", prepare:"Preparing", offline:"Offline"};

class JellyPrinterCard extends JellyCardBase {
  static get cardTag() { return "jelly-printer-card"; }
  static get cardDomains() { return ["sensor"]; }
  static get editorSchema() {
    const fields = {entity:"Printer status",progress_entity:"Progress (%)",remaining_entity:"Remaining time",
      alert_entity:"Alert",last_print_entity:"Last completed print (timestamp)"};
    const classes = {remaining_entity:"duration",last_print_entity:"timestamp"};
    return {schema:[
      ...Object.keys(fields).map(name=>({name,required:name==="entity",selector:{entity:{domain:name==="alert_entity"?["sensor","binary_sensor"]:"sensor",...(classes[name] ? {device_class:classes[name]} : {})}}})),
      {name:"name",selector:{text:{}}},{name:"image",selector:{text:{}}}
    ],labels:{...fields,name:"Display name",image:"Image URL"}};
  }
  _applyCardDimensions() {}
  getGridOptions() { return {columns:6,rows:4,min_columns:4,min_rows:3}; }
  getCardSize() { return 4; }

  render() {
    if (!this.hass || !this._assetsLoaded) return;
    const sensor=key=>this.config[key] ? this.stateObj(this.config[key]) : undefined;
    const value=key=>{
      const raw=sensor(key)?.state;
      return raw == null || ["unknown","unavailable",""].includes(raw) ? null : raw;
    };
    const mode=value("entity")?.toLowerCase();
    const printing=["running","printing","pause","paused"].includes(mode);
    this.qs(".title").textContent=this.config.name || "3D printer";
    this.qs(".status").textContent=statuses[mode] || value("entity") || "Status unavailable";
    this.qs(".card").toggleAttribute("data-printing",printing);
    const img=this.qs("img");
    if (this.config.image && img.getAttribute("src")!==this.config.image) {
      img.hidden=false;
      img.onerror=()=>{img.hidden=true;};
      img.src=this.config.image;
    } else if (!this.config.image) img.hidden=true;
    this.qs(".job").hidden=!printing;
    const raw=value("progress_entity");
    const percent=raw===null ? NaN : Number(raw);
    const progressUnit=sensor("progress_entity")?.attributes.unit_of_measurement;
    const valid=(!progressUnit || progressUnit==="%") && Number.isFinite(percent) && percent>=0 && percent<=100;
    this.qs(".percent").textContent=valid ? Math.round(percent)+"%" : "";
    const bar=this.qs("progress");
    bar.hidden=!valid;
    if (valid) bar.value=percent;
    const time=value("remaining_entity");
    const unit=sensor("remaining_entity")?.attributes.unit_of_measurement || "min";
    const factor={s:1/60,min:1,h:60}[unit];
    const minutes=time===null ? NaN : Math.ceil(Number(time)*factor);
    this.qs(".remaining").textContent=Number.isFinite(minutes)&&minutes>=0
      ? (minutes>=60 ? Math.floor(minutes/60)+"h "+minutes%60+"m" : minutes+" min")+" remaining" : "Time unavailable";
    const alert=value("alert_entity");
    const clear=alert!==null && ["0","none","off","ok","clear","no alerts"].includes(alert.toLowerCase());
    this.qs(".clear").hidden=!clear;
    this.qs(".alert").hidden=clear || !this.config.alert_entity;
    this.qs(".alert span").textContent=alert===null ? "Alerts unavailable" : ["on","1"].includes(alert) ? "Printer alert" : alert;
    const last=Date.parse(value("last_print_entity"));
    const days=Math.floor((Date.now()-last)/86400000);
    this.qs("footer").hidden=!this.config.last_print_entity;
    this.qs("footer strong").textContent=!Number.isFinite(days)||days<0 ? "Unknown" : days===0 ? "Today" : days===1 ? "1 day ago" : days+" days ago";
  }
}
if (!customElements.get("jelly-printer-card")) customElements.define("jelly-printer-card",JellyPrinterCard);

registerCard("jelly-printer-card", "Jelly Printer Card", "Read-only print status, alerts, progress and last print.");
