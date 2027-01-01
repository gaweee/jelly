import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";

const positions = ["center", "top", "bottom", "left", "right", "left top", "right top", "left bottom", "right bottom"];
const select = (name, choices) => ({
  name, selector: { select: { mode: "dropdown", options: choices.map(([value,label]) => ({value,label})) } }
});
const imageId = image => typeof image === "string" ? image : image?.media_content_id;

if (!customElements.get("jelly-image-card")) customElements.define(
  "jelly-image-card",
  class JellyImageCard extends JellyCardBase {
    static minUnits = 2;
    static get cardTag() { return "jelly-image-card"; }
    static get cardDomains() { return []; }

    static get editorSchema() {
      return () => ({
        schema: [
          { name: "image", selector: { media: { accept: ["image/*"], image_upload: true, hide_content_type: true } } },
          select("presentation", [["card","Card"],["naked","Naked"]]),
          select("fit", [["contain","Contain · show all"],["cover","Cover · crop to fit"],["fill","Stretch · fill the frame"]]),
          select("position", positions.map(p => [p, p === "center" ? "Centre" : p[0].toUpperCase()+p.slice(1)])),
          { name: "name", selector: { text: {} } },
        ],
        labels: { image:"Image", presentation:"Presentation", fit:"Fit", position:"Alignment", name:"Alt text (optional)" },
        toForm: cfg => ({
          ...cfg, image: typeof cfg.image === "string" ? {media_content_id:cfg.image} : cfg.image,
          presentation: cfg.borderless ? "naked" : "card",
          fit: cfg.fit || "contain", position: cfg.position || "center", card_units: cfg.card_units ?? 2,
        }),
        fromForm: (cfg, data) => {
          // Keep the original string URL and boolean keys in saved dashboards.
          const next = {...cfg, borderless:data.presentation === "naked"};
          for (const key of ["name","position","fit","card_units"]) {
            if (data[key] == null || data[key] === "") delete next[key];
            else next[key] = data[key];
          }
          const id = imageId(data.image);
          if (id) next.image = id;
          else delete next.image;
          return next;
        },
      });
    }

    static getStubConfig() {
      return { type:"custom:jelly-image-card", fit:"contain", borderless:false };
    }

    async setConfig(config) {
      this.config = { ...config };
      await this._ensureAssets();
      this._applyCardDimensions();
      this.render();
    }

    afterLoad() {
      this.$card = this.qs(".card");
      this.$image = this.qs(".image");
      this.$placeholder = this.qs(".placeholder");
    }

    render() {
      if (!this.$card || !this.config) return;
      const {image, name, fit, position, borderless} = this.config;
      const id = imageId(image)?.trim() || "";
      this.$card.classList.toggle("borderless", !!borderless);
      this.$image.alt = name || "";
      this.$image.style.objectFit = ["cover","fill"].includes(fit) ? fit : "contain";
      this.$image.style.objectPosition = positions.includes(position) ? position : "center";
      const online = this.hass?.connected !== false;
      const retry = this._offline && online && this._failed;
      this._offline = !online;
      if (this._source === id && !retry) return;
      this._source = id;
      this._failed = false;
      this.$image.hidden = true;
      this.$image.removeAttribute("src");
      this.$placeholder.hidden = false;
      this.$placeholder.textContent = id ? "Loading image…" : "Choose an image";
      const token = this._request = {};
      if (!id) return;
      if (id.startsWith("media-source://") && !this.hass?.callWS) {
        this._source = undefined;
        return;
      }
      this._loadImage(id, token);
    }

    async _loadImage(id, token) {
      try {
        const url = id.startsWith("media-source://")
          ? (await this.hass.callWS({type:"media_source/resolve_media",media_content_id:id})).url
          : id;
        if (this._request !== token) return;
        if (!url) throw Error("Missing image URL");
        const img = this.$image.cloneNode(false);
        img.referrerPolicy = "no-referrer";
        img.src = url;
        await img.decode();
        if (this._request !== token) return;
        // The editor may have changed layout or alt text during the load.
        img.alt = this.$image.alt;
        img.style.cssText = this.$image.style.cssText;
        this.$image.replaceWith(img);
        this.$image = img;
        img.hidden = false;
        this.$placeholder.hidden = true;
      } catch {
        if (this._request !== token) return;
        this._failed = true;
        this.$placeholder.textContent = "Image unavailable";
      }
    }
  }
);

registerCard("jelly-image-card", "Jelly Image Card", "Display an image on a card or directly on the dashboard");
