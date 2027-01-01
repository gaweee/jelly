import { registerCard } from "../register.js";
import "./jelly-sip-editor.js";
import JellyCardBase from "../jelly-base.js";
import { PickerWheel } from "../utils/picker-wheel.js";
import { SwipeAction }  from "../utils/swipe-action.js";

/**
 * Jelly SIP Card — Intercom dialler with iOS drum picker + swipe-to-dial.
 *
 * Layout: 60/40 horizontal split.
 *   Left  — PickerWheel (scrollable entry selector)
 *   Right — SwipeAction  (swipe knob to confirm dial)
 *
 * Config shape:
 *   { name: "Intercom", entries: [{ name, icon, url }, …] }
 *
 * When `url` is set on an entry, swiping opens that URL on the device
 * (e.g. an Android intent URI to trigger a SIP call via Linphone).
 */
if (!customElements.get("jelly-sip-card")) customElements.define(
  "jelly-sip-card",
  class JellySipCard extends JellyCardBase {

    static minUnits = 2;
    static get cardTag()     { return "jelly-sip-card"; }
    static get cardDomains() { return []; }

    /* ── Editor ── */

    static async getConfigElement() {
      return document.createElement("jelly-sip-editor");
    }

    static getStubConfig() {
      return {
        type: "custom:jelly-sip-card",
        name: "Intercom",
        entries: [],
      };
    }

    /* ── Config (entity NOT required) ── */

    async setConfig(config) {
      if (!config) throw new Error("Jelly: config is required");
      this.config = config;
      await this._ensureAssets();
      this._applyCardDimensions();
      this.render?.();
    }

    /* ── Lifecycle ── */

    afterLoad() {
      this.$title      = this.qs(".title");
      this.$wheel      = this.qs(".picker-wheel");
      this.$track      = this.qs(".picker-track");
      this.$knob       = this.qs(".swipe-knob");
      this.$chevrons   = this.qs(".swipe-chevrons");
      this.$dest       = this.qs(".swipe-dest");
      this.$swipeTrack = this.qs(".swipe-track");

      this._entries    = [];
      this._entriesKey = '';

      this._initPicker();
      this._initSwipe();
    }

    /* ── Render ── */

    render() {
      if (!this.config || !this.$title) return;

      this.$title.textContent = this.config.name || "Intercom";

      const entries = Array.isArray(this.config.entries) ? this.config.entries.filter(e => e && typeof e === "object") : [];
      const key = JSON.stringify(entries);
      if (this._entriesKey === key) return;
      this._entriesKey = key;
      this._entries = entries;

      this._buildPicker();
    }

    /* ── Picker (delegates to PickerWheel util) ── */

    _initPicker() {
      if (!this.$wheel || !this.$track) return;

      this._picker = new PickerWheel(this.$wheel, this.$track, {
        onSelect: (idx) => this._onEntrySelected(idx),
      });
    }

    _buildPicker() {
      if (!this._picker) return;

      if (!this._entries.length) {
        this._picker.setItems([], { buildItem: () => null });
        this.$track.style.transform = '';
        this.$track.style.top = '';
        this.$track.innerHTML = '<div class="empty-state">Add a contact</div>';
        this.$swipeTrack.inert = true;
        this.$swipeTrack.setAttribute('aria-disabled', 'true');
        return;
      }

      this.$swipeTrack.inert = false;
      this.$swipeTrack.removeAttribute('aria-disabled');
      const defaultIdx = this._entries.length > 1 ? 1 : 0;

      this._picker.setItems(this._entries, {
        defaultIndex: defaultIdx,
        buildItem: (entry) => {
          const d = document.createElement('div');
          d.className = 'picker-item';
          const icon = document.createElement('ha-icon');
          icon.setAttribute('icon', entry.icon || 'mdi:phone');
          d.append(icon, document.createTextNode(entry.name || ''));
          return d;
        },
      });

      this._onEntrySelected(defaultIdx);
    }

    _onEntrySelected(idx) {
      const entry = this._entries[idx];
      if (!entry) return;
      const icon = this.$knob?.querySelector('ha-icon');
      if (icon) icon.setAttribute('icon', entry.icon || 'mdi:phone');
    }

    /* ── Swipe (delegates to SwipeAction util) ── */

    _initSwipe() {
      if (!this.$knob || !this.$chevrons || !this.$dest || !this.$swipeTrack) return;

      this._swipe = new SwipeAction({
        track:    this.$swipeTrack,
        knob:     this.$knob,
        dest:     this.$dest,
        chevrons: this.$chevrons,
        onTrigger: () => this._onDial(),
      });
    }

    _onDial() {
      if (this.isEditorPreview()) return;
      const idx   = this._picker?.selectedIndex ?? 0;
      const entry = this._entries[idx];
      if (!entry || (!entry.name && !entry.url)) return;
      const url = typeof entry.url === 'string' ? entry.url.trim() : '';
      if (url && (!/^(?:intent|sips?|tel|https?):/i.test(url) || /[\x00-\x1f\x7f]/.test(url))) return;

      this.dispatchEvent(new CustomEvent('jelly-sip-dial', {
        detail: { name: entry.name, icon: entry.icon, url: url || null, index: idx },
        bubbles: true, composed: true,
      }));

      if (url) {
        window.open(url, '_blank', 'noopener');
      }
    }

    /* ── Cleanup ── */

    disconnectedCallback() {
      this._picker?.destroy();
      this._swipe?.destroy();
      super.disconnectedCallback();
    }
  }
);

registerCard("jelly-sip-card", "Jelly SIP Card", "Swipe-to-dial intercom card with configurable entries");
