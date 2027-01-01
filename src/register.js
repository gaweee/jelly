// The picker and custom element registry are shared across dashboard resources.
export function registerCard(type, name, description) {
  window.customCards ??= [];
  if (!window.customCards.some(card => card.type === type)) {
    window.customCards.push({type, name, description, preview: true});
  }
}
