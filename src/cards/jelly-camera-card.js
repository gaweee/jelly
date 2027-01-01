import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";
import JellyCameraDialog from "./jelly-camera-dialog.js";

/**
 * Camera Card — live camera still-image viewer with periodic refresh.
 * Displays the camera entity's still image as a full-bleed background,
 * a recording indicator pill, and a Live View button for the HA more-info dialog.
 */
if (!customElements.get("jelly-camera-card")) customElements.define(
  "jelly-camera-card",
  class JellyCameraCard extends JellyCardBase {

    static minUnits = 2;

    static get cardTag() { return "jelly-camera-card"; }

    static get cardDomains() {
      return ["camera"];
    }

    static get editorSchema() {
      return {
        schema: [
          {
            name: "entity",
            selector: {
              entity: {
                domain: ["camera"]
              }
            }
          },
          { name: "name", selector: { text: {} } },
          {
            name: "refresh_interval",
            selector: {
              select: {
                options: [
                  { value: "5",  label: "5 seconds"  },
                  { value: "10", label: "10 seconds" },
                  { value: "15", label: "15 seconds" },
                  { value: "30", label: "30 seconds" },
                  { value: "60", label: "60 seconds" },
                ],
                mode: "dropdown"
              }
            }
          }
        ],
        labels: {
          entity: "Camera Entity",
          name: "Display Name (optional)",
          refresh_interval: "Image Refresh Rate"
        }
      };
    }

    static async getConfigElement() {
      return await JellyCardBase.getConfigElement.call(this);
    }

    static getStubConfig(hass) {
      return {
        ...JellyCardBase.getStubConfig.call(this, hass),
        refresh_interval: "10"
      };
    }

    /**
     * No-op: HA grid rows are the sole height authority.
     */
    _applyCardDimensions() {}

    afterLoad() {
      this.$card      = this.qs(".card");
      this.$image     = this.qs(".camera-image");
      this.$label     = this.qs(".rec-label");
      this.$timestamp = this.qs(".timestamp");

      this._refreshTimer = null;
      this._lastUrl = null;

      // Entire card opens the live stream dialog
      this.bindInteractions(this.$card, {
        onTap: () => this._openLiveView()
      });
    }

    render() {
      if (!this.hass || !this.config || !this.$card) return;

      const entity = this.stateObj();
      if (!entity) {
        this.$label.textContent = "Not found";
        this.$card.setAttribute("data-state", "unavailable");
        this._stopRefresh();
        return;
      }

      if (entity.state === "unavailable") {
        this.$card.setAttribute("data-state", "unavailable");
        this.$label.textContent =
          this.config.name || entity.attributes.friendly_name || this.config.entity;
        this._stopRefresh();
        return;
      }

      this.$card.setAttribute("data-state", "idle");
      this.$label.textContent =
        this.config.name || entity.attributes.friendly_name || this.config.entity;

      if (this.isEditorPreview()) {
        this._stopRefresh();
        this.$image.removeAttribute("src");
        return;
      }
      const key = [this.config.entity, this._getIntervalMs(), entity.attributes.access_token].join("|");
      if (this._refreshTimer && this._refreshKey === key) return;
      this._refreshKey = key;
      this._refreshImage();
      this._ensureRefreshTimer();
    }

    /* ---- Image refresh ---- */

    _refreshImage() {
      if (!this.hass || !this.config?.entity || this.isEditorPreview()) return;

      const entity = this.stateObj();
      if (!entity || entity.state === "unavailable") return;

      // Build the camera proxy URL with a cache-busting timestamp
      const entityId = this.config.entity;
      const ts = Date.now();
      const url = `/api/camera_proxy/${entityId}?token=${entity.attributes.access_token}&t=${ts}`;

      // Only update src when the URL actually changes (prevents flicker on same frame)
      if (url !== this._lastUrl) {
        this._lastUrl = url;
        // Use a temporary Image to avoid showing a blank frame while loading
        const img = new Image();
        img.onload = () => {
          if (this._lastUrl !== url || !this.isConnected) return;
          if (this.$image) {
            this.$image.src = url;
          }
          this._updateTimestamp();
        };
        img.onerror = () => {
          // Leave previous frame in place on error
        };
        img.src = url;
      }
    }

    _getIntervalMs() {
      const sec = parseInt(this.config?.refresh_interval, 10);
      return (sec > 0 ? sec : 10) * 1000;
    }

    _ensureRefreshTimer() {
      // Clear any old timer so interval changes take effect
      this._stopRefresh();

      this._refreshTimer = setInterval(() => {
        this._lastUrl = null; // force refresh
        this._refreshImage();
      }, this._getIntervalMs());
    }

    _stopRefresh() {
      if (this._refreshTimer) {
        clearInterval(this._refreshTimer);
        this._refreshTimer = null;
      }
    }

    _updateTimestamp() {
      if (!this.$timestamp) return;
      const now = new Date();
      const h = String(now.getHours()).padStart(2, "0");
      const m = String(now.getMinutes()).padStart(2, "0");
      const s = String(now.getSeconds()).padStart(2, "0");
      const day = now.getDate();
      const mon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][now.getMonth()];
      this.$timestamp.textContent = `${h}:${m}:${s} · ${day} ${mon}`;
    }

    /* ---- Actions ---- */

    _openLiveView() {
      if (!this.config?.entity || this.isEditorPreview()) return;

      const entity = this.stateObj();
      const title =
        this.config.name || entity?.attributes?.friendly_name || this.config.entity;

      JellyCameraDialog.open({
        hass: this.hass,
        entityId: this.config.entity,
        title
      });
    }

    /* ---- Lifecycle ---- */

    disconnectedCallback() {
      this._stopRefresh();
      super.disconnectedCallback();
    }
  }
);

registerCard("jelly-camera-card", "Jelly Camera Card", "Live camera still-image viewer with periodic refresh and full-screen live view");
