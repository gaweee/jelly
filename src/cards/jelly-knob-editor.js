import JellyCardEditor from "../jelly-editor.js";

// Keep the shared schema, script inputs and configuration mapping. Each form
// edits just its own fields, so collapsing a section cannot erase settings.
class KnobEditor extends JellyCardEditor {
  _buildUI() {
    if (!this._groups) {
      this._groups = new Map();
      for (const title of ["Basics","Appearance","Linked devices","Advanced actions"]) {
        const section = document.createElement("details");
        section.style.cssText = "border-bottom:1px solid var(--divider-color,#525267);padding:12px 0";
        section.open = title === "Basics";
        const heading = document.createElement("summary");
        heading.style.cssText = "font-weight:600;cursor:pointer;margin-bottom:8px";
        heading.textContent = title;
        const form = document.createElement("ha-form");
        form.computeLabel = field => this._labels[field.name] || field.name;
        form.addEventListener("value-changed", event => {
          event.stopPropagation();
          const data = this._formData();
          for (const {name} of form.schema) data[name] = event.detail.value[name];
          const next = this._fromForm(this._config, data);
          for (let i=1;i<=4;i++) {
            const key = "shortcut_"+i+"_automation";
            if (next[key] !== this._config[key]) delete next["shortcut_"+i+"_parameter"];
          }
          this._config = next;
          this._buildUI();
          this.dispatchEvent(new CustomEvent("config-changed", {
            detail:{config:next},bubbles:true,composed:true
          }));
        });
        section.append(heading,form);
        this.append(section);
        this._groups.set(title,form);
      }
      this._form = this._groups.get("Basics");
      this._add = document.createElement("button");
      this._add.type = "button";
      this._add.textContent = "+ Add shortcut";
      this._add.style.cssText = "background:transparent;color:var(--primary-color,#cba6f7);padding:10px;border:1px solid;border-radius:10px;cursor:pointer";
      this._add.onclick = () => {
        this._extra = this._next;
        this._buildUI();
      };
      this._groups.get("Advanced actions").after(this._add);
    }
    this._updateSchema();
    const data = this._formData();
    const sections = new Map([...this._groups.keys()].map(k=>[k,[]]));
    const slots = new Set();
    for (const field of this._schema) {
      const key = field.name;
      const shortcut = /^shortcut_(\d+)_/.exec(key);
      if (shortcut) {
        const i = Number(shortcut[1]);
        slots.add(i);
        if (!data["shortcut_"+i+"_automation"] && this._extra !== i) continue;
      }
      let group = "Basics";
      if (/^(mode_button_|shortcut_|fan_scene_)/.test(key)) group="Advanced actions";
      else if (key.startsWith("fan_") || key==="partner") group="Linked devices";
      else if (["icon","compact","show_icon","card_units","show_room_temp","reverse","cooling_arc","wall_hvac"].includes(key)) group="Appearance";
      sections.get(group).push(field);
    }
    if (this._extra && data["shortcut_"+this._extra+"_automation"]) this._extra=undefined;
    this._next = [...slots].find(i=>!data["shortcut_"+i+"_automation"]);
    this._add.hidden = !this._next || !!this._extra;
    for (const [name,form] of this._groups) {
      form.hass = this._hass;
      form.schema = sections.get(name);
      form.data = Object.fromEntries(form.schema.map(f=>[f.name,data[f.name]]));
      form.parentElement.hidden = !form.schema.length && (name!=="Advanced actions" || this._add.hidden);
    }
    this._groups.get("Advanced actions").parentElement.append(this._inputs);
  }

  get hass() { return this._hass; }
  set hass(value) {
    super.hass = value;
    if (this._groups) {
      for (const form of this._groups.values()) form.hass = value;
      this._groups.get("Advanced actions").parentElement.append(this._inputs);
    }
  }
}
if (!customElements.get("jelly-knob-editor")) customElements.define("jelly-knob-editor",KnobEditor);
