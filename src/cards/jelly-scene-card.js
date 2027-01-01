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
      this.$sceneList.addEventListener("scroll", () => this._updateFadeHint());
    }

    render() {
      if (!this.hass || !this.config || !this.$card) return;

      // Title
      this.$title.textContent = this.config.name || "Scenes";

      // Gather configured scenes
      const scenes = this._getScenes();

      // Determine active scene from tracker entity
      const activeSceneId = this._getActiveSceneId();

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

        const isActive = activeSceneId && scene.entityId === activeSceneId;
        btn.setAttribute("data-active", isActive ? "true" : "false");

        // Update name from HA entity
        const entity = this.stateObj(scene.entityId);
        const name = this._sceneName(scene, entity);
        btn.querySelector(".scene-name").textContent = name;

        // Update entity count
        const memberIds = entity?.attributes?.entity_id || [];
        const countEl = btn.querySelector(".scene-count");
        if (countEl) {
          countEl.textContent = memberIds.length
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
        }));
    }

    _sceneName(scene, entity) {
      return scene.name
        || entity?.attributes?.friendly_name
        || scene.entityId.split(".").pop().replace(/_/g, " ");
    }

    /**
     * Read the active scene from the tracker entity.
     */
    _getActiveSceneId() {
      const tracker = this.config.entity ? this.stateObj(this.config.entity) : null;
      const val = tracker?.state;
      // Tracker holds a scene/script entity ID
      if (val && /^(scene|script)\./.test(val)) return val;
      // No usable tracker value: keep the last successful local activation
      return this._localActiveId || null;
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

        const cleanup = this.bindInteractions(btn, {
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
      // Fire the scene (or script); only report feedback once it succeeded
      if (this._activating || !this.hass?.callService || !this.stateObj(entityId)
          || this.stateObj(entityId).state === "unavailable") return;
      this._activating = true;
      const fireDomain = entityId.startsWith("script.") ? "script" : "scene";
      try {
        await this.callService(fireDomain, "turn_on", { entity_id: entityId });
      } catch (err) {
        // Failure: leave the previous highlight untouched
        this._activating = false;
        this.$title.textContent = (this.config.name || "Scenes") + " · Action failed";
        console.warn("Jelly Scene: activation failed", entityId, err);
        return;
      }

      // Highlight the activated scene
      this._localActiveId = entityId;
      this.$sceneList.querySelectorAll(".scene-btn").forEach((btn) => {
        btn.setAttribute(
          "data-active",
          btn.dataset.entity === entityId ? "true" : "false"
        );
      });

      // Write to tracker entity if configured (after the action succeeded)
      if (this.config.entity) {
        const domain = this.config.entity.split(".")[0];
        try {
          if (domain === "input_text") {
            await this.callService("input_text", "set_value", {
              entity_id: this.config.entity,
              value: entityId
            });
          } else if (domain === "input_select") {
            await this.callService("input_select", "select_option", {
              entity_id: this.config.entity,
              option: entityId
            });
          }
        } catch (err) {
          // Scene ran; only the tracker write failed — keep the local highlight
          this.$title.textContent = (this.config.name || "Scenes") + " · Tracker unavailable";
          console.warn("Jelly Scene: tracker update failed", this.config.entity, err);
        }
      }
      this._activating = false;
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
      this._sceneCleanups?.forEach((fn) => fn());
      this._sceneCleanups = [];
      super.disconnectedCallback();
    }
  }
);

registerCard("jelly-scene-card", "Jelly Scene Card", "Horizontal scene picker with squarish icon buttons and scroll fade");
