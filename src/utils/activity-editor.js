// The activity card stores thresholds in seconds. Offer exact whole units in HA.
const UNITS = { days: 86400, hours: 3600, minutes: 60, seconds: 1 };
const DEFAULT_DOMAINS = ["light", "switch", "lock", "cover", "climate", "fan", "automation", "scene"];
const DOMAINS = {
  light: "Lights", switch: "Switches", climate: "Climate", cover: "Covers",
  fan: "Fans", lock: "Locks", automation: "Automations", scene: "Scenes",
  media_player: "Media players", vacuum: "Vacuums", alarm_control_panel: "Alarms",
  input_boolean: "Input booleans", sensor: "Sensors", binary_sensor: "Binary sensors",
};
const options = labels => Object.entries(labels).map(([value, label]) => ({ value, label }));
const box = (min, max) => ({ number: { min, ...(max ? { max } : {}), step: 1, mode: "box" } });
const list = value => (Array.isArray(value) ? value : [value]).filter(v => typeof v === "string" && v.trim());
const unitOf = seconds => Object.keys(UNITS).find(unit => seconds % UNITS[unit] === 0) || "seconds";
function heading(seconds) {
  const unit = unitOf(seconds);
  const amount = seconds / UNITS[unit];
  return `Within ${amount} ${amount === 1 ? unit.slice(0, -1) : unit}`;
}

export function activityEditor(config = {}) {
  const schema = [], labels = {};
  function add(name, label, selector) {
    schema.push({ name, selector });
    labels[name] = label;
  }
  add("name", "Card title", { text: {} });
  add("areas", "Areas (leave empty for all areas)", { area: { multiple: true } });
  add("domains", "Tracked domains", {
    select: { multiple: true, custom_value: true, options: options(DOMAINS), mode: "list" },
  });
  add("entities", list(config.areas).length
    ? "Additional entities outside the area and domain filters"
    : "Specific entities (when selected, replace domain filters)", { entity: { multiple: true } });
  add("max_items", "Maximum entries (0 for unlimited)", box(0, 1000));
  add("max_hours", "History length in hours", box(1, 168));
  add("refresh_interval", "Refresh relative times", {
    select: { mode: "dropdown", options: options({
      0: "Off", 10: "10 seconds", 30: "30 seconds", 60: "1 minute", 300: "5 minutes",
    }) },
  });

  const buckets = Array.isArray(config.time_buckets) ? config.time_buckets : [];
  const timed = buckets.filter(row => Number.isFinite(row?.seconds) && row.seconds > 0);
  const older = buckets.find(row => row && (row.seconds == null || row.seconds === Infinity));
  timed.forEach((row, i) => {
    const group = `Group ${i + 1}`;
    add(`bucket_${i}_amount`, `${group} · Maximum age (clear to remove)`, box(1));
    add(`bucket_${i}_unit`, `${group} · Unit`, {
      select: { mode: "dropdown", options: options({
        minutes: "Minutes", hours: "Hours", days: "Days", seconds: "Seconds",
      }) },
    });
    add(`bucket_${i}_title`, `${group} · Heading`, { text: {} });
  });
  // Enter an amount first so the shared editor can immediately render the new row.
  add(`bucket_${timed.length}_amount`, "Add a group in minutes, then choose its unit", box(1));
  if (timed.length || older) add("bucket_older", "Heading for older events", { text: {} });

  return {
    schema, labels,
    toForm(cfg) {
      const data = { ...cfg };
      delete data.time_buckets;
      delete data.persist;
      data.areas = list(cfg.areas);
      data.entities = list(cfg.entities);
      data.domains = list(cfg.domains ?? DEFAULT_DOMAINS);
      if (cfg.refresh_interval != null) data.refresh_interval = String(cfg.refresh_interval);
      timed.forEach((row, i) => {
        const unit = unitOf(row.seconds);
        data[`bucket_${i}_amount`] = row.seconds / UNITS[unit];
        data[`bucket_${i}_unit`] = unit;
        data[`bucket_${i}_title`] = row.title || "";
      });
      if (older) data.bucket_older = older.title || "";
      return data;
    },
    fromForm(cfg, data) {
      const out = { ...cfg };
      delete out.persist;
      for (const key of ["name", "max_items", "max_hours", "refresh_interval", "card_units"]) {
        if (data[key] == null || data[key] === "") delete out[key];
        else out[key] = data[key];
      }
      for (const key of ["areas", "entities"]) {
        const values = list(data[key]);
        if (values.length) out[key] = values;
        else delete out[key];
      }
      // Missing domains would re-enable the defaults after clearing the selector.
      out.domains = list(data.domains);
      const groups = [];
      for (let i = 0; i <= timed.length; i++) {
        const unit = data[`bucket_${i}_unit`] || "minutes";
        const seconds = Number(data[`bucket_${i}_amount`]) * UNITS[unit];
        if (!Number.isSafeInteger(seconds) || seconds < 1) continue;
        const previous = timed[i];
        const title = data[`bucket_${i}_title`];
        const automatic = !title?.trim() || (previous && title === heading(previous.seconds));
        groups.push({ ...previous, seconds, title: automatic ? heading(seconds) : title });
      }
      if (data.bucket_older?.trim()) {
        const fallback = { ...older, title: data.bucket_older };
        delete fallback.seconds;
        groups.push(fallback);
      }
      if (groups.length) out.time_buckets = groups;
      else delete out.time_buckets;
      return out;
    },
  };
}
