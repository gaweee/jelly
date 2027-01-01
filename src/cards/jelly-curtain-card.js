import { registerCard } from "../register.js";
import "./jelly-curtain-editor.js";
import JellyCardBase from "../jelly-base.js";

/**
 * Curtain Card — cover control with a cluster-style header, a two-ended
 * closure bar, ◀ ▶ play buttons and 0 / 50 / 100 % closure presets.
 *
 * The card speaks in % CLOSED. HA's `current_position` is % OPEN
 * (100 = fully open), so closed = 100 − current_position.
 *
 * Config:
 *   entity        — cover entity (single layer), or
 *   layers        — [{ entity, name }, …]  multiple layers (e.g. sheer + blackout);
 *                   a chip per layer selects which one the controls act on
 *   name          — title override (default: friendly_name of the selected layer)
 *   icon_set      — "curtain" (side drapes, default) | "blind" (roller)
 *   slat_control  — single Venetian blind, 50% horizontal and 0% opaque
 *   default_layer — index of the layer selected on load (default 0)
 *
 * Layered (day / night) mode:
 *   Each layer may carry `role: "day" | "night"`. When there are two or more
 *   layers and every layer resolves to a role, the card switches to the
 *   layered UI: one toggle per layer (multi-select), ◀ 0 50 100 ▶ controls that
 *   act on every selected layer, and a closure rim around the card.
 *   Legacy aliases: a layer without a role (or `role: "auto"`) named "Outer"
 *   resolves to day, "Inner" to night (also "Day" / "Night"). Anything else
 *   keeps the original single-selection chip behaviour, as does `entity:`.
 */

const ROLE_ORDER = ["day", "night"];
const ROLE_ALIASES = { outer: "day", day: "day", inner: "night", night: "night" };
const ROLE_META = {
  day: { icon: "mdi:white-balance-sunny", label: "Day curtain" },
  night: { icon: "mdi:weather-night", label: "Night curtain" },
};

/** Resolve a layer's role: explicit role first, then legacy name alias. */
function resolveRole(layer) {
  const role = String(layer?.role ?? "").trim().toLowerCase();
  if (ROLE_META[role]) return role;
  return ROLE_ALIASES[String(layer?.name ?? "").trim().toLowerCase()] || null;
}

const SVG_NS = "http://www.w3.org/2000/svg";

// cover supported_features bits
const SF_OPEN = 1;
const SF_CLOSE = 2;
const SF_SET_POSITION = 4;
const SF_STOP = 8;
const SF_SET_TILT_POSITION = 128;

const PRESETS = [0, 50, 100]; // % closed
const PRESET_TOLERANCE = 2;

/**
 * Inline SVG icon for a cover set + closure level.
 * mdi has open/closed curtains and shades but no "partial" variant,
 * so all six are drawn here to keep the three states consistent.
 * @param {"curtain"|"blind"} set
 * @param {"open"|"partial"|"closed"} level
 * @returns {string}
 */
export function coverIconSvg(set, level) {
  const attrs = `viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;

  if (set === "blind") {
    const h = { open: 2, partial: 8, closed: 15 }[level];
    const bottom = 5 + h;
    let slats = "";
    for (let y = 8; y < bottom - 1; y += 3) {
      slats += `<line x1="5" y1="${y}" x2="19" y2="${y}" stroke-width="1" opacity="0.6"/>`;
    }
    return `<svg ${attrs}>
      <rect x="2" y="2" width="20" height="3" rx="1.5"/>
      <path d="M3.5 5 V${bottom} M20.5 5 V${bottom}"/>
      ${slats}
      <line x1="3" y1="${bottom}" x2="21" y2="${bottom}" stroke-width="2.2"/>
      <circle cx="12" cy="${bottom + 2}" r="0.9" fill="currentColor" stroke="none"/>
    </svg>`;
  }

  // Curtain — two side drapes hanging from a rod
  const w = { open: 3.2, partial: 6, closed: 9.4 }[level];
  const lx = 2 + w;           // left drape inner edge
  const rx = 22 - w;          // right drape inner edge
  const folds = (x0, x1) => {
    if (x1 - x0 < 5) return "";
    const mid = (x0 + x1) / 2;
    return `<line x1="${mid}" y1="6" x2="${mid}" y2="20" stroke-width="1" opacity="0.6"/>`;
  };
  return `<svg ${attrs}>
    <line x1="1.5" y1="3" x2="22.5" y2="3" stroke-width="2"/>
    <path d="M2.5 4.5 H${lx} V21 H2.5 Z"/>
    <path d="M${rx} 4.5 H21.5 V21 H${rx} Z"/>
    ${folds(2.5, lx)}${folds(rx, 21.5)}
  </svg>`;
}

if (!customElements.get("jelly-curtain-card")) customElements.define(
  "jelly-curtain-card",
  class JellyCurtainCard extends JellyCardBase {

    static minUnits = 2;

    static get cardTag() { return "jelly-curtain-card"; }

    static get cardDomains() { return ["cover"]; }

    /* ── Editor: managed layers list ── */

    static async getConfigElement() {
      return document.createElement("jelly-curtain-editor");
    }

    static getStubConfig(hass) {
      const cover = JellyCardBase._pickEntity(hass, ["cover"]) || "";
      return {
        type: "custom:jelly-curtain-card",
        icon_set: "curtain",
        layers: cover ? [{ entity: cover, name: "" }] : [],
      };
    }

    /** entity is optional when layers are given */
    async setConfig(config) {
      if (!config) throw new Error("Jelly: config is required");
      const resetSelection = this.config?.default_layer !== config.default_layer;
      this.config = config;
      const layers = this._layers();
      const max = layers.length - 1;
      const wanted = Number(config.default_layer ?? 0);
      this._selected = Math.max(0, Math.min(max, Number.isInteger(wanted) ? wanted : 0));

      // Layered mode: 2+ layers, all with a resolvable role (stable day → night order)
      const roles = layers.map((l) => ({ ...l, role: resolveRole(l) }));
      this._roleLayers = layers.length >= 2 && roles.every((l) => l.role)
        ? roles.slice().sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))
        : null;

      // Reconfig: keep still-valid selection, drop stale motion intents
      const ids = new Set(layers.map((l) => l.entity));
      const kept = resetSelection ? [] : [...(this._selection || [])].filter((id) => ids.has(id));
      this._selection = new Set(kept.length ? kept : [layers[this._selected]?.entity].filter(Boolean));
      this._motion ??= new Map();
      for (const id of [...this._motion.keys()]) if (!ids.has(id)) this._motion.delete(id);
      this._layersKey = null;
      this._togglesKey = null;
      this._iconKey = null;

      await this._ensureAssets();
      this._syncMode();
      this._applyCardDimensions();
      this.render?.();
    }

    /** HA grid rows are the height authority */
    _applyCardDimensions() {}

    getLayoutOptions() {
      return { grid_columns: 4, grid_min_columns: 2, grid_rows: 2, grid_min_rows: 2 };
    }

    getCardSize() { return 2; }

    afterLoad() {
      this.$card = this.qs(".card");
      this.$title = this.qs(".title");
      this.$status = this.qs(".status");
      this.$icon = this.qs(".cover-icon");
      this.$layers = this.qs(".layers");
      this.$fillL = this.qs(".fill-l");
      this.$fillR = this.qs(".fill-r");
      this.$btnOpen = this.qs(".ctl-open");
      this.$btnClose = this.qs(".ctl-close");
      this.$presets = [...this.shadowRoot.querySelectorAll(".preset")];
      this._layersKey = null;

      // afterLoad re-runs on reconnect — scope listeners so they never stack
      this._abort?.abort();
      this._abort = new AbortController();
      const opts = { signal: this._abort.signal };

      const stopAnd = (fn) => (e) => { e.stopPropagation(); fn(); };
      this.$slat = this.qs(".slat");
      this.$slat.addEventListener("click", stopAnd(() => {
        const { entity, sf, moving } = this._model();
        const target = this._slatTarget(entity, sf, moving);
        if (target != null) this.callService("cover", "set_cover_tilt_position", {
          entity_id: this._layer().entity, tilt_position: target,
        });
      }), opts);
      this.$btnOpen.addEventListener("click", stopAnd(() => this._handleDirection("open")), opts);
      this.$btnClose.addEventListener("click", stopAnd(() => this._handleDirection("close")), opts);
      this.$presets.forEach((btn) => {
        btn.addEventListener("click", stopAnd(() => this._handlePreset(Number(btn.dataset.closed))), opts);
      });
      this.$layers.addEventListener("click", (e) => {
        const chip = e.target.closest?.(".layer-chip");
        if (!chip) return;
        e.stopPropagation();
        this._selected = Number(chip.dataset.index);
        this.render();
      }, opts);

      this._buildLayeredDom(opts);
      this._motion ??= new Map();
      this._syncMode();
    }

    disconnectedCallback() {
      this._abort?.abort();
      this._rimObserver?.disconnect();
      this._rimObserver = null;
      cancelAnimationFrame(this._rimFrame);
      this._rimTarget = this._rimPosition = null;
      this._motion?.clear();
      super.disconnectedCallback();
    }

    /* ── Layered (day / night) mode ── */

    /** Create the layered-only DOM once; (re)bind observers + listeners every time. */
    _buildLayeredDom(opts) {
      if (!this.$card) return;
      if (!this.$ltoggles) {
        this.$ltoggles = document.createElement("div");
        this.$ltoggles.className = "ltoggles";
        this.qs(".header").append(this.$ltoggles);

        this.$lcontrols = document.createElement("div");
        this.$lcontrols.className = "lcontrols";
        this.$lcontrols.innerHTML = `
          <button class="lbtn ctl-open" data-act="open" aria-label="Open"><ha-icon icon="mdi:menu-left"></ha-icon></button>
          <button class="lbtn t-label" data-closed="0">0%</button>
          <button class="lbtn t-label" data-closed="50">50%</button>
          <button class="lbtn t-label" data-closed="100">100%</button>
          <button class="lbtn ctl-close" data-act="close" aria-label="Close"><ha-icon icon="mdi:menu-right"></ha-icon></button>`;
        this.$card.append(this.$lcontrols);

        const svg = document.createElementNS(SVG_NS, "svg");
        svg.classList.add("closure-rim");
        svg.setAttribute("aria-hidden", "true");
        this.$rim = document.createElementNS(SVG_NS, "path");
        this.$rim.setAttribute("pathLength", "100");
        svg.append(this.$rim);
        this.$card.append(svg);
      }

      this._rimObserver?.disconnect();
      this._rimObserver = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        const r = Math.min(20.5, width / 2 - 1.5, height - 3);
        if (r <= 0) return;
        const y = height - 1.5;
        this.$rim.setAttribute("d",
          `M1.5 ${y - r} a${r} ${r} 0 0 0 ${r} ${r} H${width - r - 1.5} a${r} ${r} 0 0 0 ${r} -${r}`);
      });
      // The absolutely positioned SVG spans the padding as well as the content.
      this._rimObserver.observe(this.$rim.ownerSVGElement);

      this.$ltoggles.addEventListener("click", (e) => {
        const id = e.target.closest?.("button")?.dataset.entity;
        if (!id) return;
        e.stopPropagation();
        if (this._selection.has(id)) this._selection.delete(id);
        else this._selection.add(id);
        this.render();
      }, opts);

      this.$lcontrols.addEventListener("click", (e) => {
        const button = e.target.closest?.("button");
        if (!button || button.disabled) return;
        e.stopPropagation();
        this._runLayered(button);
      }, opts);
    }

    /** Toggle layered/legacy presentation; layered toggles are emptied when unused. */
    _syncMode() {
      if (!this.$card) return;
      const layered = !!this._roleLayers;
      this.$card.setAttribute("data-mode", layered ? "layered" : "single");
      if (layered && this.$rim) this.$rim.style.visibility = "";
      if (!layered && this.$ltoggles) {
        this.$ltoggles.replaceChildren();
        this.$rim.style.visibility = "hidden";
      }
    }

    _runLayered(button) {
      const target = button.dataset.closed ?? null;
      const act = button.dataset.act ?? null;
      for (const [service, ids] of this._commands(act, target)) {
        const data = { entity_id: ids };
        if (service === "set_cover_position") data.position = 100 - Number(target);
        const direction = service === "open_cover" ? "opening" : service === "close_cover" ? "closing" : null;
        const pending = new Map();
        for (const id of ids) {
          if (service === "set_cover_position") { this._motion.delete(id); continue; }
          const intent = { direction, initial: this.stateObj(id) };
          this._motion.set(id, intent);
          pending.set(id, intent);
        }
        this.render();
        Promise.resolve(this.callService("cover", service, data)).catch(() => {
          for (const [id, intent] of pending) {
            if (this._motion.get(id) === intent) this._motion.delete(id);
          }
          this.render();
          this.$status.textContent = "Command failed";
        });
      }
    }

    /** Effective motion of a cover, honouring a just-issued command the motor hasn't reported yet. */
    _motionOf(s) {
      const intent = this._motion.get(s.entity_id);
      if (!intent) return s.state;
      // A second tap must stop even before the motor reports that it started.
      if (s !== intent.initial) {
        const pos = s.attributes.current_position;
        const ended = intent.direction === "opening" ? pos === 100
          : intent.direction === "closing" ? (pos === 0 || s.state === "closed")
          : !["opening", "closing"].includes(s.state);
        if (ended || s.state === intent.direction || s.state === "unavailable") {
          this._motion.delete(s.entity_id);
          return s.state;
        }
      }
      return intent.direction;
    }

    /**
     * Map service → entity ids for a control press on the selected layers.
     * Empty map = control disabled.
     * @param {"open"|"close"|null} act     direction button, or null for a preset
     * @param {string|null} target          preset % closed, or null for a direction button
     */
    _commands(act, target) {
      const groups = new Map();
      const open = target === "0" || act === "open";
      const direction = open ? "opening" : "closing";
      const selected = [...this._selection].map((id) => this.stateObj(id));
      if (!selected.length || selected.some((s) => !s || s.state === "unavailable")) return groups;
      const stop = target == null && selected.some((s) =>
        this._motionOf(s) === direction && (s.attributes.supported_features & SF_STOP));
      for (const s of selected) {
        const flags = s.attributes.supported_features || 0;
        let service;
        if (stop) {
          if (this._motionOf(s) !== direction || !(flags & SF_STOP)) continue;
          service = "stop_cover";
        } else if (target != null && (flags & SF_SET_POSITION)) service = "set_cover_position";
        else if (target !== "50" && (flags & (open ? SF_OPEN : SF_CLOSE))) service = open ? "open_cover" : "close_cover";
        else return new Map();
        if (!groups.has(service)) groups.set(service, []);
        groups.get(service).push(s.entity_id);
      }
      return groups;
    }

    // Interpolate the two ends explicitly. Android WebView can disable CSS
    // transitions, and a motor may report only its final position.
    _setRim(left, right, known) {
      const key = known ? left + ":" + right : null;
      if (key != null && key === this._rimTarget) return;
      cancelAnimationFrame(this._rimFrame);
      this._rimTarget = key;
      const draw = (l, r) => {
        this._rimPosition = known ? [l, r] : null;
        this.$rim.setAttribute("stroke-dasharray", [l, Math.max(0, 100 - l - r), r, 100].join(" "));
      };
      const from = this._rimPosition;
      if (!known || !from || (!this.hasAttribute("data-panel-motion") &&
          matchMedia("(prefers-reduced-motion: reduce)").matches)) {
        draw(left, right);
        return;
      }
      const distance = Math.max(Math.abs(left - from[0]), Math.abs(right - from[1]));
      const duration = Math.max(180, 1400 * distance / 50);
      const start = performance.now();
      const step = now => {
        const t = Math.max(0, Math.min(1, (now - start) / duration));
        const k = t * t * (3 - 2 * t);
        draw(from[0] + (left - from[0]) * k, from[1] + (right - from[1]) * k);
        if (t < 1) this._rimFrame = requestAnimationFrame(step);
      };
      this._rimFrame = requestAnimationFrame(step);
    }

    _renderLayered() {
      this.$card.setAttribute("data-available", "true");
      this.$title.textContent = this.config.name || "Curtains";

      // Toggles are rebuilt only when the layer set changes
      const key = this._roleLayers.map((l) => `${l.entity}|${l.role}|${l.name ?? ""}`).join(",");
      if (key !== this._togglesKey) {
        this._togglesKey = key;
        this.$ltoggles.replaceChildren(...this._roleLayers.map((l) => {
          const meta = ROLE_META[l.role];
          const button = document.createElement("button");
          button.className = "layer-chip";
          button.dataset.entity = l.entity;
          button.title = l.name ? `${meta.label} (${l.name})` : meta.label;
          button.setAttribute("aria-label", button.title);
          const icon = document.createElement("ha-icon");
          icon.setAttribute("icon", meta.icon);
          button.append(icon);
          return button;
        }));
      }
      for (const chip of this.$ltoggles.children) {
        const active = this._selection.has(chip.dataset.entity);
        chip.dataset.active = String(active);
        chip.setAttribute("aria-pressed", String(active));
      }

      // Keep the two ends in chip order, even when Night was selected first.
      const states = this._roleLayers.filter(l => this._selection.has(l.entity)).map(l => this.stateObj(l.entity));
      const closed = states.map((s) => {
        const p = s?.attributes.current_position;
        if (!s || s.state === "unavailable") return null;
        if (Number.isFinite(p)) return 100 - p;
        return s.state === "closed" ? 100 : s.state === "open" ? 0 : null;
      });
      const same = closed.length > 0 && closed.every((v) => v === closed[0]);
      const value = same ? closed[0] : null;
      const moving = states.some((s) => ["opening", "closing"].includes(s && this._motionOf(s)));

      this.$status.textContent = !states.length ? "Select a layer"
        : states.some((s) => !s || s.state === "unavailable") ? "Unavailable"
        : moving ? "Moving"
        : closed.some((v) => v == null) ? "Position unknown"
        : !same ? "Different positions"
        : value === 100 ? "Closed" : value === 0 ? "Open" : `${Math.round(value)}% closed`;

      // A single selection fills from both ends. With two layers each owns
      // its own half, so stale or different positions cannot erase the other.
      const half = v => Math.max(0, Math.min(100, v ?? 0)) / 2;
      const left = half(closed[0]);
      const right = half(closed[closed.length - 1]);
      this._setRim(left, right, closed.some(v => v != null));
      this.$card.setAttribute("data-state", value > 0 ? "on" : "off");
      this._renderIcon(value);

      for (const button of this.$lcontrols.children) {
        const act = button.dataset.act ?? null;
        const target = button.dataset.closed ?? null;
        const commands = this._commands(act, target);
        button.disabled = !commands.size;
        if (target != null) {
          button.dataset.active = String(!moving && value != null &&
            Math.abs(value - Number(target)) <= PRESET_TOLERANCE);
        } else {
          const stop = commands.has("stop_cover");
          button.dataset.active = String(stop);
          button.setAttribute("aria-label", stop ? "Stop" : act === "open" ? "Open" : "Close");
          button.firstElementChild.setAttribute("icon",
            stop ? "mdi:pause" : act === "open" ? "mdi:menu-left" : "mdi:menu-right");
        }
      }
    }

    /* ── Config helpers ── */

    _layers() {
      const raw = Array.isArray(this.config?.layers) && this.config.layers.length
        ? this.config.layers
        : [{ entity: this.config?.entity }];
      return raw
        .map((l) => (typeof l === "string" ? { entity: l } : { ...l }))
        .filter((l) => l.entity);
    }

    _layer() {
      const layers = this._layers();
      return layers[this._selected] || layers[0];
    }

    /**
     * Derive the cover's view model from HA state.
     * @returns {{ entity, sf, closed: number|null, moving: "open"|"close"|null }}
     */
    _model() {
      const layer = this._layer();
      const entity = layer ? this.stateObj(layer.entity) : null;
      if (!entity) return { entity: null, sf: 0, closed: null, moving: null };

      const sf = Number(entity.attributes.supported_features) || 0;
      const pos = entity.attributes.current_position;
      let closed = null;
      if (typeof pos === "number") closed = Math.max(0, Math.min(100, 100 - pos));
      else if (entity.state === "closed") closed = 100;
      else if (entity.state === "open") closed = 0;

      const moving = entity.state === "opening" ? "open"
        : entity.state === "closing" ? "close"
        : null;

      return { entity, sf, closed, moving };
    }

    /* ── Render ── */

    render() {
      if (!this.hass || !this.config || !this.$card) return;

      this.$slat.hidden = !this.config.slat_control || !!this._roleLayers;
      this.$card.toggleAttribute("data-slat", !this.$slat.hidden);
      if (this._roleLayers && this.$ltoggles) {
        this._renderLayered();
        return;
      }

      const layer = this._layer();
      const { entity, sf, closed, moving } = this._model();

      this._renderLayerChips();
      if (!this.$slat.hidden) {
        const target = this._slatTarget(entity, sf, moving);
        this.$slat.disabled = target == null;
        const tilt = entity?.attributes.current_tilt_position;
        // Retain the last confirmed angle while the motor is travelling.
        if (target != null) this.$slat.style.setProperty("--slat-angle", Math.round(tilt * 1.8) + "deg");
        this.$slat.setAttribute("aria-label", target == null ? "Tilt unavailable"
          : target === 0 ? "Tilt slats to opaque" : "Tilt slats to daylight");
        this.$slat.title = this.$slat.getAttribute("aria-label");
      }

      if (!entity) {
        this.$card.setAttribute("data-state", "off");
        this.$card.setAttribute("data-available", "false");
        this.$title.textContent = this.config.name || "Curtain";
        this.$status.textContent = layer ? `Not found: ${layer.entity}` : "Choose a cover or add layers";
        this._renderIcon(null);
        this._renderBar(0);
        this._renderControls({ sf: 0, closed: null, moving: null });
        return;
      }

      const unavailable = entity.state === "unavailable";
      this.$card.setAttribute("data-available", unavailable ? "false" : "true");

      // Accent when partly or fully closed
      this.$card.setAttribute("data-state", closed != null && closed > 0 ? "on" : "off");

      this.$title.textContent =
        this.config.name || entity.attributes.friendly_name || layer.entity;

      this.$status.textContent = unavailable ? "Unavailable"
        : closed == null ? "Unknown"
        : closed === 0 ? "Open"
        : closed === 100 ? "Closed"
        : `${Math.round(closed)}% closed`;

      if (!this.$slat.hidden && !unavailable) {
        const tilt = entity.attributes.current_tilt_position;
        const height = closed >= 99 ? "Down" : Math.round(closed) + "%";
        this.$status.textContent = moving ? (moving === "open" ? "Raising" : "Lowering")
          : entity.attributes.current_position === 100 ? "Lower to tilt"
          : this.$slat.disabled ? "Tilt unavailable"
          : height + " · " + (Math.abs(tilt - 50) <= 2 ? "Daylight"
            : tilt === 0 ? "Opaque" : "Tilt " + Math.round(tilt) + "%");
      }
      this._renderIcon(closed);
      this._renderBar(closed ?? 0);
      this._renderControls({ sf: unavailable ? 0 : sf, closed, moving });
    }

    _slatTarget(entity, sf, moving) {
      if (!this.config.slat_control || moving || !(sf & SF_SET_TILT_POSITION)
          || !["open", "closed"].includes(entity?.state)) return null;
      const { current_position: height, current_tilt_position: tilt } = entity.attributes;
      if (!Number.isFinite(height) || height < 0 || height >= 100
          || !Number.isFinite(tilt) || tilt < 0 || tilt > 100) return null;
      // Horizontal on the staircase blind is halfway through its rotation.
      return Math.abs(tilt - 50) <= 2 ? 0 : 50;
    }

    _renderLayerChips() {
      const layers = this._layers();
      const key = layers.map((l) => `${l.entity}|${l.name ?? ""}`).join(",");
      if (key !== this._layersKey) {
        this._layersKey = key;
        if (layers.length > 1) {
          this.$layers.innerHTML = layers.map((l, i) =>
            `<button class="layer-chip t-micro" data-index="${i}"></button>`
          ).join("");
          this.$layers.querySelectorAll(".layer-chip").forEach((chip, i) => {
            chip.textContent = layers[i].name || `Layer ${i + 1}`;
          });
        } else {
          this.$layers.innerHTML = "";
        }
        this.$card.setAttribute("data-layers", layers.length > 1 ? "multi" : "single");
      }
      this.$layers.querySelectorAll(".layer-chip").forEach((chip) => {
        chip.setAttribute("data-active", Number(chip.dataset.index) === this._selected ? "true" : "false");
      });
    }

    _renderIcon(closed) {
      const set = this.config.icon_set === "blind" ? "blind" : "curtain";
      const level = closed == null || closed === 0 ? "open" : closed === 100 ? "closed" : "partial";
      const key = `${set}:${level}`;
      if (key === this._iconKey) return;
      this._iconKey = key;
      this.$icon.innerHTML = coverIconSvg(set, level);
    }

    _renderBar(closed) {
      const half = `${closed / 2}%`;
      this.$fillL.style.width = half;
      this.$fillR.style.width = half;
    }

    _renderControls({ sf, closed, moving }) {
      // Play buttons: moving direction is highlighted and shows pause
      const setDir = (btn, dir, featureBit) => {
        const active = moving === dir;
        btn.setAttribute("data-active", active ? "true" : "false");
        btn.disabled = !(sf & featureBit);
        btn.querySelector("ha-icon").setAttribute(
          "icon",
          active && (sf & SF_STOP) ? "mdi:pause" : dir === "open" ? "mdi:menu-left" : "mdi:menu-right"
        );
        btn.setAttribute("aria-label", active ? "Stop" : dir === "open" ? "Open" : "Close");
      };
      setDir(this.$btnOpen, "open", SF_OPEN);
      setDir(this.$btnClose, "close", SF_CLOSE);

      // Presets: highlighted only when not moving and within tolerance
      const canSet = !!(sf & SF_SET_POSITION);
      this.$presets.forEach((btn) => {
        const target = Number(btn.dataset.closed);
        const match = !moving && closed != null && Math.abs(closed - target) <= PRESET_TOLERANCE;
        btn.setAttribute("data-active", match ? "true" : "false");
        btn.disabled = canSet
          ? false
          : target === 50 || (target === 0 && !(sf & SF_OPEN)) || (target === 100 && !(sf & SF_CLOSE));
      });
    }

    /* ── Actions ── */

    _handleDirection(dir) {
      const layer = this._layer();
      const { entity, sf, moving } = this._model();
      if (!entity || entity.state === "unavailable") return;
      const entity_id = layer.entity;

      if (moving === dir && (sf & SF_STOP)) {
        this.callService("cover", "stop_cover", { entity_id });
        return;
      }
      this.callService("cover", dir === "open" ? "open_cover" : "close_cover", { entity_id });
    }

    /** @param {number} closedTarget — 0, 50 or 100 (% closed) */
    _handlePreset(closedTarget) {
      const layer = this._layer();
      const { entity, sf } = this._model();
      if (!entity || entity.state === "unavailable") return;
      const entity_id = layer.entity;

      if (sf & SF_SET_POSITION) {
        this.callService("cover", "set_cover_position", {
          entity_id,
          position: 100 - closedTarget,
        });
      } else if (closedTarget === 0) {
        this.callService("cover", "open_cover", { entity_id });
      } else if (closedTarget === 100) {
        this.callService("cover", "close_cover", { entity_id });
      }
    }
  }
);

registerCard("jelly-curtain-card", "Jelly Curtain Card", "Cover control with closure bar, play buttons, 0/50/100% presets and optional layers");
