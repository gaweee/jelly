import { JellyManagedEntriesEditor } from "../utils/managed-entries-editor.js";

const dropdown = options => ({ select: { mode: "dropdown", options } });
const option = (value, label) => ({ value, label });
const validPreset = value => Number.isInteger(value) && value >= 1 && value <= 99;

class JellyCurtainEditor extends JellyManagedEntriesEditor {
  static get entriesKey() { return "layers"; }
  static get editorTitle() { return "Layers"; }

  static get entrySchema() {
    return [
      { key: "entity", label: "Curtain, shade or blind", type: "entity", domain: ["cover"] },
      { key: "name", label: "Layer name (optional)", type: "text" },
      {
        key: "role", label: "Role", type: "select", default: "auto",
        options: [
          option("auto", "Automatic (Outer = day, Inner = night)"),
          option("day", "Day curtain"), option("night", "Night curtain"),
        ],
      },
    ];
  }

  _defaultEntry() { return { entity: "", name: "", role: "auto" }; }

  set hass(hass) {
    super.hass = hass;
    if (this._config) this._updatePickers();
  }

  _form(name, label, selector, value, change) {
    const form = document.createElement("ha-form");
    form.schema = [{ name, selector }];
    form.computeLabel = () => label;
    form.data = { [name]: value };
    if (this._hass) form.hass = this._hass;
    form.addEventListener("value-changed", event => {
      event.stopPropagation();
      const next = event.detail.value?.[name];
      form.data = { [name]: next };
      change(next);
    });
    const wrap = document.createElement("div");
    wrap.className = "jelly-field";
    wrap.appendChild(form);
    this._fields.appendChild(wrap);
    return form;
  }

  _render() {
    const cfg = this._config;
    if (!["single", "layered"].includes(cfg.mode)) cfg.mode = cfg.layers.length ? "layered" : "single";
    if (!Array.isArray(cfg.presets) && validPreset(cfg.midpoint)) cfg.presets = [cfg.midpoint];
    delete cfg.midpoint;
    super._render();
    const layered = cfg.mode === "layered";
    this._fields = document.createElement("div");
    this.querySelector(".jelly-editor").prepend(this._fields);
    this.querySelector(".entries-header").style.display = layered ? "" : "none";
    this.querySelector("ha-sortable").hidden = !layered;
    this.querySelector(".add-btn").textContent = "+ Add layer";
    this.querySelector(".add-btn").hidden = !layered;

    this._fields.appendChild(this._buildConfigField({ key: "name", label: "Display name (optional)", type: "text" }));
    this._form("mode", "Controls", dropdown([
      option("single", "Single cover"), option("layered", "Multiple layers"),
    ]), cfg.mode, mode => {
      cfg.mode = mode === "layered" ? "layered" : "single";
      this._fire();
      this._render();
    });
    if (!layered) {
      this._fields.appendChild(this._buildConfigField(this.constructor.entrySchema[0]));
    }
    this._fields.appendChild(this._buildConfigField({
      key: "icon_set", label: "Appearance", type: "select", default: "auto",
      options: [
        option("auto", "Automatic"), option("curtain", "Curtains"),
        option("blind", "Roller blinds"), option("venetian", "Venetian blinds"),
      ],
    }));

    const auto = cfg.slat_control == null;
    this._form("auto_tilt", "Detect tilt support automatically", { boolean: {} }, auto, value => {
      if (value) delete cfg.slat_control;
      else cfg.slat_control = false;
      this._fire();
      this._render();
    });
    const tilt = this._form("slat_control", "Show tilt controls for supported blinds",
      { boolean: {} }, cfg.slat_control ?? false, value => {
        cfg.slat_control = !!value;
        this._fire();
        if (auto) this._render();
      });
    tilt.parentElement.hidden = auto;

    const presets = Array.isArray(cfg.presets) ? cfg.presets.filter(validPreset).slice(0, 3) : [];
    const values = presets?.length ? presets : [50];
    for (let i = 0; i < 3; i++) {
      this._form(`preset_${i}`, `Preset ${i + 1} · % closed (1–99, optional)`,
        { number: { min: 1, max: 99, step: 1, mode: "box" } }, values[i], value => {
          const empty = value == null || value === "";
          if (!empty && !validPreset(Number(value))) return;
          const compact = empty || i > values.length;
          if (empty) values.splice(i, 1);
          else values[i] = Number(value);
          cfg.presets = values.filter(validPreset);
          if (!cfg.presets.length) delete cfg.presets;
          this._fire();
          if (compact) this._render();
        });
    }

    const rows = cfg.layers.filter(row => row.entity);
    this._selected = rows[cfg.default_layer] || rows[0];
    this._initial = layered ? this._form("default_layer", "Starting layer", dropdown([]), "", value => {
      const active = cfg.layers.filter(row => row.entity);
      this._selected = active[Number(value)] || active[0];
      this._fire();
    }) : null;
    this._updatePickers();
  }

  _updatePickers() {
    const states = this._hass?.states || {};
    // Keep unclassified covers available on installations without device classes.
    const excluded = Object.keys(states).filter(id => id.startsWith("cover.") &&
      ["gate", "garage", "door"].includes(states[id]?.attributes?.device_class));
    for (const form of this.querySelectorAll("ha-form")) {
      if (form.schema?.[0]?.name !== "entity") continue;
      const filter = { domain: "cover", exclude_entities: excluded };
      if (JSON.stringify(form.schema[0].selector.entity) !== JSON.stringify(filter)) {
        form.schema = [{ name: "entity", selector: { entity: filter } }];
      }
    }
    if (!this._initial) return;
    const rows = this._config.layers.filter(row => row.entity);
    const options = rows.map((row, index) => {
      const name = row.name || states[row.entity]?.attributes?.friendly_name || row.entity;
      return option(String(index), `${index + 1}. ${name}`);
    });
    this._initial.parentElement.hidden = !rows.length;
    const selector = dropdown(options);
    if (JSON.stringify(this._initial.schema[0].selector) !== JSON.stringify(selector)) {
      this._initial.schema = [{ name: "default_layer", selector }];
    }
    this._initial.data = { default_layer: String(Math.max(0, rows.indexOf(this._selected))) };
  }

  _addEntry() {
    this._config.mode = "layered";
    super._addEntry();
  }

  _fire() {
    // The shared sorter moves row objects. Follow the selected object even if
    // other rows are added, removed or left blank before it.
    const cfg = this._config;
    const rows = cfg.layers.filter(row => row.entity);
    if (!rows.includes(this._selected)) this._selected = rows[0];
    if (rows.length) cfg.default_layer = rows.indexOf(this._selected);
    else delete cfg.default_layer;
    this._updatePickers();
    // Keep the inactive controls as local drafts while switching modes.
    const config = { ...cfg };
    if (cfg.mode === "single") {
      delete config.layers;
      delete config.default_layer;
    } else {
      delete config.entity;
      config.layers = cfg.layers.map(row => ({ ...row }));
    }
    this._configJson = JSON.stringify(config);
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config }, bubbles: true, composed: true,
    }));
  }
}

if (!customElements.get("jelly-curtain-editor")) customElements.define("jelly-curtain-editor", JellyCurtainEditor);

export default JellyCurtainEditor;
