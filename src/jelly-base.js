// Base class for Jelly cards. Handles asset loading, shadow DOM, helpers, gestures, and optimistic UI.
import "./theme.js";
import "./jelly-editor.js";
import { JELLY_BASE_CSS, JELLY_CARD_ASSETS } from "./generated/inline-assets.js";

const DEFAULT_OPTIMISTIC_TIMEOUT = 1200;

export class JellyCardBase extends HTMLElement {
  static assetCache = new Map();
  static _baseCssPromise = null;
  static _baseCss = '';
  static cardTag = null; // subclasses should set; used for editor helpers
  static cardDomains = null; // optional preferred domains for entity picker
  static minUnits = 2; // minimum height units (50 + 50*u px); subclasses override

  constructor() {
    super();
    this._assetsLoaded = false;
    this._assetPromise = null;
    this._pendingToggles = [];
    this._gestureBindings = [];
    this._animState = null;
  }

  async setConfig(config) {
    if (!config) throw new Error("Jelly: configuration is required");
    this.config = { ...config };
    if (!config.entity) {
      if (!this.shadowRoot) this.attachShadow({mode:"open"});
      if (!this._assetsLoaded) this.shadowRoot.innerHTML =
        "<ha-card style='display:block;padding:16px'>Choose an entity in the visual editor.</ha-card>";
      this._updateAvailability();
      return;
    }
    if (typeof this.validateConfig === "function") {
      this.validateConfig(config);
    }

    await this._ensureAssets();
    this._updateAvailability();
    this._applyCardDimensions();
    this.render?.();
  }

  set hass(hass) {
    this._hass = hass;
    this._resolvePending();
    if (this._assetsLoaded) {
      this._updateAvailability();
      this.render?.();
    }
  }

  _updateAvailability() {
    const card = this.shadowRoot?.querySelector("ha-card");
    if (!card || !this._hass) return;
    let message = this._hass.connected === false ? "Home Assistant disconnected" : "";
    if (!message && this.constructor.requiresEntity && !this.config?.entity) message = "Choose an entity";
    if (!message && ["jelly-knob-card", "jelly-toggle-card"].includes(this.localName) && this.config?.entity) {
      const state = this.stateObj()?.state;
      if (!state || ["unknown", "unavailable"].includes(state)) {
        message = !state ? "Entity missing" : state === "unknown" ? "Awaiting state" : "Device unavailable";
      }
    }
    if (message) {
      if (!this._availabilityNote) {
        const note = this._availabilityNote = document.createElement("div");
        note.setAttribute("role", "status");
        note.style.cssText = "position:absolute;inset:0;z-index:4;display:grid;place-content:center;padding:12px;text-align:center;background:var(--ha-card-background,#272737);border-radius:inherit;color:var(--primary-text-color,#d9dcf0)";
        card.style.position ||= "relative";
        card.append(note);
      }
      for (const child of card.children) if (child !== this._availabilityNote && !child.inert) {
        child.inert = true;
        child.dataset.jellyAvailabilityLock = "";
      }
      this._availabilityNote.textContent = [this.config?.name, message].filter(Boolean).join(" · ");
    } else if (this._availabilityNote) {
      this._availabilityNote.remove();
      this._availabilityNote = null;
      for (const child of card.querySelectorAll("[data-jelly-availability-lock]")) {
        child.inert = false;
        delete child.dataset.jellyAvailabilityLock;
      }
    }
  }

  get hass() {
    return this._hass;
  }

  qs(selector) {
    return this.shadowRoot?.querySelector(selector) || null;
  }

  stateObj(entityId = this.config?.entity) {
    return this._hass?.states?.[entityId];
  }

  static get requiresEntity() {
    return this.prototype.setConfig === JellyCardBase.prototype.setConfig;
  }

  isEditorPreview() {
    if (this.preview === true) return true;
    for (let el = this; el; el = el.parentElement || el.getRootNode()?.host) {
      if (el.matches("hui-card-preview, hui-card-picker, hui-dialog-edit-card, hui-dialog-create-card")) return true;
    }
    return false;
  }

  callService(domain, service, data) {
    if (this.isEditorPreview() || this._hass?.connected === false) return;
    if (!this._hass?.callService) return;
    return this._hass.callService(domain, service, data);
  }

  /**
   * Wire tap / double-tap / long-press / swipe semantics to a target element.
   * Widgets only supply handlers; base handles timing + cleanup.
   */
  bindInteractions(target, handlers = {}) {
    if (!target) return () => {};

    const {
      onTap,
      onDoubleTap,
      directTapSelector,
      onHold,
      onSwipe,
      holdTime = 500,
      doubleTime = 250,
      swipeThreshold = 24
    } = handlers;

    let holdTimer = null;
    let tapTimer = null;
    let lastTap = 0;
    let directTarget = null;
    let suppressUntil = 0;
    let pointerDown = false;
    let holdFired = false;
    let startX = 0;
    let startY = 0;

    const clearTimers = () => {
      if (holdTimer) clearTimeout(holdTimer);
      if (tapTimer) clearTimeout(tapTimer);
      holdTimer = tapTimer = null;
    };

    const cancel = () => {
      pointerDown = false;
      if (directTapSelector) lastTap = 0;
      holdFired = false;
      clearTimers();
    };

    const handlePointerDown = (ev) => {
      if (directTapSelector) {
        if (!ev.isPrimary || ev.button !== 0) return cancel();
        directTarget = ev.target.closest(directTapSelector);
      }
      pointerDown = true;
      holdFired = false;
      clearTimers();
      startX = ev.clientX;
      startY = ev.clientY;

      if (onHold) {
        holdTimer = setTimeout(() => {
          holdFired = true;
          onHold();
        }, holdTime);
      }
    };

    const handlePointerUp = (ev) => {
      if (!pointerDown) return;
      pointerDown = false;

      if (holdFired) {
        cancel();
        return;
      }

      // Swipe detection
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      if (absX > swipeThreshold || absY > swipeThreshold) {
        const dir =
          absX > absY ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
        onSwipe?.(dir);
        cancel();
        return;
      }

      const now = Date.now();
      // A precise switch tap performs the row action immediately. Consume the
      // second tap of the same gesture, even if it lands on the row label.
      if (directTapSelector && onDoubleTap) {
        if (now < suppressUntil) return;
        if (directTarget && directTarget.contains(ev.target)) {
          clearTimers();
          lastTap = 0;
          suppressUntil = now + doubleTime;
          onDoubleTap();
          return;
        }
      }
      if (onDoubleTap && now - lastTap <= doubleTime) {
        clearTimers();
        lastTap = 0;
        onDoubleTap();
        return;
      }

      lastTap = now;
      if (onTap) {
        tapTimer = setTimeout(() => {
          onTap();
        }, doubleTime);
      }
      clearTimeout(holdTimer);
    };

    const handlePointerLeave = () => {
      if (pointerDown) cancel();
    };

    target.addEventListener("pointerdown", handlePointerDown);
    target.addEventListener("pointerup", handlePointerUp);
    target.addEventListener("pointercancel", cancel);
    target.addEventListener("pointerleave", handlePointerLeave);

    const cleanup = () => {
      cancel();
      target.removeEventListener("pointerdown", handlePointerDown);
      target.removeEventListener("pointerup", handlePointerUp);
      target.removeEventListener("pointercancel", cancel);
      target.removeEventListener("pointerleave", handlePointerLeave);
    };

    this._gestureBindings.push(cleanup);
    return cleanup;
  }

  optimisticToggle(options = {}) {
    const {
      entityId = this.config?.entity,
      desiredState,
      applyOptimistic,
      rollback,
      confirm,
      timeout = DEFAULT_OPTIMISTIC_TIMEOUT,
      sendToggle = true
    } = options;

    if (!entityId) return;

    if (typeof applyOptimistic === "function") {
      applyOptimistic();
    }

    const predicate =
      typeof confirm === "function"
        ? confirm
        : (state) => (desiredState ? state?.state === desiredState : false);

    const pending = {
      entityId,
      confirm: predicate,
      rollback,
      timer: null
    };

    pending.timer = setTimeout(() => {
      this._dropPending(pending, true);
    }, timeout);

    this._pendingToggles.push(pending);

    if (sendToggle) {
      this.callService("homeassistant", "toggle", { entity_id: entityId });
    }
  }

  // ─── Card Dimension Helpers ─────────────────────────────

  /**
   * Returns the number of height units for this card.
   * Reads from config.card_units, floored by the class minimum.
   */
  _getCardUnits() {
    const min = this.constructor.minUnits ?? 1;
    const configured = this.config?.card_units ?? min;
    return Math.max(min, configured);
  }

  /**
   * Compute card height: 50 + 50 * units.
   * 2u = 150px, 3u = 200px, 4u = 250px.
   */
  static unitsToPx(units) {
    return 50 + 50 * units;
  }

  /**
   * Apply --jelly-card-height and --jelly-card-units CSS custom properties
   * on the host element so all card CSS can reference them.
   */
  _applyCardDimensions() {
    const units = this._getCardUnits();
    const height = JellyCardBase.unitsToPx(units);
    const host = this.shadowRoot?.host || this;
    host.style.setProperty('--jelly-card-height', `${height}px`);
    host.style.setProperty('--jelly-card-units', String(units));
  }

  /**
   * Layout hints for HA Sections grid.
   */
  getLayoutOptions() {
    const units = this._getCardUnits();
    const min = this.constructor.minUnits ?? 1;
    return {
      grid_columns: 4,
      grid_min_columns: 2,
      grid_rows: units,
      grid_min_rows: min,
    };
  }

  getCardSize() {
    return this._getCardUnits();
  }

  // ----- Lovelace editor plumbing -----

  /**
   * Override in subclass to define per-widget editor fields.
   * Return { schema: [...], labels: {...} }.
   * schema entries use HA selector format: { name, selector }.
   * If not overridden, a default entity picker is generated from cardDomains.
   */
  static get editorSchema() {
    return null; // subclasses override; null = use default
  }

  static async getConfigElement() {
    const el = document.createElement("jelly-card-editor");
    el.setCardMeta({
      tag: this.cardTag,
      requiresEntity: this.requiresEntity,
      minUnits: this.prototype._applyCardDimensions === JellyCardBase.prototype._applyCardDimensions ? this.minUnits : null,
      domains: this.cardDomains,
      editorSchema: this.editorSchema,  // per-widget override
    });
    return el;
  }

  static getStubConfig(hass) {
    const tag = this.cardTag || "jelly-card";
    const entity = this._pickEntity(hass, this.cardDomains) || "";
    return { type: `custom:${tag}`, entity };
  }

  static _pickEntity(hass, domains) {
    if (!hass || !hass.states) return null;
    const preferred = domains && domains.length ? domains : ["light", "switch", "scene"];
    for (const domain of preferred) {
      const found = Object.keys(hass.states).find((id) => id.startsWith(domain + "."));
      if (found) return found;
    }
    return domains?.length ? null : Object.keys(hass.states)[0] || null;
  }

  disconnectedCallback() {
    this._gestureBindings.forEach((fn) => fn());
    this._gestureBindings = [];
    this._pendingToggles.forEach((p) => p.timer && clearTimeout(p.timer));
    this._pendingToggles = [];
  }

  connectedCallback() {
    if (this._assetsLoaded) {
      if (typeof this.afterLoad === "function") this.afterLoad();
      this._applyCardDimensions();
      this.render?.();
    }
  }

  async _ensureAssets() {
    if (this._assetsLoaded) return;
    if (!this._assetPromise) {
      this._assetPromise = this._loadAssets();
    }
    await this._assetPromise;
  }

  async _loadAssets() {
    const tag = this.tagName.toLowerCase();
    // Resolve shared base CSS once.
    if (!JellyCardBase._baseCss) {
      JellyCardBase._baseCss = JELLY_BASE_CSS;
    }

    const cached = JellyCardBase.assetCache.get(tag);

    let html;
    let css;

    if (cached) {
      ({ html, css } = cached);
    } else {
      const assets = JELLY_CARD_ASSETS[tag];
      if (!assets) {
        throw new Error(`Jelly: missing inline assets for ${tag}`);
      }
      ({ html, css } = assets);
      JellyCardBase.assetCache.set(tag, { html, css });
    }

    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }

    this.shadowRoot.innerHTML = `<style>${JellyCardBase._baseCss}\n${css}</style>${html}`;

    if (typeof this.afterLoad === "function") {
      this.afterLoad();
    }

    this._applyCardDimensions();
    this._assetsLoaded = true;
    this._updateAvailability();
  }

  _resolvePending() {
    if (!this._pendingToggles.length || !this._hass) return;

    this._pendingToggles.slice().forEach((pending) => {
      const state = this.stateObj(pending.entityId);
      if (pending.confirm(state)) {
        this._dropPending(pending, false);
      }
    });
  }

  _dropPending(pending, shouldRollback) {
    if (pending.timer) clearTimeout(pending.timer);

    const idx = this._pendingToggles.indexOf(pending);
    if (idx !== -1) {
      this._pendingToggles.splice(idx, 1);
    }

    if (shouldRollback && typeof pending.rollback === "function") {
      pending.rollback();
    }
  }
}

export default JellyCardBase;
