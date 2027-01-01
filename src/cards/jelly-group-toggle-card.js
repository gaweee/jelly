import { registerCard } from "../register.js";
import "./jelly-group-toggle-editor.js";
import JellyCardBase from "../jelly-base.js";
import { computeStatus, domainIcon } from "../utils/status-utils.js";

/**
 * Group Toggle Card — shows a group entity with master toggle and
 * a dense list of member entity toggles underneath.
 * Entity must be a group of toggle-type entities.
 *
 * Opt-in options (defaults keep the original behaviour):
 *   entities            — rows to show instead of the group's members:
 *                         ["switch.a", { entity: "switch.b", name: "B", icon: "mdi:x" }]
 *                         With `entities`, `entity` becomes optional; the master
 *                         toggle then acts on the listed rows.
 *   exclude_from_master — entity ids shown as rows but never switched by the
 *                         master toggle and not counted in the status line
 *                         (e.g. a water heater next to lights).
 *   member_overrides    — { "light.x": { name, icon } } label/icon overrides for
 *                         members discovered from group.attributes.entity_id.
 *   dense               — tighter header and rows for short grid tiles.
 *
 * Members come only from HA's group.attributes.entity_id (never inferred from
 * names). If HA exposes none, list rows explicitly in `entities`.
 */
if (!customElements.get("jelly-group-toggle-card")) customElements.define(
  "jelly-group-toggle-card",
  class JellyGroupToggleCard extends JellyCardBase {

    static minUnits = 3;

    /** @returns {string} Card HTML tag name */
    static get cardTag() {
      return "jelly-group-toggle-card";
    }

    /** @returns {string[]} Preferred entity domains for entity picker */
    static get cardDomains() {
      return ["group", "light", "switch", "fan", "input_boolean"];
    }

    /** Group, explicit rows, and the empty editor draft are valid configurations. */
    async setConfig(config) {
      if (!config) throw new Error("Jelly: config is required");
      this.config = config;
      await this._ensureAssets();
      this._applyCardDimensions();
      this.render?.();
    }

    static async getConfigElement() {
      return document.createElement("jelly-group-toggle-editor");
    }

    static getStubConfig(hass) {
      const entity = Object.values(hass?.states || {}).find(s =>
        this.cardDomains.includes(s?.entity_id?.split(".")[0]) && Array.isArray(s.attributes?.entity_id) && s.attributes.entity_id.length);
      return {type:"custom:jelly-group-toggle-card",entity:entity?.entity_id || ""};
    }

    /**
     * Called after HTML/CSS assets are loaded.
     * Cache DOM references and bind master toggle interaction.
     */
    afterLoad() {
      this.$card = this.qs(".card");
      this.$icon = this.qs(".entity-icon");
      this.$title = this.qs(".title");
      this.$status = this.qs(".status");
      this.$memberList = this.qs(".member-list");
      this.$treeTrunk = this.qs(".tree-trunk");
      this.$master = this.qs(".master-toggle");
      this._resize?.disconnect();
      this._resize = new ResizeObserver(() => {
        this._fitRows();
        this._updateTrunkHeight();
      });
      this._resize.observe(this.$card);

      this.bindInteractions(this.qs(".header"), {
        doubleTime: 400,
        directTapSelector: ".master-toggle",
        onDoubleTap: () => this._handleMasterToggle()
      });
    }

    _fitRows() {
      const count = this._memberIds?.length || 0;
      // Keep existing manual choices. Only unconfigured cards adapt to height.
      const dense = this.config.dense ?? (this.$card.clientHeight < 86 + count * 54);
      this.$card.dataset.dense = String(!!dense);
    }

    _notice(message) {
      if (!this.isConnected) return;
      const note = this.qs(".group-notice");
      note.textContent = message;
      note.hidden = false;
      clearTimeout(this._noticeTimer);
      this._noticeTimer = setTimeout(() => { note.hidden = true; }, 3200);
    }

    // Keep the dashboard's existing timeout feedback when present.
    _dropPending(pending,rollback) {
      super._dropPending(pending,rollback);
      if (rollback && !this.qs(".motion-note") && this.qs(".group-notice").hidden) {
        this._notice("Change not confirmed");
      }
    }

    callService(...args) {
      const config = this.config;
      const failed = () => {
        if (config !== this.config || !this.isConnected) return;
        this.render();
        this._notice("Command failed");
      };
      try {
        const result = super.callService(...args);
        return result?.catch ? result.catch(failed) : result;
      } catch {
        queueMicrotask(failed);
      }
    }

    /**
     * Render the card: header + dynamic member rows.
     */
    render() {
      if (!this.hass || !this.config || !this.$card) return;

      const group = this.config.entity ? this.stateObj() : null;
      const hasRows = this._hasExplicitRows();
      this.$card.removeAttribute("data-mixed");
      this.$master.hidden = false;
      if (!group && !hasRows) {
        this.$master.hidden = true;
        this._renderMembers([]);
        this.$title.textContent = this.config.name || "Group";
        this.$status.textContent = this.config.entity ? "Group missing" : "Choose a group or add rows";
        this.$card.setAttribute("data-state", "unavailable");
        return;
      }

      const masterIds = this._masterIds(group);


      const isOn = this._usesGroupToggle(group)
        ? group.state === "on"
        : masterIds.some((id) => this._memberIsOn(id));
      this.$card.setAttribute("data-state", isOn ? "on" : "off");

      // Header
      this.$title.textContent =
        this.config.name || group?.attributes?.friendly_name || this.config.entity || "Group";

      const icon = this.config.icon
        || group?.attributes?.icon
        || "mdi:lightning-bolt";
      this.$icon.setAttribute("icon", icon);

      // Rows: explicit list (opt-in) or the group's members.
      // Status counts what the master toggle controls.
      const memberIds = hasRows ? this._rowIds() : this._groupMembers(group);
      const onCount = masterIds.filter(
        (id) => this._memberIsOn(id)
      ).length;
      this.$status.textContent =
        !masterIds.length && !memberIds.length
          ? (group?.state === "on" ? "On" : "Off") + " · no members exposed — add rows in editor"
          : onCount === 0
          ? "All off"
          : onCount === masterIds.length
            ? "All on"
            : `${onCount} of ${masterIds.length} on`;

      const missing = masterIds.filter(id => {
        const state = this.stateObj(id)?.state;
        return !state || state === "unknown" || state === "unavailable";
      }).length;
      const empty = !masterIds.length && !this._usesGroupToggle(group);
      if (this.config.entity && (!group || ["unavailable", "unknown"].includes(group.state))) {
        this.$status.textContent = !group ? "Group missing" : group.state === "unknown" ? "Awaiting state" : "Group unavailable";
        this.$card.dataset.state = "unavailable";
      } else if (empty) {
        this.$status.textContent = "Individual switches only";
      } else if (missing) {
        this.$status.textContent = onCount + " on · " + missing + " unavailable";
        if (missing === masterIds.length) this.$card.dataset.state = "unavailable";
      }
      this.$master.hidden = empty || this.$card.dataset.state === "unavailable";
      const mixed = onCount > 0 && onCount < masterIds.length - missing;
      this.$card.toggleAttribute("data-mixed", mixed && !this.$master.hidden);
      this.$master.title = this.$status.textContent;
      // Render member rows
      this._renderMembers(memberIds);
    }

    /**
     * Build / update the member list rows.
     * Re-uses existing rows when the member set hasn't changed.
     */
    _renderMembers(memberIds) {
      // Rebuild rows if member list changed
      const currentIds = this._memberIds || [];
      const changed =
        memberIds.length !== currentIds.length ||
        memberIds.some((id, i) => id !== currentIds[i]);

      if (changed) {
        this._memberIds = memberIds.slice();
        // Detach trunk before clearing
        if (this.$treeTrunk?.parentNode) {
          this.$treeTrunk.remove();
        }
        this.$memberList.innerHTML = "";
        // Re-insert trunk
        this.$memberList.appendChild(this.$treeTrunk);
        this._memberCleanups?.forEach((fn) => fn());
        this._memberCleanups = [];

        memberIds.forEach((entityId) => {
          const row = this._createMemberRow(entityId);
          this.$memberList.appendChild(row);
        });
      }

      this._fitRows();
      // Update each row's state
      memberIds.forEach((entityId) => {
        this._updateMemberRow(entityId);
      });

      // Size trunk to stop at last row center
      this._updateTrunkHeight();
    }

    /**
     * Set trunk height so it ends at the vertical center of the last member row.
     */
    _updateTrunkHeight() {
      if (!this.$treeTrunk || !this.$memberList) return;
      const rows = this.$memberList.querySelectorAll(".member-row");
      if (!rows.length) {
        this.$treeTrunk.style.height = "0";
        return;
      }
      const lastRow = rows[rows.length - 1];
      const endY = lastRow.offsetTop + lastRow.offsetHeight / 2;
      this.$treeTrunk.style.height = `${endY}px`;
    }

    /**
     * Create a single member row element.
     * @param {string} entityId
     * @returns {HTMLElement}
     */
    _createMemberRow(entityId) {
      const row = document.createElement("div");
      row.className = "member-row";
      row.dataset.entity = entityId;

      row.innerHTML = `
        <div class="member-icon">
          <ha-icon icon="mdi:toggle-switch"></ha-icon>
        </div>
        <div class="member-info">
          <div class="member-name"></div>
          <div class="member-status"></div>
        </div>
        <div class="member-toggle">
          <div class="member-toggle-knob"></div>
        </div>
      `;

      const cleanup = this.bindInteractions(row, {
        doubleTime: 400,
        directTapSelector: ".member-toggle",
        onDoubleTap: () => this._handleMemberToggle(entityId, row)
      });
      this._memberCleanups.push(cleanup);

      return row;
    }

    /**
     * Update a member row with current entity state.
     * @param {string} entityId
     */
    _updateMemberRow(entityId) {
      const row = [...this.$memberList.querySelectorAll(".member-row")].find(el => el.dataset.entity === entityId);
      if (!row) return;

      const entity = this.stateObj(entityId);
      const excluded = this._excluded().has(entityId);
      row.toggleAttribute("data-excluded",excluded);
      row.title = excluded ? "Excluded from master switch" : "";
      const unavailable = !entity || ["unknown", "unavailable"].includes(entity.state);
      row.querySelector(".member-toggle").hidden = unavailable;
      row.setAttribute("aria-disabled",String(unavailable));
      if (unavailable) {
        row.setAttribute("data-state", "unavailable");
        row.querySelector(".member-name").textContent = this._rowMeta(entityId).name || entity?.attributes?.friendly_name || entityId;
        row.querySelector(".member-status").textContent = !entity ? "Entity missing" : entity.state === "unknown" ? "Awaiting state" : "Unavailable";
        return;
      }

      const isOn = this._memberIsOn(entityId);
      row.setAttribute("data-state", isOn ? "on" : "off");

      const meta = this._rowMeta(entityId);
      row.querySelector(".member-name").textContent =
        meta.name || entity.attributes.friendly_name || entityId;

      row.querySelector(".member-status").textContent =
        computeStatus(entity, { maxLength: 24 });

      // Set icon from entity attributes or domain default
      const icon =
        meta.icon || entity.attributes.icon || domainIcon(entityId);
      row.querySelector(".member-icon ha-icon").setAttribute("icon", icon);
    }

    /**
     * Check if a member entity is in an "on" state.
     */
    _memberIsOn(entityId) {
      const s = this.stateObj(entityId);
      return s && s.state !== "off" && s.state !== "unavailable" && s.state !== "unknown";
    }

    // ─── Opt-in row / master helpers ─────────────────────────────

    _hasExplicitRows() {
      return this._rows().length > 0;
    }

    /** Explicit rows normalised to { entity, name, icon }; blank editor rows ignored */
    _rows() {
      if (!Array.isArray(this.config?.entities)) return [];
      return this.config.entities
        .map((r) => (typeof r === "string" ? { entity: r } : r && typeof r === "object" ? { ...r } : {}))
        .filter((r) => r.entity);
    }

    _rowIds() {
      return [...new Set(this._rows().map((r) => r.entity))];
    }

    /**
     * Per-row label/icon. Explicit rows carry their own; members discovered
     * from the group use `member_overrides` ({ "light.x": { name, icon } }).
     * Names are only overrides — otherwise the live friendly_name is used.
     */
    _rowMeta(entityId) {
      const explicit = this._rows().find((r) => r.entity === entityId);
      if (explicit) return explicit;
      const o = this.config?.member_overrides?.[entityId];
      return o && typeof o === "object" ? o : {};
    }

    /**
     * Members HA exposes on the group (group.attributes.entity_id).
     * Never inferred from entity names; empty when HA exposes none.
     */
    _groupMembers(group) {
      const ids = group?.attributes?.entity_id;
      return Array.isArray(ids) ? [...new Set(ids.filter(id => typeof id === "string" && id))] : [];
    }

    _excluded() {
      const ex = this.config?.exclude_from_master;
      return new Set(Array.isArray(ex) ? ex : ex ? [ex] : []);
    }

    /**
     * Entities the master toggle switches: the group's members when a group
     * entity is configured, otherwise the explicit rows — minus exclusions.
     */
    _masterIds(group) {
      const base = group ? this._groupMembers(group) : this._rowIds();
      const excluded = this._excluded();
      return base.filter((id) => !excluded.has(id));
    }

    /** Original path: toggle the group entity itself (group present, no exclusions). */
    _usesGroupToggle(group) {
      return !!group && this._excluded().size === 0;
    }

    /**
     * Master toggle — toggles the group entity.
     * With exclusions or without a group, switches the master members
     * explicitly so excluded entities are never touched.
     */
    _handleMasterToggle() {
      const group = this.config.entity ? this.stateObj() : null;
      if (this.config.entity && !group) return;
      if (!this._usesGroupToggle(group)) {
        this._handleExplicitMasterToggle(group);
        return;
      }
      if (!group || group.state === "unavailable" || group.state === "unknown") return;

      const desiredState = group.state === "on" ? "off" : "on";

      this.optimisticToggle({
        desiredState,
        applyOptimistic: () => {
          this.$card.setAttribute("data-state", desiredState);
        },
        rollback: () => this.render(),
        confirm: (next) => {
          return next?.state === desiredState;
        }
      });
    }

    _handleExplicitMasterToggle(group) {
      if (group && (group.state === "unavailable" || group.state === "unknown")) return;
      const ids = this._masterIds(group).filter((id) => {
        const s = this.stateObj(id);
        return s && s.state !== "unavailable" && s.state !== "unknown";
      });
      if (!ids.length) return;

      const anyOn = ids.some((id) => this._memberIsOn(id));
      const desiredState = anyOn ? "off" : "on";
      this.callService("homeassistant", anyOn ? "turn_off" : "turn_on", { entity_id: ids });

      this.optimisticToggle({
        entityId: ids[0],
        sendToggle: false,
        desiredState,
        applyOptimistic: () => {
          this.$card.setAttribute("data-state", desiredState);
        },
        rollback: () => this.render(),
        confirm: () => ids.every((id) => this._memberIsOn(id) === (desiredState === "on"))
      });
    }

    /**
     * Toggle an individual member entity.
     */
    _handleMemberToggle(entityId, row) {
      const entity = this.stateObj(entityId);
      if (!entity || entity.state === "unavailable" || entity.state === "unknown") return;

      const desiredState = entity.state === "off" ? "on" : "off";

      this.optimisticToggle({
        entityId,
        desiredState,
        applyOptimistic: () => {
          row.setAttribute("data-state", desiredState);
          row.querySelector(".member-status").textContent =
            desiredState === "on" ? "On" : "Off";
        },
        rollback: () => this._updateMemberRow(entityId),
        confirm: (next) => {
          const nextIsOn = next?.state !== "off" && next?.state !== "unavailable";
          return nextIsOn === (desiredState === "on");
        }
      });
    }

    disconnectedCallback() {
      this._resize?.disconnect();
      clearTimeout(this._noticeTimer);
      if (this.$card) this.qs(".group-notice").hidden = true;
      this._memberCleanups?.forEach((fn) => fn());
      this._memberCleanups = [];
      this._memberIds = [];
      super.disconnectedCallback();
    }
  }
);

registerCard("jelly-group-toggle-card", "Jelly Group Toggle Card", "Group entity card with master toggle and dense member toggle list");
