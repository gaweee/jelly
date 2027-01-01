import assert from "node:assert/strict";
import test from "node:test";
import { activityHistory } from "../src/utils/activity-history.js";

const start = Date.UTC(2026, 0, 1);
const end = start + 60000;
const sec = start / 1000;
const iso = ms => new Date(ms).toISOString();

test("compact WS history keeps attributes, independent baselines and window bounds", async () => {
  const batches = [];
  const hass = { async callWS(request) {
    assert.deepEqual(request, {
      type: "history/history_during_period", entity_ids: ["light.a", "fan.b", "switch.c"],
      start_time: iso(start), end_time: iso(end),
      minimal_response: false, no_attributes: false, significant_changes_only: false,
    });
    return {
      "light.a": [
        { s: "off", lu: sec - 10 },
        { s: "on", a: { brightness: 120 }, lu: sec - 2 },
        { s: "on", a: { brightness: 180 }, lu: sec + 4.25, lc: sec - 2 },
        { s: "off", lu: sec + 61 },
      ],
      "fan.b": [{ s: "off", lu: sec }, { s: "on", lu: sec + 2 }],
      "switch.c": [{ s: "on", lu: sec + 10 }],
      "switch.extra": [{ s: "off", lu: sec }, { s: "on", lu: sec + 3 }],
    };
  }};
  await activityHistory(hass, ["light.a", "fan.b", "switch.c", "fan.b"], start, end, rows => batches.push(rows));
  assert.equal(batches.length, 1);
  assert.deepEqual(batches[0].map(e => [e.entityId, e.ts]), [["fan.b", start + 2000], ["light.a", start + 4250]]);
  assert.equal(batches[0][0].oldState.state, "off");
  assert.equal(batches[0][1].oldState.attributes.brightness, 120);
  assert.equal(batches[0][1].newState.attributes.brightness, 180);
});

test("REST fallback uses full states and entity IDs even with reordered series", async () => {
  const hass = {
    async callWS() { throw Error("unknown_command"); },
    async callApi(method, path) {
      assert.equal(method, "GET");
      const [endpoint, params] = path.split("?");
      assert.equal(endpoint, "history/period/" + iso(start));
      assert.deepEqual(Object.fromEntries(new URLSearchParams(params)), {
        filter_entity_id: "light.a,fan.b", end_time: iso(end), significant_changes_only: "0",
      });
      return [[
        { entity_id: "fan.b", state: "on", last_changed: iso(start), attributes: { percentage: 25 } },
        { entity_id: "fan.b", state: "on", last_changed: iso(start), last_updated: iso(end), attributes: { percentage: 50 } },
      ], []];
    },
  };
  const batches = [];
  await activityHistory(hass, ["light.a", "fan.b"], start, end, rows => batches.push(rows));
  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 1);
  const [event] = batches[0];
  assert.equal(event.entityId, "fan.b");
  assert.equal(event.ts, end);
  assert.equal(event.newState.attributes.percentage, 50);
});

test("bounded requests and one callback per chunk, even without recorder data", async () => {
  const ids = Array.from({length: 83}, (_, i) => "light.test_" + i);
  let active = 0, peak = 0, batches = 0;
  const requests = [];
  const hass = { async callWS({entity_ids}) {
    peak = Math.max(peak, ++active);
    requests.push(entity_ids);
    await Promise.resolve();
    active--;
    return {};
  }};
  await activityHistory(hass, ids, start, end, rows => { assert.deepEqual(rows, []); batches++; });
  assert.deepEqual(requests.flat(), ids);
  assert.ok(requests.every(chunk => chunk.length && chunk.length <= 16));
  assert.equal(batches, requests.length);
  assert.equal(peak, 2);
});

test("no unfiltered queries or silent transport failures", async () => {
  const hass = { async callApi() { throw Error("unavailable"); } };
  await activityHistory(hass, [], start, end, assert.fail);
  await activityHistory(hass, ["", "a,b", undefined], start, end, assert.fail);
  await activityHistory(hass, ["light.a"], end, start, assert.fail);
  await assert.rejects(activityHistory(hass, ["light.a"], start, end, assert.fail), /unavailable/);
});

test("unsupported WS is bypassed on later chunks and unmounted cards stop work", async () => {
  const ids = Array.from({length: 90}, (_, i) => "light.test_" + i);
  let ws = 0, rest = 0, batches = 0;
  const hass = {
    async callWS() { ws++; throw Error("unknown_command"); },
    async callApi() { rest++; return []; },
  };
  await activityHistory(hass, ids, start, end, () => batches++, () => batches < 3);
  assert.ok(ws <= 2);
  assert.equal(rest, 4);
  assert.equal(batches, 3);
  let mounted = true;
  hass.callWS = async () => { mounted = false; throw Error("disconnected"); };
  await activityHistory(hass, ids.slice(0, 1), start, end, assert.fail, () => mounted);
  assert.equal(rest, 4);
});
