/**
 * Jelly Scene Card — Editor
 *
 * Uses JellyManagedEntriesEditor for unlimited scene entries.
 * Each entry is a scene entity. Top-level config includes an
 * optional active-scene tracker entity.
 *
 * Config shape:
 *   { name: "Scenes", entity: "input_text.active_scene",
 *     entries: [{ entity: "scene.movie_night" }, …] }
 */
import { JellyManagedEntriesEditor } from "../utils/managed-entries-editor.js";

class JellySceneEditor extends JellyManagedEntriesEditor {

  static get editorTitle()  { return 'Scenes'; }

  static get configSchema() {
    return [
      { key: 'name',   label: 'Display Name (optional)',                          type: 'text'   },
      { key: 'entity', label: 'Last selected scene or script (optional tracker)', type: 'entity', domain: ['input_text', 'input_select'] },
    ];
  }

  static get entrySchema() {
    return [
      { key: 'entity', label: 'Scene or Script Entity', type: 'entity', domain: ['scene', 'script'] },
      { key: 'name',   label: 'Label (optional)', type: 'text' },
      { key: 'icon',   label: 'Icon (optional)',  type: 'icon' },
      { key: 'placeholder', label: 'Disable button with this reason (optional)', type: 'text' },
    ];
  }

  _defaultEntry() {
    return { entity: '' };
  }
}

if (!customElements.get("jelly-scene-editor")) customElements.define("jelly-scene-editor", JellySceneEditor);

export default JellySceneEditor;
