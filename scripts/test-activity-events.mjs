import test from "node:test";
import assert from "node:assert/strict";
import { activityEvent } from "../src/utils/activity-events.js";

const ts = Date.parse("2026-01-02T03:04:05Z");
const now = new Date(ts).toISOString();
const past = new Date(ts - 3600000).toISOString();
const state = (state, attributes = {}) => ({ state, attributes });
const event = (domain, before, after) => activityEvent(domain + ".demo", before, after, ts);

test("startup, removal and metadata updates do not create noise", () => {
  for (const domain of ["light", "scene", "button", "automation", "script", "sensor"]) {
    const active = state("on", { friendly_name: "New name", icon: "mdi:lamp" });
    assert.equal(event(domain, null, active), null);
    assert.equal(event(domain, active, null), null);
    assert.equal(event(domain, state("unknown"), active), null);
    assert.equal(event(domain, state("on"), active), null);
  }
});

test("power wins over attributes; only renderer fields leave the event", () => {
  const off = state("off", { brightness: 0 });
  const on = state("on", { friendly_name: "Desk", brightness: 255, extra: "private" });
  assert.deepEqual(event("light", off, on), {
    ts, entityId: "light.demo", icon: "mdi:lightbulb", domain: "light", state: "on",
    iconState: "on", msg: { name: "Desk", toggle: "on", accent: "on" },
  });
  assert.equal(event("light", on, off).msg.toggle, "off");
  assert.equal(event("light", off, state("off", { brightness: 100 })), null);
});

test("availability changes never report power or activation", () => {
  assert.equal(event("light", state("on"), state("unavailable")).msg.verb, "became unavailable");
  assert.equal(event("script", state("unavailable"), state("on")).msg.verb, "became available");
  assert.equal(event("scene", state("unavailable"), state(now)).msg.verb, "became available");
  assert.equal(event("switch", state("unknown"), state("unavailable")), null);
});

test("automation enablement and script completion are not triggers", () => {
  const initial = state("on", { last_triggered: past });
  const ran = state("on", { last_triggered: now });
  assert.equal(event("automation", state("off"), initial).msg.verb, "enabled");
  assert.equal(event("automation", initial, state("off")).msg.verb, "disabled");
  assert.equal(event("automation", state("on"), initial), null);
  assert.equal(event("automation", initial, ran).msg.verb, "activated");
  assert.equal(event("automation", ran, ran), null);
  assert.equal(event("script", state("off"), ran).msg.verb, "activated");
  assert.equal(event("script", initial, ran).msg.verb, "activated");
  assert.equal(event("script", ran, state("off", ran.attributes)), null);
  assert.equal(event("script", initial, state("off", ran.attributes)), null);
});

test("scene and button need a new timestamp, not a restored one", () => {
  for (const domain of ["scene", "button", "input_button"]) {
    assert.equal(event(domain, state("unknown"), state(past)), null);
    assert.equal(event(domain, state(now), state(now)), null);
    assert.equal(event(domain, state(past), state("invalid")), null);
    assert.equal(event(domain, state("unknown"), state(now)).msg.verb,
      domain === "scene" ? "activated" : "pressed");
  }
});

test("meaningful setting changes use human units and ignore noisy telemetry", () => {
  for (const [domain, key, from, to, expected] of [
    ["light", "brightness", 128, 255, "100%"],
    ["light", "color_temp_kelvin", 2700, 3200, "3200 K"],
    ["climate", "temperature", 22, 23.5, "23.5°"],
    ["cover", "current_position", 40, 0, "0%"],
    ["fan", "percentage", 25, 50, "50%"],
    ["media_player", "volume_level", 0.2, 0.35, "35%"],
    ["media_player", "is_volume_muted", false, true, "on"],
  ]) {
    const reading = v => state("on", { [key]: v });
    assert.equal(event(domain, reading(from), reading(to)).msg.to, expected);
    assert.equal(event(domain, reading(null), reading(to)), null);
  }
  assert.equal(event("climate", state("cool", { current_temperature: 24 }),
    state("cool", { current_temperature: 23 })), null);
  assert.equal(event("light", state("on", { brightness: 127 }), state("on", { brightness: 128 })), null);
  assert.equal(event("lock", state("locked"), state("unlocked")).msg.to, "unlocked");
});
