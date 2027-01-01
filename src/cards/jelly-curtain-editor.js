/**
 * Jelly Curtain Card — Editor
 *
 * Uses JellyManagedEntriesEditor for an ordered list of cover layers
 * (e.g. Inner / Outer, or Sheer / Blackout).
 *
 * Config shape:
 *   { name: "Bedroom curtains", icon_set: "curtain",
 *     layers: [{ entity: "cover.x_inner", name: "Inner", role: "night" }, …] }
 *
 * `role` is "day" | "night" | "auto" (legacy: Outer → day, Inner → night).
 * When every layer resolves to a role the card uses the layered day/night UI.
 */
import { JellyManagedEntriesEditor } from "../utils/managed-entries-editor.js";

class JellyCurtainEditor extends JellyManagedEntriesEditor {

  static get entriesKey()   { return 'layers'; }

  static get editorTitle()  { return 'Layers'; }

  static get configSchema() {
    return [
      { key: 'name', label: 'Display Name (optional)', type: 'text' },
      { key: 'entity', label: 'Single cover (used when there are no layers)', type: 'entity', domain: ['cover'] },
      { key: 'slat_control', label: 'Show slat tilt control for supported blinds', type: 'boolean' },
      { key: 'default_layer', label: 'Initial layer index (first is 0)', type: 'number', min: 0, step: 1 },
      {
        key: 'icon_set', label: 'Icon set', type: 'select', default: 'curtain',
        options: [
          { value: 'curtain', label: 'Curtains (side drapes)' },
          { value: 'blind',   label: 'Blinds (roller)' },
        ],
      },
    ];
  }

  static get entrySchema() {
    return [
      { key: 'entity', label: 'Cover Entity', type: 'entity', domain: ['cover'] },
      { key: 'name',   label: 'Chip label (e.g. Inner)', type: 'text' },
      {
        key: 'role', label: 'Role', type: 'select', default: 'auto',
        options: [
          { value: 'auto',  label: 'Auto (Outer = day, Inner = night, else none)' },
          { value: 'day',   label: 'Day curtain' },
          { value: 'night', label: 'Night curtain' },
        ],
      },
    ];
  }

  _defaultEntry() {
    return { entity: '', name: '', role: 'auto' };
  }
}

if (!customElements.get("jelly-curtain-editor")) customElements.define("jelly-curtain-editor", JellyCurtainEditor);

export default JellyCurtainEditor;
