import { scriptInputs } from "./utils/script-inputs.js";
// Shared editor shell for all Jelly cards.
// Each widget supplies its own schema via static editorSchema.
// Falls back to a simple entity picker when no schema is provided.

class JellyCardEditor extends HTMLElement {

  /* Called by JellyCardBase.getConfigElement with per-widget metadata */
  setCardMeta({ tag, domains, editorSchema, requiresEntity, minUnits } = {}) {
    this._requiresEntity = requiresEntity;
    this._minUnits = minUnits;
    this._cardTag = tag || null;
    this._domains = domains || null;

    // Per-widget override or sensible default
    if (editorSchema) {
      // Check if editorSchema is a function (dynamic) or static object
      if (typeof editorSchema === 'function') {
        this._dynamicSchemaCallback = editorSchema;
      } else {
        this._schema = editorSchema.schema;
        this._labels = editorSchema.labels || {};
      }
    } else {
      // Default: just an entity picker filtered by domains
      this._schema = [
        { name: "entity", selector: { entity: { domain: domains || undefined } } },
      ];
      this._labels = { entity: "Entity" };
    }
  }

  setConfig(config) {
    this._config = { ...config };
    this._buildUI();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._form) {
      this._form.hass = hass;
      this._refreshInputs();
    }
  }

  _buildUI() {
    if (this._form) {
      // Rebuild schema dynamically based on current config
      this._updateSchema();
      this._form.schema = this._schema;
      this._form.data = this._formData();
      return;
    }

    this.innerHTML = "";

    const form = document.createElement("ha-form");
    form.hass = this._hass;
    this._updateSchema();
    form.data = this._formData();
    form.schema = this._schema;
    form.computeLabel = (s) => this._labels[s.name] || s.name;

    form.addEventListener("value-changed", (ev) => {
      ev.stopPropagation();
      const previous = this._config;
      this._config = this._fromForm
        ? this._fromForm(this._config, ev.detail.value)
        : { ...this._config, ...ev.detail.value };
      for (const key of Object.keys(previous)) {
        if (/^shortcut_\d+_automation$/.test(key) && previous[key] !== this._config[key]) {
          delete this._config[key.replace(/automation$/, "parameter")];
        }
      }
      if (!this._fromForm) {
        for (const {name} of this._schema) {
          if (ev.detail.value[name] === undefined) delete this._config[name];
        }
      }
      // Rebuild schema when config changes to handle conditional fields
      this._updateSchema();
      this._form.schema = this._schema;
      this._form.data = this._formData(); // refresh form data (may be normalized)
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          detail: { config: this._config },
          bubbles: true,
          composed: true,
        })
      );
    });

    this._form = form;
    this.prepend(form);
  }

  _refreshInputs() {
    const slots = this._slots || [];
    const signature = () => JSON.stringify(slots.map(i => {
      const id = this._config[`shortcut_${i}_automation`];
      return [id, this._config[`shortcut_${i}_parameter`], this._hass?.services?.script?.[id?.slice(7)]?.fields];
    }));
    if (signature() !== this._inputSignature) {
      this._inputSignature = signature();
      this._inputs?.remove();
      this._inputs = document.createElement("div");
      for (const slot of slots) {
        const key = `shortcut_${slot}_parameter`;
        this._inputs.append(scriptInputs(slot, this._config, this._hass, (value, rebuild) => {
          this._config = { ...this._config };
          if (value) this._config[key] = value;
          else delete this._config[key];
          this._form.data = this._formData();
          this._inputSignature = rebuild ? undefined : signature();
          this._refreshInputs();
          this.dispatchEvent(new CustomEvent("config-changed", {
            detail: { config: this._config }, bubbles: true, composed: true
          }));
        }));
      }
      this.append(this._inputs);
    }
    for (const form of this._inputs.querySelectorAll("ha-form")) form.hass = this._hass;
  }

  /* Config → form data (identity unless the schema supplies toForm) */
  _formData() {
    return this._toForm ? this._toForm(this._config) : this._config;
  }

  _updateSchema() {
    // Allow cards to provide dynamic schema based on current config
    if (this._dynamicSchemaCallback) {
      const result = this._dynamicSchemaCallback(this._config || {});
      this._schema = result.schema;
      this._labels = result.labels || {};
      // Optional virtual-field mapping: toForm(config) → form data,
      // fromForm(config, formData) → new config
      this._toForm = typeof result.toForm === 'function' ? result.toForm : null;
      this._fromForm = typeof result.fromForm === 'function' ? result.fromForm : null;
      // If the schema returns a normalize function, compact/fix the config
      if (typeof result.normalize === 'function') {
        const normalized = result.normalize(this._config);
        if (normalized) this._config = normalized;
      }
    }
    this._slots = this._schema.filter(s => s.scriptInputs).map(s => s.scriptInputs);
    this._schema = this._schema.filter(s => !s.scriptInputs);
    this._refreshInputs();
    this._schema = this._schema.map(field => field.name === "entity" && this._requiresEntity
      ? { ...field, required: true } : field);
    if (this._minUnits && !this._schema.some(s => s.name === "card_units")) {
      this._schema.push({name:"card_units", selector:{number:{min:this._minUnits, step:1, mode:"box"}}});
    }
    this._labels = {card_units:"Height in grid units", ...this._labels};
  }
}

if (!customElements.get("jelly-card-editor")) customElements.define("jelly-card-editor", JellyCardEditor);

export default JellyCardEditor;

