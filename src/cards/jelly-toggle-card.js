import { JELLY_CARD_ASSETS } from "../generated/inline-assets.js";
import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";
import { computeStatus, domainIcon } from "../utils/status-utils.js";

const imageId = image => typeof image === "string" ? image : image?.media_content_id;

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
      return (config={}) => ({
        schema: [
          {name:"entity",selector:{entity:{domain:this.cardDomains}}},
          {name:"name",selector:{text:{}}},
          {name:"compact",selector:{boolean:{}}},
          ...(config.compact ? [] : [
            {name:"image",selector:{media:{accept:["image/*"],image_upload:true,hide_content_type:true}}},
            {name:"icon",selector:{icon:{}}}
          ])
        ],
        labels: {
          entity:"Entity",name:"Display name (optional)",compact:"Compact row",
          image:"Image (optional)",icon:"Icon or image fallback"
        },
        toForm: cfg=>({...cfg,image:typeof cfg.image==="string"?{media_content_id:cfg.image}:cfg.image}),
        fromForm: (cfg,data)=>{
          const next={...cfg};
          for (const key of ["entity","name","compact","card_units","icon","image"]) {
            // Preserve hidden artwork when editing a compact row.
            if (cfg.compact && (key==="image" || key==="icon")) continue;
            const value=key==="image" ? imageId(data.image) : data[key];
            if (value==null || value==="") delete next[key];
            else next[key]=value;
          }
          return next;
        }
      });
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
      this.$content.onkeydown = event => {
        if (this.compact || !["Enter"," "].includes(event.key)) return;
        event.preventDefault();
        if (!event.repeat) this._handleToggle();
      };
      this.$content.onclick = event => {
        if (!this.compact && event.detail===0) this._handleToggle();
      };
      this._unbind = this.bindInteractions(this.$content, {
        doubleTime:0,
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
      if (this.command && (!known || this.command.id!==this.config.entity ||
          state===this.command.target || this.isEditorPreview())) this._clearCommand();
      const displayed = this.command?.target ?? state;
      const problem = this.hass.connected === false ? "Disconnected" :
        !entity ? "Entity missing" : state === "unavailable" ? "Unavailable" : "Unknown";
      this.$card.toggleAttribute("data-compact",this.compact);
      this.$card.setAttribute("data-state",known ? displayed : "unknown");
      this.$title.textContent = name;
      this.$title.title = name;
      this.$status.textContent = this.command ? "Updating…" : known ? computeStatus(entity) : problem;
      const active = this.compact ? this.$switch : this.$content;
      const inactive = this.compact ? this.$content : this.$switch;
      inactive.setAttribute("role","presentation");
      for (const attr of ["aria-checked","aria-label","aria-disabled","aria-busy"]) inactive.removeAttribute(attr);
      active.setAttribute("role","switch");
      active.setAttribute("aria-label",name);
      active.setAttribute("aria-checked",String(displayed==="on"));
      active.setAttribute("aria-busy",String(!!this.command));
      active.setAttribute("aria-disabled",String(!known || this.isEditorPreview() || !!this.command));
      this.$content.tabIndex = !this.compact && known && !this.isEditorPreview() ? 0 : -1;
      this.$switch.setAttribute("aria-hidden",String(!this.compact));
      this.$switch.disabled = !this.compact || !known || this.isEditorPreview();
      this.$switch.hidden = !known;
      this.$switch.tabIndex = this.compact ? 0 : -1;
      const icon = this.config.icon || entity?.attributes?.icon || domainIcon(this.config.entity || "");
      this.$icon.setAttribute("icon",icon);
      this.$image.alt=name;
      const source = this.compact ? null : imageId(this.config.image);
      if (source===this.source) return;
      this.source=source;
      this.$image.style.display="none";
      this.$imagePlaceholder.style.display="flex";
      const request=this.imageRequest={};
      if (source) this._loadImage(source,request);
    }

    async _loadImage(source,request) {
      try {
        const url=source.startsWith("media-source://")
          ? (await this.hass.callWS({type:"media_source/resolve_media",media_content_id:source})).url
          : source;
        if (!url || request!==this.imageRequest) return;
        const img=new Image();
        img.referrerPolicy="no-referrer";
        img.src=url;
        await img.decode();
        if (request!==this.imageRequest) return;
        img.alt=this.$image.alt;
        img.style.display="block";
        this.$image.replaceWith(img);
        this.$image=img;
        this.$imagePlaceholder.style.display="none";
      } catch {
        // Keep the fallback icon visible when resolving or decoding fails.
      }
    }

    _clearCommand() {
      clearTimeout(this.command?.timer);
      this.command=null;
    }

    async _handleToggle() {
      const entity=this.stateObj();
      if (this.command || !["on","off"].includes(entity?.state) || this.hass?.connected===false ||
          this.isEditorPreview() || !this.isConnected || !this.hass?.callService) return;
      const command=this.command={id:this.config.entity,target:entity.state==="off"?"on":"off"};
      const rollback=()=>{
        if (command!==this.command) return;
        this._clearCommand();
        this.render();
      };
      // A service acknowledgement does not confirm that the device changed.
      command.timer=setTimeout(rollback,4000);
      this.render();
      try {
        await this.callService("homeassistant","toggle",{entity_id:command.id});
      } catch {
        rollback();
      }
    }

    disconnectedCallback() {
      this._clearCommand();
      this.source=this.imageRequest=undefined;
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
      const {schema,labels}=super.editorSchema({compact:true});
      return {schema:schema.filter(f=>["entity","name"].includes(f.name)),labels};
    }
    get compact(){return true;}
    _applyCardDimensions(){}
  });
}
