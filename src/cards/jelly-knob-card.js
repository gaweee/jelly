import "./jelly-knob-editor.js";
import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";
import { executeShortcut } from "../utils/automation-utils.js";
import { getClimateStatusText } from "../utils/status-utils.js";

/**
 * Knob Card — circular arc knob control with spokes, pointer, +/- buttons,
 * optional shortcuts, toggle, prefix icon, and suffix unit.
 * Knob arc from test.html; card chrome matches HVAC + Device cards.
 *
 * Opt-in (all off by default):
 *   show_room_temp   — marker on the arc at current_temperature + "· 27.1°" in status
 *   cooling_arc      — reverse the scale while keeping −/+ in numeric order
 *   wall_hvac        — thermostat layout, prefer cooling on power-up when supported
 *   partner          — second climate target for native control; both must be available
 *   compact          — tighter dial, labels and buttons for short (4-row) tiles
 *   show_icon        — false hides the prefix icon (default: entity/config icon shown)
 *   fan_entity       — fan.* / switch.* / input_boolean.*: shows a fan pill top-left.
 *                      Tap toggles it; a 550 ms long-press flips to a fan back face.
 *   fan_modes_entity — climate.* whose fan_modes build the back-face speed segments
 *                      (default: the card entity when it is a climate)
 *   fan_name         — back-face title (default: fan entity friendly_name)
 *   fan_scenes       — [{ name, icon, entity?, placeholder? }] up to 3 buttons;
 *                      entries without entity render as placeholders
 *   mode_buttons     — climate only, replaces shortcut_1..4 when set:
 *                      [{ hvac_mode: "cool", name, icon }] → climate.set_hvac_mode
 *                      [{ preset_mode: "eco", name, icon }] → climate.set_preset_mode
 *                      Active mode is highlighted; a mode/preset the entity does
 *                      not support renders as a placeholder.
 */
if (!customElements.get("jelly-knob-card")) customElements.define(
  "jelly-knob-card",
  class JellyKnobCard extends JellyCardBase {

    // ─── Constants ───────────────────────────────────────────────
    static DEFAULT_MIN = 16;
    static DEFAULT_MAX = 32;
    static DEFAULT_STEP = 0.5;
    static MAX_SHORTCUTS = 4;
    static minUnits = 4;
    static FAN_HOLD_MS = 550;
    static MAX_FAN_SCENES = 3;

    // Knob geometry (SVG viewBox 260×260)
    static ARC_START = 220;           // degrees — bottom-left
    static ARC_END   = 140 + 360;    // degrees — bottom-right (clockwise)
    static ARC_RADIUS = 100;          // spoke mid-radius
    static SVG_CENTER = 130;
    static SPOKE_COUNT = 40;
    static OUTER_PAD = 18;            // gap from spokes to outer arc

    /** @returns {string} */
    static get cardTag() { return "jelly-knob-card"; }

    /** @returns {string[]} Preferred entity domains */
    static get cardDomains() {
      return ["climate", "number", "input_number", "fan", "light"];
    }

    // ─── Editor Schema ──────────────────────────────────────────

    static get editorSchema() {
      return (config) => {
        config = config || {};
        const isClimate = typeof config.entity === "string" && config.entity.startsWith("climate.");
        const scriptMode = config.script !== undefined && config.script !== null;
        const hasFanBack = !!config.fan_entity &&
          !(config.wall_hvac && config.fan_entity.startsWith("fan."));
        const modeCount = Array.isArray(config.mode_buttons) ? config.mode_buttons.length : 0;
        const sceneCount = Array.isArray(config.fan_scenes) ? config.fan_scenes.length : 0;
        const numBox = (min, max, step) => ({ number: { min, max, step, mode: "box" } });

        const schema = [
          { name: "entity", required: true, selector: { entity: { domain: ["climate", "number", "input_number", "fan", "light"] } } },
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } },
          { name: "dial_mode", selector: { select: { mode: "dropdown", options: [
            { value: "native", label: "Native (set the entity directly)" },
            { value: "script", label: "Script (call a script on change)" },
          ] } } },
        ];
        const labels = {
          entity: "Entity",
          name: "Display Name (optional)",
          icon: "Prefix Icon (optional)",
          dial_mode: "Dial mode",
          script: "Script to call on change (receives value + unit)",
          unit: "Unit (e.g. °C, %, lux)",
          min: "Minimum Value",
          max: "Maximum Value",
          step: "Step Increment",
          reverse: "Reverse Knob Direction (HIGH → LOW)",
          show_room_temp: "Show room temperature marker",
          cooling_arc: "Reverse cooling scale, keep minus and plus in numeric order",
          wall_hvac: "Wall thermostat layout (prefer Cool on power-up)",
          partner: "Second climate entity (control both together)",
          compact: "Compact layout (short tiles)",
          show_icon: "Show prefix icon",
          fan_entity: "Fan control (hold for speeds)",
          fan_modes_entity: "Fan speed source: climate fan_modes (optional)",
          fan_name: "Fan back-face title (optional)",
        };

        // Script mode shows the script picker; native mode never does
        if (scriptMode) schema.push({ name: "script", selector: { entity: { domain: ["script"] } } });
        schema.push(
          { name: "unit", selector: { text: {} } },
          { name: "min", selector: numBox(-100, 500, 0.5) },
          { name: "max", selector: numBox(-100, 500, 0.5) },
          { name: "step", selector: numBox(0.1, 50, 0.1) },
          { name: "reverse", selector: { boolean: {} } },
        );
        if (isClimate) {
          schema.push(
            { name: "show_room_temp", selector: { boolean: {} } },
            { name: "cooling_arc", selector: { boolean: {} } },
            { name: "wall_hvac", selector: { boolean: {} } },
          );
          if (!scriptMode) schema.push({ name: "partner", selector: { entity: { domain: "climate", exclude_entities: [config.entity] } } });
        }
        schema.push(
          { name: "compact", selector: { boolean: {} } },
          { name: "show_icon", selector: { boolean: {} } },
          { name: "fan_entity", selector: { entity: { domain: ["fan", "switch", "input_boolean"] } } },
        );
        if (hasFanBack) {
          schema.push(
            { name: "fan_modes_entity", selector: { entity: { domain: ["climate"] } } },
            { name: "fan_name", selector: { text: {} } },
          );
        }

        // ── Virtual slot fields for mode_buttons (climate) ──
        const MAXM = JellyKnobCard.MAX_SHORTCUTS;
        const MAXF = JellyKnobCard.MAX_FAN_SCENES;
        const modeSlots = isClimate ? Math.min(MAXM, modeCount + 1) : 0;
        for (let i = 1; i <= modeSlots; i++) {
          const kind = JellyKnobCard._slotKind(config.mode_buttons?.[i - 1]);
          schema.push(
            { name: `mode_button_${i}_kind`, selector: { select: { mode: "dropdown", options: [
              { value: "hvac_mode", label: "HVAC mode" },
              { value: "preset_mode", label: "Preset mode" },
            ] } } },
            { name: `mode_button_${i}_value`, selector: kind === "preset_mode"
              ? { text: {} }
              : { select: { mode: "dropdown", custom_value: true, options: JellyKnobCard.HVAC_MODE_OPTIONS } } },
            { name: `mode_button_${i}_name`, selector: { text: {} } },
            { name: `mode_button_${i}_icon`, selector: { icon: {} } },
          );
          labels[`mode_button_${i}_kind`] = `Mode button ${i} - Type`;
          labels[`mode_button_${i}_value`] = `Mode button ${i} - Mode`;
          labels[`mode_button_${i}_name`] = `Mode button ${i} - Name`;
          labels[`mode_button_${i}_icon`] = `Mode button ${i} - Icon`;
        }

        // ── Virtual slot fields for fan_scenes (needs fan pill) ──
        const sceneSlots = hasFanBack ? Math.min(MAXF, sceneCount + 1) : 0;
        for (let i = 1; i <= sceneSlots; i++) {
          schema.push(
            { name: `fan_scene_${i}_entity`, selector: { entity: { domain: ["scene", "script", "automation", "button"] } } },
            { name: `fan_scene_${i}_name`, selector: { text: {} } },
            { name: `fan_scene_${i}_icon`, selector: { icon: {} } },
          );
          labels[`fan_scene_${i}_entity`] = `Fan scene ${i} - Entity`;
          labels[`fan_scene_${i}_name`] = `Fan scene ${i} - Name`;
          labels[`fan_scene_${i}_icon`] = `Fan scene ${i} - Icon`;
        }

        // ── Shortcuts: only when mode_buttons don't replace them ──
        if (!(isClimate && modeCount > 0)) {
          for (let i = 1; i <= JellyKnobCard.MAX_SHORTCUTS; i++) {
            const entityKey = `shortcut_${i}_automation`;
            const isScript = config[entityKey]?.startsWith("script.");

            schema.push(
              { name: entityKey, selector: { entity: { domain: ["automation", "script", "scene", "button"] } } },
              { name: `shortcut_${i}_name`, selector: { text: {} } },
              { name: `shortcut_${i}_icon`, selector: { icon: {} } },
            );

            if (isScript) schema.push({ scriptInputs: i });

            labels[entityKey] = `Shortcut ${i} - Entity`;
            labels[`shortcut_${i}_name`] = `Shortcut ${i} - Name`;
            labels[`shortcut_${i}_icon`] = `Shortcut ${i} - Icon`;
          }
        }

        const visible = new Set(schema.filter(s => s.name).map((s) => s.name));
        visible.add("card_units"); // Appended by the shared editor.

        // Config → form data (adds virtual fields)
        const toForm = (cfg) => {
          const data = { ...cfg, show_icon:cfg.show_icon !== false, card_units:cfg.card_units ?? JellyKnobCard.minUnits, dial_mode: cfg.script !== undefined && cfg.script !== null ? "script" : "native" };
          (Array.isArray(cfg.mode_buttons) ? cfg.mode_buttons : []).slice(0, MAXM).forEach((b, i) => {
            const k = JellyKnobCard._slotKind(b);
            data[`mode_button_${i + 1}_kind`] = k;
            data[`mode_button_${i + 1}_value`] = b?.[k] ?? "";
            data[`mode_button_${i + 1}_name`] = b?.name ?? "";
            data[`mode_button_${i + 1}_icon`] = b?.icon ?? "";
          });
          (Array.isArray(cfg.fan_scenes) ? cfg.fan_scenes : []).slice(0, MAXF).forEach((s, i) => {
            data[`fan_scene_${i + 1}_entity`] = s?.entity ?? "";
            data[`fan_scene_${i + 1}_name`] = s?.name ?? "";
            data[`fan_scene_${i + 1}_icon`] = s?.icon ?? "";
          });
          // New (empty) slot defaults
          if (modeSlots > modeCount) data[`mode_button_${modeSlots}_kind`] ??= "hvac_mode";
          return data;
        };

        // Form data → config (folds virtual fields back, keeps unknown keys)
        const fromForm = (cfg, form) => {
          const out = { ...cfg };
          const virtual = /^(dial_mode|mode_button_\d+_|fan_scene_\d+_)/;
          // Plain fields that are currently visible follow the form (cleared → removed)
          visible.forEach((name) => {
            if (virtual.test(name)) return;
            if (form[name] === undefined) delete out[name];
            else out[name] = form[name];
          });
          // Fields the form carries that aren't in the schema (e.g. type) pass through
          Object.keys(form).forEach((k) => {
            if (!virtual.test(k) && !visible.has(k) && form[k] !== undefined && !(k in out)) out[k] = form[k];
          });

          // Dial mode: script mode keeps a script key; native drops it
          if (form.dial_mode === "script") {
            if (out.script === undefined || out.script === null) out.script = "";
          } else if (form.dial_mode === "native" && (cfg.script !== undefined && cfg.script !== null)) {
            delete out.script;
          }
          if (!out.entity?.startsWith("climate.")) {
            delete out.wall_hvac;
            delete out.cooling_arc;
          }
          if (!out.entity?.startsWith("climate.") || out.script != null || out.partner === out.entity || !out.partner) {
            delete out.partner;
          }

          // Slot lists: rebuild only visible slots, preserve extra keys per entry
          const rebuild = (existing, count, build) => {
            const list = Array.isArray(existing) ? existing : [];
            const result = [];
            for (let i = 0; i < count; i++) {
              const item = build(i + 1, list[i] || {});
              if (item) result.push(item);
            }
            // Entries beyond the visible slots are never touched
            return result.concat(list.slice(count));
          };
          const put = (obj, key, val) => {
            if (val === undefined || val === null || val === "") delete obj[key];
            else obj[key] = val;
          };

          if (modeSlots > 0) {
            const list = rebuild(cfg.mode_buttons, modeSlots, (n, base) => {
              const kind = form[`mode_button_${n}_kind`] || JellyKnobCard._slotKind(base);
              const value = form[`mode_button_${n}_value`];
              if (!value) {
                // Selecting the kind precedes entering a value in a new preset slot.
                return kind === "preset_mode" && !base.preset_mode ? {preset_mode:""} : null;
              }
              const item = { ...base };
              delete item.hvac_mode;
              delete item.preset_mode;
              item[kind] = value;
              put(item, "name", form[`mode_button_${n}_name`]);
              put(item, "icon", form[`mode_button_${n}_icon`]);
              return item;
            });
            if (list.length) out.mode_buttons = list;
            else if (modeSlots > 0) delete out.mode_buttons;
          }

          if (sceneSlots > 0) {
            const list = rebuild(cfg.fan_scenes, sceneSlots, (n, base) => {
              const entity = form[`fan_scene_${n}_entity`];
              // Placeholder entries (no entity yet) stay while they carry a placeholder
              if (!entity && !base.placeholder) return null;
              const item = { ...base };
              put(item, "entity", entity);
              put(item, "name", form[`fan_scene_${n}_name`]);
              put(item, "icon", form[`fan_scene_${n}_icon`]);
              return item;
            });
            if (list.length) out.fan_scenes = list;
            else delete out.fan_scenes;
          }
          return out;
        };

        return { schema, labels, toForm, fromForm };
      };
    }

    static HVAC_MODE_OPTIONS = ["off", "auto", "cool", "heat", "dry", "fan_only", "heat_cool"]
      .map((v) => ({ value: v, label: JellyKnobCard.labelFor(v) }));

    static _slotKind(entry) {
      return entry?.preset_mode != null ? "preset_mode" : "hvac_mode";
    }

    static async getConfigElement() {
      const editor = document.createElement("jelly-knob-editor");
      editor.setCardMeta({tag:this.cardTag, editorSchema:this.editorSchema, requiresEntity:true, minUnits:this.minUnits});
      return editor;
    }

    static getStubConfig(hass) {
      return JellyCardBase.getStubConfig.call(this, hass);
    }

    // ─── Config Validation ──────────────────────────────────────

    validateConfig(config) {
      this._forgetUndo();
      if (config.partner && (!config.entity.startsWith("climate.") || typeof config.partner !== "string" ||
          !/^climate\.[a-z0-9_]+$/.test(config.partner) || config.partner === config.entity || config.script != null)) {
        throw new Error("Choose two different climate entities in native mode.");
      }
      if (this._assetsLoaded) this._updateAvailability();
    }

    // Some host dashboards already supply a merged state, dispatch and undo.
    // Leave their primary entity ID intact so they can address the pair once.
    _standalonePair() {
      return !!this.config?.partner && typeof this.restorePair !== "function";
    }

    stateObj(id = this.config?.entity) {
      const first = super.stateObj(id);
      if (!this._standalonePair() || id !== this.config.entity) return first;
      const second = super.stateObj(this.config.partner);
      const unavailable = { state: "unavailable", attributes: {} };
      if (this.hass?.connected === false || [first, second].some(s =>
        !s?.state || ["unknown", "unavailable"].includes(s.state))) return unavailable;
      const a = first.attributes, b = second.attributes;
      const min = Math.max(a.min_temp ?? -Infinity, b.min_temp ?? -Infinity, this.config.min ?? -Infinity);
      const max = Math.min(a.max_temp ?? Infinity, b.max_temp ?? Infinity, this.config.max ?? Infinity);
      if (!(max > min) || (a.unit_of_measurement && b.unit_of_measurement &&
          a.unit_of_measurement !== b.unit_of_measurement)) return unavailable;
      const steps = [a.target_temp_step, b.target_temp_step].filter(n => Number.isFinite(n) && n > 0);
      const step = Number(this.config.step ?? (steps.length ? Math.max(...steps) : JellyKnobCard.DEFAULT_STEP));
      if (!(step > 0) || !Number.isFinite(step) ||
          steps.some(n => Math.abs(step / n - Math.round(step / n)) > 1e-6)) return unavailable;
      const active = first.state === "off" ? second : first;
      const attrs = { ...active.attributes, target_temp_step: step };
      if (Number.isFinite(min)) attrs.min_temp = min;
      if (Number.isFinite(max)) attrs.max_temp = max;
      for (const key of ["hvac_modes", "preset_modes", "fan_modes"]) {
        attrs[key] = (a[key] || []).filter(mode => b[key]?.includes(mode));
      }
      const rooms = [a.current_temperature, b.current_temperature].filter(Number.isFinite);
      if (rooms.length) attrs.current_temperature = rooms.reduce((x, y) => x + y) / rooms.length;
      return { ...active, entity_id: id, attributes: attrs,
        pairDiffers: first.state !== second.state || a.temperature !== b.temperature };
    }

    callService(domain, service, data) {
      if (domain === "climate" && this._standalonePair() && data.entity_id === this.config.entity) {
        const paired = this.stateObj();
        if (paired.state === "unavailable") return;
        if (service === "set_temperature") {
          const t = data.temperature;
          if (!Number.isFinite(t) || t < this._getMin() || t > this._getMax()) return;
          for (const target of [this.config.entity, this.config.partner]) {
            const attrs = super.stateObj(target).attributes;
            if (attrs.target_temp_step > 0) {
              const increments = (t - (attrs.min_temp ?? 0)) / attrs.target_temp_step;
              if (Math.abs(increments - Math.round(increments)) > 1e-6) return;
            }
          }
        }
        for (const field of ["hvac_mode", "preset_mode", "fan_mode"]) {
          if (field in data && !paired.attributes[field + "s"].includes(data[field])) return;
        }
        data = { ...data, entity_id: [this.config.entity, this.config.partner] };
      }
      const result = super.callService(domain, service, data);
      if (domain === "climate" && service === "set_temperature" && !this.isEditorPreview() &&
          this.hass?.callService && !this.qs(".dial-undo") && !this.config.script) {
        this._offerUndo(data.temperature);
        result?.catch?.(() => { this._forgetUndo(); this.render(); });
      }
      return result;
    }

    // ─── Lifecycle ──────────────────────────────────────────────

    afterLoad() {
      this.$card       = this.qs(".card");
      this.$title      = this.qs(".title");
      this.$status     = this.qs(".status");
      this.$value      = this.qs(".value");
      this.$unit       = this.qs(".unit");
      this.$icon       = this.qs(".prefix-icon");
      this.$toggle     = this.qs(".toggle");
      this.$svg        = this.qs(".knob-svg");
      this.$spokes     = this.qs(".knob-spokes");
      this.$outerArc   = this.qs(".knob-outer-arc");
      this.$pointer    = this.qs(".knob-pointer");
      this.$minLabel   = this.qs(".knob-min");
      this.$maxLabel   = this.qs(".knob-max");
      this.$decr       = this.qs(".knob-decr");
      this.$incr       = this.qs(".knob-incr");
      this.$shortcuts  = this.qs(".shortcuts");
      this.$roomMarker = this.qs(".knob-room-marker");

      this.$restore = this.qs(".knob-restore");
      this.$restore.onclick = () => this._restoreTargets();
      this._currentValue = null;
      this._initKnob();
      this._initFan();

      // Toggle tap
      if (this.$toggle) {
        this.bindInteractions(this.$toggle, {
          onTap: () => this._handleToggle()
        });
      }
    }

    // ─── Knob Interaction ───────────────────────────────────────

    _initKnob() {
      this._unbindKnob?.();
      let drag;
      const onDown = e => {
        if (!e.isPrimary || e.button !== 0 || drag || !this._canAdjust()) return;
        this.$svg.setPointerCapture(e.pointerId);
        drag = {id:e.pointerId, x:e.clientX, y:e.clientY, start:this._currentValue, config:this.config};
      };
      const onMove = e => {
        if (!drag || e.pointerId !== drag.id || !this._canAdjust()) return;
        if (drag.next == null && Math.hypot(e.clientX-drag.x,e.clientY-drag.y) < 5) return;
        const rect = this.$svg.getBoundingClientRect();
        const x = e.clientX - rect.left - rect.width/2;
        const y = e.clientY - rect.top - rect.height/2;
        if (Math.hypot(x,y) < rect.width*.22) return;
        const angle = (Math.atan2(y,x)*180/Math.PI+450)%360;
        const { ARC_START, ARC_END } = JellyKnobCard;
        if ((angle < ARC_START ? angle+360 : angle) > ARC_END) return;
        this._setValueOptimistic(this._angleToValue(angle));
        drag.next = this._currentValue;
      };
      const onUp = e => {
        if (!drag || e.pointerId !== drag.id) return;
        const {start,next,config} = drag;
        drag = null;
        if (this.$svg.hasPointerCapture(e.pointerId)) this.$svg.releasePointerCapture(e.pointerId);
        if (e.type !== "pointerup" || config !== this.config || !this._canAdjust() ||
            !Number.isFinite(next) || next === start) {
          if (next != null) this.render();
          return;
        }

        this._setValueOptimistic(next);
        this._sendValue(next);
      };
      this.$svg.addEventListener("pointerdown", onDown);
      this.$svg.addEventListener("pointermove", onMove);
      this.$svg.addEventListener("pointerup", onUp);
      this.$svg.addEventListener("pointercancel", onUp);
      this.$svg.addEventListener("lostpointercapture", onUp);

      // +/- buttons
      const flash = (btn) => {
        btn.classList.add("flash");
        setTimeout(() => btn.classList.remove("flash"), 120);
      };

      const buttons = new AbortController();
      this.$decr.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!this._canAdjust()) return;
        flash(this.$decr);
        const step = this._getStep();
        const min = this._getMin();
        const max = this._getMax();
        const rev = this.config.reverse && !this.config.cooling_arc;
        const next = rev
          ? Math.min(max, (this._currentValue ?? max) + step)
          : Math.max(min, (this._currentValue ?? min) - step);
        if (next === this._currentValue) return;
        this._setValueOptimistic(next);
        this._sendValue(next);
      }, { signal: buttons.signal });

      this.$incr.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!this._canAdjust()) return;
        flash(this.$incr);
        const step = this._getStep();
        const min = this._getMin();
        const max = this._getMax();
        const rev = this.config.reverse && !this.config.cooling_arc;
        const next = rev
          ? Math.max(min, (this._currentValue ?? min) - step)
          : Math.min(max, (this._currentValue ?? max) + step);
        if (next === this._currentValue) return;
        this._setValueOptimistic(next);
        this._sendValue(next);
      }, { signal: buttons.signal });

      this._unbindKnob = () => {
        buttons.abort();
        this.$svg.removeEventListener("pointerdown", onDown);
        this.$svg.removeEventListener("pointermove", onMove);
        this.$svg.removeEventListener("pointerup", onUp);
        this.$svg.removeEventListener("pointercancel", onUp);
        this.$svg.removeEventListener("lostpointercapture", onUp);
      };
    }

    // ─── Value Helpers ──────────────────────────────────────────

    _nativePercent() {
      return this.config.script == null && /^(light|fan)\./.test(this.config.entity);
    }

    _getMin() {
      if (!this._standalonePair() && this.config.min != null) return Number(this.config.min);
      if (this._nativePercent()) return 0;
      const entity = this.stateObj();
      return entity?.attributes?.min_temp ?? entity?.attributes?.min ?? JellyKnobCard.DEFAULT_MIN;
    }

    _getMax() {
      if (!this._standalonePair() && this.config.max != null) return Number(this.config.max);
      if (this._nativePercent()) return 100;
      const entity = this.stateObj();
      return entity?.attributes?.max_temp ?? entity?.attributes?.max ?? JellyKnobCard.DEFAULT_MAX;
    }

    _getStep() {
      if (this.config.step != null) return Number(this.config.step);
      if (this._nativePercent()) return 1;
      const entity = this.stateObj();
      return entity?.attributes?.target_temp_step ?? entity?.attributes?.step ?? JellyKnobCard.DEFAULT_STEP;
    }

    _targets() {
      const ids = this._standalonePair() ? [this.config.entity, this.config.partner] : [this.config.entity];
      return ids.map(id => super.stateObj(id)?.attributes?.temperature);
    }

    _canAdjust() {
      const state = this.stateObj()?.state;
      return !!state && !["unknown","unavailable"].includes(state) && this.hass?.connected !== false &&
        Number.isFinite(this._getCurrentValue());
    }

    _forgetUndo() {
      clearTimeout(this._undoTimer);
      this._original = null;
      if (this.$restore) this.$restore.hidden = true;
    }

    _offerUndo(next) {
      if (!this._canAdjust() || this.stateObj().state === "off") return;
      const original = this._original || this._targets();
      if (!original.every(Number.isFinite) || original.every(v => v === next)) return this._forgetUndo();
      this._original = original;
      this.$restore.textContent = "↶ Restore " + [...new Set(original)].map(v=>v+"°").join(" / ");
      this.$restore.hidden = false;
      clearTimeout(this._undoTimer);
      this._undoTimer = setTimeout(()=>this._forgetUndo(),10000);
    }

    _restoreTargets() {
      const targets = this._original;
      this._forgetUndo();
      if (!targets || !this._canAdjust() || this.stateObj().state === "off") return;
      const ids = [this.config.entity,this.config.partner];
      // Restore the actual previous targets separately, even when the pair differed.
      this._setValueOptimistic(targets[0]);
      targets.forEach((temperature,i)=>{
        super.callService("climate","set_temperature",{entity_id:ids[i],temperature})?.catch?.(()=>this.render());
      });
    }

    _getCurrentValue() {
      const entity = this.stateObj();
      if (!entity) return this._getMin();

      if (this._nativePercent()) {
        if (entity.state !== "on") return this._getMin();
        const { brightness, percentage } = entity.attributes;
        const value = this.config.entity.startsWith("light.")
          ? (Number.isFinite(brightness) ? Math.round(brightness * 100 / 255) : null)
          : percentage;
        // On/off-only devices do not supply a level.
        const percent = Number.isFinite(value) ? value : 100;
        return Math.min(this._getMax(), Math.max(this._getMin(), percent));
      }

      if (this.config.entity.startsWith("climate.")) {
        const targets = this.dialTargets || this._targets();
        if (!targets.every(Number.isFinite) || !Number.isFinite(entity.attributes.temperature)) return null;
      }
      // Climate: temperature attribute
      if (entity.attributes.temperature != null) {
        return Number(entity.attributes.temperature);
      }

      // Numeric entities report the value in their state.
      const val = Number(entity.state);
      return isNaN(val) ? this._getMin() : val;
    }

    _getUnit() {
      if (this.config.unit != null) return this.config.unit;
      if (this._nativePercent()) return "%";
      const entity = this.stateObj();
      return entity?.attributes?.unit_of_measurement || "";
    }

    // ─── Knob Angle Math ────────────────────────────────────────

    _isReversed() {
      return !!(this.config?.cooling_arc || this.config?.reverse);
    }

    _valueToAngle(val) {
      const { ARC_START, ARC_END } = JellyKnobCard;
      const sweep = ARC_END - ARC_START;
      const min = this._getMin();
      const max = this._getMax();
      const frac = this._isReversed()
        ? (max - val) / (max - min)
        : (val - min) / (max - min);
      return (ARC_START + frac * sweep) % 360;
    }

    _angleToValue(angle) {
      const { ARC_START, ARC_END } = JellyKnobCard;
      const sweep = ARC_END - ARC_START;
      const min = this._getMin();
      const max = this._getMax();
      const step = this._getStep();
      let normAngle = angle < ARC_START ? angle + 360 : angle;
      let raw = this._isReversed()
        ? max - (normAngle - ARC_START) / sweep * (max - min)
        : (normAngle - ARC_START) / sweep * (max - min) + min;
      raw = Math.round(raw / step) * step;
      return Math.max(min, Math.min(max, raw));
    }

    _polarToXY(angle, radius) {
      const { SVG_CENTER } = JellyKnobCard;
      const rad = (angle - 90) * Math.PI / 180;
      return [SVG_CENTER + radius * Math.cos(rad), SVG_CENTER + radius * Math.sin(rad)];
    }

    // ─── Draw Knob ──────────────────────────────────────────────

    _drawKnob(value) {
      if (!Number.isFinite(value)) {
        this.$value.textContent = "—";
        this.$unit.textContent = "";
        this.$spokes.replaceChildren();
        this.$pointer.removeAttribute("points");
        return;
      }
      const { ARC_START, ARC_END, ARC_RADIUS, SVG_CENTER, SPOKE_COUNT, OUTER_PAD } = JellyKnobCard;
      const sweep = ARC_END - ARC_START;
      const outerRadius = ARC_RADIUS + OUTER_PAD;

      // Outer arc
      const [ox0, oy0] = this._polarToXY(ARC_START, outerRadius);
      const [ox1, oy1] = this._polarToXY(ARC_END, outerRadius);
      const largeArc = sweep > 180 ? 1 : 0;
      this.$outerArc.setAttribute("d", `M${ox0},${oy0} A${outerRadius},${outerRadius} 0 ${largeArc} 1 ${ox1},${oy1}`);

      // Spokes
      const tempAngle = this._valueToAngle(value);
      let endAngle = tempAngle < ARC_START ? tempAngle + 360 : tempAngle;
      this.$spokes.innerHTML = "";

      for (let i = 0; i < SPOKE_COUNT; i++) {
        const frac = i / (SPOKE_COUNT - 1);
        const angle = (ARC_START + frac * sweep) % 360;
        const drawAngle = angle < ARC_START ? angle + 360 : angle;
        if (drawAngle > endAngle) break;

        // Pulse: spokes near pointer extend inward
        const distFromPointer = Math.abs(drawAngle - endAngle);
        const pulseExtra = Math.max(0, 10 - distFromPointer * 0.5) * 1.2;
        const innerR = ARC_RADIUS - 3 - pulseExtra;

        const [x0, y0] = this._polarToXY(angle, innerR);
        const [x1, y1] = this._polarToXY(angle, ARC_RADIUS + 8);
        const spoke = document.createElementNS("http://www.w3.org/2000/svg", "line");
        spoke.setAttribute("x1", x0);
        spoke.setAttribute("y1", y0);
        spoke.setAttribute("x2", x1);
        spoke.setAttribute("y2", y1);
        spoke.setAttribute("stroke-width", "3");
        this.$spokes.appendChild(spoke);
      }

      // Pointer — small triangle, 3:2 base:height, facing inward
      const pointerRad = (tempAngle - 90) * Math.PI / 180;
      const pointerHeight = 8;
      const halfBase = 6;
      const tipR = outerRadius - 2;
      const baseR = outerRadius - 2 + pointerHeight;
      const tipX = SVG_CENTER + tipR * Math.cos(pointerRad);
      const tipY = SVG_CENTER + tipR * Math.sin(pointerRad);
      const perpRad = pointerRad + Math.PI / 2;
      const bx1 = SVG_CENTER + baseR * Math.cos(pointerRad) + halfBase * Math.cos(perpRad);
      const by1 = SVG_CENTER + baseR * Math.sin(pointerRad) + halfBase * Math.sin(perpRad);
      const bx2 = SVG_CENTER + baseR * Math.cos(pointerRad) - halfBase * Math.cos(perpRad);
      const by2 = SVG_CENTER + baseR * Math.sin(pointerRad) - halfBase * Math.sin(perpRad);
      this.$pointer.setAttribute("points", `${tipX},${tipY} ${bx1},${by1} ${bx2},${by2}`);

      // Min/max labels (swap when reversed)
      const min = this._getMin();
      const max = this._getMax();
      const unit = this._getUnit();
      if (this._isReversed()) {
        this.$minLabel.textContent = `${max}${unit}`;
        this.$maxLabel.textContent = `${min}${unit}`;
      } else {
        this.$minLabel.textContent = `${min}${unit}`;
        this.$maxLabel.textContent = `${max}${unit}`;
      }

      // Center value readout
      const step = this._getStep();
      const decimals = step < 1 ? 1 : 0;
      if (this.$value) this.$value.textContent = this.config.wall_hvac && !this.config.show_step_precision ? String(value) : value.toFixed(decimals);
      if (this.$unit) this.$unit.textContent = unit;
    }

    // ─── Optimistic Value Update ────────────────────────────────

    _setValueOptimistic(val) {
      const step = this._getStep();
      this._currentValue = Math.round(val / step) * step;
      this._drawKnob(this._currentValue);
    }

    _sendValue(val) {
      if (!this._canAdjust() || !Number.isFinite(val)) return;
      const entity = this.stateObj();
      if (!entity) return;

      const domain = this.config.entity.split(".")[0];
      const unit = this._getUnit();

      // If a script is configured, call it with value + unit
      if (this.config.script === "") return; // Script mode awaits an explicit target.
      if (this.config.script) {
        this.callService("script", "turn_on", {
          entity_id: this.config.script,
          variables: { value: val, unit },
        });
        return;
      }

      // Otherwise use domain-specific services
      if (this._nativePercent()) {
        if (!Number.isFinite(val) || val < 0 || val > 100) return;
        val = Math.round(val);
        if (val === 0) {
          this.callService(domain, "turn_off", { entity_id: this.config.entity });
          return;
        }
      }
      if (domain === "climate") {
        this.callService("climate", "set_temperature", {
          entity_id: this.config.entity,
          temperature: val,
        });
      } else if (domain === "number" || domain === "input_number") {
        this.callService(domain, "set_value", {
          entity_id: this.config.entity,
          value: val,
        });
      } else if (domain === "fan") {
        this.callService("fan", "set_percentage", {
          entity_id: this.config.entity,
          percentage: val,
        });
      } else if (domain === "light") {
        this.callService("light", "turn_on", {
          entity_id: this.config.entity,
          brightness_pct: val,
        });
      }
    }

    // ─── Render ─────────────────────────────────────────────────

    render() {
      if (!this.hass || !this.config || !this.$card) return;

      const entity = this.stateObj();
      const blocked = !this._canAdjust();
      this.$decr.disabled = this.$incr.disabled = blocked;
      this.$svg.style.visibility = blocked ? "hidden" : "";
      if (blocked || entity?.state === "off") this._forgetUndo();
      if (this._standalonePair() && this._availabilityNote?.isConnected && this.hass.connected !== false) {
        const count = [this.config.entity,this.config.partner].filter(id=>{
          const state = super.stateObj(id)?.state;
          return state && !["unknown","unavailable"].includes(state);
        }).length;
        if (count === 1) this._availabilityNote.textContent = (this.config.name || "Climate")+" · 1 of 2 unavailable";
      }
      if (!entity) {
        this._drawKnob(null);
        this.$title.textContent = "Entity not found";
        this.$status.textContent = this.config.entity;
        this.$card.setAttribute("data-state", "unavailable");
        return;
      }

      const domain = this.config.entity.split(".")[0];
      const state = entity.state;
      const isOn = state !== "off" && state !== "unavailable";
      const name = this.config.name || entity.attributes.friendly_name || this.config.entity;
      const value = this._getCurrentValue();

      // State
      if (domain === "climate") {
        this.$card.setAttribute("data-state", state);
      } else {
        this.$card.setAttribute("data-state", isOn ? "on" : "off");
      }

      // Icon
      this.$card.setAttribute("data-compact", this.config.compact ? "true" : "false");
      const icon = this.config.show_icon === false ? null : (this.config.icon || entity.attributes.icon || null);
      this.$card.setAttribute("data-has-icon", icon ? "true" : "false");
      if (icon && this.$icon) {
        this.$icon.setAttribute("icon", icon);
      }

      this.$card.dataset.wallHvac = String(!!this.config.wall_hvac);
      this.$decr.setAttribute("aria-label", this.config.wall_hvac ? "Lower target temperature" : "Decrease");
      this.$incr.setAttribute("aria-label", this.config.wall_hvac ? "Raise target temperature" : "Increase");
      // Name + status inside knob
      this.$title.textContent = name;
      this.$status.textContent = getClimateStatusText(state, domain);

      // Knob
      this._currentValue = value;
      this._drawKnob(value);

      // Opt-in: room temperature marker + status suffix
      this._renderRoomTemp(entity);
      if (entity.pairDiffers) this.$status.textContent = "ACs differ";
      if (domain === "climate" && value == null && isOn) {
        const room = entity.attributes.current_temperature;
        this.$status.textContent = "Target unknown" +
          (this.config.show_room_temp && Number.isFinite(room) ? " · "+room+"°" : "");
      }

      // Shortcuts
      this._renderShortcuts();

      // Opt-in: fan pill + back face
      this._renderFan();
    }

    // ─── Opt-in: room temperature marker ────────────────────────

    _renderRoomTemp(entity) {
      const room = Number(entity?.attributes?.current_temperature);
      const show = !!this.config.show_room_temp && entity?.attributes?.current_temperature != null && Number.isFinite(room);
      this.$card.setAttribute("data-room-marker", show ? "true" : "false");
      if (!show || !this.$roomMarker) return;

      const min = this._getMin();
      const max = this._getMax();
      const clamped = Math.max(min, Math.min(max, room));
      const { ARC_RADIUS, OUTER_PAD } = JellyKnobCard;
      const [x, y] = this._polarToXY(this._valueToAngle(clamped), ARC_RADIUS + OUTER_PAD);
      this.$roomMarker.setAttribute("cx", x);
      this.$roomMarker.setAttribute("cy", y);
      this.$status.textContent += ` · ${room.toFixed(1)}°`;
    }

    // ─── Opt-in: fan pill + flip ────────────────────────────────

    _hasFan() {
      return !!this.config?.fan_entity;
    }

    _initFan() {
      this.$flip      = this.qs(".flip");
      this.$fanPill   = this.qs(".fan-pill");
      this.$fanLabel  = this.qs(".fan-pill-label");
      this.$fanIcon   = this.qs(".fan-pill-icon");
      this.$back      = this.qs(".back-face");
      this.$backTitle = this.qs(".back-title");
      this.$backStatus = this.qs(".back-status");
      this.$backIcon  = this.qs(".back-fan-icon");
      this.$backSpeed = this.qs(".back-speed");
      this.$segments  = this.qs(".fan-segments");
      this.$fanScenes = this.qs(".fan-scenes");
      this._segmentsKey = null;
      this._fanScenesKey = null;

      const holdMs = JellyKnobCard.FAN_HOLD_MS;
      this.$fanPill.style.setProperty("--hold-ms", `${holdMs}ms`);

      // afterLoad re-runs on reconnect — scope raw listeners so they never stack
      this._fanAbort?.abort();
      this._fanAbort = new AbortController();
      const opts = { signal: this._fanAbort.signal };

      // Visual hold progress (gesture timing itself is in bindInteractions)
      const startPress = () => this.$fanPill.classList.add("pressing");
      const endPress = () => this.$fanPill.classList.remove("pressing");
      this.$fanPill.addEventListener("pointerdown", startPress, opts);
      ["pointerup", "pointercancel", "pointerleave"].forEach((t) =>
        this.$fanPill.addEventListener(t, endPress, opts));
      // Long-press must not open the browser / WebView context menu
      this.$fanPill.addEventListener("contextmenu", (e) => e.preventDefault(), opts);

      this.bindInteractions(this.$fanPill, {
        holdTime: holdMs,
        onTap: () => this._toggleFan(),
        onHold: () => { endPress(); this._setFlipped(true); },
      });

      this.bindInteractions(this.qs(".back-btn"), {
        onTap: () => this._setFlipped(false),
      });

      this.bindInteractions(this.qs(".fan-toggle"), {
        onTap: () => this._toggleFan(),
      });

      this.$segments.addEventListener("click", (e) => {
        const seg = e.target.closest?.(".fan-seg");
        if (!seg || seg.disabled) return;
        e.stopPropagation();
        this._setFanSpeed(seg.dataset.kind, seg.dataset.value);
      }, opts);

      this.$fanScenes.addEventListener("click", (e) => {
        const btn = e.target.closest?.(".shortcut");
        if (!btn || btn.dataset.placeholder === "true") return;
        e.stopPropagation();
        const entityId = btn.dataset.entity;
        if (entityId && !this.isEditorPreview() && this.hass?.connected !== false) {
          executeShortcut(this.hass, { automation: entityId });
        }
      }, opts);
    }

    _initWallFanPicker() {
      const pill = this.$fanPill;
      this.qs("#ceiling-speed-picker")?.remove();
      const picker = document.createElement("div");
      picker.id = "ceiling-speed-picker";
      picker.hidden = true;
      picker.setAttribute("role", "group");
      picker.setAttribute("aria-label", "Ceiling fan speed");
      pill.after(picker);
      pill.setAttribute("aria-controls", picker.id);
      pill.setAttribute("aria-expanded", "false");
      pill.setAttribute("aria-label", "Ceiling fan. Tap for power, hold for speed.");
      this._pickerAbort = new AbortController();
      const opts = {signal:this._pickerAbort.signal};
      for (const [percent,label] of [[0,"Off"],[50,"Half speed"],[100,"Full speed"]]) {
        const b = document.createElement("button");
        b.textContent = label;
        b.dataset.percent = percent;
        b.onclick = () => {
          if (!this.config.fan_entity?.startsWith("fan.") || !this._fanState().available || this.hass.connected === false) return;
          const entity_id = this.config.fan_entity;
          if (percent) this.callService("fan","set_percentage",{entity_id,percentage:percent});
          else this.callService("fan","turn_off",{entity_id});
          this._setFlipped(false);
          pill.focus();
        };
        picker.append(b);
      }
      pill.addEventListener("keydown", e => {
        if (e.key === "ArrowDown") { e.preventDefault(); this._setFlipped(true); picker.firstChild.focus(); }
      },opts);
      pill.addEventListener("click", e => { if (e.detail === 0) this._toggleFan(); },opts);
      this.shadowRoot.addEventListener("keydown", e => {
        if (e.key === "Escape" && !picker.hidden) { this._setFlipped(false); pill.focus(); }
      },opts);
      document.addEventListener("pointerdown", e => {
        if (!picker.hidden && !e.composedPath().some(n => n === picker || n === pill)) this._setFlipped(false);
      },{...opts,capture:true});
      for (const el of [picker,pill]) {
        el.addEventListener("pointerenter", e => {
          if (e.pointerType === "mouse") {clearTimeout(this._wallFanTimer); this._setFlipped(true);}
        },opts);
        el.addEventListener("pointerleave", e => {
          if (e.pointerType === "mouse") this._wallFanTimer = setTimeout(() => this._setFlipped(false),180);
        },opts);
      }
      opts.signal.addEventListener("abort", () => clearTimeout(this._wallFanTimer),{once:true});
    }

    _setFlipped(flipped) {
      const picker = this.qs("#ceiling-speed-picker");
      if (this.config?.wall_hvac && picker) {
        picker.hidden = !flipped || !this._fanState().available;
        this.$fanPill.setAttribute("aria-expanded", String(!picker.hidden));
        return;
      }
      if (!this.$flip) return;
      this.$flip.classList.toggle("flipped", !!flipped && this._hasFan());
      this.$back?.setAttribute("aria-hidden", flipped ? "false" : "true");
    }

    /** @returns {{ on: boolean, pct: number|null, available: boolean }} */
    _fanState() {
      const fan = this.stateObj(this.config.fan_entity);
      if (!fan) return { on: false, pct: null, available: false };
      const available = fan.state !== "unavailable" && fan.state !== "unknown";
      const on = fan.state === "on";
      const pct = this.config.fan_entity.startsWith("fan.") && typeof fan.attributes.percentage === "number"
        ? fan.attributes.percentage
        : null;
      return { on, pct, available };
    }

    /** Spin duration: faster with speed; fixed rate for on/off-only fans */
    _spinDuration({ on, pct }) {
      if (!on) return null;
      if (pct == null || pct <= 0) return 1.0;
      return 2.0 - (Math.min(100, pct) / 100) * 1.6; // 2.0s → 0.4s
    }

    _applySpin(el, dur) {
      if (!el) return;
      el.setAttribute("data-spinning", dur ? "true" : "false");
      if (dur) el.style.setProperty("--spin-dur", `${dur.toFixed(2)}s`);
    }

    _fanModesEntityId() {
      if (this.config.fan_modes_entity) return this.config.fan_modes_entity;
      return this.config.entity?.startsWith("climate.") ? this.config.entity : null;
    }

    /** Order climate fan_modes low → high; unknown modes keep their order at the end */
    static orderFanModes(modes) {
      const rank = {
        auto: 0, silent: 1, quiet: 1, low: 2, medium_low: 3, mid: 4, middle: 4, medium: 4,
        medium_high: 5, high: 6, max: 7, strong: 7, turbo: 8, boost: 8,
      };
      return modes
        .map((m, i) => ({ m, r: rank[String(m).toLowerCase()] ?? 100 + i }))
        .sort((a, b) => a.r - b.r)
        .map(({ m }) => m);
    }

    static labelFor(mode) {
      const s = String(mode).replace(/_/g, " ");
      return s.charAt(0).toUpperCase() + s.slice(1);
    }

    /**
     * Segments for the back face.
     * climate source → its fan_modes; fan.* → Auto (if preset) + 1..N steps; else none.
     */
    _fanSegments() {
      const modesId = this._fanModesEntityId();
      const climate = modesId ? this.stateObj(modesId) : null;
      if (climate && Array.isArray(climate.attributes.fan_modes) && climate.attributes.fan_modes.length) {
        const current = climate.attributes.fan_mode;
        const segs = JellyKnobCard.orderFanModes(climate.attributes.fan_modes).map((m) => ({
          kind: "climate", value: m, label: JellyKnobCard.labelFor(m), active: m === current,
        }));
        return { segs, label: current != null ? `AC fan · ${JellyKnobCard.labelFor(current)}` : "AC fan", disabled: climate.state === "unavailable" };
      }

      const fan = this.stateObj(this.config.fan_entity);
      if (fan && this.config.fan_entity.startsWith("fan.") && typeof fan.attributes.percentage_step === "number") {
        const step = fan.attributes.percentage_step || 25;
        const n = Math.min(6, Math.max(1, Math.round(100 / step)));
        const pct = fan.attributes.percentage;
        const presets = fan.attributes.preset_modes || [];
        const segs = [];
        if (presets.includes("auto")) {
          segs.push({ kind: "preset", value: "auto", label: "Auto", active: fan.attributes.preset_mode === "auto" });
        }
        for (let i = 1; i <= n; i++) {
          const target = Math.round(i * (100 / n));
          segs.push({
            kind: "pct", value: String(target), label: String(i),
            active: fan.state === "on" && fan.attributes.preset_mode !== "auto" && typeof pct === "number" && Math.abs(pct - target) < (50 / n),
          });
        }
        return { segs, label: typeof pct === "number" && fan.state === "on" ? `${pct}%` : "", disabled: fan.state === "unavailable" };
      }

      return { segs: [], label: "On / off only", disabled: false };
    }

    _renderFan() {
      if (!this.$flip) return;
      const enabled = this._hasFan();
      const wallFan = this.config.wall_hvac && this.config.fan_entity?.startsWith("fan.");
      if (wallFan && !this._pickerAbort) {
        this._setFlipped(false);
        this._initWallFanPicker();
      } else if (!wallFan && this._pickerAbort) {
        this._removeWallFanPicker();
      }
      this.$flip.classList.toggle("has-flip", enabled);
      if (!enabled) {
        this.$flip.classList.remove("flipped");
        return;
      }

      const fan = this.stateObj(this.config.fan_entity);
      const st = this._fanState();
      const dur = this._spinDuration(st);

      // Front pill
      this.$fanPill.setAttribute("data-on", st.on ? "true" : "false");
      this.$fanLabel.textContent = !fan ? "Fan ?"
        : !st.available ? "Fan —"
        : st.pct != null && st.on ? `Fan ${st.pct}%`
        : st.on ? "Fan on" : "Fan off";
      this.$fanPill.title = fan ? "" : `Fan entity not found: ${this.config.fan_entity}`;
      this._applySpin(this.$fanIcon, dur);
      const picker = this.qs("#ceiling-speed-picker");
      if (this.config.wall_hvac && picker) {
        this.$fanPill.disabled = !st.available;
        if (!st.available) this._setFlipped(false);
        this.$fanLabel.textContent = !st.available ? "Unavailable" : !st.on ? "Fan off"
          : st.pct === 50 ? "Half speed" : st.pct === 100 ? "Full speed" : st.pct == null ? "Fan on" : st.pct + "%";
        for (const b of picker.children) {
          b.disabled = !st.available;
          b.setAttribute("aria-pressed", String(st.available && Number(b.dataset.percent) === (st.on ? st.pct : 0)));
        }
        return;
      }

      // Back face
      this.$back.setAttribute("data-state", st.on ? "on" : "off");
      this.$backTitle.textContent = this.config.fan_name || fan?.attributes?.friendly_name || this.config.fan_entity;
      this.$backStatus.textContent = !fan ? "Not found" : !st.available ? "Unavailable" : st.on ? "On" : "Off";
      this._applySpin(this.$backIcon, dur);

      const { segs, label, disabled } = this._fanSegments();
      this.$backSpeed.textContent = label;
      const segKey = segs.map((s) => `${s.kind}:${s.value}`).join(",");
      if (segKey !== this._segmentsKey) {
        this._segmentsKey = segKey;
        this.$segments.innerHTML = "";
        segs.forEach((s) => {
          const b = document.createElement("button");
          b.className = "fan-seg";
          b.dataset.kind = s.kind;
          b.dataset.value = s.value;
          b.textContent = s.label;
          this.$segments.appendChild(b);
        });
      }
      [...this.$segments.children].forEach((b, i) => {
        b.setAttribute("data-active", segs[i]?.active ? "true" : "false");
        b.disabled = !!disabled;
      });

      this._renderFanScenes();
    }

    _renderFanScenes() {
      const list = (Array.isArray(this.config.fan_scenes) ? this.config.fan_scenes : [])
        .slice(0, JellyKnobCard.MAX_FAN_SCENES);
      const key = JSON.stringify(list);
      if (key === this._fanScenesKey) return;
      this._fanScenesKey = key;
      this.$fanScenes.innerHTML = "";
      list.forEach((sc) => {
        const b = document.createElement("button");
        b.className = "shortcut";
        const ent = sc.entity && this.stateObj(sc.entity) ? sc.entity : "";
        if (ent) b.dataset.entity = ent;
        else {
          b.dataset.placeholder = "true";
          b.title = `PLACEHOLDER: ${sc.name || "Fan scene"} — ${sc.placeholder || (sc.entity ? `${sc.entity} not found` : "script not created")}`;
        }
        const icon = document.createElement("ha-icon");
        icon.setAttribute("icon", sc.icon || "mdi:fan");
        const span = document.createElement("span");
        span.className = "t-label";
        span.textContent = sc.name || "Scene";
        b.append(icon, span);
        this.$fanScenes.appendChild(b);
      });
    }

    _toggleFan() {
      const id = this.config.fan_entity;
      const fan = this.stateObj(id);
      if (!fan || fan.state === "unavailable" || fan.state === "unknown") return;
      const desiredState = fan.state === "on" ? "off" : "on";
      this.optimisticToggle({
        entityId: id,
        desiredState,
        applyOptimistic: () => {
          this.$fanPill.setAttribute("data-on", desiredState === "on" ? "true" : "false");
          this.$back.setAttribute("data-state", desiredState);
        },
        rollback: () => this.render(),
        confirm: (next) => next?.state === desiredState,
      });
    }

    _setFanSpeed(kind, value) {
      if (kind === "climate") {
        const id = this._fanModesEntityId();
        if (id) this.callService("climate", "set_fan_mode", { entity_id: id, fan_mode: value });
      } else if (kind === "preset") {
        this.callService("fan", "set_preset_mode", { entity_id: this.config.fan_entity, preset_mode: value });
      } else if (kind === "pct") {
        this.callService("fan", "set_percentage", { entity_id: this.config.fan_entity, percentage: Number(value) });
      }
      // Optimistic highlight
      [...this.$segments.children].forEach((b) => {
        b.setAttribute("data-active", b.dataset.kind === kind && b.dataset.value === value ? "true" : "false");
      });
    }

    // ─── Dynamic Height ─────────────────────────────────────────

    _hasShortcuts() {
      if (this._modeButtons().length) return true;
      for (let i = 1; i <= JellyKnobCard.MAX_SHORTCUTS; i++) {
        if (this.config[`shortcut_${i}_automation`]) return true;
      }
      return false;
    }

    getLayoutOptions() {
      const rows = this._hasShortcuts() ? 5 : 4;
      return { grid_columns: 4, grid_min_columns: 2, grid_rows: rows, grid_min_rows: 4 };
    }

    getCardSize() {
      return this._hasShortcuts() ? 5 : 4;
    }

    // ─── Shortcuts ───────────────────────────────────────────────

    _renderShortcuts() {
      if (this._modeButtons().length) {
        this._renderModeButtons();
        return;
      }
      const shortcuts = [];
      for (let i = 1; i <= JellyKnobCard.MAX_SHORTCUTS; i++) {
        const automation = this.config[`shortcut_${i}_automation`];
        const name = this.config[`shortcut_${i}_name`];
        const icon = this.config[`shortcut_${i}_icon`];
        const parameter = this.config[`shortcut_${i}_parameter`];
        if (automation) shortcuts.push({ automation, name, icon, parameter, index: i });
      }

      if (shortcuts.length > 0) {
        this.$shortcuts.innerHTML = shortcuts.map((s) => {
          const displayName = s.name || "Action";
          const displayIcon = s.icon || "mdi:gesture-tap";
          return `
            <button class="shortcut" data-index="${s.index}">
              <ha-icon icon="${displayIcon}"></ha-icon>
              <span class="t-label">${displayName}</span>
            </button>
          `;
        }).join("");
        this.$shortcuts.style.display = "grid";

        shortcuts.forEach((s) => {
          const btn = this.qs(`.shortcut[data-index="${s.index}"]`);
          if (btn) {
            const stop = (e) => e.stopPropagation();
            btn.addEventListener("pointerdown", stop);
            btn.addEventListener("pointerup", stop);
            btn.addEventListener("click", (e) => {
              stop(e);
              if (!this.isEditorPreview() && this.hass?.connected !== false) executeShortcut(this.hass, s);
            });
          }
        });
      } else {
        this.$shortcuts.style.display = "none";
      }
    }

    // ─── Opt-in: HVAC mode buttons ───────────────────────────────

    _modeButtons() {
      const list = this.config?.mode_buttons;
      if (!Array.isArray(list) || !this.config.entity?.startsWith("climate.")) return [];
      return list.filter(b => b?.hvac_mode || b?.preset_mode).slice(0, JellyKnobCard.MAX_SHORTCUTS);
    }

    _renderModeButtons() {
      const entity = this.stateObj();
      const attrs = entity?.attributes || {};
      const buttons = this._modeButtons().map((b, i) => {
        const isPreset = b.preset_mode != null;
        const value = isPreset ? b.preset_mode : b.hvac_mode;
        const supported = isPreset
          ? Array.isArray(attrs.preset_modes) && attrs.preset_modes.includes(value)
          : Array.isArray(attrs.hvac_modes) && attrs.hvac_modes.includes(value);
        const active = supported && (isPreset ? attrs.preset_mode === value : entity?.state === value);
        return { ...b, index: i + 1, isPreset, value, supported, active };
      });

      const key = JSON.stringify(buttons.map((b) => [b.value, b.isPreset, b.supported, b.name, b.icon]));
      if (key !== this._modeButtonsKey) {
        this._modeButtonsKey = key;
        this.$shortcuts.innerHTML = "";
        buttons.forEach((b) => {
          const btn = document.createElement("button");
          btn.className = "shortcut mode-btn";
          btn.dataset.index = String(b.index);
          btn.dataset.value = b.value ?? "";
          btn.dataset.kind = b.isPreset ? "preset" : "hvac";
          if (!b.supported) {
            btn.dataset.placeholder = "true";
            btn.title = `PLACEHOLDER: ${b.name || b.value} — ${b.isPreset ? "preset_mode" : "hvac_mode"} "${b.value}" not supported by ${this.config.entity}`;
          }
          const icon = document.createElement("ha-icon");
          icon.setAttribute("icon", b.icon || "mdi:gesture-tap");
          const span = document.createElement("span");
          span.className = "t-label";
          span.textContent = b.name || JellyKnobCard.labelFor(b.value);
          btn.append(icon, span);
          const stop = (e) => e.stopPropagation();
          btn.addEventListener("pointerdown", stop);
          btn.addEventListener("pointerup", stop);
          btn.addEventListener("click", (e) => {
            stop(e);
            if (btn.dataset.placeholder === "true") return;
            this._setMode(btn.dataset.kind, btn.dataset.value);
          });
          this.$shortcuts.appendChild(btn);
        });
      }
      this.$shortcuts.style.display = "grid";
      [...this.$shortcuts.children].forEach((btn, i) => {
        btn.setAttribute("data-active", buttons[i]?.active ? "true" : "false");
      });
    }

    async _setMode(kind, value) {
      const entity_id = this.config.entity;
      const prev = [...this.$shortcuts.children].map((b) => b.getAttribute("data-active"));
      [...this.$shortcuts.children].forEach((b) => {
        b.setAttribute("data-active", b.dataset.kind === kind && b.dataset.value === value ? "true" : "false");
      });
      try {
        if (kind === "preset") {
          await this.callService("climate", "set_preset_mode", { entity_id, preset_mode: value });
        } else {
          await this.callService("climate", "set_hvac_mode", { entity_id, hvac_mode: value });
        }
      } catch (err) {
        console.warn("Jelly Knob: mode change failed", err);
        [...this.$shortcuts.children].forEach((b, i) => b.setAttribute("data-active", prev[i] ?? "false"));
      }
    }

    // ─── Toggle ──────────────────────────────────────────────────

    _handleToggle() {
      const entity = this.stateObj();
      if (!entity) return;
      if (entity.state === "unavailable" || entity.state === "unknown") return;

      const domain = this.config.entity.split(".")[0];

      if (domain === "climate") {
        const isOff = entity.state === "off";
        const cool = isOff && this.config.wall_hvac && entity.attributes.hvac_modes?.includes("cool");
        const svc = cool ? "set_hvac_mode" : isOff ? "turn_on" : "turn_off";
        this.callService("climate", svc, { entity_id: this.config.entity, ...(cool ? {hvac_mode:"cool"} : {}) });

        this.optimisticToggle({
          sendToggle: false,
          desiredState: isOff ? (cool ? "cool" : "auto") : "off",
          applyOptimistic: () => {
            this.$card.setAttribute("data-state", isOff ? (cool ? "cool" : "auto") : "off");
            this.$status.textContent = isOff ? (cool ? "Cooling" : "Auto") : "Off";
          },
          rollback: () => this.render(),
          confirm: (next) => isOff ? next?.state !== "off" : next?.state === "off",
        });
      } else {
        const desiredState = entity.state === "off" ? "on" : "off";
        this.optimisticToggle({
          desiredState,
          applyOptimistic: () => {
            this.$card.setAttribute("data-state", desiredState);
            this.$status.textContent = desiredState === "on" ? "On" : "Off";
          },
          rollback: () => this.render(),
          confirm: (next) => {
            const nextIsOn = next?.state !== "off" && next?.state !== "unavailable";
            return nextIsOn === (desiredState === "on");
          },
        });
      }
    }

    // ─── Cleanup ─────────────────────────────────────────────────

    _removeWallFanPicker() {
      this._pickerAbort?.abort();
      this._pickerAbort = null;
      this.qs("#ceiling-speed-picker")?.remove();
      this.$fanPill.disabled = false;
      this.$fanPill.removeAttribute("aria-controls");
      this.$fanPill.removeAttribute("aria-expanded");
      this.$fanPill.setAttribute("aria-label", "Fan");
    }

    disconnectedCallback() {
      this._forgetUndo();
      if (this._pickerAbort) this._removeWallFanPicker();
      this._unbindKnob?.();
      this._fanAbort?.abort();
      super.disconnectedCallback();
    }
  }
);

registerCard("jelly-knob-card", "Jelly Knob Card", "Circular arc knob control with spokes, pointer, +/- buttons, and optional shortcuts");
