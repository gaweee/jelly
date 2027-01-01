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
      { key: 'title_position', label: 'Title position', type: 'select', default:'auto', options:[
        {value:'auto',label:'Automatic'}, {value:'horizontal',label:'Horizontal'}, {value:'vertical',label:'Vertical'}
      ] },
      { key: 'entity', label: 'Remember last selection (optional)', type: 'entity', domain: ['input_text', 'input_select'] },
    ];
  }

  static get entrySchema() {
    return [
      { key: 'entity', label: 'Scene or Script Entity', type: 'entity', domain: ['scene', 'script'] },
      { key: 'name',   label: 'Label (optional)', type: 'text' },
      { key: 'icon',   label: 'Icon (optional)',  type: 'icon' },
      { key: 'match_on', label: 'Lights or switches that must be on', type: 'entity', multiple:true },
      { key: 'match_off', label: 'Lights or switches that must be off', type: 'entity', multiple:true },
    ];
  }

  _createFieldElement(field, ...args) {
    const form = super._createFieldElement(field, ...args);
    if (field.multiple) {
      form.schema = [{name:field.key,selector:{entity:{multiple:true,domain:["light","switch"]}}}];
      if (!Array.isArray(form.data[field.key])) form.data = {[field.key]:[]};
    }
    return form;
  }

  _buildRow(entry, index, total) {
    const row = super._buildRow(entry,index,total);
    const fields = row.querySelector(".entry-fields");
    const details = document.createElement("details");
    details.open = !entry.entity && !entry.placeholder;
    const heading = document.createElement("summary");
    heading.style.cssText = "cursor:pointer;padding:8px 0;font-weight:600";
    const label = () => {
      heading.textContent = entry.name || this._hass?.states?.[entry.entity]?.attributes?.friendly_name ||
        entry.entity || "New entry";
    };
    label();
    fields.addEventListener("value-changed",()=>queueMicrotask(label),true);
    const hint = document.createElement("small");
    hint.textContent = entry.placeholder ? "Disabled legacy entry. Remove it to replace it." :
      "Highlight only when every listed state matches. Leave both lists empty for action feedback only.";
    hint.style.cssText = "display:block;margin:6px 0;line-height:1.4";
    fields.before(details);
    details.style.cssText = "flex:1;min-width:0";
    details.append(heading,fields,hint);
    return row;
  }

  _defaultEntry() {
    return { entity: '' };
  }
}

if (!customElements.get("jelly-scene-editor")) customElements.define("jelly-scene-editor", JellySceneEditor);

export default JellySceneEditor;
