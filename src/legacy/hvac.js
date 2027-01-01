// Keep installed resource URLs readable without activating any climate controls.
if (!customElements.get("jelly-hvac-card")) {
  customElements.define("jelly-hvac-card", class extends HTMLElement {
    setConfig(config) {
      const message = document.createElement("ha-card");
      message.style.cssText = "display:block;padding:16px";
      const entity = config.entity || "your climate entity";
      message.textContent = "Jelly HVAC has retired. Add Jelly Knob for " + entity + ", then remove this card.";
      this.replaceChildren(message);
    }
    getCardSize() { return 2; }
  });
}
