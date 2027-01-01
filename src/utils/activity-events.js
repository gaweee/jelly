// One HA state_changed update produces at most one row. Never persist raw attributes.
const ICONS = {
  light: "mdi:lightbulb", switch: "mdi:toggle-switch", fan: "mdi:fan",
  climate: "mdi:thermostat", cover: "mdi:blinds", lock: "mdi:lock",
  alarm_control_panel: "mdi:shield-home", binary_sensor: "mdi:motion-sensor",
  sensor: "mdi:chart-line", camera: "mdi:cctv", media_player: "mdi:speaker",
  vacuum: "mdi:robot-vacuum", automation: "mdi:robot", script: "mdi:script-text",
  scene: "mdi:palette", input_boolean: "mdi:toggle-switch-outline",
  input_number: "mdi:numeric", input_select: "mdi:form-dropdown",
  water_heater: "mdi:water-boiler", humidifier: "mdi:air-humidifier",
  remote: "mdi:remote", button: "mdi:gesture-tap-button", input_button: "mdi:gesture-tap-button",
  number: "mdi:numeric", select: "mdi:form-dropdown", person: "mdi:account",
  device_tracker: "mdi:crosshairs-gps", weather: "mdi:weather-partly-cloudy",
  update: "mdi:package-up", valve: "mdi:valve",
};

const LABELS = {
  not_home: "away", armed_home: "armed (home)", armed_away: "armed (away)",
  armed_night: "armed (night)", heat: "heating", cool: "cooling",
  heat_cool: "auto heat/cool", dry: "drying", fan_only: "fan mode",
};
const label = state => Object.hasOwn(LABELS, state) ? LABELS[state] : state;
const missing = value => value == null || value === "" || value === "unknown" || value === "unavailable";
const percent = value => Math.round(value) + "%";
const degrees = value => value + "°";
const SETTINGS = {
  climate: [
    ["temperature", "target", degrees], ["target_temp_low", "low target", degrees],
    ["target_temp_high", "high target", degrees], ["fan_mode", "fan mode"],
    ["preset_mode", "preset"], ["swing_mode", "swing"],
  ],
  light: [
    ["brightness", "brightness", v => percent(v * 100 / 255)],
    ["color_temp_kelvin", "color temperature", v => v + " K"],
    ["color_temp", "color temperature", v => v + " mired"],
  ],
  fan: [["percentage", "speed", percent], ["preset_mode", "preset"], ["direction", "direction"]],
  cover: [["current_position", "position", percent], ["current_tilt_position", "tilt", percent]],
  valve: [["current_position", "position", percent]],
  media_player: [
    ["media_title", "title"], ["source", "source"],
    ["is_volume_muted", "mute", v => v ? "on" : "off"],
    ["volume_level", "volume", v => percent(v * 100)],
  ],
  humidifier: [["humidity", "target humidity", percent]],
  water_heater: [["temperature", "target", degrees]],
};

// Scene/button state and automation.last_triggered are timestamps. A restored
// timestamp can be newer than an empty previous value without being a new action.
function triggered(before, after, ts) {
  if (typeof after !== "string" || before === after) return false;
  const next = Date.parse(after), previous = Date.parse(before);
  return Math.abs(next - ts) <= 60000 && (!Number.isFinite(previous) || next > previous);
}

export function activityEvent(entityId, oldState, newState, ts) {
  if (!oldState || !newState || !Number.isFinite(ts) ||
      typeof entityId !== "string" || !entityId.includes(".")) return null;
  const domain = entityId.split(".")[0];
  const before = oldState.state, state = newState.state;
  if (typeof before !== "string" || !before || typeof state !== "string" || !state) return null;
  const a = oldState.attributes || {}, b = newState.attributes || {};
  const name = b.friendly_name || entityId;
  const icon = b.icon || ICONS[domain] || "mdi:help-circle";
  const active = ["on", "playing", "cleaning", "recording", "streaming"].includes(state);
  const row = (msg, iconState = active ? "on" : "setting") => ({
    ts, entityId, icon, domain, state, iconState, msg: { name, ...msg },
  });
  const change = (param, from, to) => row({ param, from, to, accent: "setting" });

  if (domain === "scene" || domain === "button" || domain === "input_button") {
    if (triggered(before, state, ts) && before !== "unavailable") {
      return row({ verb: domain === "scene" ? "activated" : "pressed", accent: "on" }, "on");
    }
    if (before === "unknown" || state === "unknown") return null;
    if (!missing(before) && !missing(state)) return null;
  }
  if (missing(before) || missing(state)) {
    if (missing(before) && missing(state)) return null;
    // Initial state resolution during startup is not a device action.
    if (before === "unknown") return null;
    return row({ verb: missing(state) ? "became " + state : "became available" }, "");
  }
  if (domain === "automation" || domain === "script") {
    const run = triggered(a.last_triggered, b.last_triggered, ts);
    if (domain === "automation" && before !== state) {
      return row({ verb: state === "on" ? "enabled" : "disabled" }, "");
    }
    if (state !== "on") return null;
    if (run || (domain === "script" && before === "off" && state === "on")) {
      return row({ verb: "activated", accent: "on" }, "on");
    }
    return null;
  }
  if (state !== before) {
    if (state === "on" || state === "off") {
      return row({ toggle: state, accent: "on" }, state === "on" ? "on" : "");
    }
    return change("state", label(before), label(state));
  }
  // Ignore reset levels on power-down and changing telemetry while inactive.
  if (state === "off") return null;
  for (const [key, param, format] of SETTINGS[domain] || []) {
    const prev = a[key], next = b[key];
    if (missing(prev) || missing(next) || prev === next) continue;
    if (format && key !== "is_volume_muted" && ![prev, next].every(Number.isFinite)) continue;
    const from = format ? format(prev) : String(prev);
    const to = format ? format(next) : String(next);
    if (from !== to) return change(param, from, to);
  }
  return null;
}
