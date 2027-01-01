// Preserve existing resource URLs without offering new placeholders in the picker.
if (!customElements.get("jelly-placeholder-card")) {
  customElements.define("jelly-placeholder-card", class extends HTMLElement {
    setConfig(config) {
      const message = document.createElement("ha-card");
      message.style.cssText = "display:block;padding:12px";
      message.textContent = (config.widget || "Placeholder") + " · Jelly Placeholder retired. Remove or replace this card.";
      this.replaceChildren(message);
    }
  });
}
