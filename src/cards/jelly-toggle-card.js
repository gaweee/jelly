import { JELLY_CARD_ASSETS } from "../generated/inline-assets.js";
import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";
import { computeStatus, domainIcon } from "../utils/status-utils.js";

/**
 * Toggle Card - 1x1 compact toggle with optional image, name, and status
 * Supports any toggle-type entity (switch, light, fan, input_boolean)
 */
class JellyToggleCard extends JellyCardBase {
    /** @returns {string} Card HTML tag name */
    static get cardTag() {
      return "jelly-toggle-card";
    }

    /** @returns {string[]} Preferred entity domains for this card */
    static get cardDomains() {
      return ["switch", "light", "fan", "input_boolean"];
    }

    /**
     * Returns editor schema for card configuration
     * @returns {Object} Schema and labels for ha-form
     */
    static get editorSchema() {
      return {
        schema: [
          {
            name: "entity",
            selector: {
              entity: {
                domain: ["switch", "light", "fan", "input_boolean"]
              }
            }
          },
          {
            name: "name",
            selector: { text: {} }
          },
          { name:"compact", selector:{boolean:{}} },
          {
            name: "image",
            selector: {
              text: {
                type: "url"
              }
            }
          },
          {
            name: "icon",
            selector: { icon: {} }
          }
        ],
        labels: {
          entity: "Toggle Entity",
          name: "Display Name (optional)",
          compact: "Compact row (name and switch only)",
          image: "Image Path (e.g., /local/device.png - upload via Media)",
          icon: "Icon (optional, used when no image set)"
        }
      };
    }

    static async getConfigElement() {
      return await JellyCardBase.getConfigElement.call(this);
    }

    static getStubConfig(hass) {
      return JellyCardBase.getStubConfig.call(this, hass);
    }

    /**
     * Called after HTML/CSS assets are loaded
     * Sets up DOM references and interaction handlers
     */
    afterLoad() {
      this.$card = this.qs(".card");
      this.$content = this.qs(".content");
      this.$image = this.qs(".image img");
      this.$imagePlaceholder = this.qs(".image-placeholder");
      this.$icon = this.qs(".entity-icon");
      this.$title = this.qs(".title");
      this.$status = this.qs(".status");

      this.$switch = this.qs(".toggle");
      this.$switch.onclick = () => {
        if (this.compact) this._handleToggle();
      };
      this._unbind = this.bindInteractions(this.$content, {
        onTap: () => { if (!this.compact) this._handleToggle(); }
      });
    }

    /**
     * Renders the card with current entity state
     * Updates display name, status, image/icon
     */
    get compact() { return this.config?.compact === true; }

    getLayoutOptions() {
      if (!this.compact) return super.getLayoutOptions();
      return {grid_columns:4,grid_min_columns:2,grid_rows:1,grid_min_rows:1};
    }

    getCardSize() { return this.compact ? 1 : super.getCardSize(); }

    render() {
      if (!this.hass || !this.config || !this.$card) return;

      const entity = this.stateObj();
      const state = entity?.state;
      const name = this.config.name || entity?.attributes?.friendly_name || this.config.entity || "Choose an entity";
      const known = (state === "on" || state === "off") && this.hass.connected !== false;
      const problem = this.hass.connected === false ? "Disconnected" :
        !entity ? "Entity missing" : state === "unavailable" ? "Unavailable" : "Unknown";
      this.$card.toggleAttribute("data-compact",this.compact);
      this.$card.setAttribute("data-state",known ? state : "unknown");
      this.$title.textContent = name;
      this.$title.title = name;
      this.$status.textContent = known ? computeStatus(entity) : problem;
      this.$switch.setAttribute("aria-label",name);
      this.$switch.disabled = !this.compact || !known || this.isEditorPreview();
      this.$switch.hidden = !known;
      this.$switch.setAttribute("aria-checked",String(state === "on"));
      this.$switch.tabIndex = this.compact ? 0 : -1;
      if (this.compact || !entity) return;

      // Handle image (priority) or icon fallback
      if (this.config.image) {
        this.$image.src = this.config.image;
        this.$image.alt = name;
        this.$image.style.display = "block";
        this.$imagePlaceholder.style.display = "none";
      } else {
        this.$image.style.display = "none";
        this.$imagePlaceholder.style.display = "flex";

        // Use custom icon, entity icon, or domain default
        const icon = this.config.icon
          || entity.attributes.icon
          || domainIcon(entity.entity_id);
        this.$icon.setAttribute("icon", icon);
      }
    }

    /**
     * Handles tap to toggle entity on/off
     * Uses optimistic UI updates for immediate feedback
     * @private
     */
    _handleToggle() {
      const entity = this.stateObj();
      if (!["on","off"].includes(entity?.state) || this.hass?.connected === false ||
          this.isEditorPreview() || !this.isConnected) return;

      const desiredState = entity.state === "off" ? "on" : "off";

      this.optimisticToggle({
        desiredState,
        applyOptimistic: () => {
          this.$card.setAttribute("data-state", desiredState);
          this.$switch.setAttribute("aria-checked",String(desiredState === "on"));
          this.$status.textContent = desiredState === "on" ? "On" : "Off";
        },
        rollback: () => this.render(),
        confirm: (next) => {
          return next?.state === desiredState;
        }
      });
    }

    disconnectedCallback() {
      this._unbind?.();
      super.disconnectedCallback();
    }
}

if (!customElements.get("jelly-toggle-card")) customElements.define("jelly-toggle-card",JellyToggleCard);
registerCard("jelly-toggle-card","Jelly Toggle Card","Toggle with image or icon, or a compact name and switch row");

// Legacy dashboards retain their tag, sizing and switch-only tap target.
if (!customElements.get("jelly-generic-card")) {
  JellyCardBase.assetCache.set("jelly-generic-card",JELLY_CARD_ASSETS["jelly-toggle-card"]);
  customElements.define("jelly-generic-card",class extends JellyToggleCard {
    static get cardTag(){return "jelly-generic-card";}
    static minUnits=1;
    static get editorSchema(){
      const {schema,labels}=super.editorSchema;
      return {schema:schema.filter(f=>["entity","name"].includes(f.name)),labels};
    }
    get compact(){return true;}
    _applyCardDimensions(){}
  });
}
