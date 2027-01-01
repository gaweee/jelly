import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";
import { imageEditor, imageSchema, showImage } from "../utils/status-image.js";

class JellyDeviceCard extends JellyCardBase {
  static minUnits=3;
  static get cardTag(){return "jelly-device-card";}
  static get cardDomains(){return ["sensor","binary_sensor","fan","light","switch","climate","input_boolean"];}
  static get editorSchema(){
    return ()=>imageSchema([
      {name:"entity",selector:{entity:{}}},
      {name:"name",selector:{text:{}}},
      {name:"connectivity_entity",selector:{entity:{domain:"binary_sensor",device_class:"connectivity"}}}
    ],{entity:"Status entity",name:"Display name (optional)",connectivity_entity:"Connectivity sensor (optional)"});
  }
  static async getConfigElement(){return imageEditor(await super.getConfigElement());}

  // The status line replaces the shared control lock. There are no actions.
  _updateAvailability(){if (!this.config?.entity) this.render();}
  render(){
    if (!this._assetsLoaded || !this.config) return;
    const {entity,name,image,connectivity_entity:link}=this.config;
    const state=this.stateObj(),attrs=state?.attributes || {};
    const connection=link && this.stateObj(link);
    const raw=state?.state;
    const title=name || attrs.friendly_name || entity || "Device";
    let status,kind="issue";
    if (!entity) status="Choose a status entity";
    else if (!this.hass) status="Waiting for Home Assistant";
    else if (this.hass.connected===false) status="Home Assistant disconnected";
    else if (!state) status="Entity missing";
    else if (connection?.state==="off" || raw==="offline") status="Device offline";
    else if (raw==="unavailable") status="Device unavailable";
    else if (link && !connection) status="Connectivity sensor missing";
    else if (link && connection.state!=="on") status="Connection unknown";
    else if (!raw?.trim() || raw==="unknown") status="Status unknown";
    else {
      kind=raw==="on"?"active":"normal";
      status=this.hass.formatEntityState?.(state) ||
        (raw.charAt(0).toUpperCase()+raw.slice(1)+(attrs.unit_of_measurement?" "+attrs.unit_of_measurement:""));
      if (raw==="on" && entity.startsWith("fan.") && Number.isFinite(attrs.percentage)) status+=" · "+attrs.percentage+"%";
      if (raw==="on" && entity.startsWith("light.") && Number.isFinite(attrs.brightness)) status+=" · "+Math.round(attrs.brightness/255*100)+"%";
    }
    const card=this.qs(".card"),icon=this.qs("ha-state-icon");
    card.dataset.state=kind;
    if (this.qs(".title").textContent!==title) this.qs(".title").textContent=title;
    if (this.qs(".status").textContent!==status) this.qs(".status").textContent=status;
    icon.hass=this.hass;
    icon.stateObj=kind==="issue"?{entity_id:entity||"sensor.status",state:"unknown",attributes:{icon:"mdi:help-circle-outline"}}:state;
    showImage(this.qs("img"),image || "");
  }
}
if (!customElements.get("jelly-device-card")) customElements.define("jelly-device-card",JellyDeviceCard);
registerCard("jelly-device-card","Jelly Device Card","Read-only device status, image and optional connectivity sensor.");
