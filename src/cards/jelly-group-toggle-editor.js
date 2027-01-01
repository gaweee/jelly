/**
 * Jelly Group Toggle Card — Editor
 *
 * Standalone (no dependency on the shared editor shell). Uses ha-form only,
 * so it works whether or not hass has arrived yet.
 *
 * Rows come from, in order:
 *   1. explicit `entities` (existing rows are preserved, strings stay strings
 *      until a label/icon is set);
 *   2. members HA exposes on the group (group.attributes.entity_id), edited
 *      through `member_overrides` so discovery stays dynamic;
 *   3. nothing exposed → manual rows may be added (never inferred by name).
 *
 * Per-row exclusion is stored in the existing `exclude_from_master` list.
 * The editor only edits config; it never calls services.
 */

const DOMAINS = ["group", "light", "switch", "fan", "input_boolean"];
const ROW_DOMAINS = DOMAINS.filter((d) => d !== "group");

const CSS = `
  .gt-editor { padding: 8px 0; }
  .gt-header { font-size: 14px; font-weight: 600; margin: 16px 4px 8px; color: var(--primary-text-color); }
  .gt-note { font-size: 12px; opacity: .7; margin: 0 4px 8px; color: var(--primary-text-color); }
  .gt-row { padding: 10px; margin-bottom: 6px; border-radius: 10px;
    border: 1px solid var(--divider-color, rgba(255,255,255,.08)); }
  .gt-row ha-form { display: block; width: 100%; }
  .gt-row-id { font-size: 12px; opacity: .6; margin: 0 4px 4px; word-break: break-all; color: var(--primary-text-color); }
  .gt-actions { display: flex; justify-content: flex-end; }
  .gt-btn { background: none; border: 1px solid var(--divider-color, rgba(255,255,255,.15));
    border-radius: 8px; padding: 6px 10px; cursor: pointer; color: var(--primary-text-color); font-size: 12px; }
  .gt-add { width: 100%; padding: 10px; margin-top: 4px; border-style: dashed; }
`;

const str = (v) => (typeof v === "string" ? v : "");

class JellyGroupToggleEditor extends HTMLElement {

  setConfig(config) {
    const json = JSON.stringify(config || {});
    if (this._json === json && this._built) return; // echo protection
    this._json = json;
    this._config = JSON.parse(json);
    this._render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    this.querySelectorAll("ha-form").forEach((f) => { f.hass = hass; });
    // Members may only become discoverable once hass arrives / group changes.
    const members = this._config ? this._discovered() : [];
    const signature = JSON.stringify(members.map(id => [id,hass?.states?.[id]?.attributes?.friendly_name]));
    if (this._built && (first || signature !== this._memberSignature)) this._render();
    this._memberSignature = signature;
  }

  // ── helpers ──────────────────────────────────────────────

  _fire() {
    const config = { ...this._config };
    for (const k of ["entities", "exclude_from_master", "member_overrides"]) {
      const v = config[k];
      if (v == null || (Array.isArray(v) && !v.length) ||
          (!Array.isArray(v) && typeof v === "object" && !Object.keys(v).length)) delete config[k];
    }
    this._json = JSON.stringify(config);
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config }, bubbles: true, composed: true,
    }));
  }

  _explicit() {
    const e = this._config.entities;
    return Array.isArray(e) ? e : [];
  }

  _discovered() {
    const ids = this._hass?.states?.[this._config.entity]?.attributes?.entity_id;
    return Array.isArray(ids) ? [...new Set(ids.filter(i => typeof i === "string" && i))] : [];
  }

  _excluded() {
    const ex = this._config.exclude_from_master;
    return new Set(Array.isArray(ex) ? ex : ex ? [ex] : []);
  }

  _setExcluded(id, on) {
    const set = this._excluded();
    on ? set.add(id) : set.delete(id);
    this._config.exclude_from_master = [...set];
  }

  _form(schema, data, labels, onChange) {
    const form = document.createElement("ha-form");
    form.schema = schema;
    form.data = data;
    form.computeLabel = (s) => labels[s.name] || s.name;
    if (this._hass) form.hass = this._hass;
    form.addEventListener("value-changed", (ev) => {
      ev.stopPropagation();
      // ha-form can omit cleared optional fields from its complete value.
      const value = ev.detail?.value || {};
      form.data = { ...value };
      onChange(Object.fromEntries(schema.map(field => [field.name,value[field.name]])));
    });
    return form;
  }

  // ── rendering ────────────────────────────────────────────

  _render() {
    this._built = true;
    this.innerHTML = "";
    const style = document.createElement("style");
    style.textContent = CSS;
    const wrap = document.createElement("div");
    wrap.className = "gt-editor";

    wrap.appendChild(this._form(
      [
        { name: "entity", selector: { entity: { domain: DOMAINS } } },
        { name: "name", selector: { text: {} } },
        { name: "icon", selector: { icon: {} } },
        { name: "card_units", selector: { number: { mode:"box", min:3, step:1 } } },
        { name: "dense", selector: { boolean: {} } },
      ],
      {
        entity: str(this._config.entity), name: str(this._config.name),
        card_units: this._config.card_units ?? 3,
        icon: str(this._config.icon), dense: !!this._config.dense,
      },
      {
        entity: "Group Entity", name: "Display Name (optional — default: live group name)",
        card_units: "Height in grid units",
        icon: "Icon (optional)", dense: "Always use dense rows (otherwise automatic)",
      },
      (v) => {
        const prevEntity = this._config.entity;
        for (const k of ["entity", "name", "icon", "dense", "card_units"]) {
          if (!(k in v)) continue;
          if (v[k] === "" || v[k] == null || (k === "dense" && !v[k])) delete this._config[k];
          else this._config[k] = v[k];
        }
        this._fire();
        if (prevEntity !== this._config.entity) this._render();
      },
    ));

    const explicit = this._explicit();
    const hdr = document.createElement("div");
    hdr.className = "gt-header";
    hdr.textContent = explicit.length ? "Manual rows" : "Rows";
    wrap.appendChild(hdr);

    if (explicit.length) {
      this._renderExplicit(wrap, explicit);
    } else {
      const members = this._discovered();
      if (members.length) {
        this._note(wrap, "Rows follow the group's members in Home Assistant. Names default to each entity's live name.");
        hdr.textContent = "Automatic group members (" + members.length + ")";
        members.forEach((id) => wrap.appendChild(this._memberRow(id)));
      } else {
        this._note(wrap, this._config.entity && this._hass
          ? "Home Assistant exposes no members for this group. Add rows manually (members are never guessed from names)."
          : "Pick a group entity, or add rows manually.");
      }
      if (members.length) {
        const customize = document.createElement("button");
        customize.type = "button";
        customize.className = "gt-btn gt-add";
        customize.textContent = "Create editable rows from current members";
        customize.addEventListener("click", () => {
          this._config.entities = members.map(entity => ({
            ...(this._config.member_overrides?.[entity] || {}), entity,
          }));
          this._fire();
          this._render();
        });
        wrap.appendChild(customize);
      } else wrap.appendChild(this._addButton());
    }

    this.append(style, wrap);
  }

  _note(wrap, text) {
    const n = document.createElement("div");
    n.className = "gt-note";
    n.textContent = text;
    wrap.appendChild(n);
  }

  _addButton() {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "gt-btn gt-add";
    b.textContent = "+ Add row manually";
    b.addEventListener("click", () => {
      this._config.entities = [...this._explicit(), { entity: "" }];
      this._fire();
      this._render();
    });
    return b;
  }

  /** Row for a group-discovered member: overrides + exclusion only. */
  _memberRow(id) {
    const row = document.createElement("div");
    row.className = "gt-row";
    const label = document.createElement("div");
    label.className = "gt-row-id";
    label.textContent = this._hass?.states?.[id]?.attributes?.friendly_name || id;
    row.appendChild(label);
    const o = this._config.member_overrides?.[id] || {};
    row.appendChild(this._form(
      [
        { name: "name", selector: { text: {} } },
        { name: "icon", selector: { icon: {} } },
        { name: "exclude", selector: { boolean: {} } },
      ],
      { name: str(o.name), icon: str(o.icon), exclude: this._excluded().has(id) },
      { name: "Label (optional)", icon: "Icon (optional)", exclude: "Exclude from master toggle" },
      (v) => {
        const next = { ...(this._config.member_overrides || {}) };
        const cur = { ...(next[id] || {}) };
        for (const k of ["name", "icon"]) {
          if (!(k in v)) continue;
          v[k] ? (cur[k] = v[k]) : delete cur[k];
        }
        Object.keys(cur).length ? (next[id] = cur) : delete next[id];
        this._config.member_overrides = next;
        if ("exclude" in v) this._setExcluded(id, !!v.exclude);
        this._fire();
      },
    ));
    return row;
  }

  _renderExplicit(wrap, rows) {
    const ids = rows.map(r => typeof r === "string" ? r : r?.entity).filter(Boolean);
    if (new Set(ids).size !== ids.length) this._note(wrap, "Duplicate rows are shown once on the card. The first label and icon are used.");
    this._note(wrap, this._config.entity
      ? "Rows change what is shown. The master still controls the group minus exclusions. Clear the group to control only these rows."
      : "The master controls these rows except those you exclude.");
    rows.forEach((raw, idx) => {
      const obj = typeof raw === "string" ? { entity: raw } : (raw && typeof raw === "object" ? raw : { entity: "" });
      const row = document.createElement("div");
      row.className = "gt-row";
      row.appendChild(this._form(
        [
          { name: "entity", selector: { entity: { domain: ROW_DOMAINS, exclude_entities: ids.filter(id => id !== obj.entity) } } },
          { name: "name", selector: { text: {} } },
          { name: "icon", selector: { icon: {} } },
          { name: "exclude", selector: { boolean: {} } },
        ],
        { entity: str(obj.entity), name: str(obj.name), icon: str(obj.icon), exclude: this._excluded().has(obj.entity) },
        { entity: "Entity", name: "Label (optional)", icon: "Icon (optional)", exclude: "Exclude from master toggle" },
        (v) => {
          const list = [...this._explicit()];
          const cur = typeof list[idx] === "string" ? { entity: list[idx] } : { ...(list[idx] || {}) };
          const oldId = cur.entity;
          if (v.entity && v.entity !== oldId && list.some((r,i) =>
              i !== idx && (typeof r === "string" ? r : r?.entity) === v.entity)) {
            this._render();
            const warning = document.createElement("div");
            warning.setAttribute("role","alert");
            warning.textContent = "Already listed. Choose another entity.";
            this.querySelectorAll(".gt-row")[idx].prepend(warning);
            return;
          }
          for (const k of ["entity", "name", "icon"]) {
            if (!(k in v)) continue;
            v[k] ? (cur[k] = v[k]) : (k === "entity" ? (cur.entity = "") : delete cur[k]);
          }
          if ("entity" in v && oldId && oldId !== cur.entity && this._excluded().has(oldId)) {
            // A legacy duplicate still represents the excluded device.
            if (!list.some((row,i) => i !== idx && (row?.entity ?? row) === oldId)) {
              this._setExcluded(oldId, false);
            }
            if (cur.entity) this._setExcluded(cur.entity, true);
          }
          if ("exclude" in v && cur.entity) this._setExcluded(cur.entity, !!v.exclude);
          // Keep plain-string rows plain when nothing else is set.
          const keys = Object.keys(cur);
          list[idx] = keys.length === 1 && keys[0] === "entity" && cur.entity ? cur.entity : cur;
          this._config.entities = list;
          this._fire();
        },
      ));
      const actions = document.createElement("div");
      actions.className = "gt-actions";
      for (const offset of [-1, 1]) {
        const move = document.createElement("button");
        move.type = "button";
        move.className = "gt-btn";
        move.textContent = offset < 0 ? "Move up" : "Move down";
        const from = idx + offset;
        move.disabled = from < 0 || from >= rows.length;
        move.addEventListener("click", () => {
          const list = [...this._explicit()];
          [list[idx], list[from]] = [list[from], list[idx]];
          this._config.entities = list;
          this._fire();
          this._render();
        });
        actions.appendChild(move);
      }
      const del = document.createElement("button");
      del.type = "button";
      del.className = "gt-btn";
      del.textContent = "Remove row";
      del.addEventListener("click", () => {
        const list = [...this._explicit()];
        list.splice(idx, 1);
        this._config.entities = list;
        this._fire();
        this._render();
      });
      actions.appendChild(del);
      row.appendChild(actions);
      wrap.appendChild(row);
    });
    wrap.appendChild(this._addButton());
  }
}

if (!customElements.get("jelly-group-toggle-editor")) customElements.define("jelly-group-toggle-editor", JellyGroupToggleEditor);

export default JellyGroupToggleEditor;
