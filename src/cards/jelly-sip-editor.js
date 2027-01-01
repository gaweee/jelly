/** Set a device-specific SIP, SIPS, tel, Android intent or HTTP(S) URL.
 * A named entry without a URL only emits the jelly-sip-dial event.
 */
import { JellyManagedEntriesEditor } from "../utils/managed-entries-editor.js";

class JellySipEditor extends JellyManagedEntriesEditor {

  static get editorTitle()  { return 'Dial Entries'; }

  static get configSchema() {
    return [
      { key: 'card_units', label: 'Height in grid units', type: 'number', min: 2, step: 1 },
      { key: 'name', label: 'Card Title', type: 'text' },
    ];
  }

  static get entrySchema() {
    return [
      { key: 'name', label: 'Name', type: 'text' },
      { key: 'icon', label: 'Icon', type: 'icon' },
      { key: 'url',  label: 'Dial URL (SIP, tel, intent or HTTP/S)', type: 'text' },
    ];
  }

  _defaultEntry() {
    return { name: '', icon: 'mdi:phone', url: '' };
  }
}

if (!customElements.get("jelly-sip-editor")) customElements.define("jelly-sip-editor", JellySipEditor);

export default JellySipEditor;
