import { registerCard } from "../register.js";
import "./jelly-scene-editor.js";
import JellyCardBase from "../jelly-base.js";

/**
 * Scene Card — shows a title and a horizontal scrollable row of scene buttons.
 * Each scene is a squarish icon button; the active scene is highlighted.
 *
 * Config:
 *   entity  — (optional) input_text / input_select entity tracking the active scene
 *   name    — (optional) display name override
 *   entries — [{ entity: "scene.movie_night" }, …]
 *
 * Opt-in per-entry keys (defaults keep the original behaviour):
 *   name        — label override (default: friendly_name)
 *   icon        — icon override (default: entity icon, else mdi:palette)
 *   placeholder — reason text; renders a dimmed, non-actionable button for a
 *                 scene/script that does not exist yet (entity may be omitted)
 *   entity may also be a script.* — it is run with script.turn_on
 */

if (!customElements.get("jelly-scene-card")) customElements.define(
  "jelly-scene-card",
  class JellySceneCard extends JellyCardBase {

    static minUnits = 2;

    static get cardTag() { return "jelly-scene-card"; }

    static get cardDomains() { return ["input_text", "input_select"]; }

    /* ── Editor: managed entries list ── */

    static async getConfigElement() {
      return document.createElement("jelly-scene-editor");
    }

    static getStubConfig(hass) {
      const tag = this.cardTag;
      const entity = ""; // Never write to an automatically chosen tracker.
      const scene = JellyCardBase._pickEntity(hass, ["scene"]) || "";
      return {
        type: `custom:${tag}`,
        entity,
        entries: scene ? [{ entity: scene }] : [],
      };
    }

    /**
     * Override setConfig — entity is optional for scene card.
     */
    async setConfig(config) {
      if (!config) throw new Error("Jelly: config is required");

      if (!Array.isArray(config.entries)) config = { ...config, entries: [] };

      this._resetFeedback();
      this._selection = null;
      this.config = config;
      await this._ensureAssets();
      this._applyCardDimensions();
      this.render?.();
    }

    /** No-op height — rely on grid rows only */
    _applyCardDimensions() {}

    afterLoad() {
      this.$card = this.qs(".card");
      this.$title = this.qs(".title");
      this.$sceneList = this.qs(".scene-list");
      this.$fadeHint = this.qs(".fade-hint");

      // Watch scroll to toggle fade-hint visibility
      this.$sceneList.onscroll = () => this._updateFadeHint();
      this._lastSceneKey = null;
    }

    render() {
      if (!this.hass || !this.config || !this.$card) return;

      // Title
      this.$card.dataset.position = this.config.title_position || "auto";
      this.$title.textContent = this.config.name || "Scenes";

      // Gather configured scenes
      const scenes = this._getScenes();

      // The tracker may break ties, but it cannot override a mismatched light.
      const matching = scenes.filter(scene => this._matches(scene));
      const pending = this._pending;
      if (pending?.accepted && matching.some(s => s.entityId === pending.id)) {
        this._pending = null;
        clearTimeout(this._waitTimer);
      }
      const tracker = this.config.entity ? this.stateObj(this.config.entity)?.state : null;
      if (tracker !== this._trackerValue) {
        this._trackerValue = tracker;
        this._selection = null;
      }
      const preferred = this._selection || tracker;
      const active = this._pending ? null : matching.length === 1 ? matching[0]
        : matching.find(scene => scene.entityId === preferred);
      this.qs(".feedback").textContent = this._message || "";

      // Rebuild buttons if scene list changed
      const sceneKey = JSON.stringify(scenes);
      if (sceneKey !== this._lastSceneKey) {
        this._lastSceneKey = sceneKey;
        this._rebuildButtons(scenes);
      }

      // Update active state on each button
      scenes.forEach((scene, index) => {
        const btn = this.$sceneList.children[index];
        if (!btn) return;

        const isActive = scene === active;
        const reason = this._disabledReason(scene);
        btn.setAttribute("aria-disabled", String(!!reason));
        btn.setAttribute("aria-pressed", String(isActive));
        btn.setAttribute("aria-busy", String(this._pending?.id === scene.entityId));
        btn.tabIndex = reason ? -1 : 0;
        btn.title = reason || "";
        btn.setAttribute("data-active", isActive ? "true" : "false");

        // Update name from HA entity
        const entity = this.stateObj(scene.entityId);
        const name = this._sceneName(scene, entity);
        btn.querySelector(".scene-name").textContent = name;

        // Update entity count
        const memberIds = entity?.attributes?.entity_id || [];
        const countEl = btn.querySelector(".scene-count");
        if (countEl) {
          countEl.textContent = reason ? "Unavailable" : this._pending?.id === scene.entityId ? "Applying…" : memberIds.length
            ? `${memberIds.length} ${memberIds.length === 1 ? 'entity' : 'entities'}`
            : "";
        }
      });

      // Fade hint
      requestAnimationFrame(() => this._updateFadeHint());
    }

    /**
     * Collect scene entity IDs from entries array.
     */
    _getScenes() {
      const entries = Array.isArray(this.config.entries) ? this.config.entries : [];
      return entries
        .map((e, i) => ({ e: typeof e === "string" ? { entity: e } : e, i }))
        .filter(({ e }) => e?.placeholder || /^(scene|script)\.[a-z0-9_]+$/.test(e?.entity))
        .map(({ e, i }) => ({
          // Placeholders without an entity get a stable synthetic key
          entityId: e.entity || `placeholder.${i}`,
          name: e.name,
          icon: e.icon,
          placeholder: e.placeholder || null,
          on: Array.isArray(e.match_on) ? e.match_on : [],
          off: Array.isArray(e.match_off) ? e.match_off : [],
        }));
    }

    _sceneName(scene, entity) {
      return scene.name
        || entity?.attributes?.friendly_name
        || scene.entityId.split(".").pop().replace(/_/g, " ");
    }

    _disabledReason(scene) {
      const entity = this.stateObj(scene.entityId);
      if (scene.placeholder) return scene.placeholder;
      // A scene can legitimately be "unknown" before its first activation.
      if (!entity || entity.state === "unavailable" || this.hass?.connected === false)
        return "Action unavailable";
      if (scene.on.some(id => scene.off.includes(id))) return "Conflicting light settings";
      if ([...scene.on,...scene.off].some(id => !["on","off"].includes(this.stateObj(id)?.state)))
        return "Light unavailable";
      return "";
    }

    _matches(scene) {
      return !!(scene.on.length || scene.off.length) && !this._disabledReason(scene) &&
        scene.on.every(id => this.stateObj(id).state === "on") &&
        scene.off.every(id => this.stateObj(id).state === "off");
    }

    _resetFeedback() {
      clearTimeout(this._waitTimer);
      clearTimeout(this._messageTimer);
      clearTimeout(this._requestTimer);
      this._pending = null;
      this._message = "";
      this._request = null;
    }

    _notify(message) {
      clearTimeout(this._messageTimer);
      this._message = message;
      this.render();
      this._messageTimer = setTimeout(() => {
        this._message = "";
        this.render();
      },3500);
    }

    /**
     * Rebuild all scene buttons.
     */
    _rebuildButtons(scenes) {
      // Clean up old bindings
      this._sceneCleanups?.forEach((fn) => fn());
      this._sceneCleanups = [];
      this.$sceneList.innerHTML = "";

      if (!scenes.length) {
        const empty = document.createElement("span");
        empty.textContent = "Add a scene or script";
        this.$sceneList.appendChild(empty);
      }
      scenes.forEach((scene) => {
        const entity = this.stateObj(scene.entityId);
        const icon = scene.icon || entity?.attributes?.icon || "mdi:palette";
        const name = this._sceneName(scene, entity);
        const memberIds = entity?.attributes?.entity_id || [];
        const countText = memberIds.length
          ? `${memberIds.length} ${memberIds.length === 1 ? 'entity' : 'entities'}`
          : "";

        const btn = document.createElement("div");
        btn.className = "scene-btn";
        btn.dataset.entity = scene.entityId;
        btn.innerHTML = `
          <div class="scene-icon">
            <ha-icon></ha-icon>
          </div>
          <div class="scene-info">
            <span class="scene-name"></span>
            <span class="scene-count">${countText}</span>
          </div>
        `;

        btn.querySelector("ha-icon").setAttribute("icon", icon);
        btn.querySelector(".scene-name").textContent = name;
        if (scene.placeholder) {
          // Not actionable: dimmed with a dashed ring, reason in the tooltip
          btn.dataset.placeholder = "true";
          btn.title = `PLACEHOLDER: ${name} — ${scene.placeholder}`;
          this.$sceneList.appendChild(btn);
          return;
        }

        btn.setAttribute("role","button");
        btn.onkeydown = ev => {
          if (!ev.repeat && ["Enter"," "].includes(ev.key)) {
            ev.preventDefault();
            this._activateScene(scene.entityId);
          }
        };
        const cleanup = this.bindInteractions(btn, {
          doubleTime: 0,
          onTap: () => this._activateScene(scene.entityId)
        });
        this._sceneCleanups.push(cleanup);

        this.$sceneList.appendChild(btn);
      });
    }

    /**
     * Activate a scene and optionally write to the active-scene tracker.
     */
    async _activateScene(entityId) {
      const scene = this._getScenes().find(s => s.entityId === entityId && !s.placeholder);
      if (!scene || this._request || !this.hass?.callService || this.isEditorPreview() ||
          this._disabledReason(scene) || this._pending?.id === entityId) return;
      this._resetFeedback();
      const request = this._request = this._pending = {id:entityId};
      const tracker = this.config.entity;
      this._requestTimer = setTimeout(() => {
        if (this._request !== request) return;
        this._resetFeedback();
        this._notify(request.accepted ? "Tracker unavailable" : "Action not confirmed");
      },10000);
      this.render();
      try {
        await this.callService(entityId.split(".")[0], "turn_on", {entity_id:entityId});
      } catch {
        if (this._request !== request) return;
        this._resetFeedback();
        this._notify("Action failed");
        return;
      }
      if (this._request !== request) return;
      this._selection = entityId;
      request.accepted = true;
      if (scene.on.length || scene.off.length) {
        this._waitTimer = setTimeout(() => {
          if (this._pending !== request) return;
          this._pending = null;
          this._notify("Lights did not match");
        },5000);
        this.render();
      } else {
        this._pending = null;
        this._notify("Action sent");
      }
      try {
        if (tracker?.startsWith("input_text.")) {
          await this.callService("input_text","set_value",{entity_id:tracker,value:entityId});
        } else if (tracker?.startsWith("input_select.")) {
          await this.callService("input_select","select_option",{entity_id:tracker,option:entityId});
        }
      } catch {
        if (this._request === request) this._notify("Tracker unavailable");
      } finally {
        if (this._request === request) {
          clearTimeout(this._requestTimer);
          this._request = null;
        }
      }
    }

    /**
     * Show/hide the right-edge fade hint based on scroll overflow.
     */
    _updateFadeHint() {
      if (!this.$sceneList || !this.$fadeHint) return;
      const { scrollLeft, scrollWidth, clientWidth } = this.$sceneList;
      const hasOverflow = scrollWidth > clientWidth + 4;
      const atEnd = scrollLeft + clientWidth >= scrollWidth - 4;
      this.$fadeHint.classList.toggle("visible", hasOverflow && !atEnd);
    }

    disconnectedCallback() {
      this._resetFeedback();
      this._sceneCleanups?.forEach((fn) => fn());
      this._sceneCleanups = [];
      super.disconnectedCallback();
    }
  }
);

registerCard("jelly-scene-card", "Jelly Scene Card", "Horizontal scene picker with squarish icon buttons and scroll fade");
