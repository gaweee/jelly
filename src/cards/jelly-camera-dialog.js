/**
 * Jelly Camera Dialog — full-screen live stream overlay.
 *
 * Uses HA's native <ha-camera-stream> (WebRTC / HLS / MJPEG auto-negotiation)
 * when available. Falls back to MJPEG proxy stream <img>.
 *
 * Usage:
 *   JellyCameraDialog.open({ hass, entityId, title });
 *
 * Appended to document.body to escape Shadow DOM z-index stacking.
 */

const DIALOG_TAG = "jelly-camera-dialog";

class JellyCameraDialog extends HTMLElement {
  connectedCallback() {
    if (this._closed || this.shadowRoot) return;
    this.attachShadow({ mode: "open" });
    this.shadowRoot.innerHTML = `
      <style>${JellyCameraDialog._styles()}</style>
      <div class="backdrop"></div>
      <div class="dialog" role="dialog" aria-label="Live camera">
        <div class="header">
          <div class="title-pill">
            <span class="rec-dot" role="img" aria-label="Recording" hidden></span>
            <select class="camera-select" aria-label="Live camera" hidden></select>
            <span class="title-text"></span>
          </div>
          <button type="button" class="close-btn" aria-label="Close">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
              <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
            </svg>
          </button>
        </div>
        <div class="stream-container"></div>
      </div>
    `;

    this._$backdrop  = this.shadowRoot.querySelector(".backdrop");
    this._$dialog    = this.shadowRoot.querySelector(".dialog");
    this._$title     = this.shadowRoot.querySelector(".title-text");
    this._$container = this.shadowRoot.querySelector(".stream-container");
    this._$close     = this.shadowRoot.querySelector(".close-btn");

    this._dot = this.shadowRoot.querySelector(".rec-dot");
    this._select = this.shadowRoot.querySelector(".camera-select");
    for (const [id, name] of this._cameras) this._select.add(new Option(name, id));
    this._select.hidden = this._cameras.size < 2;
    this._$title.hidden = !this._select.hidden;
    this._select.addEventListener("change", () => {
      const id = this._select.value;
      if (this._closed || id === this._entityId) return;
      if (!this._cameras.has(id) || !this._available(id)) {
        this._select.value = this._entityId;
        return;
      }
      this._stopStream();
      this._entityId = id;
      this._renderStream();
      this._onSelect?.(id);
    });
    this._$close.addEventListener("click", () => this.close());
    this._$backdrop.addEventListener("click", () => this.close());
    this._onKey = e => { if (e.key === "Escape") this.close(); };
    document.addEventListener("keydown", this._onKey);
    this._renderStream();
    (this._select.hidden ? this._$close : this._select).focus();
    requestAnimationFrame(() => {
      if (this._closed) return;
      this._$backdrop.classList.add("visible");
      this._$dialog.classList.add("visible");
    });
  }

  disconnectedCallback() {
    if (this._closed) return;
    this._closed = true;
    document.removeEventListener("keydown", this._onKey);
    this._stopStream();
    const notify = this._onClose;
    this._onClose = this._onSelect = this._hass = null;
    this._previousFocus?.focus?.({ preventScroll: true });
    this._previousFocus = null;
    notify?.();
  }

  configure({ hass, entityId, title, cameras, onSelect, onClose }) {
    this._previousFocus = document.activeElement;
    this._hass = hass;
    this._onSelect = onSelect;
    this._onClose = onClose;
    this._cameras = new Map();
    const rows = Array.isArray(cameras) && cameras.length ? cameras : [{ id: entityId, name: title }];
    for (const row of rows) {
      const id = row?.id;
      if (typeof id !== "string" || !/^camera\.[a-z0-9_]+$/.test(id)) continue;
      this._cameras.set(id, row.name || (id === entityId && title) || hass?.states?.[id]?.attributes?.friendly_name || id);
    }
    this._entityId = this._cameras.has(entityId) ? entityId : this._cameras.keys().next().value;
  }

  updateHass(hass) {
    if (this._closed || !this.isConnected) return;
    this._hass = hass;
    this._renderStream();
  }

  _available(id) {
    const state = this._hass?.states?.[id]?.state;
    return this._hass?.connected !== false && !!state && !["unknown", "unavailable", "off"].includes(state);
  }

  _stopStream() {
    if (this._image) {
      this._image.onerror = null;
      this._image.removeAttribute("src");
    }
    // Native HA streams release their connection on disconnection.
    this._$container?.replaceChildren();
    this._image = this._stream = this._token = null;
  }

  _showError() {
    this._stopStream();
    const error = document.createElement("div");
    error.className = "error-msg";
    error.role = "status";
    error.textContent = "Camera not available";
    this._$container.appendChild(error);
  }

  _renderStream() {
    const id = this._entityId;
    const entity = this._hass?.states?.[id];
    this._$title.textContent = this._cameras.get(id) || "Camera";
    this._select.value = id || "";
    for (const option of this._select.options) option.disabled = !this._available(option.value);
    this._dot.hidden = !this._available(id) || entity?.state !== "recording";
    if (!this._cameras.has(id) || !this._available(id)) {
      this._token = null;
      if (!this._$container.querySelector(".error-msg")) this._showError();
      return;
    }
    if (this._stream) {
      this._stream.hass = this._hass;
      if (this._stream.stateObj !== entity) this._stream.stateObj = entity;
      return;
    }
    if (customElements.get("ha-camera-stream")) {
      this._stopStream();
      const stream = document.createElement("ha-camera-stream");
      stream.muted = true;
      stream.hass = this._hass;
      stream.stateObj = entity;
      stream.controls = true;
      stream.allow = "fullscreen";
      stream.style.cssText = "width:100%;height:100%;display:block;object-fit:contain;";
      this._stream = stream;
      this._$container.appendChild(stream);
      return;
    }
    const token = entity.attributes?.access_token;
    if (!token) {
      this._token = null;
      if (!this._$container.querySelector(".error-msg")) this._showError();
      return;
    }
    // A failed MJPEG request must not retry on every unrelated HA state update.
    if (this._token === token) return;
    this._stopStream();
    this._token = token;
    const img = document.createElement("img");
    this._image = img;
    img.alt = this._$title.textContent;
    img.style.cssText = "width:100%;height:100%;object-fit:contain;";
    img.onerror = () => {
      if (this._closed || img !== this._image) return;
      this._showError();
      this._token = token;
    };
    img.src = `/api/camera_proxy_stream/${id}?token=${encodeURIComponent(token)}`;
    this._$container.appendChild(img);
  }

  close() {
    if (!this._closed) this.remove();
  }

  static open(options) {
    document.querySelector(DIALOG_TAG)?.remove();
    const dialog = document.createElement(DIALOG_TAG);
    dialog.configure(options);
    document.body.appendChild(dialog);
    return dialog;
  }

  static _styles() {
    return `
      :host {
        position: fixed;
        inset: 0;
        z-index: 99999;
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }

      .backdrop {
        position: absolute;
        inset: 0;
        background: rgba(0, 0, 0, 0.85);
        opacity: 0;
        transition: opacity 250ms ease;
      }
      .backdrop.visible { opacity: 1; }

      .dialog {
        position: relative;
        width: min(calc(85vh * 16 / 9), 960px);
        height: auto;
        max-height: 85vh;
        aspect-ratio: 16 / 9;
        display: flex;
        flex-direction: column;
        border-radius: 16px;
        overflow: hidden;
        background: #000;
        transform: scale(0.92);
        opacity: 0;
        transition: transform 280ms cubic-bezier(.2,.9,.3,1), opacity 250ms ease;
      }
      .dialog.visible {
        transform: scale(1);
        opacity: 1;
      }

      .header {
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        z-index: 2;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 16px 16px 16px 18px;
        background: linear-gradient(to bottom, rgba(0,0,0,0.55) 0%, transparent 100%);
        pointer-events: none;
      }

      .title-pill {
        display: flex;
        align-items: center;
        gap: 8px;
        background: rgba(0, 0, 0, 0.5);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        border-radius: 20px;
        padding: 6px 14px 6px 10px;
        pointer-events: auto;
      }

      [hidden] { display: none !important; }
      .title-pill { min-width: 0; max-width: calc(100% - 78px); }
      .camera-select {
        min-width: 0;
        min-height: 36px;
        color-scheme: dark;
        color: white;
        background: transparent;
        border: none;
        font: inherit;
        cursor: pointer;
      }
      .camera-select option { color: white; background: #181818; }
      .title-text { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

      .rec-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #ff3b30;
        flex-shrink: 0;
        animation: rec-blink 1.6s ease-in-out infinite;
      }

      @keyframes rec-blink {
        0%, 100% { opacity: 1; }
        50%      { opacity: 0.3; }
      }

      .title-text {
        color: #fff;
        font-size: 14px;
        font-weight: 500;
        letter-spacing: -0.01em;
      }

      .close-btn {
        pointer-events: auto;
        background: rgba(0, 0, 0, 0.55);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        border: none;
        border-radius: 50%;
        width: 36px;
        height: 36px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        color: #fff;
        transition: background 150ms ease;
        -webkit-tap-highlight-color: transparent;
      }
      .close-btn:hover { background: rgba(0, 0, 0, 0.7); }
      .close-btn:active { background: rgba(0, 0, 0, 0.85); }

      .stream-container {
        flex: 1;
        min-height: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }

      .stream-container img {
        border-radius: 0;
        max-width: 100%;
        max-height: 100%;
        object-fit: contain;
      }

      /* ha-camera-stream fills via its own internals */
      .stream-container ha-camera-stream {
        --video-border-radius: 0;
        max-width: 100%;
        max-height: 100%;
      }

      .error-msg {
        color: rgba(255,255,255,0.5);
        font-size: 16px;
      }

      /* Mobile: tighter padding, full width */
      @media (max-width: 600px) {
        .dialog {
          max-width: 100vw;
          max-height: 100vh;
          border-radius: 0;
          aspect-ratio: auto;
          width: 100vw;
          height: 100vh;
        }
        .header {
          padding: 12px;
        }
      }
    `;
  }
}

if (!customElements.get(DIALOG_TAG)) {
  customElements.define(DIALOG_TAG, JellyCameraDialog);
}

export default JellyCameraDialog;
