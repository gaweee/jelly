import { registerCard } from "../register.js";
import JellyCardBase from "../jelly-base.js";

/** Local calendar grid with optional read-only Home Assistant events. */
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

/** Catppuccin Mocha accent palette for travel lanes. */
const LANE_ACCENTS = [
  { fill: "rgba(137,180,250,0.30)", stroke: "rgb(137,180,250)", bg: "rgba(137,180,250,0.25)" }, // blue
  { fill: "rgba(245,194,231,0.30)", stroke: "rgb(245,194,231)", bg: "rgba(245,194,231,0.25)" }, // pink
  { fill: "rgba(166,227,161,0.30)", stroke: "rgb(166,227,161)", bg: "rgba(166,227,161,0.25)" }, // green
];

/** Monday of the ISO week containing `date`. */
function mondayOfWeek(date) {
  const d = new Date(date);
  const day = d.getDay(); // 0=Sun … 6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** YYYY-MM-DD key for a Date. */
function dateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

/** Add `n` days to a Date (returns new Date). */
function addDays(d, n) {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

// HA all-day dates are local calendar days. Their end date is exclusive.
function calendarDate(value) {
  const text = typeof value === "string" ? value : value?.dateTime || value?.date;
  if (!text) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(text) ? text + "T00:00:00" : text);
  return Number.isFinite(date.getTime()) ? date : null;
}

function calendarItems(rows, first, last, showLocation) {
  const events = [], spans = [], lanes = [];
  const ordered = rows.map(row => ({ row, from: calendarDate(row?.start), until: calendarDate(row?.end) }))
    .filter(item => item.from).sort((a,b) => a.from - b.from);
  for (const { row, from, until } of ordered) {
    const start = new Date(from);
    start.setHours(0, 0, 0, 0);
    const end = new Date(until && until > from ? until.getTime() - 1 : from);
    end.setHours(0, 0, 0, 0);
    if (end < first || start > last) continue;
    const title = row.summary || "Calendar event";
    const allDay = !!row.start?.date || /^\d{4}-\d{2}-\d{2}$/.test(row.start);
    if (end > start) {
      let lane = lanes.findIndex(value => value < start);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = end;
      spans.push({ start, end, startKey: dateKey(start), endKey: dateKey(end), title, lane });
    }
    const date = new Date(Math.max(start, first));
    events.push({ key: dateKey(date), date, end, title, location: showLocation ? row.location : "",
      time: allDay ? "All day" : from.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      calendar: 0 });
  }
  return { events, spans };
}

/**
 * Build a map: dateKey → count of events on that date.
 */
function buildEventMap(events) {
  const map = new Map();
  for (const e of events) {
    map.set(e.key, (map.get(e.key) || 0) + 1);
  }
  return map;
}

/* ─── Card definition ──────────────────────────────────────────────── */

if (!customElements.get("jelly-agenda-card")) customElements.define(
  "jelly-agenda-card",
  class JellyAgendaCard extends JellyCardBase {

    static minUnits = 4;

    static get cardTag() { return "jelly-agenda-card"; }
    static get cardDomains() { return ["calendar"]; }

    static get editorSchema() {
      return {
        schema: [
          { name: "name", selector: { text: {} } },
          { name: "entity", selector: { entity: { domain: ["calendar"] } } },
          { name: "show_location", selector: { boolean: {} } },
          { name: "weeks", selector: { select: { mode: "dropdown", options: [
            { value: "3", label: "3 weeks" },
            { value: "4", label: "4 weeks" },
            { value: "5", label: "5 weeks" },
          ] } } },
          { name: "show_agenda", selector: { boolean: {} } },
        ],
        labels: {
          name: "Title prefix (optional)",
          entity: "Calendar (optional)",
          show_location: "Show event locations",
          weeks: "Weeks to display",
          show_agenda: "Show Agenda List",
        },
      };
    }

    static async getConfigElement() {
      return await JellyCardBase.getConfigElement.call(this);
    }

    static getStubConfig() {
      return { type: "custom:jelly-agenda-card", weeks: "4", show_agenda: true };
    }

    /** Entity is NOT required. */
    async setConfig(config) {
      this.config = { weeks: "4", show_agenda: true, show_location: false, ...config };
      this._lastRangeKey = null;
      await this._ensureAssets();
      this._applyCardDimensions();
      this.render?.();
    }

    _applyCardDimensions() {}

    afterLoad() {
      this.$monthLabel = this.qs(".month-label");
      this.$weeks = this.qs(".weeks");
      this.$agenda = this.qs(".agenda");
      this.$card = this.qs(".card");
      this._travelData = [];
      this._eventData = [];
      this._lastRangeKey = null;
      this._popover = null;
      if (this.isConnected && !this._calendarTimer && !this.isEditorPreview()) {
        this._calendarTimer = setInterval(() => this.render(), 60000);
      }
      this.render();
    }

    disconnectedCallback() {
      clearInterval(this._calendarTimer);
      this._calendarTimer = null;
      this._dismissPopover();
      this._request = null;
      super.disconnectedCallback();
    }

    _loadCalendar(entity, start, end) {
      const request = this._request = {};
      const query = new URLSearchParams({ start: start.toISOString(), end: addDays(end, 1).toISOString() });
      this._message = "Loading calendar…";
      Promise.resolve().then(() => {
        if (request !== this._request || !this.isConnected || this.isEditorPreview()) return;
        return this.hass.callApi("GET", "calendars/" + encodeURIComponent(entity) + "?" + query);
      }).then(rows => {
        if (request !== this._request) return;
        if (!Array.isArray(rows)) throw new Error("Calendar unavailable");
        const { events, spans } = calendarItems(rows, start, end, this.config.show_location);
        this._eventData = events;
        this._travelData = spans;
        this._message = "";
      }).catch(() => {
        if (request === this._request) this._message = "Calendar unavailable";
      }).finally(() => {
        if (request === this._request) {
          this._request = null;
          this._paintGrid();
        }
      });
    }

    /* ────────────────────────────────── */
    /*  Grid computation                 */
    /* ────────────────────────────────── */

    _computeGridStart() {
      const today = new Date();
      const dow = today.getDay();
      const isoDay = dow === 0 ? 7 : dow;
      const thisMon = mondayOfWeek(today);

      return isoDay >= 3 ? thisMon : addDays(thisMon, -7);
    }

    _buildDays(gridStart, totalDays) {
      const todayK = dateKey(new Date());
      const midDate = addDays(gridStart, Math.floor(totalDays / 2));
      const primaryMonth = midDate.getMonth();
      const primaryYear = midDate.getFullYear();

      const days = [];
      for (let i = 0; i < totalDays; i++) {
        const d = addDays(gridStart, i);
        days.push({
          date: d,
          key: dateKey(d),
          dayNum: d.getDate(),
          month: d.getMonth(),
          year: d.getFullYear(),
          isToday: dateKey(d) === todayK,
          isOutside: d.getMonth() !== primaryMonth || d.getFullYear() !== primaryYear,
        });
      }
      return days;
    }

    /* ────────────────────────────────── */
    /*  Travel lookup builder            */
    /* ────────────────────────────────── */

    _buildTravelMap(travels) {
      const map = new Map(); // dateKey → [{ lane, role, icon }]
      for (const t of travels) {
        if (t.lane >= LANE_ACCENTS.length) continue;
        let cur = new Date(Math.max(t.start, this._gridStart));
        while (cur <= t.end && cur <= this._gridEnd) {
          const k = dateKey(cur);
          if (!map.has(k)) map.set(k, []);
          let role = "mid";
          if (k === t.startKey) role = "start";
          else if (k === t.endKey) role = "end";
          map.get(k).push({ lane: t.lane, role, icon: t.icon });
          cur = addDays(cur, 1);
        }
      }
      return map;
    }

    /* ────────────────────────────────── */
    /*  Render                           */
    /* ────────────────────────────────── */

    render() {
      if (!this.$weeks || !this.$monthLabel) return;
      const weeks = Math.max(3, Math.min(5, parseInt(this.config.weeks, 10) || 4));
      const start = this._computeGridStart();
      const entity = this.config.entity;
      const state = this.stateObj();
      const preview = !this.isConnected || this.isEditorPreview();
      const ready = !preview && /^calendar\.[a-z0-9_]+$/.test(entity) && state &&
        !["unavailable", "unknown"].includes(state.state) && this.hass?.callApi;
      const key = JSON.stringify([dateKey(new Date()), weeks, entity, state?.last_updated, !!ready,
        this.hass?.user?.id, preview, Math.floor(Date.now()/900000)]);
      if (this._lastRangeKey === key) return;
      this._lastRangeKey = key;
      this._gridStart = start;
      this._gridEnd = addDays(start, weeks * 7 - 1);
      this._weeksCount = weeks;
      this._request = null;
      this._travelData = [];
      this._eventData = [];
      this._message = !entity ? "Choose a calendar to show events"
        : preview ? "Events appear on the dashboard" : "Calendar unavailable";
      if (ready) this._loadCalendar(entity, start, this._gridEnd);
      this._paintGrid();
    }

    _paintGrid() {
      this._dismissPopover();
      const numWeeks = this._weeksCount;
      const totalDays = numWeeks * 7;
      const days = this._buildDays(this._gridStart, totalDays);
      const travelMap = this._buildTravelMap(this._travelData);
      const eventMap = buildEventMap(this._eventData);

      // Month label — optional prefix
      const months = [...new Set(days.map(d => d.month))];
      const midIdx = Math.floor(totalDays / 2);
      const year = days[midIdx].year;
      let monthStr;
      if (months.length <= 2) {
        monthStr = months.map(m => MONTHS[m]).join(" / ") + ` ${year}`;
      } else {
        monthStr = `${MONTHS[months[0]]} – ${MONTHS[months[months.length - 1]]} ${year}`;
      }
      const prefix = this.config.name?.trim();
      this.$monthLabel.textContent = prefix ? `${prefix} — ${monthStr}` : monthStr;

      // Clear & rebuild
      this.$weeks.innerHTML = "";

      for (let w = 0; w < numWeeks; w++) {
        const weekDays = days.slice(w * 7, w * 7 + 7);
        const weekRow = document.createElement("div");
        weekRow.className = "week-row";

        // SVG overlay for travel bars
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "travel-svg");
        svg.setAttribute("preserveAspectRatio", "none");
        weekRow.appendChild(svg);

        // Day cells
        for (let d = 0; d < 7; d++) {
          const day = weekDays[d];
          const cell = document.createElement("div");
          cell.className = "day-cell";
          if (day.isToday) cell.classList.add("today");

          const num = document.createElement("span");
          num.className = "day-num";
          num.textContent = day.dayNum;
          cell.appendChild(num);

          // Event count badge
          const evCount = eventMap.get(day.key) || 0;
          if (evCount > 0) {
            const badge = document.createElement("span");
            badge.className = "event-badge";
            if (evCount === 1) {
              badge.classList.add("single");
            } else {
              badge.textContent = evCount;
            }
            cell.appendChild(badge);
          }

          cell.addEventListener("click", () => this._showDayPopover(cell, day));
          weekRow.appendChild(cell);
        }

        this.$weeks.appendChild(weekRow);

        // Draw travel lines after layout settles
        if (travelMap.size) this._drawTravelLines(weekRow, svg, weekDays, travelMap);
      }

      // Render agenda list
      this._renderAgenda(this._eventData);
    }

    /* ────────────────────────────────── */
    /*  Travel line rendering            */
    /* ────────────────────────────────── */

    /**
     * Draw travel lines: takeoff icon ──thin bar── landing icon.
     * Each lane gets a vertical offset so up to 3 can stack.
     */
    _drawTravelLines(weekRow, svg, weekDays, travelMap) {
      requestAnimationFrame(() => {
        const rowRect = weekRow.getBoundingClientRect();
        if (rowRect.width === 0 || rowRect.height === 0) return;

        svg.setAttribute("viewBox", `0 0 ${rowRect.width} ${rowRect.height}`);

        const cells = weekRow.querySelectorAll(".day-cell");
        const cellRects = Array.from(cells).map(c => c.getBoundingClientRect());

        // Collect contiguous spans per lane in this row
        const lanesInRow = new Map(); // lane → [{ startCol, endCol, startRole, endRole, icon }]

        for (let col = 0; col < 7; col++) {
          const day = weekDays[col];
          const entries = travelMap.get(day.key) || [];
          for (const e of entries) {
            if (!lanesInRow.has(e.lane)) lanesInRow.set(e.lane, []);
            const spans = lanesInRow.get(e.lane);
            const last = spans[spans.length - 1];
            if (last && last.endCol === col - 1 && e.role !== "start") {
              last.endCol = col;
              last.endRole = e.role;
            } else {
              spans.push({
                startCol: col,
                endCol: col,
                startRole: e.role,
                endRole: e.role,
                icon: e.icon,
              });
            }
          }
        }

        // Lane layout constants
        const barHeight = 3;
        const iconSize = 16;
        const laneSpacing = 11; // tighter stacking
        const laneBaseY = 20;  // clear of date-num area
        const cellInset = 4;   // keep bars off cell edges

        for (const [lane, spans] of lanesInRow) {
          const accent = LANE_ACCENTS[lane % LANE_ACCENTS.length];
          const y = laneBaseY + lane * laneSpacing;
          const centerY = y + iconSize / 2;

          for (const span of spans) {
            const sRect = cellRects[span.startCol];
            const eRect = cellRects[span.endCol];

            // Icon X positions — takeoff near right edge, landing near left edge
            const iconInset = 6; // px from cell edge to icon center
            const startCx = sRect.right - rowRect.left - iconInset - iconSize / 2;
            const endCx = eRect.left - rowRect.left + iconInset + iconSize / 2;

            const hasStartIcon = span.startRole === "start";
            const hasEndIcon = span.endRole === "end";

            // Bar runs from icon edge (if icon present) or cell edge + inset (if continuation)
            const barX1 = hasStartIcon
              ? startCx + iconSize / 2
              : sRect.left - rowRect.left + cellInset;
            const barX2 = hasEndIcon
              ? endCx - iconSize / 2
              : eRect.right - rowRect.left - cellInset;

            // Draw the connecting bar
            if (barX2 > barX1) {
              const bar = document.createElementNS("http://www.w3.org/2000/svg", "rect");
              bar.setAttribute("x", barX1);
              bar.setAttribute("y", centerY - barHeight / 2);
              bar.setAttribute("width", barX2 - barX1);
              bar.setAttribute("height", barHeight);
              bar.setAttribute("rx", barHeight / 2);
              bar.setAttribute("fill", accent.fill);
              svg.appendChild(bar);
            }

            // Start icon (takeoff) — right side of cell
            if (hasStartIcon) {
              this._addTravelIcon(weekRow, rowRect, startCx, y, "mdi:calendar-start", lane);
            }

            // End icon (landing) — left side of cell
            if (hasEndIcon) {
              this._addTravelIcon(weekRow, rowRect, endCx, y, "mdi:calendar-end", lane);
            }
          }
        }
      });
    }

    /**
     * Place a circular travel icon at absolute pixel position within weekRow.
     */
    _addTravelIcon(weekRow, rowRect, cx, y, iconName, lane) {
      const iconSize = 16;
      const el = document.createElement("div");
      el.className = `travel-icon lane-${lane % LANE_ACCENTS.length}`;
      el.style.left = `${cx - iconSize / 2}px`;
      el.style.top = `${y}px`;

      const icon = document.createElement("ha-icon");
      icon.setAttribute("icon", iconName);
      el.appendChild(icon);

      weekRow.appendChild(el);
    }

    /* ────────────────────────────────── */
    /*  Agenda list rendering            */
    /* ────────────────────────────────── */

    /* ────────────────────────────────── */
    /*  Day popover                        */
    /* ────────────────────────────────── */

    _dismissPopover() {
      if (this._popoverTimer) {
        clearTimeout(this._popoverTimer);
        this._popoverTimer = null;
      }
      if (this._popover) {
        this._popover.backdrop.remove();
        this._popover.el.remove();
        this._popover = null;
      }
    }

    _showDayPopover(cell, day) {
      // Dismiss existing
      this._dismissPopover();

      const calColors = JellyAgendaCard.CALENDAR_COLORS;
      const DAYS_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

      // Gather travel items that overlap this day
      const travels = (this._travelData || []).filter(t => {
        return day.date >= t.start && day.date <= t.end;
      });

      // Gather single-day events on this date
      const events = (this._eventData || []).filter(e => e.key === day.key && e.end.getTime() === e.date.getTime())
        .sort((a, b) => (a.time || "").localeCompare(b.time || ""));

      // Build popover
      const pop = document.createElement("div");
      pop.className = "day-popover";

      // Header: "Saturday 14"
      const header = document.createElement("div");
      header.className = "day-popover-header";
      header.textContent = `${DAYS_FULL[day.date.getDay()]} ${day.dayNum}`;
      pop.appendChild(header);

      let hasContent = false;

      // Travel section
      if (travels.length > 0) {
        hasContent = true;
        const sec = document.createElement("div");
        sec.className = "agenda-section";
        const lbl = document.createElement("div");
        lbl.className = "agenda-section-header";
        lbl.textContent = "Full / Multi Day Events";
        sec.appendChild(lbl);
        for (const t of travels) {
          const item = document.createElement("div");
          item.className = "agenda-item";
          const laneIdx = typeof t.lane === "number" ? t.lane : 0;
          item.style.borderLeftColor = calColors[laneIdx % calColors.length];
          const info = document.createElement("div");
          info.className = "agenda-info";
          const label = document.createElement("span");
          label.className = "agenda-label";
          const sd = t.start, ed = t.end;
          label.textContent = t.title;
          const loc = document.createElement("span");
          loc.className = "agenda-location";
          loc.textContent = `${MONTHS[sd.getMonth()]} ${sd.getDate()} – ${MONTHS[ed.getMonth()]} ${ed.getDate()}`;
          info.appendChild(label);
          info.appendChild(loc);
          item.appendChild(info);
          sec.appendChild(item);
        }
        pop.appendChild(sec);
      }

      // Events section
      if (events.length > 0) {
        hasContent = true;
        const sec = document.createElement("div");
        sec.className = "agenda-section";
        if (travels.length > 0) {
          const lbl = document.createElement("div");
          lbl.className = "agenda-section-header";
          lbl.textContent = "Day Events";
          sec.appendChild(lbl);
        }
        for (const ev of events) {
          const item = document.createElement("div");
          item.className = "agenda-item";
          item.style.borderLeftColor = calColors[ev.calendar % calColors.length];
          const info = document.createElement("div");
          info.className = "agenda-info";
          const label = document.createElement("span");
          label.className = "agenda-label";
          label.textContent = ev.title;
          const loc = document.createElement("span");
          loc.className = "agenda-location";
          loc.textContent = [ev.time, ev.location].filter(Boolean).join(", ");
          info.appendChild(label);
          info.appendChild(loc);
          item.appendChild(info);
          sec.appendChild(item);
        }
        pop.appendChild(sec);
      }

      // Empty state
      if (!hasContent) {
        const empty = document.createElement("div");
        empty.className = "agenda-empty";
        empty.textContent = this._message || "No events";
        pop.appendChild(empty);
      }

      // Position: relative to .card
      const cardRect = this.$card.getBoundingClientRect();
      const cellRect = cell.getBoundingClientRect();
      const cellCenterX = cellRect.left + cellRect.width / 2 - cardRect.left;
      const cellBottomY = cellRect.bottom - cardRect.top + 4;

      // Horizontal: center on cell, but clamp within card
      const popWidth = 220; // approximate; CSS clamp(180,60%,260)
      let left = cellCenterX - popWidth / 2;
      left = Math.max(4, Math.min(left, cardRect.width - popWidth - 4));
      pop.style.left = `${left}px`;
      pop.style.top = `${cellBottomY}px`;

      // If popover would overflow bottom, show above instead
      // (handled after insertion since we need measured height)

      // Backdrop for dismiss
      const backdrop = document.createElement("div");
      backdrop.className = "day-popover-backdrop";
      backdrop.addEventListener("click", (e) => {
        e.stopPropagation();
        this._dismissPopover();
      });

      this.$card.style.position = "relative";
      this.$card.appendChild(backdrop);
      this.$card.appendChild(pop);

      this._popover = { el: pop, backdrop };

      // Auto-dismiss after 120 s (dashboard kiosk mode)
      this._popoverTimer = setTimeout(() => this._dismissPopover(), 90_000);

      // Adjust if overflowing bottom
      requestAnimationFrame(() => {
        const popRect = pop.getBoundingClientRect();
        if (popRect.bottom > cardRect.bottom - 4) {
          const above = cellRect.top - cardRect.top - 4;
          pop.style.top = `${above - popRect.height}px`;
        }
      });
    }

    /** Calendar lane colors for left border. */
    static CALENDAR_COLORS = [
      "rgb(137,180,250)",  // blue  (lane 0)
      "rgb(245,194,231)",  // pink  (lane 1)
      "rgb(166,227,161)",  // green (lane 2)
    ];

    _renderAgenda(events) {
      if (!this.$agenda) return;
      this.$agenda.innerHTML = "";

      const showAgenda = this.config.show_agenda !== false;
      this.$agenda.style.display = showAgenda ? "" : "none";
      if (!showAgenda) return;

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const weekEnd = addDays(today, 7);   // today + 6 more days
      const twoWeeksEnd = addDays(today, 14);

      // Filter & sort events from today onward
      const upcoming = events
        .filter(e => e.end >= today && e.date < twoWeeksEnd)
        .sort((a, b) => a.date - b.date || (a.time || "").localeCompare(b.time || ""));

      const thisWeek = upcoming.filter(e => e.date < weekEnd);
      const nextWeek = upcoming.filter(e => e.date >= weekEnd);

      const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

      const buildItem = (ev) => {
        const item = document.createElement("div");
        item.className = "agenda-item";
        const calColors = JellyAgendaCard.CALENDAR_COLORS;
        item.style.borderLeftColor = calColors[ev.calendar % calColors.length];

        const info = document.createElement("div");
        info.className = "agenda-info";

        const label = document.createElement("span");
        label.className = "agenda-label";
        label.textContent = ev.title;

        const loc = document.createElement("span");
        loc.className = "agenda-location";
        loc.textContent = [ev.time, ev.location].filter(Boolean).join(", ");

        info.appendChild(label);
        info.appendChild(loc);

        const dateEl = document.createElement("span");
        dateEl.className = "agenda-date";
        const dayStr = DAYS_SHORT[ev.date.getDay()];
        dateEl.textContent = ev.date < today ? "Ongoing" : `${dayStr} ${ev.date.getDate()}`;

        item.appendChild(info);
        item.appendChild(dateEl);
        return item;
      };

      // "This week" section
      if (thisWeek.length > 0) {
        const sec = document.createElement("div");
        sec.className = "agenda-section";
        const h = document.createElement("div");
        h.className = "agenda-section-header";
        h.textContent = "Upcoming this week";
        sec.appendChild(h);
        for (const ev of thisWeek) sec.appendChild(buildItem(ev));
        this.$agenda.appendChild(sec);
      }

      // "Next 2 weeks" section
      if (nextWeek.length > 0) {
        const sec = document.createElement("div");
        sec.className = "agenda-section";
        const h = document.createElement("div");
        h.className = "agenda-section-header";
        h.textContent = "In the next 2 weeks";
        sec.appendChild(h);
        for (const ev of nextWeek) sec.appendChild(buildItem(ev));
        this.$agenda.appendChild(sec);
      }

      if (thisWeek.length === 0 && nextWeek.length === 0) {
        const empty = document.createElement("div");
        empty.className = "agenda-empty";
        empty.textContent = this._message || "No upcoming events";
        this.$agenda.appendChild(empty);
      }
    }
  }
);

registerCard("jelly-agenda-card", "Jelly Agenda Card", "Calendar grid with events from a Home Assistant calendar");
