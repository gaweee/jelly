import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";
import { imageEditor,imageSchema,showImage } from "../utils/status-image.js";

const statuses = {idle:"Idle", running:"Printing", printing:"Printing", pause:"Paused", paused:"Paused",
  finish:"Finished", finished:"Finished", failed:"Failed", prepare:"Preparing", offline:"Printer offline"};
const clearStates=["0","none","off","ok","clear","no alerts"];
const valid=s=>typeof s==="string" && s.trim() && !["unknown","unavailable"].includes(s.trim().toLowerCase());

class JellyPrinterCard extends JellyCardBase {
  static get cardTag() { return "jelly-printer-card"; }
  static get cardDomains() { return ["sensor"]; }
  static getStubConfig() {return {type:"custom:jelly-printer-card",entity:""};}
  static get editorSchema() {
    return ()=>{
      const form=imageSchema([{name:"entity",required:true,selector:{entity:{domain:"sensor"}}}],
        {entity:"Connected printer · status sensor"});
      // Only the integration and image are editable. Retain existing bindings until
      // the user switches printers, then discard any references to the old printer.
      form.schema=form.schema.filter(field=>field.name!=="image_path");
      form.toForm=cfg=>({entity:cfg.entity});
      form.fromForm=(cfg,data)=>{
        const next={...cfg,entity:data.entity};
        if (cfg.entity!==next.entity) {
          for (const key of Object.keys(next)) if (key.endsWith("_entity") || key==="name") delete next[key];
        }
        return next;
      };
      return form;
    };
  }
  _binding(key) {
    const status=this.config.entity;
    if (!status) return;
    const registry=this.hass.entities || {};
    const root=registry[status], device=root?.device_id;
    const prefix=status.replace(/^sensor\./,"").replace(/_(?:print_status|printer_status|gcode_state|status)$/,"");
    const names={
      progress_entity:["progress","print_progress"], remaining_entity:["remaining","remaining_time","remaining_print_time"],
      alert_entity:["alert","print_error","error"], stage_entity:["current_stage","stage","print_stage"],
      spaghetti_entity:["spaghetti_detected","spaghetti"], pause_entity:["pause_printing","pause_print","pause"],
      resume_entity:["resume_printing","resume_print","resume"]
    };
    const action=["pause_entity","resume_entity"].includes(key);
    if (action && !device) return;
    const domains=action?["button"]:key==="spaghetti_entity"?["binary_sensor"]:key==="alert_entity"?["sensor","binary_sensor"]:["sensor"];
    if (!action && this.config[key]) return this.config[key];
    for (const suffix of names[key] || []) {
      for (const domain of domains) {
        const id=domain+"."+prefix+"_"+suffix;
        const entry=registry[id];
        if (!this.stateObj(id)) continue;
        if (device && entry?.device_id!==device) continue;
        if (!device && root?.config_entry_id && entry?.config_entry_id!==root.config_entry_id) continue;
        if (action && root.config_entry_id && entry.config_entry_id!==root.config_entry_id) continue;
        return id;
      }
    }
  }
  static async getConfigElement(){return imageEditor(await super.getConfigElement());}
  _applyCardDimensions() {}
  getGridOptions() { return {columns:6,rows:4,min_columns:4,min_rows:3}; }
  getCardSize() { return 4; }

  _command() {
    const pause=this._binding("pause_entity"),resume=this._binding("resume_entity");
    if (!this.isConnected || this.isEditorPreview() || this.hass?.connected!==true ||
        this.hass.user?.is_admin!==true || !pause || !resume || pause===resume) return null;
    const mode=this.stateObj()?.state?.toLowerCase();
    const id=["running","printing"].includes(mode)?pause:["paused","pause"].includes(mode)?resume:null;
    if (!id || !/^button\.[a-z0-9_]+$/.test(id) || this.stateObj(id)?.state==="unavailable" || !this.stateObj(id)) return null;
    return {id,label:id===pause?"Pause":"Resume"};
  }

  async _press(expected) {
    const command=this._command();
    if (this._pending || command?.id!==expected || !command) return;
    this._pending=true;
    this.render();
    try {
      this._failed=null;
      await this.hass.callService("button","press",{entity_id:command.id});
    } catch {
      this._failed=command.id;
    } finally {
      this._pending=false;
      this.render();
    }
  }

  render() {
    if (!this.hass || !this._assetsLoaded) return;
    const sensor=key=>{
      const id=key==="entity"?this.config.entity:this._binding(key);
      return id?this.stateObj(id):undefined;
    };
    const value=key=>{
      const raw=sensor(key)?.state;
      return valid(raw)?raw.trim():null;
    };
    const rawState=value("entity"), mode=rawState?.toLowerCase();
    const online=!!mode && mode!=="offline" && this.hass.connected!==false;
    const active=online && ["running","printing","pause","paused"].includes(mode);
    const status=!sensor("entity")?"Printer entity missing":sensor("entity").state==="unavailable"?
      "Printer unavailable":!mode?"Status unknown":Object.hasOwn(statuses,mode)?statuses[mode]:rawState;
    this.qs(".title").textContent=this.config.name || this.hass.devices?.[this.hass.entities?.[this.config.entity]?.device_id]?.name ||
      sensor("entity")?.attributes?.friendly_name?.replace(/ (print )?status$/i,"") || "3D printer";
    this.qs(".status").textContent=status;
    this.qs(".card").toggleAttribute("data-printing",active);
    showImage(this.qs("img"),this.config.image || "");
    this.qs(".job").hidden=!active;
    const percent=Number(value("progress_entity")??NaN);
    const unit=sensor("progress_entity")?.attributes?.unit_of_measurement;
    const known=active && (!unit || unit==="%") && Number.isFinite(percent) && percent>=0 && percent<=100;
    this.qs(".percent").textContent=known?Math.round(percent)+"%":"Progress unavailable";
    this.qs(".percent").classList.toggle("unknown",!known);
    const bar=this.qs("progress");
    bar.hidden=!known;
    if (known) bar.value=percent;
    else bar.removeAttribute("value");
    const factor={s:1/60,min:1,h:60}[sensor("remaining_entity")?.attributes?.unit_of_measurement || "min"];
    const minutes=Math.ceil(Number(value("remaining_entity")??NaN)*factor);
    this.qs(".remaining").textContent=active && Number.isFinite(minutes)&&minutes>=0
      ? (minutes>=60 ? Math.floor(minutes/60)+"h "+minutes%60+"m" : minutes+" min")+" remaining" : "Time unavailable";
    const stage=active?value("stage_entity"):null;
    this.qs(".stage").textContent=stage?stage.replaceAll("_"," ").replace(/^./,s=>s.toUpperCase()):"";
    this.qs(".stage").hidden=!stage;
    const messages=[];
    if (online && this._binding("spaghetti_entity")) {
      const detected=value("spaghetti_entity");
      if (detected==="on") messages.push("Possible spaghetti detected");
      else if (detected!=="off") messages.push("Detection unavailable");
    }
    if (online && this._binding("alert_entity")) {
      const alert=value("alert_entity");
      if (!alert) messages.push("Alerts unavailable");
      else if (!clearStates.includes(alert.toLowerCase())) messages.push(["on","1"].includes(alert)?"Printer alert":alert);
    }
    const button=this.qs(".command"),command=this._command();
    button.hidden=!command;
    button.disabled=!command || !!this._pending;
    button.textContent=command?.label || "";
    button.onclick=command?event=>{event.stopPropagation();this._press(command.id);}:null;
    if (this._failed!==command?.id) this._failed=null;
    if (command && this._failed) messages.push(command.label+" failed");

    this.qs(".alert").hidden=!messages.length;
    this.qs(".alert span").textContent=messages.join(" · ");
  }
}
if (!customElements.get("jelly-printer-card")) customElements.define("jelly-printer-card",JellyPrinterCard);
registerCard("jelly-printer-card","Jelly Printer Card","Print status, progress, alerts and optional admin pause or resume.");
